import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	applyMigrations,
	openCocoDatabase,
	type OpenCocoDatabase
} from '#lib/server/db/connection';
import { createInboxTask, listInboxTasks } from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-capture-'));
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

describe('capturing Tasks into the Inbox', () => {
	it('appends each captured Task to the end of the Inbox', () => {
		const { db } = freshDatabase();

		createInboxTask(db, { title: 'First capture' });
		createInboxTask(db, { title: 'Second capture' });
		createInboxTask(db, { title: 'Third capture' });

		expect(listInboxTasks(db).map((task) => task.title)).toEqual([
			'First capture',
			'Second capture',
			'Third capture'
		]);
	});

	it('keeps a captured Task open and without a Project', () => {
		const { db } = freshDatabase();

		const created = createInboxTask(db, { title: 'Call Ana' });

		expect(created).toMatchObject({
			title: 'Call Ana',
			priority: 'none',
			dueDate: null,
			dueTime: null
		});
		expect(created.completedAt).toBeNull();
		expect(created.projectId).toBeNull();
	});

	it('stores the captured title trimmed', () => {
		const { db } = freshDatabase();

		createInboxTask(db, { title: '   Draft the brief   ' });

		expect(listInboxTasks(db).map((task) => task.title)).toEqual(['Draft the brief']);
	});

	it('keeps a captured Task after the database is closed and reopened', () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-restart-'));
		tempDirs.push(dir);
		const dbPath = path.join(dir, 'coco.db');

		const first = openCocoDatabase(dbPath);
		applyMigrations(first.client, migrationsFolder);
		createInboxTask(first.db, { title: 'Survives a restart' });
		first.client.close();

		const second = openCocoDatabase(dbPath);
		handles.push(second);

		expect(listInboxTasks(second.db).map((task) => task.title)).toEqual(['Survives a restart']);
	});
});
