import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { searchCoco } from '#lib/server/repositories/search';
import { presentTaskRows, readRequestLocale } from '#lib/server/task-presenter';
import type { RequestHandler } from './$types';

/**
 * Live Search over Task titles, notes, checklist text, Tag names, and Project
 * and Area names. Blank queries return empty result groups.
 */
export const GET: RequestHandler = ({ url, request }) => {
	const query = (url.searchParams.get('q') ?? '').trim();
	const { db } = getDatabase();
	const results = searchCoco(db, query);
	const now = new Date();
	const locale = readRequestLocale(request);
	return json({
		ok: true,
		query,
		tasks: presentTaskRows(results.tasks, now, locale),
		projects: results.projects,
		areas: results.areas
	});
};
