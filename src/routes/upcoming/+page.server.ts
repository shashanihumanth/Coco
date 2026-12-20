import { formatDueDateLabel, groupUpcomingTasks } from '#lib/domain/due-date';
import { getDatabase } from '#lib/server/db';
import { listUpcomingTasks } from '#lib/server/repositories/tasks';
import { presentTaskRows, readRequestLocale } from '#lib/server/task-presenter';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ request }) => {
	const { db } = getDatabase();
	const now = new Date();
	const locale = readRequestLocale(request);
	const groups = groupUpcomingTasks(listUpcomingTasks(db, now), now).map((group) => ({
		date: group.date,
		heading: formatDueDateLabel(group.date, null, now, locale) || group.date,
		tasks: presentTaskRows(group.tasks, now, locale)
	}));

	return { groups };
};
