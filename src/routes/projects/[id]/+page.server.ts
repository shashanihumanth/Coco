import { error } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { getArea, listAreas } from '#lib/server/repositories/areas';
import { getProject, getProjectDeleteCounts } from '#lib/server/repositories/projects';
import { listProjectCompletedTasks, listProjectOpenTasks } from '#lib/server/repositories/tasks';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	if (!/^\d+$/.test(params.id)) {
		throw error(404, 'That Project could not be found.');
	}
	const id = Number(params.id);
	const { db } = getDatabase();
	const project = getProject(db, id);
	if (!project) {
		throw error(404, 'That Project could not be found.');
	}
	const area = getArea(db, project.areaId);
	if (!area) {
		throw error(404, 'That Project could not be found.');
	}

	return {
		project,
		area,
		areas: listAreas(db),
		openTasks: listProjectOpenTasks(db, id),
		completedTasks: listProjectCompletedTasks(db, id),
		deleteCounts: getProjectDeleteCounts(db, id)
	};
};
