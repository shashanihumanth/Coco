import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { removeTagFromTask } from '#lib/server/repositories/tags';
import { apiError, parseTaskId, taskFailure } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Remove a Tag from an open Task and delete the Tag when no Task uses it.
 */
export const DELETE: RequestHandler = async ({ params }) => {
	const id = parseTaskId(params.id);
	const tagId = parseTaskId(params.tagId);
	if (id === null) return apiError(404, 'That Task could not be found.');
	if (tagId === null) return apiError(404, 'That Tag is not on this Task.');

	try {
		const { db } = getDatabase();
		removeTagFromTask(db, id, tagId);
		return json({ ok: true });
	} catch (error) {
		return taskFailure(error);
	}
};
