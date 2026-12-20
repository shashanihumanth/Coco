import { and, asc, desc, eq, isNotNull, isNull, max } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { projects, tasks } from '../db/schema';
import { normalizeTaskTitle, validateTaskTitle } from '#lib/domain/task-title';

export type Priority = 'none' | 'low' | 'medium' | 'high';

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

export interface CreateTaskInput {
	/** The captured title. It is stored trimmed. */
	title: string;
	/** The destination Project, or null/omitted for the Inbox. */
	projectId?: number | null;
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export interface CreateInboxTaskInput {
	/** The captured title. It is stored trimmed. */
	title: string;
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export interface UpdateTaskInput {
	title?: string;
	notes?: string;
	projectId?: number | null;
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

export function listProjectOpenTasks(db: CocoDatabase, projectId: number): TaskRecord[] {
	return db
		.select(taskColumns)
		.from(tasks)
		.where(and(eq(tasks.projectId, projectId), isNull(tasks.completedAt)))
		.orderBy(asc(tasks.position), asc(tasks.id))
		.all();
}

export function listProjectCompletedTasks(db: CocoDatabase, projectId: number): TaskRecord[] {
	return db
		.select(taskColumns)
		.from(tasks)
		.where(and(eq(tasks.projectId, projectId), isNotNull(tasks.completedAt)))
		.orderBy(desc(tasks.completedAt), desc(tasks.id))
		.all();
}

/**
 * Capture a Task into the Inbox or an open Project.
 *
 * The Task is open and is appended to the end of its destination's manual
 * order, so a capture never reorders what is already there.
 */
export function createTask(db: CocoDatabase, input: CreateTaskInput): CapturedTask {
	const title = normalizeTaskTitle(input.title);
	const projectId = input.projectId ?? null;
	const createdAt = (input.now ?? new Date()).toISOString();

	return db.transaction((tx) => {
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

		const inserted = tx
			.insert(tasks)
			.values({
				projectId,
				title,
				notes: '',
				priority: 'none',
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
 * Capture a Task into the Inbox.
 *
 * The Task is open and has no Project. It is appended to the end of the
 * Inbox's manual order, so a capture never reorders what is already there.
 */
export function createInboxTask(db: CocoDatabase, input: CreateInboxTaskInput): CapturedTask {
	return createTask(db, {
		title: input.title,
		projectId: null,
		now: input.now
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

		const changes: {
			title?: string;
			notes?: string;
			projectId?: number | null;
			position?: number;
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
