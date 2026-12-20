import { and, asc, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { areas, projects, tasks } from '../db/schema';
import { PROJECT_NAME_REQUIRED_MESSAGE, nameKey, validateName } from '#lib/domain/names';
import { decideProjectCompletion, decideProjectReopen } from '#lib/domain/projects';
import type { PaletteProjectView } from '#lib/domain/view-types';
import { cleanupUnusedTags } from './tags';

export interface ProjectRecord {
	id: number;
	areaId: number;
	name: string;
	notes: string;
	completedAt: string | null;
	createdAt: string;
}

export interface SidebarProject {
	id: number;
	name: string;
}

export interface SidebarArea {
	id: number;
	name: string;
	projects: SidebarProject[];
}

export interface ProjectWithCounts extends ProjectRecord {
	openTaskCount: number;
	completedTaskCount: number;
	taskCount: number;
}

export interface CompletedProject extends ProjectRecord {
	areaName: string;
}

export interface ProjectDeleteCounts {
	tasks: number;
	openTasks: number;
	completedTasks: number;
}

const projectColumns = {
	id: projects.id,
	areaId: projects.areaId,
	name: projects.name,
	notes: projects.notes,
	completedAt: projects.completedAt,
	createdAt: projects.createdAt
};

export class ProjectNotFoundError extends Error {
	constructor(message = 'That Project could not be found.') {
		super(message);
		this.name = 'ProjectNotFoundError';
	}
}

export class ProjectValidationError extends Error {
	readonly field: string;

	constructor(message: string, field = 'name') {
		super(message);
		this.name = 'ProjectValidationError';
		this.field = field;
	}
}

export class ProjectNameConflictError extends Error {
	constructor(name: string) {
		super(`A Project named "${name}" already exists in the selected Area.`);
		this.name = 'ProjectNameConflictError';
	}
}

export class ProjectStateError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ProjectStateError';
	}
}

export function getProject(db: CocoDatabase, id: number): ProjectRecord | null {
	return db.select(projectColumns).from(projects).where(eq(projects.id, id)).get() ?? null;
}

function assertAreaExists(db: CocoDatabase, areaId: number): void {
	const area = db.select({ id: areas.id }).from(areas).where(eq(areas.id, areaId)).get();
	if (!area) {
		throw new ProjectValidationError('That Area could not be found.', 'areaId');
	}
}

function assertNameFree(
	db: CocoDatabase,
	areaId: number,
	name: string,
	key: string,
	exceptId?: number
): void {
	const rows = db
		.select({ id: projects.id })
		.from(projects)
		.where(and(eq(projects.areaId, areaId), eq(projects.nameKey, key)))
		.all();
	if (rows.some((row) => row.id !== exceptId)) {
		throw new ProjectNameConflictError(name);
	}
}

export function createProject(
	db: CocoDatabase,
	input: { areaId: number; name: string; now?: Date }
): ProjectRecord {
	const validation = validateName(input.name, PROJECT_NAME_REQUIRED_MESSAGE);
	if (!validation.ok) throw new ProjectValidationError(validation.message);
	const name = validation.name;
	const key = nameKey(name);
	const createdAt = (input.now ?? new Date()).toISOString();

	return db.transaction((tx) => {
		assertAreaExists(tx, input.areaId);
		assertNameFree(tx, input.areaId, name, key);
		const inserted = tx
			.insert(projects)
			.values({
				areaId: input.areaId,
				name,
				nameKey: key,
				notes: '',
				completedAt: null,
				createdAt
			})
			.returning(projectColumns)
			.get();
		if (!inserted) throw new ProjectNotFoundError('That Project could not be created.');
		return inserted;
	});
}

