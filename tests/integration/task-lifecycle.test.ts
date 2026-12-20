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
	completeTask,
	createInboxTask,
	deleteTask,
	listCompletedTasks,
	listInboxTasks,
	reopenTask,
	TaskNotFoundError,
	TaskReadOnlyError,
	TaskStateError,
	updateTask
} from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-lifecycle-'));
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

describe('Task lifecycle', () => {
	it('edits a trimmed title and a Markdown note, and keeps them after reopening the database', () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-lifecycle-restart-'));
		tempDirs.push(dir);
		const dbPath = path.join(dir, 'coco.db');

		const first = openCocoDatabase(dbPath);
		applyMigrations(first.client, migrationsFolder);
		const task = createInboxTask(first.db, { title: 'Old title' });
		const updated = updateTask(first.db, task.id, {
			title: '  New title  ',
			notes: '# Plan\n\nSome **bold** text.'
		});
		expect(updated.title).toBe('New title');
		expect(updated.notes).toBe('# Plan\n\nSome **bold** text.');
		first.client.close();

		const second = openCocoDatabase(dbPath);
		handles.push(second);
		expect(listInboxTasks(second.db)).toEqual([
			expect.objectContaining({
				id: task.id,
				title: 'New title',
				notes: '# Plan\n\nSome **bold** text.'
			})
		]);
	});

	it('completing a Task removes it from the Inbox and lists it in Completed newest first', () => {
		const { db } = freshDatabase();
		const first = createInboxTask(db, {
			title: 'First',
			now: new Date('2026-01-01T09:00:00.000Z')
		});
		const second = createInboxTask(db, {
			title: 'Second',
			now: new Date('2026-01-01T09:01:00.000Z')
		});

		completeTask(db, first.id, { now: new Date('2026-01-01T10:00:00.000Z') });
		completeTask(db, second.id, { now: new Date('2026-01-01T11:00:00.000Z') });

		expect(listInboxTasks(db)).toEqual([]);
		const completed = listCompletedTasks(db);
		expect(completed.map((task) => task.title)).toEqual(['Second', 'First']);
		expect(completed[0].completedAt).toBe('2026-01-01T11:00:00.000Z');
		expect(completed[1].completedAt).toBe('2026-01-01T10:00:00.000Z');
	});

	it('keeps a completed Task read-only until it is reopened', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Read only' });
		completeTask(db, task.id);

		expect(() => updateTask(db, task.id, { title: 'Changed' })).toThrow(TaskReadOnlyError);
		expect(() => updateTask(db, task.id, { notes: 'Changed' })).toThrow(TaskReadOnlyError);
		expect(() => completeTask(db, task.id)).toThrow(TaskStateError);
		expect(listCompletedTasks(db)[0].title).toBe('Read only');
	});

	it('reopening a completed Task appends it to the end of the Inbox', () => {
		const { db } = freshDatabase();
		const first = createInboxTask(db, { title: 'First' });
		createInboxTask(db, { title: 'Second' });
		createInboxTask(db, { title: 'Third' });

		completeTask(db, first.id);
		expect(listInboxTasks(db).map((task) => task.title)).toEqual(['Second', 'Third']);

		const reopened = reopenTask(db, first.id);
		expect(reopened.completedAt).toBeNull();
		expect(listCompletedTasks(db)).toEqual([]);
		expect(listInboxTasks(db).map((task) => task.title)).toEqual(['Second', 'Third', 'First']);
	});

	it('rejects reopening an open Task and updating a missing Task', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Still open' });

		expect(() => reopenTask(db, task.id)).toThrow(TaskStateError);
		expect(() => updateTask(db, 999, { title: 'Missing' })).toThrow(TaskNotFoundError);
		expect(() => completeTask(db, 999)).toThrow(TaskNotFoundError);
	});

	it('permanently deletes an open or completed Task', () => {
		const { db } = freshDatabase();
		const open = createInboxTask(db, { title: 'Open Task' });
		const completed = createInboxTask(db, { title: 'Completed Task' });
		completeTask(db, completed.id);

		deleteTask(db, open.id);
		deleteTask(db, completed.id);

		expect(listInboxTasks(db)).toEqual([]);
		expect(listCompletedTasks(db)).toEqual([]);
		expect(() => deleteTask(db, open.id)).toThrow(TaskNotFoundError);
	});
});
