import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { addChecklistItem, reorderChecklistItems } from '#lib/server/repositories/tasks';
import { createChecklistItemSchema, reorderChecklistSchema } from '#lib/server/schemas/checklist';
import { apiError, parseTaskId, taskFailure, validationFields } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

/**
 * Append an open item to an open Task's checklist.
 */
export const POST: RequestHandler = async ({ request, params }) => {
	const id = parseTaskId(params.id);
	if (id === null) return apiError(404, 'That Task could not be found.');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with a checklist item.');
	}

	const parsed = createChecklistItemSchema.safeParse(body);
	if (!parsed.success) {
		const fields = validationFields(parsed.error.issues);
		const message =
			fields.text ?? parsed.error.issues[0]?.message ?? 'The checklist item could not be saved.';
		return apiError(400, message, fields);
	}

	try {
		const { db } = getDatabase();
		const item = addChecklistItem(db, id, { text: parsed.data.text });
		return json({ ok: true, item }, { status: 201 });
	} catch (error) {
		return taskFailure(error);
	}
};

/**
 * Reorder a Task's checklist to match the supplied ordered item ids.
 */
export const PATCH: RequestHandler = async ({ request, params }) => {
	const id = parseTaskId(params.id);
	if (id === null) return apiError(404, 'That Task could not be found.');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'Send a JSON body with the new checklist order.');
	}

	const parsed = reorderChecklistSchema.safeParse(body);
	if (!parsed.success) {
		const fields = validationFields(parsed.error.issues);
		const message =
			fields.itemIds ?? parsed.error.issues[0]?.message ?? 'The checklist could not be reordered.';
		return apiError(400, message, fields);
	}

	try {
		const { db } = getDatabase();
		const checklist = reorderChecklistItems(db, id, parsed.data.itemIds);
		return json({ ok: true, checklist });
	} catch (error) {
		return taskFailure(error);
	}
};
