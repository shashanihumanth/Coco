import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { createProject } from '#lib/server/repositories/projects';
import { createProjectSchema } from '#lib/server/schemas/organisation';
import { organisationFailure, schemaFailure } from '#lib/server/organisation-api';
import { apiError } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Create a Project inside an Area. Names are trimmed and unique per Area.
 */
export const POST: RequestHandler = async ({ request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with a Project name and Area.');
	}

	const parsed = createProjectSchema.safeParse(body);
	if (!parsed.success) {
		return schemaFailure(parsed.error.issues, 'The Project could not be saved.');
	}

	try {
		const { db } = getDatabase();
		const project = createProject(db, {
			areaId: parsed.data.areaId,
			name: parsed.data.name
		});
		return json({ ok: true, project }, { status: 201 });
	} catch (error) {
		return organisationFailure(error, 'Coco could not create that Project.');
	}
};
