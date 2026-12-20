import { getDatabase } from '#lib/server/db';
import { listPaletteProjects, listSidebarAreas } from '#lib/server/repositories/projects';
import { listTagsInUse } from '#lib/server/repositories/tags';

export function load() {
	const { db } = getDatabase();
	return {
		sidebarAreas: listSidebarAreas(db),
		tags: listTagsInUse(db),
		paletteProjects: listPaletteProjects(db)
	};
}
