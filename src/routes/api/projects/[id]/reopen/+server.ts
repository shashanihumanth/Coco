import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { reopenProject } from '#lib/server/repositories/projects';
import { organisationFailure, parseEntityId } from '#lib/server/organisation-api';
import { apiError } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Reopen a completed Project. Its Tasks stay Completed.
 */
export const POST: RequestHandler = async ({ params }) => {
	const id = parseEntityId(params.id);
	if (id === null) return apiError(404, 'That Project could not be found.');

	try {
		const { db } = getDatabase();
		const project = reopenProject(db, id);
		return json({ ok: true, project });
	} catch (error) {
		return organisationFailure(error, 'Coco could not reopen that Project.');
	}
};
