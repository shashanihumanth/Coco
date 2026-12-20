import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { completeTask } from '#lib/server/repositories/tasks';
import { apiError, parseTaskId, taskFailure } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Complete an open Task; it leaves active views and appears in Completed.
 */
export const POST: RequestHandler = async ({ params }) => {
	const id = parseTaskId(params.id);
	if (id === null) return apiError(404, 'That Task could not be found.');

	try {
		const { db } = getDatabase();
		const task = completeTask(db, id);
		return json({ ok: true, task });
	} catch (error) {
		return taskFailure(error);
	}
};
