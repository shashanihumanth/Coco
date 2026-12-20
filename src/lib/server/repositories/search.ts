import { asc, eq, sql } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { areas, checklistItems, projects, tags, taskTags, tasks } from '../db/schema';
import { foldedSearchLikePattern } from '#lib/domain/search';
import { attachTaskRelations, taskColumns, type TaskRecord } from './tasks';

export interface SearchProjectResult {
	id: number;
	name: string;
	areaId: number;
	areaName: string;
	completedAt: string | null;
}

export interface SearchAreaResult {
	id: number;
	name: string;
}

export interface SearchResults {
	tasks: TaskRecord[];
	projects: SearchProjectResult[];
	areas: SearchAreaResult[];
}

const completionOrder = sql`CASE WHEN ${tasks.completedAt} IS NULL THEN 0 ELSE 1 END`;

/**
 * Live search across Task titles, Markdown notes, checklist text, Tag names,
 * and Project and Area names.
 *
 * Matching is a Unicode case-insensitive SQL substring match with escaped LIKE
 * wildcards, so `%`, `_` and `\` are treated literally. Both the text columns
 * and the query are folded through the deterministic `coco_fold` function
 * registered on the SQLite connection. Open Tasks come before Completed Tasks;
 * matching Projects and Areas are returned as jump results.
 */
export function searchCoco(db: CocoDatabase, rawQuery: string): SearchResults {
	const pattern = foldedSearchLikePattern(rawQuery);
	if (!pattern) {
		return { tasks: [], projects: [], areas: [] };
	}

	const taskRows = db
		.select(taskColumns)
		.from(tasks)
		.where(
			sql`(
				coco_fold(${tasks.title}) LIKE ${pattern} ESCAPE '\\'
				OR coco_fold(${tasks.notes}) LIKE ${pattern} ESCAPE '\\'
				OR EXISTS (
					SELECT 1 FROM ${checklistItems}
					WHERE ${checklistItems.taskId} = ${tasks.id}
					AND coco_fold(${checklistItems.text}) LIKE ${pattern} ESCAPE '\\'
				)
				OR EXISTS (
					SELECT 1 FROM ${taskTags}
					INNER JOIN ${tags} ON ${tags.id} = ${taskTags.tagId}
					WHERE ${taskTags.taskId} = ${tasks.id}
					AND coco_fold(${tags.name}) LIKE ${pattern} ESCAPE '\\'
				)
			)`
		)
		.orderBy(completionOrder, sql`coco_fold(${tasks.title})`, asc(tasks.id))
		.all();

	const projectRows = db
		.select({
			id: projects.id,
			name: projects.name,
			areaId: projects.areaId,
			areaName: areas.name,
			completedAt: projects.completedAt
		})
		.from(projects)
		.innerJoin(areas, eq(projects.areaId, areas.id))
		.where(sql`coco_fold(${projects.name}) LIKE ${pattern} ESCAPE '\\'`)
		.orderBy(asc(projects.nameKey), asc(projects.id))
		.all();

	const areaRows = db
		.select({ id: areas.id, name: areas.name })
		.from(areas)
		.where(sql`coco_fold(${areas.name}) LIKE ${pattern} ESCAPE '\\'`)
		.orderBy(asc(areas.nameKey), asc(areas.id))
		.all();

	return {
		tasks: attachTaskRelations(db, taskRows),
		projects: projectRows,
		areas: areaRows
	};
}
