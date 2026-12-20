import { formatDueDateLabel, isOverdue } from '#lib/domain/due-date';
import type { TaskRecord } from './repositories/tasks';

export interface TaskRowView extends TaskRecord {
	/** Locale-friendly due label, or null when the Task has no due date. */
	dueLabel: string | null;
	overdue: boolean;
}

/** Read the browser's preferred locale from Accept-Language for consistent SSR formatting. */
export function readRequestLocale(request: Request): string | undefined {
	const header = request.headers.get('accept-language');
	if (!header) return undefined;
	const primary = header.split(',')[0]?.split(';')[0]?.trim();
	if (!primary) return undefined;
	try {
		new Intl.DateTimeFormat(primary);
		return primary;
	} catch {
		return undefined;
	}
}

export function presentTaskRow(task: TaskRecord, now: Date, locale?: string): TaskRowView {
	return {
		...task,
		dueLabel: task.dueDate ? formatDueDateLabel(task.dueDate, task.dueTime, now, locale) : null,
		overdue: task.dueDate !== null && isOverdue(task.dueDate, task.dueTime, now)
	};
}

export function presentTaskRows(tasks: TaskRecord[], now: Date, locale?: string): TaskRowView[] {
	return tasks.map((task) => presentTaskRow(task, now, locale));
}
