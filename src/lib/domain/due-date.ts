import { comparePriority, type Priority } from './priority';

/**
 * Due date rules shared by the detail panel, views, and server.
 *
 * A due date is a local calendar day (`YYYY-MM-DD`) with an optional local
 * time (`HH:mm`), interpreted in the owner's local time zone with no timezone
 * conversion. Overdue is derived from those local wall-clock values and an
 * injectable clock.
 */

export interface DueDateFields {
	dueDate: string | null;
	dueTime: string | null;
}

export interface ViewTask extends DueDateFields {
	priority: Priority;
	completedAt?: string | null;
	id?: number;
	title?: string;
}

const DUE_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DUE_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 86_400_000;

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

/** Format a Date as its local calendar day (`YYYY-MM-DD`). */
export function localDateString(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isValidDueDate(value: string): boolean {
	const match = DUE_DATE_PATTERN.exec(value);
	if (!match) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(2000, month - 1, day));
	date.setUTCFullYear(year);
	return (
		date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
	);
}

export function isValidDueTime(value: string): boolean {
	return DUE_TIME_PATTERN.test(value);
}

/** Build a local Date for a due day and optional local time. */
export function dueDateTime(dueDate: string, dueTime: string | null): Date {
	const [year, month, day] = dueDate.split('-').map(Number);
	if (dueTime) {
		const [hour, minute] = dueTime.split(':').map(Number);
		return new Date(year, month - 1, day, hour, minute, 0, 0);
	}
	return new Date(year, month - 1, day, 0, 0, 0, 0);
}

function dayNumber(dueDate: string): number {
	const [year, month, day] = dueDate.split('-').map(Number);
	const date = new Date(Date.UTC(2000, month - 1, day));
	date.setUTCFullYear(year);
	return Math.round(date.getTime() / DAY_MS);
}

/**
 * True when an open Task's due moment has passed: at the end of its due day
 * when untimed, or strictly after its due time when timed.
 */
export function isOverdue(dueDate: string | null, dueTime: string | null, now: Date): boolean {
	if (!dueDate) return false;
	const today = localDateString(now);
	if (dueDate < today) return true;
	if (dueDate > today) return false;
	if (!dueTime) return false;
	return now.getTime() > dueDateTime(dueDate, dueTime).getTime();
}

/** A Task is open unless it has a completion timestamp. */
export function isOpenTask(task: Pick<ViewTask, 'completedAt'>): boolean {
	return task.completedAt === null || task.completedAt === undefined;
}

/** Today holds open Tasks due today or already Overdue. */
export function isInTodayView(task: ViewTask, now: Date): boolean {
	if (!isOpenTask(task) || task.dueDate === null) return false;
	return task.dueDate <= localDateString(now);
}

/** Upcoming holds open Tasks with a future due date. */
export function isInUpcomingView(task: ViewTask, now: Date): boolean {
	if (!isOpenTask(task) || task.dueDate === null) return false;
	return task.dueDate > localDateString(now);
}

/**
 * Sort comparator for Today, Upcoming, and All Tasks: due date, then Priority
 * (High first), then due time (untimed after timed on the same day), then id.
 */
export function compareTasksByDueDateThenPriority(a: ViewTask, b: ViewTask): number {
	if (a.dueDate !== b.dueDate) {
		if (a.dueDate === null) return 1;
		if (b.dueDate === null) return -1;
		return a.dueDate < b.dueDate ? -1 : 1;
	}
	const priority = comparePriority(a.priority, b.priority);
	if (priority !== 0) return priority;
	if (a.dueTime !== b.dueTime) {
		if (a.dueTime === null) return 1;
		if (b.dueTime === null) return -1;
		return a.dueTime < b.dueTime ? -1 : 1;
	}
	if (a.id !== undefined && b.id !== undefined && a.id !== b.id) return a.id - b.id;
	return 0;
}

export function sortTodayTasks<T extends ViewTask>(tasks: T[], now: Date): T[] {
	return tasks
		.filter((task) => isInTodayView(task, now))
		.toSorted(compareTasksByDueDateThenPriority);
}

export function sortUpcomingTasks<T extends ViewTask>(tasks: T[], now: Date): T[] {
	return tasks
		.filter((task) => isInUpcomingView(task, now))
		.toSorted(compareTasksByDueDateThenPriority);
}

export interface UpcomingGroup<T extends ViewTask = ViewTask> {
	date: string;
	tasks: T[];
}

export function groupUpcomingTasks<T extends ViewTask>(tasks: T[], now: Date): UpcomingGroup<T>[] {
	const sorted = sortUpcomingTasks(tasks, now);
	const groups: UpcomingGroup<T>[] = [];
	for (const task of sorted) {
		const date = task.dueDate as string;
		const last = groups[groups.length - 1];
		if (last && last.date === date) {
			last.tasks.push(task);
		} else {
			groups.push({ date, tasks: [task] });
		}
	}
	return groups;
}

/** All Tasks lists every open Task, dated first then undated, ordered by due date and Priority. */
export function sortAllTasks<T extends ViewTask>(tasks: T[]): T[] {
	return tasks.filter(isOpenTask).toSorted(compareTasksByDueDateThenPriority);
}

function makeFormatter(
	locale: string | undefined,
	options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
	try {
		return new Intl.DateTimeFormat(locale, options);
	} catch {
		return new Intl.DateTimeFormat(undefined, options);
	}
}

/**
 * Format a due date in the owner's locale with friendly relative labels:
 * Today, Tomorrow, or a weekday within the coming week, otherwise a locale
 * date. An optional time is formatted in the owner's locale and appended.
 */
export function formatDueDateLabel(
	dueDate: string | null,
	dueTime: string | null,
	now: Date,
	locale?: string
): string {
	if (!dueDate) return '';

	const dayOffset = dayNumber(dueDate) - dayNumber(localDateString(now));
	let dateLabel: string;
	if (dayOffset === 0) {
		dateLabel = 'Today';
	} else if (dayOffset === 1) {
		dateLabel = 'Tomorrow';
	} else if (dayOffset >= 2 && dayOffset <= 6) {
		dateLabel = makeFormatter(locale, { weekday: 'long' }).format(dueDateTime(dueDate, null));
	} else {
		const sameYear = dueDate.slice(0, 4) === localDateString(now).slice(0, 4);
		dateLabel = makeFormatter(locale, {
			month: 'short',
			day: 'numeric',
			...(sameYear ? {} : { year: 'numeric' })
		}).format(dueDateTime(dueDate, null));
	}

	if (!dueTime) return dateLabel;
	const timeLabel = makeFormatter(locale, { timeStyle: 'short' }).format(
		dueDateTime(dueDate, dueTime)
	);
	return `${dateLabel}, ${timeLabel}`;
}
