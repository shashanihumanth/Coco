import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { completeProject } from '#lib/server/repositories/projects';
import { organisationFailure, parseEntityId } from '#lib/server/organisation-api';
import { apiError } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Complete a Project and its open Tasks in one transaction.
 */
export const POST: RequestHandler = async ({ params }) => {
	const id = parseEntityId(params.id);
	if (id === null) return apiError(404, 'That Project could not be found.');

	try {
		const { db } = getDatabase();
		const project = completeProject(db, id);
		return json({ ok: true, project });
	} catch (error) {
		return organisationFailure(error, 'Coco could not complete that Project.');
	}
};
