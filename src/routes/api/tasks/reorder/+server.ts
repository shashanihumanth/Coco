import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { reorderTasks } from '#lib/server/repositories/tasks';
import { reorderTasksSchema } from '#lib/server/schemas/tasks';
import { apiError, taskFailure, validationFields } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Replace the manual order of the open Tasks in the Inbox or a Project.
 */
export const PUT: RequestHandler = async ({ request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with the new Task order.');
	}

	const parsed = reorderTasksSchema.safeParse(body);
	if (!parsed.success) {
		const fields = validationFields(parsed.error.issues);
		const message =
			fields.taskIds ??
			fields.projectId ??
			parsed.error.issues[0]?.message ??
			'Choose a valid Task order.';
		return apiError(400, message, fields);
	}

	try {
		const { db } = getDatabase();
		const tasks = reorderTasks(db, parsed.data.projectId ?? null, parsed.data.taskIds);
		return json({ ok: true, tasks });
	} catch (error) {
		return taskFailure(error);
	}
};
