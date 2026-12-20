import { localDateString } from '#lib/domain/due-date';
import { getDatabase } from '#lib/server/db';
import { listTodayTasks } from '#lib/server/repositories/tasks';
import { presentTaskRows, readRequestLocale } from '#lib/server/task-presenter';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ request }) => {
	const { db } = getDatabase();
	const now = new Date();
	const locale = readRequestLocale(request);
	return {
		tasks: presentTaskRows(listTodayTasks(db, now), now, locale),
		todayDate: localDateString(now)
	};
};
