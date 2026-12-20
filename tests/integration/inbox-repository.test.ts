import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	applyMigrations,
	openCocoDatabase,
	type OpenCocoDatabase
} from '#lib/server/db/connection';
import { listInboxTasks } from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-repo-'));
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

describe('Inbox repository', () => {
	it('starts with no Tasks', () => {
		const { db } = freshDatabase();
		expect(listInboxTasks(db)).toEqual([]);
	});

	it('returns only open Inbox Tasks in manual order', () => {
		const { client, db } = freshDatabase();
		const now = '2026-01-01T00:00:00.000Z';
		const areaId = client
			.prepare('INSERT INTO areas (name, name_key, created_at) VALUES (?, ?, ?)')
			.run('Client A', 'client a', now).lastInsertRowid;
		const projectId = client
			.prepare('INSERT INTO projects (area_id, name, name_key, created_at) VALUES (?, ?, ?, ?)')
			.run(areaId, 'Website', 'website', now).lastInsertRowid;

		const insertTask = client.prepare(
			`INSERT INTO tasks (project_id, title, priority, completed_at, position, created_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
		);
		const projectTaskId = insertTask.run(
			projectId,
			'Project Task',
			'high',
			null,
			0,
			now
		).lastInsertRowid;
		const completedTaskId = insertTask.run(
			null,
			'Completed Task',
			'none',
			now,
			1,
			now
		).lastInsertRowid;
		insertTask.run(null, 'Second Task', 'low', null, 2, now);
		insertTask.run(null, 'First Task', 'high', null, 0, now);

		expect(projectTaskId).toBeGreaterThan(0);
		expect(completedTaskId).toBeGreaterThan(0);

		const inbox = listInboxTasks(db);
		expect(inbox.map((task) => task.title)).toEqual(['First Task', 'Second Task']);
		expect(inbox[0]).toMatchObject({
			title: 'First Task',
			priority: 'high',
			dueDate: null,
			dueTime: null
		});
	});
});
