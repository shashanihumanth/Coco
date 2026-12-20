import { getDatabase } from '#lib/server/db';
import { listCompletedProjects } from '#lib/server/repositories/projects';
import { listCompletedTasks } from '#lib/server/repositories/tasks';

export function load() {
	const { db } = getDatabase();
	return {
		completed: listCompletedTasks(db),
		completedProjects: listCompletedProjects(db)
	};
}
