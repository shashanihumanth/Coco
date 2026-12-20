import { and, asc, desc, eq, inArray, isNotNull, isNull, max } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { checklistItems, projects, taskTags, tasks } from '../db/schema';
import { validateChecklistText } from '#lib/domain/checklist';
import {
	isValidDueDate,
	isValidDueTime,
	sortAllTasks,
	sortTodayTasks,
	sortUpcomingTasks
} from '#lib/domain/due-date';
import { isPriority, type Priority } from '#lib/domain/priority';
import {
	extractInlineTags,
	sortTagCompletedTasks,
	sortTagOpenTasks,
	tagNameKey,
	validateTagName
} from '#lib/domain/tags';
import { validateTaskTitle } from '#lib/domain/task-title';
import {
	TagValidationError,
	cleanupUnusedTags,
	ensureTag,
	listTagsForTasks,
	type TagRecord
} from './tags';
import {
	ChecklistItemNotFoundError,
	ChecklistValidationError,
	TaskNotFoundError,
	TaskReadOnlyError,
	TaskStateError,
	TaskValidationError
} from './errors';

export type { Priority };

export interface TaskRecord {
	id: number;
	projectId: number | null;
	title: string;
	notes: string;
	priority: Priority;
	dueDate: string | null;
	dueTime: string | null;
	completedAt: string | null;
	position: number;
	createdAt: string;
	checklist: ChecklistItemRecord[];
	tags: TagRecord[];
}

export interface ChecklistItemRecord {
	id: number;
	taskId: number;
	text: string;
	done: boolean;
	position: number;
	createdAt: string;
}

export type InboxTask = TaskRecord;
export type CapturedTask = TaskRecord;

export const taskColumns = {
	id: tasks.id,
	projectId: tasks.projectId,
	title: tasks.title,
	notes: tasks.notes,
	priority: tasks.priority,
	dueDate: tasks.dueDate,
	dueTime: tasks.dueTime,
	completedAt: tasks.completedAt,
	position: tasks.position,
	createdAt: tasks.createdAt
};

const checklistColumns = {
	id: checklistItems.id,
	taskId: checklistItems.taskId,
	text: checklistItems.text,
	done: checklistItems.done,
	position: checklistItems.position,
	createdAt: checklistItems.createdAt
};

