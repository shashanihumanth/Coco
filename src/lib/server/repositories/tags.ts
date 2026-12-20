import { and, asc, eq, inArray } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { tags, taskTags, tasks } from '../db/schema';
import { shouldDeleteUnusedTag, tagNameKey, unusedTagIds, validateTagName } from '#lib/domain/tags';
import {
	TagNotFoundError,
	TagValidationError,
	TaskNotFoundError,
	TaskReadOnlyError
} from './errors';

export { TagNotFoundError, TagValidationError };

export interface TagRecord {
	id: number;
	name: string;
	nameKey: string;
}

const tagColumns = {
	id: tags.id,
	name: tags.name,
	nameKey: tags.nameKey
};

type Readable = Pick<CocoDatabase, 'select'>;
type Mutable = Pick<CocoDatabase, 'select' | 'insert' | 'delete' | 'transaction'>;

export function getTagById(db: Readable, id: number): TagRecord | null {
	return db.select(tagColumns).from(tags).where(eq(tags.id, id)).get() ?? null;
}

/** Every Tag id, used to validate a remembered Tag route on launch. */
export function listAllTagIds(db: Readable): number[] {
	return db
		.select({ id: tags.id })
		.from(tags)
		.all()
		.map((tag) => tag.id);
}

/** Tags currently used by at least one Task (open or Completed), alphabetical. */
export function listTagsInUse(db: Readable): TagRecord[] {
	const rows = db
		.select(tagColumns)
		.from(tags)
		.innerJoin(taskTags, eq(taskTags.tagId, tags.id))
		.groupBy(tags.id)
		.orderBy(asc(tags.nameKey), asc(tags.id))
		.all();
	return rows;
}

/** Tags attached to one Task, ordered alphabetically by their normalized name. */
export function listTagsForTask(db: Readable, taskId: number): TagRecord[] {
	return listTagsForTasks(db, [taskId]).get(taskId) ?? [];
}

/** Tags attached to the supplied Tasks, grouped by Task id. */
export function listTagsForTasks(db: Readable, taskIds: number[]): Map<number, TagRecord[]> {
	const byTask = new Map<number, TagRecord[]>();
	if (taskIds.length === 0) return byTask;

	const rows = db
		.select({
			taskId: taskTags.taskId,
			id: tags.id,
			name: tags.name,
			nameKey: tags.nameKey
		})
		.from(taskTags)
		.innerJoin(tags, eq(tags.id, taskTags.tagId))
		.where(inArray(taskTags.taskId, taskIds))
		.orderBy(asc(tags.nameKey), asc(tags.id))
		.all();

	for (const row of rows) {
		const tag: TagRecord = { id: row.id, name: row.name, nameKey: row.nameKey };
		const existing = byTask.get(row.taskId);
		if (existing) existing.push(tag);
		else byTask.set(row.taskId, [tag]);
	}
	return byTask;
}

/**
 * Find or create a Tag by case-insensitive name key.
 *
 * An existing Tag keeps its first-entered casing; a new Tag is stored with the
 * supplied trimmed name.
 */
export function ensureTag(db: Mutable, name: string): TagRecord {
	const key = tagNameKey(name);
	const existing = db.select(tagColumns).from(tags).where(eq(tags.nameKey, key)).get();
	if (existing) return existing;
	return db.insert(tags).values({ name, nameKey: key }).returning(tagColumns).get();
}

function assertEditableTask(tx: Readable, taskId: number): void {
	const existing = tx
		.select({ id: tasks.id, completedAt: tasks.completedAt })
		.from(tasks)
		.where(eq(tasks.id, taskId))
		.get();
	if (!existing) throw new TaskNotFoundError();
	if (existing.completedAt !== null) throw new TaskReadOnlyError();
}

/**
 * Add a Tag to an open Task by name, creating the Tag on use.
 *
 * Names match case-insensitively and keep the first-entered casing. Adding a
 * Tag the Task already carries leaves the link unchanged.
 */
export function addTagToTask(db: Mutable, taskId: number, rawName: string): TagRecord {
	const validation = validateTagName(rawName);
	if (!validation.ok) throw new TagValidationError(validation.message);

	return db.transaction((tx) => {
		assertEditableTask(tx, taskId);
		const tag = ensureTag(tx, validation.name);
		tx.insert(taskTags).values({ taskId, tagId: tag.id }).onConflictDoNothing().run();
		return tag;
	});
}

/** Remove a Tag from an open Task and delete the Tag when no Task uses it. */
export function removeTagFromTask(db: Mutable, taskId: number, tagId: number): void {
	db.transaction((tx) => {
		assertEditableTask(tx, taskId);
		const existing = tx
			.select({ tagId: taskTags.tagId })
			.from(taskTags)
			.where(and(eq(taskTags.taskId, taskId), eq(taskTags.tagId, tagId)))
			.get();
		if (!existing) throw new TagNotFoundError();

		tx.delete(taskTags)
			.where(and(eq(taskTags.taskId, taskId), eq(taskTags.tagId, tagId)))
			.run();

		const remaining = tx
			.select({ taskId: taskTags.taskId })
			.from(taskTags)
			.where(eq(taskTags.tagId, tagId))
			.limit(1)
			.all();
		if (shouldDeleteUnusedTag(remaining.length)) {
			tx.delete(tags).where(eq(tags.id, tagId)).run();
		}
	});
}

/** Delete every Tag that no Task uses any more. */
export function cleanupUnusedTags(tx: Mutable): void {
	const usedTagIds = tx
		.select({ tagId: taskTags.tagId })
		.from(taskTags)
		.all()
		.map((row) => row.tagId);
	const tagIds = tx
		.select({ id: tags.id })
		.from(tags)
		.all()
		.map((tag) => tag.id);
	const orphanIds = unusedTagIds(tagIds, usedTagIds);
	if (orphanIds.length > 0) {
		tx.delete(tags).where(inArray(tags.id, orphanIds)).run();
	}
}
