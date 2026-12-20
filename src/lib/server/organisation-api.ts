import { apiError, validationFields } from './task-api';
import {
	AreaNameConflictError,
	AreaNotFoundError,
	AreaValidationError
} from './repositories/areas';
import {
	ProjectNameConflictError,
	ProjectNotFoundError,
	ProjectStateError,
	ProjectValidationError
} from './repositories/projects';

export function parseEntityId(raw: string | undefined): number | null {
	if (!raw || !/^\d+$/.test(raw)) return null;
	const id = Number(raw);
	if (!Number.isSafeInteger(id) || id <= 0) return null;
	return id;
}

export function schemaFailure(
	issues: Array<{ path: PropertyKey[]; message: string }>,
	fallback: string
) {
	const fields = validationFields(issues);
	const message =
		fields.name ?? fields.areaId ?? fields.projectId ?? issues[0]?.message ?? fallback;
	return apiError(400, message, fields);
}

export function organisationFailure(error: unknown, fallback = 'Coco could not save that change.') {
	if (error instanceof AreaNotFoundError) return apiError(404, error.message);
	if (error instanceof AreaValidationError) {
		return apiError(400, error.message, { name: error.message });
	}
	if (error instanceof AreaNameConflictError) {
		return apiError(409, error.message, { name: error.message });
	}
	if (error instanceof ProjectNotFoundError) return apiError(404, error.message);
	if (error instanceof ProjectValidationError) {
		return apiError(400, error.message, { [error.field]: error.message });
	}
	if (error instanceof ProjectNameConflictError) {
		return apiError(409, error.message, { name: error.message });
	}
	if (error instanceof ProjectStateError) return apiError(409, error.message);
	return apiError(500, fallback);
}
