import { parse, type ParsedComponents } from 'chrono-node';
import { isValidDueDate, localDateString } from './due-date';

/**
 * Natural-language due-date parsing for quick-add capture.
 *
 * chrono-node recognizes English due dates and times in the typed text. The
 * matched phrase is removed from the Task title, and a bare time always means
 * today even when that time has already passed. Unrecognized or invalid date
 * text is left untouched in the title.
 */

const UNSUPPORTED_RELATIVE_UNITS = /\b(?:weeks?|months?|years?|hours?|minutes?|seconds?)\b/i;

export interface QuickAddParse {
	title: string;
	dueDate: string | null;
	dueTime: string | null;
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

function isTimeOnly(start: ParsedComponents): boolean {
	return (
		start.isCertain('hour') &&
		!start.isCertain('day') &&
		!start.isCertain('month') &&
		!start.isCertain('year') &&
		!start.isCertain('weekday')
	);
}

export function parseQuickAddInput(raw: string, now: Date): QuickAddParse {
	const trimmed = raw.trim();
	const fallback: QuickAddParse = { title: trimmed, dueDate: null, dueTime: null };
	if (trimmed.length === 0) return fallback;

	try {
		const results = parse(raw, now, { forwardDate: true });
		if (results.length === 0) return fallback;

		const result = results[0];
		if (UNSUPPORTED_RELATIVE_UNITS.test(result.text)) return fallback;
		const start = result.start;
		let date = start.date();
		if (Number.isNaN(date.getTime())) return fallback;

		if (isTimeOnly(start)) {
			date = new Date(
				now.getFullYear(),
				now.getMonth(),
				now.getDate(),
				start.get('hour') ?? date.getHours(),
				start.get('minute') ?? 0,
				0,
				0
			);
		}

		const dueDate = localDateString(date);
		if (!isValidDueDate(dueDate)) return fallback;

		const dueTime = start.isCertain('hour')
			? `${pad(date.getHours())}:${pad(date.getMinutes())}`
			: null;

		const index = result.index ?? raw.indexOf(result.text);
		const before = index >= 0 ? raw.slice(0, index) : raw;
		const after = index >= 0 ? raw.slice(index + result.text.length) : '';
		const title = `${before} ${after}`.replace(/\s+/g, ' ').trim();

		return { title, dueDate, dueTime };
	} catch {
		return fallback;
	}
}
