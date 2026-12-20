import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { deleteProject, updateProject } from '#lib/server/repositories/projects';
import { updateProjectSchema } from '#lib/server/schemas/organisation';
import { organisationFailure, parseEntityId, schemaFailure } from '#lib/server/organisation-api';
import { apiError } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Rename a Project, edit its Markdown Note, or move it between Areas.
 */
export const PATCH: RequestHandler = async ({ request, params }) => {
	const id = parseEntityId(params.id);
	if (id === null) return apiError(404, 'That Project could not be found.');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with Project changes.');
	}

	const parsed = updateProjectSchema.safeParse(body);
	if (!parsed.success) {
		return schemaFailure(parsed.error.issues, 'The Project could not be saved.');
	}

	try {
		const { db } = getDatabase();
		const project = updateProject(db, id, parsed.data);
		return json({ ok: true, project });
	} catch (error) {
		return organisationFailure(error, 'Coco could not update that Project.');
	}
};

/**
 * Permanently delete a Project, cascading to its Tasks.
 */
export const DELETE: RequestHandler = async ({ params }) => {
	const id = parseEntityId(params.id);
	if (id === null) return apiError(404, 'That Project could not be found.');

	try {
		const { db } = getDatabase();
		deleteProject(db, id);
		return json({ ok: true });
	} catch (error) {
		return organisationFailure(error, 'Coco could not delete that Project.');
	}
};
