import { json } from '@sveltejs/kit';
import {
	ChecklistItemNotFoundError,
	ChecklistValidationError,
	TagNotFoundError,
	TagValidationError,
	TaskNotFoundError,
	TaskReadOnlyError,
	TaskStateError,
	TaskValidationError
} from './repositories/tasks';

export interface ApiError {
	ok: false;
	error: {
		message: string;
		fields: Record<string, string>;
	};
}

export function apiError(status: number, message: string, fields: Record<string, string> = {}) {
	return json(
		{
			ok: false,
			error: { message, fields }
		} satisfies ApiError,
		{ status }
	);
}

export function parseTaskId(raw: string | undefined): number | null {
	if (!raw || !/^\d+$/.test(raw)) return null;
	const id = Number(raw);
	if (!Number.isSafeInteger(id) || id <= 0) return null;
	return id;
}

export function validationFields(issues: Array<{ path: PropertyKey[]; message: string }>) {
	const fields: Record<string, string> = {};
	for (const issue of issues) {
		const field = issue.path.length > 0 ? String(issue.path[0]) : '';
		if (field) fields[field] ??= issue.message;
	}
	return fields;
}

export function taskFailure(error: unknown) {
	if (error instanceof TaskNotFoundError) return apiError(404, error.message);
	if (error instanceof ChecklistItemNotFoundError) return apiError(404, error.message);
	if (error instanceof TagNotFoundError) return apiError(404, error.message);
	if (error instanceof TaskReadOnlyError) return apiError(409, error.message);
	if (error instanceof TaskStateError) return apiError(409, error.message);
	if (error instanceof TaskValidationError) {
		return apiError(400, error.message, { [error.field]: error.message });
	}
	if (error instanceof ChecklistValidationError) {
		return apiError(400, error.message, { [error.field]: error.message });
	}
	if (error instanceof TagValidationError) {
		return apiError(400, error.message, { [error.field]: error.message });
	}
	return apiError(500, 'Coco could not update that Task.');
}