export function updateProject(
	db: CocoDatabase,
	id: number,
	input: { name?: string; notes?: string; areaId?: number }
): ProjectRecord {
	let nextName: string | undefined;
	if (input.name !== undefined) {
		const validation = validateName(input.name, PROJECT_NAME_REQUIRED_MESSAGE);
		if (!validation.ok) throw new ProjectValidationError(validation.message);
		nextName = validation.name;
	}

	return db.transaction((tx) => {
		const existing = tx.select(projectColumns).from(projects).where(eq(projects.id, id)).get();
		if (!existing) throw new ProjectNotFoundError();

		const targetAreaId = input.areaId ?? existing.areaId;
		if (input.areaId !== undefined) {
			assertAreaExists(tx, targetAreaId);
		}
		const targetName = nextName ?? existing.name;
		const targetKey = nextName !== undefined ? nameKey(nextName) : undefined;

		const nameOrAreaChanged =
			(input.name !== undefined && nextName !== existing.name) ||
			(input.areaId !== undefined && targetAreaId !== existing.areaId);
		if (nameOrAreaChanged) {
			assertNameFree(tx, targetAreaId, targetName, targetKey ?? nameKey(existing.name), id);
		}

		const changes: Partial<{
			name: string;
			nameKey: string;
			notes: string;
			areaId: number;
		}> = {};
		if (input.name !== undefined) {
			changes.name = targetName;
			changes.nameKey = targetKey ?? nameKey(targetName);
		}
		if (input.areaId !== undefined) changes.areaId = targetAreaId;
		if (input.notes !== undefined) changes.notes = input.notes;
		if (Object.keys(changes).length === 0) return existing;

		const updated = tx
			.update(projects)
			.set(changes)
			.where(eq(projects.id, id))
			.returning(projectColumns)
			.get();
		if (!updated) throw new ProjectNotFoundError();
		return updated;
	});
}

/**
 * Complete a Project and every one of its open Tasks in the same transaction.
 */
export function completeProject(
	db: CocoDatabase,
	id: number,
	input: { now?: Date } = {}
): ProjectRecord {
	return db.transaction((tx) => {
		const existing = tx.select(projectColumns).from(projects).where(eq(projects.id, id)).get();
		if (!existing) throw new ProjectNotFoundError();
		const taskRows = tx
			.select({ id: tasks.id, completedAt: tasks.completedAt })
			.from(tasks)
			.where(eq(tasks.projectId, id))
			.all();
		const decision = decideProjectCompletion(existing, taskRows, input.now ?? new Date());
		if (!decision.ok) throw new ProjectStateError(decision.message);

		if (decision.openTaskIds.length > 0) {
			tx.update(tasks)
				.set({ completedAt: decision.completedAt })
				.where(inArray(tasks.id, decision.openTaskIds))
				.run();
		}
		const updated = tx
			.update(projects)
			.set({ completedAt: decision.completedAt })
			.where(eq(projects.id, id))
			.returning(projectColumns)
			.get();
		if (!updated) throw new ProjectNotFoundError();
		return updated;
	});
}

/**
 * Reopen a completed Project. Its Tasks stay Completed.
 */
export function reopenProject(db: CocoDatabase, id: number): ProjectRecord {
	return db.transaction((tx) => {
		const existing = tx.select(projectColumns).from(projects).where(eq(projects.id, id)).get();
		if (!existing) throw new ProjectNotFoundError();
		const decision = decideProjectReopen(existing);
		if (!decision.ok) throw new ProjectStateError(decision.message);
		const updated = tx
			.update(projects)
			.set({ completedAt: decision.completedAt })
			.where(eq(projects.id, id))
			.returning(projectColumns)
			.get();
		if (!updated) throw new ProjectNotFoundError();
		return updated;
	});
}

/**
 * Permanently delete a Project. Its Tasks cascade through the schema's foreign
 * keys.
 */
export function deleteProject(db: CocoDatabase, id: number): void {
	db.transaction((tx) => {
		const existing = tx.select({ id: projects.id }).from(projects).where(eq(projects.id, id)).get();
		if (!existing) throw new ProjectNotFoundError();
		tx.delete(projects).where(eq(projects.id, id)).run();
		cleanupUnusedTags(tx);
	});
}

