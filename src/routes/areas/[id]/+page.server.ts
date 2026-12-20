import { error } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { getArea, getAreaDeleteCounts } from '#lib/server/repositories/areas';
import { listAreaProjects } from '#lib/server/repositories/projects';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	if (!/^\d+$/.test(params.id)) {
		throw error(404, 'That Area could not be found.');
	}
	const id = Number(params.id);
	const { db } = getDatabase();
	const area = getArea(db, id);
	if (!area) {
		throw error(404, 'That Area could not be found.');
	}

	return {
		area,
		projects: listAreaProjects(db, id),
		deleteCounts: getAreaDeleteCounts(db, id)
	};
};
