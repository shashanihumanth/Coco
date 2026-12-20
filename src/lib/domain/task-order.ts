export const TASK_ORDER_ERROR_MESSAGE =
	'Task order must include every open Task in this list exactly once.';

export type TaskOrderValidation = { ok: true } | { ok: false; message: string };

/** Check that an ordered id list is an exact permutation of the existing ids. */
export function validateTaskOrderIds(
	orderedIds: readonly number[],
	existingIds: readonly number[]
): TaskOrderValidation {
	const uniqueIds = new Set(orderedIds);
	const existing = new Set(existingIds);
	const matches =
		uniqueIds.size === orderedIds.length &&
		orderedIds.length === existingIds.length &&
		orderedIds.every((id) => existing.has(id));
	return matches ? { ok: true } : { ok: false, message: TASK_ORDER_ERROR_MESSAGE };
}

/**
 * Move a Task id to a target index, clamping the target to the list bounds.
 * Unknown ids leave the order unchanged.
 */
export function moveTaskTo(orderedIds: number[], taskId: number, targetIndex: number): number[] {
	const from = orderedIds.indexOf(taskId);
	if (from === -1) return orderedIds;
	const clamped = Math.max(0, Math.min(orderedIds.length - 1, targetIndex));
	if (clamped === from) return orderedIds;
	const next = orderedIds.filter((id) => id !== taskId);
	next.splice(clamped, 0, taskId);
	return next;
}

/** Move a Task id by a relative offset, for keyboard reordering. */
export function moveTaskBy(orderedIds: number[], taskId: number, delta: number): number[] {
	const from = orderedIds.indexOf(taskId);
	if (from === -1) return orderedIds;
	return moveTaskTo(orderedIds, taskId, from + delta);
}

/** Move a dragged Task id directly before or after another Task id. */
export function insertTaskRelative(
	orderedIds: number[],
	taskId: number,
	targetId: number,
	placement: 'before' | 'after'
): number[] {
	if (taskId === targetId) return orderedIds;
	if (!orderedIds.includes(taskId)) return orderedIds;
	const next = orderedIds.filter((id) => id !== taskId);
	const targetIndex = next.indexOf(targetId);
	if (targetIndex === -1) return orderedIds;
	next.splice(placement === 'before' ? targetIndex : targetIndex + 1, 0, taskId);
	return next;
}
