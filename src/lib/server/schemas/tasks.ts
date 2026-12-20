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
		.refine((title) => title.length > 0, { message: EMPTY_TASK_TITLE_MESSAGE })
});
