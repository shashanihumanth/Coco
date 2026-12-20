import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { deleteChecklistItem, updateChecklistItem } from '#lib/server/repositories/tasks';
import { updateChecklistItemSchema } from '#lib/server/schemas/checklist';
import { apiError, parseTaskId, taskFailure, validationFields } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Edit an open checklist item's text or tick state.
 */
export const PATCH: RequestHandler = async ({ request, params }) => {
	const id = parseTaskId(params.id);
	const itemId = parseTaskId(params.itemId);
	if (id === null) return apiError(404, 'That Task could not be found.');
	if (itemId === null) return apiError(404, 'That checklist item could not be found.');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with checklist item changes.');
	}

	const parsed = updateChecklistItemSchema.safeParse(body);
	if (!parsed.success) {
		const fields = validationFields(parsed.error.issues);
		const message =
			fields.text ??
			fields.done ??
			parsed.error.issues[0]?.message ??
			'The checklist item could not be saved.';
		return apiError(400, message, fields);
	}

	try {
		const { db } = getDatabase();
		const item = updateChecklistItem(db, id, itemId, parsed.data);
		return json({ ok: true, item });
	} catch (error) {
		return taskFailure(error);
	}
};

/**
 * Delete a checklist item from an open Task.
 */
export const DELETE: RequestHandler = async ({ params }) => {
	const id = parseTaskId(params.id);
	const itemId = parseTaskId(params.itemId);
	if (id === null) return apiError(404, 'That Task could not be found.');
	if (itemId === null) return apiError(404, 'That checklist item could not be found.');

	try {
		const { db } = getDatabase();
		deleteChecklistItem(db, id, itemId);
		return json({ ok: true });
	} catch (error) {
		return taskFailure(error);
	}
};
