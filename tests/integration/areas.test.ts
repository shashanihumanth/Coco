import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	applyMigrations,
	openCocoDatabase,
	type OpenCocoDatabase
} from '#lib/server/db/connection';
import {
	AreaNameConflictError,
	AreaNotFoundError,
	AreaValidationError,
	createArea,
	deleteArea,
	getArea,
	getAreaDeleteCounts,
	listAreas,
	renameArea
} from '#lib/server/repositories/areas';
import { createInboxTask, listInboxTasks } from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-areas-'));
	tempDirs.push(dir);
	const handle = openCocoDatabase(path.join(dir, 'coco.db'));
	handles.push(handle);
	applyMigrations(handle.client, migrationsFolder);
	return handle;
}

afterEach(() => {
	for (const handle of handles.splice(0)) {
		handle.client.close();
	}
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('Areas repository', () => {
	it('creates trimmed Areas and lists them alphabetically', () => {
		const { db } = freshDatabase();

		const beta = createArea(db, { name: '  Beta  ' });
		createArea(db, { name: 'alpha' });

		expect(beta.name).toBe('Beta');
		expect(listAreas(db).map((area) => area.name)).toEqual(['alpha', 'Beta']);
		expect(getArea(db, beta.id)).toMatchObject({ id: beta.id, name: 'Beta' });
	});

	it('rejects empty and case-insensitively duplicate Area names', () => {
		const { db } = freshDatabase();
		createArea(db, { name: 'Client A' });

		expect(() => createArea(db, { name: '   ' })).toThrow(AreaValidationError);
		expect(() => createArea(db, { name: '  client a  ' })).toThrow(AreaNameConflictError);
		expect(listAreas(db).map((area) => area.name)).toEqual(['Client A']);
	});

	it('renames an Area with trimming and uniqueness, and rejects missing Areas', () => {
		const { db } = freshDatabase();
		const work = createArea(db, { name: 'Work' });
		const admin = createArea(db, { name: 'Admin' });

		const renamed = renameArea(db, admin.id, { name: '  Operations  ' });
		expect(renamed.name).toBe('Operations');

		expect(() => renameArea(db, admin.id, { name: ' work ' })).toThrow(AreaNameConflictError);
		expect(() => renameArea(db, admin.id, { name: '   ' })).toThrow(AreaValidationError);
		expect(() => renameArea(db, 999, { name: 'Missing' })).toThrow(AreaNotFoundError);

		// Re-casing the same Area is allowed because it does not collide with another Area.
		expect(renameArea(db, work.id, { name: 'WORK' }).name).toBe('WORK');
		expect(listAreas(db).map((area) => area.name)).toEqual(['Operations', 'WORK']);
	});

	it('counts and deletes an Area with cascading Projects and Tasks', () => {
		const { db, client } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const now = '2026-01-01T00:00:00.000Z';
		const projectId = Number(
			client
				.prepare('INSERT INTO projects (area_id, name, name_key, created_at) VALUES (?, ?, ?, ?)')
				.run(area.id, 'Website', 'website', now).lastInsertRowid
		);
		client
			.prepare('INSERT INTO projects (area_id, name, name_key, created_at) VALUES (?, ?, ?, ?)')
			.run(area.id, 'Launch', 'launch', now);
		const insertTask = client.prepare(
			'INSERT INTO tasks (project_id, title, position, created_at) VALUES (?, ?, ?, ?)'
		);
		insertTask.run(projectId, 'Draft copy', 0, now);
		insertTask.run(projectId, 'Publish', 1, now);
		const inboxTask = createInboxTask(db, { title: 'Inbox Task' });

		expect(getAreaDeleteCounts(db, area.id)).toEqual({ projects: 2, tasks: 2 });
		expect(() => getAreaDeleteCounts(db, 999)).toThrow(AreaNotFoundError);

		deleteArea(db, area.id);

		expect(getArea(db, area.id)).toBeNull();
		expect(listAreas(db)).toEqual([]);
		expect(client.prepare('SELECT COUNT(*) AS count FROM projects').get()).toEqual({ count: 0 });
		expect(client.prepare('SELECT COUNT(*) AS count FROM tasks').get()).toEqual({ count: 1 });
		expect(listInboxTasks(db).map((task) => task.id)).toEqual([inboxTask.id]);
		expect(() => deleteArea(db, area.id)).toThrow(AreaNotFoundError);
	});
});
