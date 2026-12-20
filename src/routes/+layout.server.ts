import { getDatabase } from '#lib/server/db';
import { listSidebarAreas } from '#lib/server/repositories/projects';

export function load() {
	const { db } = getDatabase();
	return {
		sidebarAreas: listSidebarAreas(db)
	};
}
