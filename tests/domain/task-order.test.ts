import { describe, expect, it } from 'vitest';
import {
	TASK_ORDER_ERROR_MESSAGE,
	insertTaskRelative,
	moveTaskBy,
	moveTaskTo,
	validateTaskOrderIds
} from '#lib/domain/task-order';

describe('manual Task ordering helpers', () => {
	it('moves a Task up and down one place, stopping at the ends', () => {
		const ids = [1, 2, 3];

		expect(moveTaskBy(ids, 2, -1)).toEqual([2, 1, 3]);
		expect(moveTaskBy(ids, 2, 1)).toEqual([1, 3, 2]);
		expect(moveTaskBy(ids, 1, -1)).toEqual([1, 2, 3]);
		expect(moveTaskBy(ids, 3, 1)).toEqual([1, 2, 3]);
		expect(moveTaskBy(ids, 99, 1)).toEqual([1, 2, 3]);
	});

	it('moves a Task to a target position, clamping out-of-range positions', () => {
		const ids = [1, 2, 3, 4];

		expect(moveTaskTo(ids, 4, 0)).toEqual([4, 1, 2, 3]);
		expect(moveTaskTo(ids, 1, 2)).toEqual([2, 3, 1, 4]);
		expect(moveTaskTo(ids, 2, 10)).toEqual([1, 3, 4, 2]);
		expect(moveTaskTo(ids, 2, 1)).toEqual([1, 2, 3, 4]);
		expect(moveTaskTo(ids, 99, 0)).toEqual([1, 2, 3, 4]);
	});

	it('inserts a dragged Task before or after a target Task', () => {
		const ids = [1, 2, 3, 4];

		expect(insertTaskRelative(ids, 4, 1, 'before')).toEqual([4, 1, 2, 3]);
		expect(insertTaskRelative(ids, 1, 4, 'before')).toEqual([2, 3, 1, 4]);
		expect(insertTaskRelative(ids, 1, 4, 'after')).toEqual([2, 3, 4, 1]);
		expect(insertTaskRelative(ids, 3, 2, 'after')).toEqual([1, 2, 3, 4]);
		expect(insertTaskRelative(ids, 2, 2, 'before')).toEqual([1, 2, 3, 4]);
		expect(insertTaskRelative(ids, 2, 99, 'after')).toEqual([1, 2, 3, 4]);
	});

	it('validates that a Task order is an exact permutation of the existing ids', () => {
		expect(validateTaskOrderIds([3, 1, 2], [1, 2, 3])).toEqual({ ok: true });
		expect(validateTaskOrderIds([1, 1], [1, 2])).toEqual({
			ok: false,
			message: TASK_ORDER_ERROR_MESSAGE
		});
		expect(validateTaskOrderIds([1], [1, 2])).toEqual({
			ok: false,
			message: TASK_ORDER_ERROR_MESSAGE
		});
		expect(validateTaskOrderIds([1, 2, 3], [1, 2])).toEqual({
			ok: false,
			message: TASK_ORDER_ERROR_MESSAGE
		});
		expect(validateTaskOrderIds([1, 3], [1, 2])).toEqual({
			ok: false,
			message: TASK_ORDER_ERROR_MESSAGE
		});
	});
});