export interface CreateTaskInput {
	/** The captured title. It is stored trimmed. */
	title: string;
	/** The destination Project, or null/omitted for the Inbox. */
	projectId?: number | null;
	/** The optional local due date (`YYYY-MM-DD`). */
	dueDate?: string | null;
	/** The optional local due time (`HH:mm`). */
	dueTime?: string | null;
	/** The Priority; defaults to None. */
	priority?: Priority;
	/** Explicit Tags for this capture (for example the current Tag view default). */
	tagNames?: string[];
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export interface CreateInboxTaskInput {
	/** The captured title. It is stored trimmed. */
	title: string;
	/** The optional local due date (`YYYY-MM-DD`), used by the Today default. */
	dueDate?: string | null;
	/** The optional local due time (`HH:mm`). */
	dueTime?: string | null;
	/** The Priority; defaults to None. */
	priority?: Priority;
	/** Explicit Tags for this capture (for example the current Tag view default). */
	tagNames?: string[];
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export interface UpdateTaskInput {
	title?: string;
	notes?: string;
	projectId?: number | null;
	dueDate?: string | null;
	dueTime?: string | null;
	priority?: Priority;
}

export interface LifecycleClock {
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export {
	ChecklistItemNotFoundError,
	ChecklistValidationError,
	TaskNotFoundError,
	TaskReadOnlyError,
	TaskStateError,
	TaskValidationError
};
export { TagNotFoundError, TagValidationError, addTagToTask, removeTagFromTask } from './tags';
export type { TagRecord } from './tags';

export function listChecklistItems(db: CocoDatabase, taskId: number): ChecklistItemRecord[] {
	return db
		.select(checklistColumns)
		.from(checklistItems)
		.where(eq(checklistItems.taskId, taskId))
		.orderBy(asc(checklistItems.position), asc(checklistItems.id))
		.all();
}

export function attachTaskRelations(
	db: CocoDatabase,
	records: Array<Omit<TaskRecord, 'checklist' | 'tags'>>
): TaskRecord[] {
	if (records.length === 0) return [];
	const taskIds = records.map((record) => record.id);
	const items = db
		.select(checklistColumns)
		.from(checklistItems)
		.where(inArray(checklistItems.taskId, taskIds))
		.orderBy(asc(checklistItems.taskId), asc(checklistItems.position), asc(checklistItems.id))
		.all();
	const checklistByTask = new Map<number, ChecklistItemRecord[]>();
	for (const item of items) {
		const list = checklistByTask.get(item.taskId);
		if (list) list.push(item);
		else checklistByTask.set(item.taskId, [item]);
	}
	const tagsByTask = listTagsForTasks(db, taskIds);
	return records.map((record) => ({
		...record,
		checklist: checklistByTask.get(record.id) ?? [],
		tags: tagsByTask.get(record.id) ?? []
	}));
}

export function getTask(db: CocoDatabase, id: number): TaskRecord | null {
	const task = db.select(taskColumns).from(tasks).where(eq(tasks.id, id)).get();
	return task ? attachTaskRelations(db, [task])[0] : null;
}

export function listInboxTasks(db: CocoDatabase): InboxTask[] {
	const rows = db
		.select(taskColumns)
		.from(tasks)
		.where(and(isNull(tasks.projectId), isNull(tasks.completedAt)))
		.orderBy(asc(tasks.position), asc(tasks.id))
		.all();
	return attachTaskRelations(db, rows);
}

export function listCompletedTasks(db: CocoDatabase): TaskRecord[] {
	const rows = db
		.select(taskColumns)
		.from(tasks)
		.where(isNotNull(tasks.completedAt))
		.orderBy(desc(tasks.completedAt), desc(tasks.id))
		.all();
	return attachTaskRelations(db, rows);
}

/** Every open Task, whatever its Project, in a stable order for view filtering. */
export function listOpenTasks(db: CocoDatabase): TaskRecord[] {
	const rows = db
		.select(taskColumns)
		.from(tasks)
		.where(isNull(tasks.completedAt))
		.orderBy(asc(tasks.position), asc(tasks.id))
		.all();
	return attachTaskRelations(db, rows);
}

/** Open Tasks due today or Overdue, sorted by due date then Priority. */
export function listTodayTasks(db: CocoDatabase, now: Date = new Date()): TaskRecord[] {
	return sortTodayTasks(listOpenTasks(db), now);
}

/** Open Tasks with future due dates, sorted by due date then Priority. */
export function listUpcomingTasks(db: CocoDatabase, now: Date = new Date()): TaskRecord[] {
	return sortUpcomingTasks(listOpenTasks(db), now);
}

/** Every open Task, dated first then undated, sorted by due date then Priority. */
export function listAllTasks(db: CocoDatabase): TaskRecord[] {
	return sortAllTasks(listOpenTasks(db));
}

/** Open Tasks carrying a Tag, sorted for the Tag page. */
export function listOpenTasksForTag(db: CocoDatabase, tagId: number): TaskRecord[] {
	const tasksWithTag = listOpenTasks(db).filter((task) =>
		task.tags.some((tag) => tag.id === tagId)
	);
	return sortTagOpenTasks(tasksWithTag);
}

/** Completed Tasks carrying a Tag, newest completion first for the Tag page. */
export function listCompletedTasksForTag(db: CocoDatabase, tagId: number): TaskRecord[] {
	const tasksWithTag = listCompletedTasks(db).filter((task) =>
		task.tags.some((tag) => tag.id === tagId)
	);
	return sortTagCompletedTasks(tasksWithTag);
}

function validateSchedulingFields(input: {
	dueDate?: string | null;
	dueTime?: string | null;
	priority?: Priority;
}): { dueDate?: string | null; dueTime?: string | null; priority?: Priority } {
	const changes: { dueDate?: string | null; dueTime?: string | null; priority?: Priority } = {};

	if (input.dueDate !== undefined) {
		if (input.dueDate !== null && !isValidDueDate(input.dueDate)) {
			throw new TaskValidationError('Choose a valid due date.', 'dueDate');
		}
		changes.dueDate = input.dueDate;
	}
	if (input.dueTime !== undefined) {
		if (input.dueTime !== null && !isValidDueTime(input.dueTime)) {
			throw new TaskValidationError('Choose a valid time.', 'dueTime');
		}
		changes.dueTime = input.dueTime;
	}
	if (input.priority !== undefined) {
		if (!isPriority(input.priority)) {
			throw new TaskValidationError('Choose None, Low, Medium, or High.', 'priority');
		}
		changes.priority = input.priority;
	}
	return changes;
}

export function listProjectOpenTasks(db: CocoDatabase, projectId: number): TaskRecord[] {
	const rows = db
		.select(taskColumns)
		.from(tasks)
		.where(and(eq(tasks.projectId, projectId), isNull(tasks.completedAt)))
		.orderBy(asc(tasks.position), asc(tasks.id))
		.all();
	return attachTaskRelations(db, rows);
}

export function listProjectCompletedTasks(db: CocoDatabase, projectId: number): TaskRecord[] {
	const rows = db
		.select(taskColumns)
		.from(tasks)
		.where(and(eq(tasks.projectId, projectId), isNotNull(tasks.completedAt)))
		.orderBy(desc(tasks.completedAt), desc(tasks.id))
		.all();
	return attachTaskRelations(db, rows);
}

/**
 * Replace the manual order of the open Tasks in the Inbox or a Project.
 *
 * The supplied ids must name every open Task in that list exactly once. The
 * new positions are rebalanced to contiguous integers inside one transaction.
 */
export function reorderTasks(
	db: CocoDatabase,
	projectId: number | null,
	orderedIds: number[]
): TaskRecord[] {
	const reordered = db.transaction((tx) => {
		if (projectId !== null) {
			const project = tx
				.select({ id: projects.id })
				.from(projects)
				.where(eq(projects.id, projectId))
				.get();
			if (!project) {
				throw new TaskValidationError('That Project could not be found.', 'projectId');
			}
		}

		const existing = tx
			.select(taskColumns)
			.from(tasks)
			.where(
				and(
					projectId === null ? isNull(tasks.projectId) : eq(tasks.projectId, projectId),
					isNull(tasks.completedAt)
				)
			)
			.all();

		const uniqueIds = new Set(orderedIds);
		const existingById = new Map(existing.map((task) => [task.id, task]));
		const matches =
			uniqueIds.size === orderedIds.length &&
			orderedIds.length === existing.length &&
			orderedIds.every((id) => existingById.has(id));
		if (!matches) {
			throw new TaskValidationError(
				'Task order must include every open Task in this list exactly once.',
				'taskIds'
			);
		}

		return orderedIds.map((id, index) => {
			tx.update(tasks).set({ position: index }).where(eq(tasks.id, id)).run();
			return { ...existingById.get(id)!, position: index };
		});
	});
	return attachTaskRelations(db, reordered);
}

/**
 * Capture a Task into the Inbox or an open Project.
 *
 * The Task is open and is appended to the end of its destination's manual
 * order, so a capture never reorders what is already there.
 */
export function createTask(db: CocoDatabase, input: CreateTaskInput): CapturedTask {
	const parsed = extractInlineTags(input.title);
	const titleValidation = validateTaskTitle(parsed.title);
	if (!titleValidation.ok) {
		throw new TaskValidationError(titleValidation.message);
	}
	const title = titleValidation.title;
	const projectId = input.projectId ?? null;

	const explicitTagNames: string[] = [];
	for (const rawName of input.tagNames ?? []) {
		const validation = validateTagName(rawName);
		if (!validation.ok) throw new TagValidationError(validation.message);
		explicitTagNames.push(validation.name);
	}
	const tagNames: string[] = [];
	const seenTagKeys = new Set<string>();
	for (const name of [...explicitTagNames, ...parsed.tags]) {
		const key = tagNameKey(name);
		if (seenTagKeys.has(key)) continue;
		seenTagKeys.add(key);
		tagNames.push(name);
	}

	const createdAt = (input.now ?? new Date()).toISOString();
	const scheduling = validateSchedulingFields({
		dueDate: input.dueDate ?? null,
		dueTime: input.dueTime ?? null,
		priority: input.priority ?? 'none'
	});
	const dueDate = scheduling.dueDate ?? null;
	const dueTime = dueDate === null ? null : (scheduling.dueTime ?? null);
	if (dueDate === null && scheduling.dueTime !== undefined && scheduling.dueTime !== null) {
		throw new TaskValidationError('Set a due date before adding a time.', 'dueTime');
	}

	const inserted = db.transaction((tx) => {
		if (projectId !== null) {
			const project = tx
				.select({ id: projects.id })
				.from(projects)
				.where(eq(projects.id, projectId))
				.get();
			if (!project) {
				throw new TaskValidationError('That Project could not be found.', 'projectId');
			}
		}

		const [last] = tx
			.select({ position: max(tasks.position) })
			.from(tasks)
			.where(projectId === null ? isNull(tasks.projectId) : eq(tasks.projectId, projectId))
			.all();

		const task = tx
			.insert(tasks)
			.values({
				projectId,
				title,
				notes: '',
				dueDate,
				dueTime,
				priority: scheduling.priority ?? 'none',
				completedAt: null,
				position: (last?.position ?? -1) + 1,
				createdAt
			})
			.returning(taskColumns)
			.get();

		for (const name of tagNames) {
			const tag = ensureTag(tx, name);
			tx.insert(taskTags).values({ taskId: task.id, tagId: tag.id }).onConflictDoNothing().run();
		}

		return task;
	});

	return attachTaskRelations(db, [inserted])[0];
}

/**
 * Capture a Task into the Inbox.
 *
 * The Task is open and has no Project. It is appended to the end of the
 * Inbox's manual order, so a capture never reorders what is already there.
 */
export function createInboxTask(db: CocoDatabase, input: CreateInboxTaskInput): CapturedTask {
	return createTask(db, {
		title: input.title,
		projectId: null,
		dueDate: input.dueDate,
		dueTime: input.dueTime,
		priority: input.priority,
		tagNames: input.tagNames,
		now: input.now
	});
}

/**
 * Edit an open Task's title or Markdown note. Completed Tasks stay read-only
 * until they are reopened.
 */
export function updateTask(db: CocoDatabase, id: number, input: UpdateTaskInput): TaskRecord {
	const updated = db.transaction((tx) => {
		const existing = tx.select(taskColumns).from(tasks).where(eq(tasks.id, id)).get();
		if (!existing) throw new TaskNotFoundError();
		if (existing.completedAt !== null) throw new TaskReadOnlyError();

		const changes: {
			title?: string;
			notes?: string;
			projectId?: number | null;
			position?: number;
			dueDate?: string | null;
			dueTime?: string | null;
			priority?: Priority;
		} = {};
		if (input.title !== undefined) {
			const validation = validateTaskTitle(input.title);
			if (!validation.ok) throw new TaskValidationError(validation.message);
			changes.title = validation.title;
		}
		if (input.notes !== undefined) {
			changes.notes = input.notes;
		}
		if (input.projectId !== undefined) {
			if (input.projectId !== null) {
				const project = tx
					.select({ id: projects.id })
					.from(projects)
					.where(eq(projects.id, input.projectId))
					.get();
				if (!project) {
					throw new TaskValidationError('That Project could not be found.', 'projectId');
				}
			}
			if (input.projectId !== existing.projectId) {
				const [last] = tx
					.select({ position: max(tasks.position) })
					.from(tasks)
					.where(
						input.projectId === null
							? isNull(tasks.projectId)
							: eq(tasks.projectId, input.projectId)
					)
					.all();
				changes.projectId = input.projectId;
				changes.position = (last?.position ?? -1) + 1;
			}
		}
		if (
			input.priority !== undefined ||
			input.dueDate !== undefined ||
			input.dueTime !== undefined
		) {
			Object.assign(
				changes,
				validateSchedulingFields({
					dueDate: input.dueDate,
					dueTime: input.dueTime,
					priority: input.priority
				})
			);

			const effectiveDueDate = input.dueDate !== undefined ? input.dueDate : existing.dueDate;
			let effectiveDueTime = input.dueTime !== undefined ? input.dueTime : existing.dueTime;

			if (effectiveDueDate === null) {
				if (input.dueTime !== undefined && input.dueTime !== null) {
					throw new TaskValidationError('Set a due date before adding a time.', 'dueTime');
				}
				changes.dueTime = null;
				effectiveDueTime = null;
			}
			if (effectiveDueDate !== null && effectiveDueTime !== null && input.dueTime === undefined) {
				changes.dueTime = existing.dueTime;
			}
		}
		if (Object.keys(changes).length === 0) {
			return existing;
		}

		const updated = tx
			.update(tasks)
			.set(changes)
			.where(eq(tasks.id, id))
			.returning(taskColumns)
			.get();
		if (!updated) throw new TaskNotFoundError();
		return updated;
	});
	return attachTaskRelations(db, [updated])[0];
}

/**
 * Mark an open Task Completed. It leaves active views and moves to Completed.
 */
export function completeTask(db: CocoDatabase, id: number, input: LifecycleClock = {}): TaskRecord {
	const updated = db.transaction((tx) => {
		const existing = tx.select(taskColumns).from(tasks).where(eq(tasks.id, id)).get();
		if (!existing) throw new TaskNotFoundError();
		if (existing.completedAt !== null) {
			throw new TaskStateError('This Task is already completed.');
		}

		const completedAt = (input.now ?? new Date()).toISOString();
		const updated = tx
			.update(tasks)
			.set({ completedAt })
			.where(eq(tasks.id, id))
			.returning(taskColumns)
			.get();
		if (!updated) throw new TaskNotFoundError();
		return updated;
	});
	return attachTaskRelations(db, [updated])[0];
}

/**
 * Reopen a Completed Task. It becomes open and is appended to the end of the
 * Inbox (or its Project's manual order).
 */
export function reopenTask(db: CocoDatabase, id: number): TaskRecord {
	const updated = db.transaction((tx) => {
		const existing = tx.select(taskColumns).from(tasks).where(eq(tasks.id, id)).get();
		if (!existing) throw new TaskNotFoundError();
		if (existing.completedAt === null) {
			throw new TaskStateError('This Task is already open.');
		}

		const [last] = tx
			.select({ position: max(tasks.position) })
			.from(tasks)
			.where(
				existing.projectId === null
					? isNull(tasks.projectId)
					: eq(tasks.projectId, existing.projectId)
			)
			.all();

		const updated = tx
			.update(tasks)
			.set({
				completedAt: null,
				position: (last?.position ?? -1) + 1
			})
			.where(eq(tasks.id, id))
			.returning(taskColumns)
			.get();
		if (!updated) throw new TaskNotFoundError();
		return updated;
	});
	return attachTaskRelations(db, [updated])[0];
}

/**
 * Permanently delete a Task. Checklist items and Tag links cascade.
 */
export function deleteTask(db: CocoDatabase, id: number): void {
	db.transaction((tx) => {
		const existing = tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, id)).get();
		if (!existing) throw new TaskNotFoundError();
		tx.delete(tasks).where(eq(tasks.id, id)).run();
		cleanupUnusedTags(tx);
	});
}

function assertEditableTask(
	tx: Pick<CocoDatabase, 'select'>,
	taskId: number
): { id: number; completedAt: string | null } {
	const existing = tx
		.select({ id: tasks.id, completedAt: tasks.completedAt })
		.from(tasks)
		.where(eq(tasks.id, taskId))
		.get();
	if (!existing) throw new TaskNotFoundError();
	if (existing.completedAt !== null) throw new TaskReadOnlyError();
	return existing;
}

export interface AddChecklistItemInput {
	text: string;
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

/** Append an open item to the end of an open Task's checklist. */
export function addChecklistItem(
	db: CocoDatabase,
	taskId: number,
	input: AddChecklistItemInput
): ChecklistItemRecord {
	const validation = validateChecklistText(input.text);
	if (!validation.ok) throw new ChecklistValidationError(validation.message);
	const createdAt = (input.now ?? new Date()).toISOString();

	return db.transaction((tx) => {
		assertEditableTask(tx, taskId);
		const [last] = tx
			.select({ position: max(checklistItems.position) })
			.from(checklistItems)
			.where(eq(checklistItems.taskId, taskId))
			.all();
		return tx
			.insert(checklistItems)
			.values({
				taskId,
				text: validation.text,
				done: false,
				position: (last?.position ?? -1) + 1,
				createdAt
			})
			.returning(checklistColumns)
			.get();
	});
}

export interface UpdateChecklistItemInput {
	text?: string;
	done?: boolean;
}

/** Edit an open checklist item's text or tick state. Ticking never completes the Task. */
export function updateChecklistItem(
	db: CocoDatabase,
	taskId: number,
	itemId: number,
	input: UpdateChecklistItemInput
): ChecklistItemRecord {
	const changes: Partial<UpdateChecklistItemInput> = {};
	if (input.text !== undefined) {
		const validation = validateChecklistText(input.text);
		if (!validation.ok) throw new ChecklistValidationError(validation.message);
		changes.text = validation.text;
	}
	if (input.done !== undefined) {
		changes.done = input.done;
	}
	if (changes.text === undefined && changes.done === undefined) {
		throw new ChecklistValidationError('Send text or a done state to update.', 'text');
	}

	return db.transaction((tx) => {
		assertEditableTask(tx, taskId);
		const existing = tx
			.select(checklistColumns)
			.from(checklistItems)
			.where(and(eq(checklistItems.id, itemId), eq(checklistItems.taskId, taskId)))
			.get();
		if (!existing) throw new ChecklistItemNotFoundError();
		if (changes.text === existing.text && changes.done === undefined) return existing;
		if (changes.text === undefined && changes.done === existing.done) return existing;

		const updated = tx
			.update(checklistItems)
			.set(changes)
			.where(eq(checklistItems.id, itemId))
			.returning(checklistColumns)
			.get();
		if (!updated) throw new ChecklistItemNotFoundError();
		return updated;
	});
}

/** Remove a checklist item and keep the remaining order compact. */
export function deleteChecklistItem(db: CocoDatabase, taskId: number, itemId: number): void {
	db.transaction((tx) => {
		assertEditableTask(tx, taskId);
		const existing = tx
			.select({ id: checklistItems.id })
			.from(checklistItems)
			.where(and(eq(checklistItems.id, itemId), eq(checklistItems.taskId, taskId)))
			.get();
		if (!existing) throw new ChecklistItemNotFoundError();

		tx.delete(checklistItems).where(eq(checklistItems.id, itemId)).run();
		const remaining = tx
			.select({ id: checklistItems.id })
			.from(checklistItems)
			.where(eq(checklistItems.taskId, taskId))
			.orderBy(asc(checklistItems.position), asc(checklistItems.id))
			.all();
		remaining.forEach((item, index) => {
			tx.update(checklistItems)
				.set({ position: index })
				.where(eq(checklistItems.id, item.id))
				.run();
		});
	});
}

/** Reorder a Task's checklist so its items match the supplied ids exactly. */
export function reorderChecklistItems(
	db: CocoDatabase,
	taskId: number,
	orderedIds: number[]
): ChecklistItemRecord[] {
	return db.transaction((tx) => {
		assertEditableTask(tx, taskId);
		const existing = tx
			.select(checklistColumns)
			.from(checklistItems)
			.where(eq(checklistItems.taskId, taskId))
			.orderBy(asc(checklistItems.position), asc(checklistItems.id))
			.all();

		const uniqueIds = new Set(orderedIds);
		const existingIds = new Set(existing.map((item) => item.id));
		const matches =
			uniqueIds.size === orderedIds.length &&
			orderedIds.length === existing.length &&
			orderedIds.every((id) => existingIds.has(id));
		if (!matches) {
			throw new ChecklistValidationError(
				'Checklist order must include every item exactly once.',
				'itemIds'
			);
		}

		const byId = new Map(existing.map((item) => [item.id, item]));
		orderedIds.forEach((id, index) => {
			tx.update(checklistItems).set({ position: index }).where(eq(checklistItems.id, id)).run();
		});
		return orderedIds.map((id, index) => ({ ...byId.get(id)!, position: index }));
	});
}
