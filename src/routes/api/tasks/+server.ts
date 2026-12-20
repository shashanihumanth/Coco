import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { createTask } from '#lib/server/repositories/tasks';
import { createTaskSchema } from '#lib/server/schemas/tasks';
import { taskFailure, validationFields } from '#lib/server/task-api';
import type { RequestHandler } from './$types';

interface ApiError {
	ok: false;
	error: {
		message: string;
		fields: Record<string, string>;
	};
}

/**
 * Capture a Task into the Inbox.
 *
 * Returns the captured Task on success, or a structured field-level error the
 * client can show inline.
 */
export const POST: RequestHandler = async ({ request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json(
			{
				ok: false,
				error: {
					message: 'Send a JSON body with a Task title.',
					fields: {}
				}
			} satisfies ApiError,
			{ status: 400 }
		);
	}

	const parsed = createTaskSchema.safeParse(body);
	if (!parsed.success) {
		const fields = validationFields(parsed.error.issues);

		return json(
			{
				ok: false,
				error: {
					message:
						fields.title ?? parsed.error.issues[0]?.message ?? 'The Task could not be saved.',
					fields
				}
			} satisfies ApiError,
			{ status: 400 }
		);
	}

	try {
		const { db } = getDatabase();
		const task = createTask(db, {
			title: parsed.data.title,
			projectId: parsed.data.projectId ?? null,
			dueDate: parsed.data.dueDate,
			dueTime: parsed.data.dueTime,
			priority: parsed.data.priority,
			tagNames: parsed.data.tagNames
		});
		return json({ ok: true, task }, { status: 201 });
	} catch (error) {
		return taskFailure(error);
	}
};
