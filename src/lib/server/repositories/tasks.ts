import { and, asc, isNull, max } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { tasks } from '../db/schema';
import { normalizeTaskTitle } from '#lib/domain/task-title';

export type Priority = 'none' | 'low' | 'medium' | 'high';

export interface InboxTask {
	id: number;
	title: string;
	priority: Priority;
	dueDate: string | null;
	dueTime: string | null;
	completedAt: string | null;
	position: number;
	createdAt: string;
}

export interface CreateInboxTaskInput {
	/** The captured title. It is stored trimmed. */
	title: string;
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export interface CapturedTask extends InboxTask {
	/** Always null: a captured Task has no Project and lives in the Inbox. */
	projectId: number | null;
}

export function listInboxTasks(db: CocoDatabase): InboxTask[] {
	return db
		.select({
			id: tasks.id,
			title: tasks.title,
			priority: tasks.priority,
			dueDate: tasks.dueDate,
			dueTime: tasks.dueTime,
			completedAt: tasks.completedAt,
			position: tasks.position,
			createdAt: tasks.createdAt
		})
		.from(tasks)
		.where(and(isNull(tasks.projectId), isNull(tasks.completedAt)))
		.orderBy(asc(tasks.position), asc(tasks.id))
		.all();
}

/**
 * Capture a Task into the Inbox.
 *
 * The Task is open and has no Project. It is appended to the end of the
 * Inbox's manual order, so a capture never reorders what is already there.
 */
export function createInboxTask(db: CocoDatabase, input: CreateInboxTaskInput): CapturedTask {
	const title = normalizeTaskTitle(input.title);
	const createdAt = (input.now ?? new Date()).toISOString();

	return db.transaction((tx) => {
		const [last] = tx
			.select({ position: max(tasks.position) })
			.from(tasks)
			.where(isNull(tasks.projectId))
			.all();

		const inserted = tx
			.insert(tasks)
			.values({
				projectId: null,
				title,
				priority: 'none',
				completedAt: null,
				position: (last?.position ?? -1) + 1,
				createdAt
			})
			.returning({
				id: tasks.id,
				projectId: tasks.projectId,
				title: tasks.title,
				priority: tasks.priority,
				dueDate: tasks.dueDate,
				dueTime: tasks.dueTime,
				completedAt: tasks.completedAt,
				position: tasks.position,
				createdAt: tasks.createdAt
			})
			.get();

		return inserted;
	});
}
