import { getDatabase } from '#lib/server/db';
import { listAllTasks } from '#lib/server/repositories/tasks';
import { presentTaskRows, readRequestLocale } from '#lib/server/task-presenter';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ request }) => {
	const { db } = getDatabase();
	const now = new Date();
	const locale = readRequestLocale(request);
	return {
		tasks: presentTaskRows(listAllTasks(db), now, locale)
	};
};
