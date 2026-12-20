import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { createArea } from '#lib/server/repositories/areas';
import { areaNameSchema } from '#lib/server/schemas/organisation';
import { organisationFailure, schemaFailure } from '#lib/server/organisation-api';
import { apiError } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Create an Area. Names are trimmed and unique case-insensitively.
 */
export const POST: RequestHandler = async ({ request }) => {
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
		const area = createArea(db, { name: parsed.data.name });
		return json({ ok: true, area }, { status: 201 });
	} catch (error) {
		return organisationFailure(error, 'Coco could not create that Area.');
	}
};
