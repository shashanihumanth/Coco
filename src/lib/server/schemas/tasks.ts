import { z } from 'zod';
import { isValidDueDate, isValidDueTime } from '#lib/domain/due-date';
import { isPriority, type Priority } from '#lib/domain/priority';
import {
	DUE_TIME_REQUIRES_DATE_MESSAGE,
	INVALID_DUE_DATE_MESSAGE,
	INVALID_DUE_TIME_MESSAGE,
	INVALID_PRIORITY_MESSAGE
} from '#lib/domain/task-scheduling';
import { EMPTY_TASK_TITLE_MESSAGE, normalizeTaskTitle } from '#lib/domain/task-title';
import { tagNameSchema } from './tags';

const dueDateSchema = z
	.string({ error: INVALID_DUE_DATE_MESSAGE })
	.refine(isValidDueDate, { message: INVALID_DUE_DATE_MESSAGE })
	.nullable();

const dueTimeSchema = z
	.string({ error: INVALID_DUE_TIME_MESSAGE })
	.refine(isValidDueTime, { message: INVALID_DUE_TIME_MESSAGE })
	.nullable();

const prioritySchema = z
	.string({ error: INVALID_PRIORITY_MESSAGE })
	.refine(isPriority, { message: INVALID_PRIORITY_MESSAGE })
	.transform((value) => value as Priority);

/**
 * Request shape for capturing a Task.
 *
 * The title is trimmed and must not be empty once trimmed, so the server and
 * the client agree on which titles are saveable.
 */
export const createTaskSchema = z
	.object({
		title: z
			.string({ error: 'A Task title is required.' })
			.transform((value) => normalizeTaskTitle(value))
			.refine((title) => title.length > 0, { message: EMPTY_TASK_TITLE_MESSAGE }),
		projectId: z
			.number({ error: 'Choose a Project for this Task.' })
			.int()
			.positive()
			.nullable()
			.optional(),
		dueDate: dueDateSchema.optional(),
		dueTime: dueTimeSchema.optional(),
		priority: prioritySchema.optional(),
		tagNames: z.array(tagNameSchema).optional()
	})
	.refine(
		(value) => value.dueTime === undefined || value.dueTime === null || Boolean(value.dueDate),
		{
			message: DUE_TIME_REQUIRES_DATE_MESSAGE,
			path: ['dueTime']
		}
	);

/**
 * Request shape for editing an open Task's title, Note, due date, or Priority.
 *
 * Titles are trimmed and must not be empty once trimmed. At least one field
 * must be present so an empty request is rejected rather than ignored.
 */
export const updateTaskSchema = z
	.object({
		title: z
			.string({ error: 'A Task title is required.' })
			.transform((value) => normalizeTaskTitle(value))
			.refine((title) => title.length > 0, { message: EMPTY_TASK_TITLE_MESSAGE })
			.optional(),
		notes: z.string({ error: 'A Note must be text.' }).optional(),
		projectId: z
			.number({ error: 'Choose a Project for this Task.' })
			.int()
			.positive()
			.nullable()
			.optional(),
		dueDate: dueDateSchema.optional(),
		dueTime: dueTimeSchema.optional(),
		priority: prioritySchema.optional()
	})
	.refine(
		(value) =>
			value.title !== undefined ||
			value.notes !== undefined ||
			value.projectId !== undefined ||
			value.dueDate !== undefined ||
			value.dueTime !== undefined ||
			value.priority !== undefined,
		{
			message: 'Send a title, Note, Project, due date, or Priority to update.'
		}
	);

/**
 * Request shape for replacing the manual order of open Tasks in the Inbox or
 * a Project.
 */
export const reorderTasksSchema = z.object({
	projectId: z
		.number({ error: 'Choose a Project for this Task order.' })
		.int()
		.positive()
		.nullable()
		.optional(),
	taskIds: z
		.array(z.number({ error: 'Choose valid Tasks to reorder.' }).int().positive(), {
			error: 'Send the ordered Task ids.'
		})
		.min(1, { message: 'Send the ordered Task ids.' })
});
