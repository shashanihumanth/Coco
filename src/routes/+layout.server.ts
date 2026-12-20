import { getDatabase } from '#lib/server/db';
import { listTagsInUse } from '#lib/server/repositories/tags';

export function load() {
	const { db } = getDatabase();
	return {
		tags: listTagsInUse(db)
	};
}
