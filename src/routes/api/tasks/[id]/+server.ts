import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { deleteTask, updateTask } from '#lib/server/repositories/tasks';
import { updateTaskSchema } from '#lib/server/schemas/tasks';
import { apiError, parseTaskId, taskFailure, validationFields } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Edit an open Task's title or Markdown Note.
 */
export const PATCH: RequestHandler = async ({ request, params }) => {
	const id = parseTaskId(params.id);
	if (id === null) return apiError(404, 'That Task could not be found.');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with Task changes.');
	}

	const parsed = updateTaskSchema.safeParse(body);
	if (!parsed.success) {
		const fields = validationFields(parsed.error.issues);
		const message =
			fields.title ?? parsed.error.issues[0]?.message ?? 'The Task could not be saved.';
		return apiError(400, message, fields);
	}

	try {
		const { db } = getDatabase();
		const task = updateTask(db, id, parsed.data);
		return json({ ok: true, task });
	} catch (error) {
		return taskFailure(error);
	}
};

/**
 * Permanently delete a Task.
 */
export const DELETE: RequestHandler = async ({ params }) => {
	const id = parseTaskId(params.id);
	if (id === null) return apiError(404, 'That Task could not be found.');

	try {
		const { db } = getDatabase();
		deleteTask(db, id);
		return json({ ok: true });
	} catch (error) {
		return taskFailure(error);
	}
};
