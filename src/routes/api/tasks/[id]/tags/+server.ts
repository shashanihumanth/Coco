import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { addTagToTask } from '#lib/server/repositories/tags';
import { addTaskTagSchema } from '#lib/server/schemas/tags';
import { apiError, parseTaskId, taskFailure, validationFields } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Add a Tag to an open Task by name, creating the Tag on use.
 */
export const POST: RequestHandler = async ({ request, params }) => {
	const id = parseTaskId(params.id);
	if (id === null) return apiError(404, 'That Task could not be found.');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with a Tag name.');
	}

	const parsed = addTaskTagSchema.safeParse(body);
	if (!parsed.success) {
		const fields = validationFields(parsed.error.issues);
		const message = fields.name ?? parsed.error.issues[0]?.message ?? 'The Tag could not be added.';
		return apiError(400, message, fields);
	}

	try {
		const { db } = getDatabase();
		const tag = addTagToTask(db, id, parsed.data.name);
		return json({ ok: true, tag }, { status: 201 });
	} catch (error) {
		return taskFailure(error);
	}
};
