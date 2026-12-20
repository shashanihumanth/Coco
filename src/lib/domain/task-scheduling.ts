import { isValidDueDate, isValidDueTime } from './due-date';
import { isPriority, type Priority } from './priority';

/**
 * Scheduling rules for Task capture and edits: valid due date/time/Priority
 * and keeping a due time out of a Task without a due date.
 */

export const INVALID_DUE_DATE_MESSAGE = 'Choose a valid due date.';
export const INVALID_DUE_TIME_MESSAGE = 'Choose a valid time.';
export const INVALID_PRIORITY_MESSAGE = 'Choose None, Low, Medium, or High.';
export const DUE_TIME_REQUIRES_DATE_MESSAGE = 'Set a due date before adding a time.';

export interface ScheduleInput {
	dueDate?: string | null;
	dueTime?: string | null;
	priority?: Priority;
}

export interface ScheduleChanges {
	dueDate?: string | null;
	dueTime?: string | null;
	priority?: Priority;
}

export type ScheduleErrorField = 'dueDate' | 'dueTime' | 'priority';

export type ScheduleValidationResult =
	| { ok: true; changes: ScheduleChanges }
	| { ok: false; field: ScheduleErrorField; message: string };

/** Validate whichever scheduling fields were supplied and return their changes. */
export function validateSchedulingFields(input: ScheduleInput): ScheduleValidationResult {
	const changes: ScheduleChanges = {};

	if (input.dueDate !== undefined) {
		if (input.dueDate !== null && !isValidDueDate(input.dueDate)) {
			return { ok: false, field: 'dueDate', message: INVALID_DUE_DATE_MESSAGE };
		}
		changes.dueDate = input.dueDate;
	}
	if (input.dueTime !== undefined) {
		if (input.dueTime !== null && !isValidDueTime(input.dueTime)) {
			return { ok: false, field: 'dueTime', message: INVALID_DUE_TIME_MESSAGE };
		}
		changes.dueTime = input.dueTime;
	}
	if (input.priority !== undefined) {
		if (!isPriority(input.priority)) {
			return { ok: false, field: 'priority', message: INVALID_PRIORITY_MESSAGE };
		}
		changes.priority = input.priority;
	}
	return { ok: true, changes };
}

export interface ResolvedCreateSchedule {
	dueDate: string | null;
	dueTime: string | null;
	priority: Priority;
}

export type CreateScheduleResult =
	| { ok: true; schedule: ResolvedCreateSchedule }
	| { ok: false; field: ScheduleErrorField; message: string };

/** Resolve a new Task's scheduling fields, defaulting to no date/time and None. */
export function resolveCreateSchedule(input: ScheduleInput): CreateScheduleResult {
	const validation = validateSchedulingFields({
		dueDate: input.dueDate ?? null,
		dueTime: input.dueTime ?? null,
		priority: input.priority ?? 'none'
	});
	if (!validation.ok) return validation;

	const dueDate = validation.changes.dueDate ?? null;
	const dueTime = validation.changes.dueTime ?? null;
	if (dueDate === null && dueTime !== null) {
		return { ok: false, field: 'dueTime', message: DUE_TIME_REQUIRES_DATE_MESSAGE };
	}
	return {
		ok: true,
		schedule: {
			dueDate,
			dueTime: dueDate === null ? null : dueTime,
			priority: validation.changes.priority ?? 'none'
		}
	};
}

export interface ExistingSchedule {
	dueDate: string | null;
	dueTime: string | null;
}

/**
 * Resolve scheduling edits against the Task's current values.
 *
 * Clearing the due date clears the due time. Supplying a due time without a
 * due date (including clearing the date while adding a time) is rejected.
 * When the due date changes without a new time, the existing time is kept.
 */
export function resolveScheduleUpdate(
	input: ScheduleInput,
	existing: ExistingSchedule
): ScheduleValidationResult {
	const validation = validateSchedulingFields(input);
	if (!validation.ok) return validation;

	const changes = validation.changes;
	if (input.dueDate === undefined && input.dueTime === undefined) {
		return { ok: true, changes };
	}

	const effectiveDueDate = input.dueDate !== undefined ? input.dueDate : existing.dueDate;
	if (effectiveDueDate === null) {
		if (input.dueTime !== undefined && input.dueTime !== null) {
			return { ok: false, field: 'dueTime', message: DUE_TIME_REQUIRES_DATE_MESSAGE };
		}
		changes.dueTime = null;
	}
	return { ok: true, changes };
}
