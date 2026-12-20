import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { deleteArea, renameArea } from '#lib/server/repositories/areas';
import { areaNameSchema } from '#lib/server/schemas/organisation';
import { organisationFailure, parseEntityId, schemaFailure } from '#lib/server/organisation-api';
import { apiError } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Rename an Area.
 */
export const PATCH: RequestHandler = async ({ request, params }) => {
	const id = parseEntityId(params.id);
	if (id === null) return apiError(404, 'That Area could not be found.');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with an Area name.');
	}

	const parsed = areaNameSchema.safeParse(body);
	if (!parsed.success) {
		return schemaFailure(parsed.error.issues, 'The Area could not be saved.');
	}

	try {
		const { db } = getDatabase();
		const area = renameArea(db, id, { name: parsed.data.name });
		return json({ ok: true, area });
	} catch (error) {
		return organisationFailure(error, 'Coco could not rename that Area.');
	}
};

/**
 * Permanently delete an Area, cascading to its Projects and Tasks.
 */
export const DELETE: RequestHandler = async ({ params }) => {
	const id = parseEntityId(params.id);
	if (id === null) return apiError(404, 'That Area could not be found.');

	try {
		const { db } = getDatabase();
		deleteArea(db, id);
		return json({ ok: true });
	} catch (error) {
		return organisationFailure(error, 'Coco could not delete that Area.');
	}
};
