import { describe, expect, it } from 'vitest';
import {
	DUE_TIME_REQUIRES_DATE_MESSAGE,
	INVALID_DUE_DATE_MESSAGE,
	INVALID_DUE_TIME_MESSAGE,
	INVALID_PRIORITY_MESSAGE,
	resolveCreateSchedule,
	resolveScheduleUpdate,
	validateSchedulingFields
} from '#lib/domain/task-scheduling';

describe('Task scheduling rules', () => {
	it('validates supplied due date, time, and Priority fields', () => {
		expect(
			validateSchedulingFields({ dueDate: '2026-03-10', dueTime: '15:30', priority: 'high' })
		).toEqual({
			ok: true,
			changes: { dueDate: '2026-03-10', dueTime: '15:30', priority: 'high' }
		});
		expect(validateSchedulingFields({ dueDate: '2026-02-30' })).toEqual({
			ok: false,
			field: 'dueDate',
			message: INVALID_DUE_DATE_MESSAGE
		});
		expect(validateSchedulingFields({ dueTime: '25:00' })).toEqual({
			ok: false,
			field: 'dueTime',
			message: INVALID_DUE_TIME_MESSAGE
		});
		expect(validateSchedulingFields({ priority: 'urgent' as never })).toEqual({
			ok: false,
			field: 'priority',
			message: INVALID_PRIORITY_MESSAGE
		});
	});

	it('resolves new Task defaults and rejects a time without a date', () => {
		expect(resolveCreateSchedule({})).toEqual({
			ok: true,
			schedule: { dueDate: null, dueTime: null, priority: 'none' }
		});
		expect(resolveCreateSchedule({ dueDate: '2026-03-10', priority: 'low' })).toEqual({
			ok: true,
			schedule: { dueDate: '2026-03-10', dueTime: null, priority: 'low' }
		});
		expect(resolveCreateSchedule({ dueTime: '09:00' })).toEqual({
			ok: false,
			field: 'dueTime',
			message: DUE_TIME_REQUIRES_DATE_MESSAGE
		});
	});

	it('clears the due time when the due date is cleared and preserves it otherwise', () => {
		expect(
			resolveScheduleUpdate({ dueDate: null }, { dueDate: '2026-03-10', dueTime: '09:00' })
		).toEqual({ ok: true, changes: { dueDate: null, dueTime: null } });
		expect(
			resolveScheduleUpdate({ dueDate: '2026-03-12' }, { dueDate: '2026-03-10', dueTime: '09:00' })
		).toEqual({ ok: true, changes: { dueDate: '2026-03-12' } });
		expect(
			resolveScheduleUpdate({ dueTime: '15:00' }, { dueDate: '2026-03-10', dueTime: '09:00' })
		).toEqual({ ok: true, changes: { dueTime: '15:00' } });
		expect(
			resolveScheduleUpdate(
				{ dueDate: null, dueTime: '15:00' },
				{ dueDate: '2026-03-10', dueTime: '09:00' }
			)
		).toEqual({
			ok: false,
			field: 'dueTime',
			message: DUE_TIME_REQUIRES_DATE_MESSAGE
		});
	});
});
