/**
 * Task title rules shared by quick-add capture and the server.
 *
 * A Task title is required and stored trimmed of surrounding whitespace, so
 * that a captured title is never empty and never carries stray spaces.
 */

export const EMPTY_TASK_TITLE_MESSAGE = 'Give the Task a title before saving.';

export type TaskTitleValidation = { ok: true; title: string } | { ok: false; message: string };

/** Trim surrounding whitespace from a captured title. */
export function normalizeTaskTitle(raw: string): string {
	return raw.trim();
}

/**
 * Check that a captured title can become a Task title.
 *
 * Returns the trimmed title when it is usable, or a message the owner can act
 * on when it is empty or whitespace only.
 */
export function validateTaskTitle(raw: string): TaskTitleValidation {
	const title = normalizeTaskTitle(raw);
	if (title.length === 0) {
		return { ok: false, message: EMPTY_TASK_TITLE_MESSAGE };
	}
	return { ok: true, title };
}
