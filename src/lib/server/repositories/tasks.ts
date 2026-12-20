import { and, asc, desc, eq, isNotNull, isNull, max } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { tasks } from '../db/schema';
import {
	isValidDueDate,
	isValidDueTime,
	sortAllTasks,
	sortTodayTasks,
	sortUpcomingTasks
} from '#lib/domain/due-date';
import { isPriority, type Priority } from '#lib/domain/priority';
import { normalizeTaskTitle, validateTaskTitle } from '#lib/domain/task-title';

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
}

export type InboxTask = TaskRecord;
export type CapturedTask = TaskRecord;

const taskColumns = {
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

export interface CreateInboxTaskInput {
	/** The captured title. It is stored trimmed. */
	title: string;
	/** The optional local due date (`YYYY-MM-DD`), used by the Today default. */
	dueDate?: string | null;
	/** The optional local due time (`HH:mm`). */
	dueTime?: string | null;
	/** The Priority; defaults to None. */
	priority?: Priority;
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export interface UpdateTaskInput {
	title?: string;
	notes?: string;
	dueDate?: string | null;
	dueTime?: string | null;
	priority?: Priority;
}

export interface LifecycleClock {
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export class TaskNotFoundError extends Error {
	constructor(message = 'That Task could not be found.') {
		super(message);
		this.name = 'TaskNotFoundError';
	}
}

export class TaskReadOnlyError extends Error {
	constructor(message = 'Completed Tasks are read-only until reopened.') {
		super(message);
		this.name = 'TaskReadOnlyError';
	}
}

export class TaskStateError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'TaskStateError';
	}
}

export class TaskValidationError extends Error {
	readonly field: string;

	constructor(message: string, field = 'title') {
		super(message);
		this.name = 'TaskValidationError';
		this.field = field;
	}
}

export function getTask(db: CocoDatabase, id: number): TaskRecord | null {
	return db.select(taskColumns).from(tasks).where(eq(tasks.id, id)).get() ?? null;
}

export function listInboxTasks(db: CocoDatabase): InboxTask[] {
	return db
		.select(taskColumns)
		.from(tasks)
		.where(and(isNull(tasks.projectId), isNull(tasks.completedAt)))
		.orderBy(asc(tasks.position), asc(tasks.id))
		.all();
}

export function listCompletedTasks(db: CocoDatabase): TaskRecord[] {
	return db
		.select(taskColumns)
		.from(tasks)
		.where(isNotNull(tasks.completedAt))
		.orderBy(desc(tasks.completedAt), desc(tasks.id))
		.all();
}

/** Every open Task, whatever its Project, in a stable order for view filtering. */
export function listOpenTasks(db: CocoDatabase): TaskRecord[] {
	return db
		.select(taskColumns)
		.from(tasks)
		.where(isNull(tasks.completedAt))
		.orderBy(asc(tasks.position), asc(tasks.id))
		.all();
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

/**
 * Capture a Task into the Inbox.
 *
 * The Task is open and has no Project. It is appended to the end of the
 * Inbox's manual order, so a capture never reorders what is already there.
 */
export function createInboxTask(db: CocoDatabase, input: CreateInboxTaskInput): CapturedTask {
	const title = normalizeTaskTitle(input.title);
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

		return inserted;
	});
}

/**
 * Edit an open Task's title or Markdown note. Completed Tasks stay read-only
 * until they are reopened.
 */
export function updateTask(db: CocoDatabase, id: number, input: UpdateTaskInput): TaskRecord {
	return db.transaction((tx) => {
		const existing = tx.select(taskColumns).from(tasks).where(eq(tasks.id, id)).get();
		if (!existing) throw new TaskNotFoundError();
		if (existing.completedAt !== null) throw new TaskReadOnlyError();

		const changes: Partial<UpdateTaskInput> = {};
		if (input.title !== undefined) {
			const validation = validateTaskTitle(input.title);
			if (!validation.ok) throw new TaskValidationError(validation.message);
			changes.title = validation.title;
		}
		if (input.notes !== undefined) {
			changes.notes = input.notes;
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
}

/**
 * Mark an open Task Completed. It leaves active views and moves to Completed.
 */
export function completeTask(db: CocoDatabase, id: number, input: LifecycleClock = {}): TaskRecord {
	return db.transaction((tx) => {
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
}

/**
 * Reopen a Completed Task. It becomes open and is appended to the end of the
 * Inbox (or its Project's manual order).
 */
export function reopenTask(db: CocoDatabase, id: number): TaskRecord {
	return db.transaction((tx) => {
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
}

/**
 * Permanently delete a Task. Checklist items and Tag links cascade.
 */
export function deleteTask(db: CocoDatabase, id: number): void {
	db.transaction((tx) => {
		const existing = tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, id)).get();
		if (!existing) throw new TaskNotFoundError();
		tx.delete(tasks).where(eq(tasks.id, id)).run();
	});
}
