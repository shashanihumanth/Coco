import { getDatabase } from '#lib/server/db';
import { listInboxTasks } from '#lib/server/repositories/tasks';

export function load() {
	const { db } = getDatabase();
	return {
		inbox: listInboxTasks(db)
	};
}
