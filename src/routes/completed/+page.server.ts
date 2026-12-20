import { getDatabase } from '#lib/server/db';
import { listCompletedTasks } from '#lib/server/repositories/tasks';

export function load() {
	const { db } = getDatabase();
	return {
		completed: listCompletedTasks(db)
	};
}
