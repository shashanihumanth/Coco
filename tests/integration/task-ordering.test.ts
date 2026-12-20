import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	applyMigrations,
	openCocoDatabase,
	type OpenCocoDatabase
} from '#lib/server/db/connection';
import { createArea } from '#lib/server/repositories/areas';
import { createProject } from '#lib/server/repositories/projects';
import {
	completeTask,
	createInboxTask,
	createTask,
	deleteTask,
	listInboxTasks,
	listProjectOpenTasks,
	reopenTask,
	reorderTasks
} from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-task-ordering-'));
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

describe('Manual Task ordering', () => {
	it('persists a new Inbox order and rebalances positions through a transaction', () => {
		const { db } = freshDatabase();
		const first = createInboxTask(db, { title: 'First' });
		const second = createInboxTask(db, { title: 'Second' });
		const third = createInboxTask(db, { title: 'Third' });
		const fourth = createInboxTask(db, { title: 'Fourth' });
		deleteTask(db, second.id);

		const reordered = reorderTasks(db, null, [fourth.id, first.id, third.id]);

		expect(reordered.map((task) => task.title)).toEqual(['Fourth', 'First', 'Third']);
		expect(reordered.map((task) => task.position)).toEqual([0, 1, 2]);

		const inbox = listInboxTasks(db);
		expect(inbox.map((task) => task.title)).toEqual(['Fourth', 'First', 'Third']);
		expect(inbox.map((task) => task.position)).toEqual([0, 1, 2]);
	});

	it('keeps new and reopened Tasks at the end of a custom Inbox order', () => {
		const { db } = freshDatabase();
		const first = createInboxTask(db, { title: 'First' });
		const second = createInboxTask(db, { title: 'Second' });
		const third = createInboxTask(db, { title: 'Third' });
		reorderTasks(db, null, [third.id, first.id, second.id]);

		createInboxTask(db, { title: 'Fourth' });
		completeTask(db, first.id);
		reopenTask(db, first.id);

		expect(listInboxTasks(db).map((task) => task.title)).toEqual([
			'Third',
			'Second',
			'Fourth',
			'First'
		]);
	});

	it('reorders a Project list independently from the Inbox', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		const inbox = createInboxTask(db, { title: 'Inbox Task' });
		const first = createTask(db, { title: 'First', projectId: project.id });
		const second = createTask(db, { title: 'Second', projectId: project.id });

		reorderTasks(db, project.id, [second.id, first.id]);

		expect(listProjectOpenTasks(db, project.id).map((task) => task.title)).toEqual([
			'Second',
			'First'
		]);
		expect(listProjectOpenTasks(db, project.id).map((task) => task.position)).toEqual([0, 1]);
		expect(listInboxTasks(db).map((task) => task.id)).toEqual([inbox.id]);
	});

	it('rejects an incomplete, duplicated, or foreign Task order without changing positions', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		const first = createInboxTask(db, { title: 'First' });
		const second = createInboxTask(db, { title: 'Second' });
		const projectTask = createTask(db, { title: 'Project Task', projectId: project.id });

		for (const invalidOrder of [
			[first.id],
			[first.id, first.id],
			[first.id, second.id, projectTask.id],
			[first.id, second.id, 999]
		]) {
			expect(() => reorderTasks(db, null, invalidOrder)).toThrowError(
				'Task order must include every open Task in this list exactly once.'
			);
		}

		const inbox = listInboxTasks(db);
		expect(inbox.map((task) => task.id)).toEqual([first.id, second.id]);
		expect(inbox.map((task) => task.position)).toEqual([0, 1]);
	});

	it('rejects reordering a missing Project', () => {
		const { db } = freshDatabase();
		const first = createInboxTask(db, { title: 'First' });

		expect(() => reorderTasks(db, 999, [first.id])).toThrowError(
			'That Project could not be found.'
		);
		expect(listProjectOpenTasks(db, 999)).toEqual([]);
	});
});
