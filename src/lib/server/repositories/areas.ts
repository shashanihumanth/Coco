import { asc, count, eq } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { areas, projects, tasks } from '../db/schema';
import { AREA_NAME_REQUIRED_MESSAGE, nameKey, validateName } from '#lib/domain/names';
import { cleanupUnusedTags } from './tags';

export interface AreaRecord {
	id: number;
	name: string;
	createdAt: string;
}

const areaColumns = {
	id: areas.id,
	name: areas.name,
	createdAt: areas.createdAt
};

export class AreaNotFoundError extends Error {
	constructor(message = 'That Area could not be found.') {
		super(message);
		this.name = 'AreaNotFoundError';
	}
}

export class AreaValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'AreaValidationError';
	}
}

export class AreaNameConflictError extends Error {
	constructor(name: string) {
		super(`An Area named "${name}" already exists.`);
		this.name = 'AreaNameConflictError';
	}
}

export function getArea(db: CocoDatabase, id: number): AreaRecord | null {
	return db.select(areaColumns).from(areas).where(eq(areas.id, id)).get() ?? null;
}

export function listAreas(db: CocoDatabase): AreaRecord[] {
	return db.select(areaColumns).from(areas).orderBy(asc(areas.nameKey), asc(areas.id)).all();
}

/** Every Area id, used to validate a remembered Area route on launch. */
export function listAreaIds(db: CocoDatabase): number[] {
	return db
		.select({ id: areas.id })
		.from(areas)
		.all()
		.map((area) => area.id);
}

function assertNameFree(db: CocoDatabase, name: string, key: string, exceptId?: number): void {
	const rows = db.select({ id: areas.id }).from(areas).where(eq(areas.nameKey, key)).all();
	if (rows.some((row) => row.id !== exceptId)) {
		throw new AreaNameConflictError(name);
	}
}

export function createArea(db: CocoDatabase, input: { name: string; now?: Date }): AreaRecord {
	const validation = validateName(input.name, AREA_NAME_REQUIRED_MESSAGE);
	if (!validation.ok) throw new AreaValidationError(validation.message);
	const name = validation.name;
	const key = nameKey(name);
	const createdAt = (input.now ?? new Date()).toISOString();

	return db.transaction((tx) => {
		assertNameFree(tx, name, key);
		const inserted = tx
			.insert(areas)
			.values({ name, nameKey: key, createdAt })
			.returning(areaColumns)
			.get();
		if (!inserted) throw new AreaNotFoundError('That Area could not be created.');
		return inserted;
	});
}

export function renameArea(db: CocoDatabase, id: number, input: { name: string }): AreaRecord {
	const validation = validateName(input.name, AREA_NAME_REQUIRED_MESSAGE);
	if (!validation.ok) throw new AreaValidationError(validation.message);
	const name = validation.name;
	const key = nameKey(name);

	return db.transaction((tx) => {
		const existing = tx.select(areaColumns).from(areas).where(eq(areas.id, id)).get();
		if (!existing) throw new AreaNotFoundError();
		assertNameFree(tx, name, key, id);
		const updated = tx
			.update(areas)
			.set({ name, nameKey: key })
			.where(eq(areas.id, id))
			.returning(areaColumns)
			.get();
		if (!updated) throw new AreaNotFoundError();
		return updated;
	});
}

/**
 * Permanently delete an Area. Its Projects and their Tasks cascade through the
 * schema's foreign keys.
 */
export function deleteArea(db: CocoDatabase, id: number): void {
	db.transaction((tx) => {
		const existing = tx.select({ id: areas.id }).from(areas).where(eq(areas.id, id)).get();
		if (!existing) throw new AreaNotFoundError();
		tx.delete(areas).where(eq(areas.id, id)).run();
		cleanupUnusedTags(tx);
	});
}

export interface AreaDeleteCounts {
	projects: number;
	tasks: number;
}

export function getAreaDeleteCounts(db: CocoDatabase, id: number): AreaDeleteCounts {
	const existing = db.select({ id: areas.id }).from(areas).where(eq(areas.id, id)).get();
	if (!existing) throw new AreaNotFoundError();

	const [projectCount] = db
		.select({ value: count() })
		.from(projects)
		.where(eq(projects.areaId, id))
		.all();
	const [taskCount] = db
		.select({ value: count() })
		.from(tasks)
		.innerJoin(projects, eq(tasks.projectId, projects.id))
		.where(eq(projects.areaId, id))
		.all();

	return {
		projects: projectCount?.value ?? 0,
		tasks: taskCount?.value ?? 0
	};
}