export function getProjectDeleteCounts(db: CocoDatabase, id: number): ProjectDeleteCounts {
	const existing = db.select({ id: projects.id }).from(projects).where(eq(projects.id, id)).get();
	if (!existing) throw new ProjectNotFoundError();
	const rows = db
		.select({ completedAt: tasks.completedAt })
		.from(tasks)
		.where(eq(tasks.projectId, id))
		.all();
	const completedTasks = rows.filter((row) => row.completedAt !== null).length;
	return {
		tasks: rows.length,
		openTasks: rows.length - completedTasks,
		completedTasks
	};
}

export function listSidebarAreas(db: CocoDatabase): SidebarArea[] {
	const areaRows = db
		.select({ id: areas.id, name: areas.name })
		.from(areas)
		.orderBy(asc(areas.nameKey), asc(areas.id))
		.all();
	const projectRows = db
		.select({ id: projects.id, areaId: projects.areaId, name: projects.name })
		.from(projects)
		.where(isNull(projects.completedAt))
		.orderBy(asc(projects.nameKey), asc(projects.id))
		.all();

	const byArea = new Map<number, SidebarProject[]>();
	for (const project of projectRows) {
		const list = byArea.get(project.areaId) ?? [];
		list.push({ id: project.id, name: project.name });
		byArea.set(project.areaId, list);
	}

	return areaRows.map((area) => ({
		id: area.id,
		name: area.name,
		projects: byArea.get(area.id) ?? []
	}));
}

/** Every Project, active or completed, for command palette navigation. */
export function listPaletteProjects(db: CocoDatabase): PaletteProjectView[] {
	return db
		.select({
			id: projects.id,
			name: projects.name,
			completedAt: projects.completedAt
		})
		.from(projects)
		.innerJoin(areas, eq(projects.areaId, areas.id))
		.orderBy(asc(areas.nameKey), asc(projects.nameKey), asc(projects.id))
		.all();
}

/** Every Project id, active or completed, used to validate a remembered Project route. */
export function listProjectIds(db: CocoDatabase): number[] {
	return db
		.select({ id: projects.id })
		.from(projects)
		.all()
		.map((project) => project.id);
}

export function listAreaProjects(db: CocoDatabase, areaId: number): ProjectWithCounts[] {
	const rows = db
		.select(projectColumns)
		.from(projects)
		.where(eq(projects.areaId, areaId))
		.orderBy(asc(projects.nameKey), asc(projects.id))
		.all();
	if (rows.length === 0) return [];

	const taskRows = db
		.select({ projectId: tasks.projectId, completedAt: tasks.completedAt })
		.from(tasks)
		.where(
			inArray(
				tasks.projectId,
				rows.map((row) => row.id)
			)
		)
		.all();

	const openByProject = new Map<number, number>();
	const completedByProject = new Map<number, number>();
	for (const task of taskRows) {
		if (task.projectId === null) continue;
		if (task.completedAt === null) {
			openByProject.set(task.projectId, (openByProject.get(task.projectId) ?? 0) + 1);
		} else {
			completedByProject.set(task.projectId, (completedByProject.get(task.projectId) ?? 0) + 1);
		}
	}

	return rows.map((project) => {
		const openTaskCount = openByProject.get(project.id) ?? 0;
		const completedTaskCount = completedByProject.get(project.id) ?? 0;
		return {
			...project,
			openTaskCount,
			completedTaskCount,
			taskCount: openTaskCount + completedTaskCount
		};
	});
}

export function listCompletedProjects(db: CocoDatabase): CompletedProject[] {
	return db
		.select({ ...projectColumns, areaName: areas.name })
		.from(projects)
		.innerJoin(areas, eq(projects.areaId, areas.id))
		.where(isNotNull(projects.completedAt))
		.orderBy(desc(projects.completedAt), desc(projects.id))
		.all();
}
