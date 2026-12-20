import { describe, expect, it } from 'vitest';
import {
	formatDueDateLabel,
	groupUpcomingTasks,
	isInTodayView,
	isInUpcomingView,
	isOverdue,
	isValidDueDate,
	isValidDueTime,
	localDateString,
	sortAllTasks,
	sortTodayTasks,
	sortUpcomingTasks,
	type ViewTask
} from '#lib/domain/due-date';

function at(
	year: number,
	month: number,
	day: number,
	hour = 12,
	minute = 0,
	second = 0,
	millisecond = 0
): Date {
	return new Date(year, month - 1, day, hour, minute, second, millisecond);
}

function task(overrides: Partial<ViewTask> & { id: number }): ViewTask {
	return {
		dueDate: null,
		dueTime: null,
		priority: 'none',
		completedAt: null,
		...overrides
	};
}

describe('Due date validation and local day helpers', () => {
	it('formats a local calendar day without timezone conversion', () => {
		expect(localDateString(at(2026, 3, 9, 23, 30))).toBe('2026-03-09');
		expect(localDateString(at(2026, 12, 31, 0, 0))).toBe('2026-12-31');
	});

	it('accepts real calendar days and rejects impossible dates', () => {
		expect(isValidDueDate('2026-03-10')).toBe(true);
		expect(isValidDueDate('2024-02-29')).toBe(true);
		expect(isValidDueDate('2026-02-29')).toBe(false);
		expect(isValidDueDate('2026-13-01')).toBe(false);
		expect(isValidDueDate('2026-3-1')).toBe(false);
		expect(isValidDueDate('tomorrow')).toBe(false);
	});

	it('accepts 24-hour times from 00:00 to 23:59', () => {
		expect(isValidDueTime('00:00')).toBe(true);
		expect(isValidDueTime('15:30')).toBe(true);
		expect(isValidDueTime('23:59')).toBe(true);
		expect(isValidDueTime('24:00')).toBe(false);
		expect(isValidDueTime('9:30')).toBe(false);
		expect(isValidDueTime('15:60')).toBe(false);
	});
});

describe('Overdue boundary', () => {
	it('makes an untimed Task Overdue at the end of its local due day', () => {
		const now = at(2026, 3, 10, 23, 59, 59, 999);
		expect(isOverdue('2026-03-10', null, now)).toBe(false);

		const nextDay = at(2026, 3, 11, 0, 0, 0, 0);
		expect(isOverdue('2026-03-10', null, nextDay)).toBe(true);
	});

	it('never marks an untimed Task Overdue on its due day or earlier', () => {
		expect(isOverdue('2026-03-10', null, at(2026, 3, 10, 0, 0, 0, 0))).toBe(false);
		expect(isOverdue('2026-03-10', null, at(2026, 3, 9, 23, 59))).toBe(false);
	});

	it('makes a timed Task Overdue only once its local due time has passed', () => {
		expect(isOverdue('2026-03-10', '15:00', at(2026, 3, 10, 14, 59, 59, 999))).toBe(false);
		expect(isOverdue('2026-03-10', '15:00', at(2026, 3, 10, 15, 0, 0, 0))).toBe(false);
		expect(isOverdue('2026-03-10', '15:00', at(2026, 3, 10, 15, 0, 0, 1))).toBe(true);
		expect(isOverdue('2026-03-10', '00:00', at(2026, 3, 10, 0, 0, 0, 0))).toBe(false);
		expect(isOverdue('2026-03-10', '00:00', at(2026, 3, 10, 0, 0, 0, 1))).toBe(true);
	});

	it('treats an undated Task as never Overdue', () => {
		expect(isOverdue(null, null, at(2026, 3, 10, 12, 0))).toBe(false);
	});
});

