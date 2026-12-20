import { getDatabase } from '#lib/server/db';
import { listAreaIds } from '#lib/server/repositories/areas';
import {
	listPaletteProjects,
	listProjectIds,
	listSidebarAreas
} from '#lib/server/repositories/projects';
import { listAllTagIds, listTagsInUse } from '#lib/server/repositories/tags';

export function load() {
	const { db } = getDatabase();
	return {
		sidebarAreas: listSidebarAreas(db),
		tags: listTagsInUse(db),
		paletteProjects: listPaletteProjects(db),
		routeIds: {
			areas: listAreaIds(db),
			projects: listProjectIds(db),
			tags: listAllTagIds(db)
		}
	};
}
