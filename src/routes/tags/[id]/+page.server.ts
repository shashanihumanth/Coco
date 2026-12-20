import { error } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { getTagById } from '#lib/server/repositories/tags';
import { listCompletedTasksForTag, listOpenTasksForTag } from '#lib/server/repositories/tasks';
import { presentTaskRows, readRequestLocale } from '#lib/server/task-presenter';
import type { PageServerLoad } from './$types';

function parseTagId(raw: string | undefined): number | null {
	if (!raw || !/^\d+$/.test(raw)) return null;
	const id = Number(raw);
	if (!Number.isSafeInteger(id) || id <= 0) return null;
	return id;
}

export const load: PageServerLoad = ({ params, request }) => {
	const id = parseTagId(params.id);
	const { db } = getDatabase();
	const tag = id === null ? null : getTagById(db, id);
	if (!tag) {
		error(404, 'That Tag could not be found.');
	}

	const now = new Date();
	const locale = readRequestLocale(request);
	return {
		tag,
		tasks: presentTaskRows(listOpenTasksForTag(db, tag.id), now, locale),
		completed: presentTaskRows(listCompletedTasksForTag(db, tag.id), now, locale)
	};
};
