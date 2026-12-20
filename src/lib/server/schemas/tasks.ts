import { z } from 'zod';
import { EMPTY_TASK_TITLE_MESSAGE, normalizeTaskTitle } from '#lib/domain/task-title';

/**
 * Request shape for capturing a Task.
 *
 * The title is trimmed and must not be empty once trimmed, so the server and
 * the client agree on which titles are saveable.
 */
export const createTaskSchema = z.object({
	title: z
		.string({ error: 'A Task title is required.' })
		.transform((value) => normalizeTaskTitle(value))
		.refine((title) => title.length > 0, { message: EMPTY_TASK_TITLE_MESSAGE }),
	projectId: z
		.number({ error: 'Choose a Project for this Task.' })
		.int()
		.positive()
		.nullable()
		.optional()
});

/**
 * Request shape for editing an open Task's title or Note.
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
			.optional()
	})
	.refine(
		(value) =>
			value.title !== undefined || value.notes !== undefined || value.projectId !== undefined,
		{
			message: 'Send a title, Note, or Project to update.'
		}
	);