describe('Today and Upcoming views', () => {
	const now = at(2026, 3, 10, 10, 0);

	it('keeps only open Tasks due today or Overdue in Today, sorted by due date then Priority', () => {
		const tasks: ViewTask[] = [
			task({ id: 1, dueDate: '2026-03-09', dueTime: null, priority: 'high' }),
			task({ id: 2, dueDate: '2026-03-10', dueTime: '09:00', priority: 'medium' }),
			task({ id: 3, dueDate: '2026-03-10', dueTime: '18:00', priority: 'high' }),
			task({ id: 4, dueDate: '2026-03-10', dueTime: null, priority: 'low' }),
			task({ id: 5, dueDate: '2026-03-10', dueTime: null, priority: 'high' }),
			task({ id: 6, dueDate: '2026-03-11', dueTime: null, priority: 'high' }),
			task({ id: 7, dueDate: null, dueTime: null, priority: 'high' }),
			task({
				id: 8,
				dueDate: '2026-03-10',
				dueTime: null,
				priority: 'high',
				completedAt: '2026-03-10T09:00:00.000Z'
			})
		];

		expect(tasks.filter((item) => isInTodayView(item, now)).map((item) => item.id)).toEqual([
			1, 2, 3, 4, 5
		]);
		expect(sortTodayTasks(tasks, now).map((item) => item.id)).toEqual([1, 3, 5, 2, 4]);
	});

	it('keeps only open future-dated Tasks in Upcoming and groups them by local day', () => {
		const tasks: ViewTask[] = [
			task({ id: 1, dueDate: '2026-03-12', dueTime: null, priority: 'low' }),
			task({ id: 2, dueDate: '2026-03-11', dueTime: null, priority: 'medium' }),
			task({ id: 3, dueDate: '2026-03-12', dueTime: '09:00', priority: 'high' }),
			task({ id: 4, dueDate: '2026-03-11', dueTime: null, priority: 'high' }),
			task({ id: 5, dueDate: '2026-03-10', dueTime: null, priority: 'high' }),
			task({ id: 6, dueDate: '2026-03-09', dueTime: null, priority: 'high' }),
			task({ id: 7, dueDate: null, dueTime: null, priority: 'high' }),
			task({
				id: 8,
				dueDate: '2026-03-12',
				dueTime: null,
				priority: 'high',
				completedAt: '2026-03-10T09:00:00.000Z'
			})
		];

		expect(tasks.filter((item) => isInUpcomingView(item, now)).map((item) => item.id)).toEqual([
			1, 2, 3, 4
		]);
		expect(sortUpcomingTasks(tasks, now).map((item) => item.id)).toEqual([4, 2, 3, 1]);

		const groups = groupUpcomingTasks(tasks, now);
		expect(groups.map((group) => group.date)).toEqual(['2026-03-11', '2026-03-12']);
		expect(groups[0].tasks.map((item) => item.id)).toEqual([4, 2]);
		expect(groups[1].tasks.map((item) => item.id)).toEqual([3, 1]);
	});

	it('lists every open Task in All Tasks, with undated Tasks after dated ones', () => {
		const tasks: ViewTask[] = [
			task({ id: 1, dueDate: null, dueTime: null, priority: 'high' }),
			task({ id: 2, dueDate: '2026-03-12', dueTime: null, priority: 'low' }),
			task({ id: 3, dueDate: '2026-03-11', dueTime: null, priority: 'medium' }),
			task({ id: 4, dueDate: null, dueTime: null, priority: 'low' }),
			task({
				id: 5,
				dueDate: '2026-03-11',
				dueTime: null,
				priority: 'high',
				completedAt: '2026-03-10T09:00:00.000Z'
			})
		];

		expect(sortAllTasks(tasks).map((item) => item.id)).toEqual([3, 2, 1, 4]);
	});
});

describe('Locale-friendly due date labels', () => {
	const now = at(2026, 3, 9, 10, 0);

	it('uses Today, Tomorrow, and weekday names within the coming week', () => {
		expect(formatDueDateLabel('2026-03-09', null, now, 'en-US')).toBe('Today');
		expect(formatDueDateLabel('2026-03-10', null, now, 'en-US')).toBe('Tomorrow');
		expect(formatDueDateLabel('2026-03-11', null, now, 'en-US')).toBe('Wednesday');
		expect(formatDueDateLabel('2026-03-15', null, now, 'en-US')).toBe('Sunday');
	});

	it('falls back to a locale date for later dates, past dates, and other years', () => {
		expect(formatDueDateLabel('2026-03-16', null, now, 'en-US')).toBe('Mar 16');
		expect(formatDueDateLabel('2026-03-05', null, now, 'en-US')).toBe('Mar 5');
		expect(formatDueDateLabel('2027-01-04', null, now, 'en-US')).toBe('Jan 4, 2027');
	});

	it('appends the optional time in the owner locale', () => {
		expect(formatDueDateLabel('2026-03-09', '15:30', now, 'en-GB')).toBe('Today, 15:30');
		expect(formatDueDateLabel('2026-03-10', '09:05', now, 'en-GB')).toBe('Tomorrow, 09:05');
		const enUs = formatDueDateLabel('2026-03-09', '15:30', now, 'en-US').replace(/\u202f/g, ' ');
		expect(enUs).toBe('Today, 3:30 PM');
	});

	it('returns an empty label when there is no due date', () => {
		expect(formatDueDateLabel(null, null, now)).toBe('');
	});
});
