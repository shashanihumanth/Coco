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
	addChecklistItem,
	ChecklistItemNotFoundError,
	ChecklistValidationError,
	createInboxTask,
	deleteChecklistItem,
	listChecklistItems,
	listInboxTasks,
	reorderChecklistItems,
	completeTask,
	TaskReadOnlyError,
	updateChecklistItem
} from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-checklist-'));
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

describe('Task checklist', () => {
	it('adds checklist items in order and persists them with the Task after reopening the database', () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-checklist-restart-'));
		tempDirs.push(dir);
		const dbPath = path.join(dir, 'coco.db');

		const first = openCocoDatabase(dbPath);
		applyMigrations(first.client, migrationsFolder);
		const task = createInboxTask(first.db, { title: 'Launch the site' });
		addChecklistItem(first.db, task.id, { text: '  Write the copy  ' });
		addChecklistItem(first.db, task.id, { text: 'Check the links' });
		first.client.close();

		const second = openCocoDatabase(dbPath);
		handles.push(second);
		expect(listChecklistItems(second.db, task.id)).toEqual([
			expect.objectContaining({ text: 'Write the copy', done: false, position: 0 }),
			expect.objectContaining({ text: 'Check the links', done: false, position: 1 })
		]);
		expect(listInboxTasks(second.db)[0].checklist.map((item) => item.text)).toEqual([
			'Write the copy',
			'Check the links'
		]);
	});

	it('edits, ticks, reorders, and deletes checklist items while keeping their order and done state', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Launch the site' });
		const first = addChecklistItem(db, task.id, { text: 'First' });
		const second = addChecklistItem(db, task.id, { text: 'Second' });
		const third = addChecklistItem(db, task.id, { text: 'Third' });

		expect(
			updateChecklistItem(db, task.id, first.id, { text: '  Revised first  ', done: true })
		).toMatchObject({ text: 'Revised first', done: true });
		expect(updateChecklistItem(db, task.id, second.id, { done: true })).toMatchObject({
			done: true
		});

		const reordered = reorderChecklistItems(db, task.id, [third.id, first.id, second.id]);
		expect(reordered.map((item) => item.text)).toEqual(['Third', 'Revised first', 'Second']);
		expect(listChecklistItems(db, task.id).map((item) => item.text)).toEqual([
			'Third',
			'Revised first',
			'Second'
		]);

		deleteChecklistItem(db, task.id, first.id);
		expect(listChecklistItems(db, task.id)).toEqual([
			expect.objectContaining({ id: third.id, text: 'Third', done: false, position: 0 }),
			expect.objectContaining({ id: second.id, text: 'Second', done: true, position: 1 })
		]);
	});

	it('ticking every checklist item leaves the Task open', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Does not auto-complete' });
		const first = addChecklistItem(db, task.id, { text: 'One' });
		const second = addChecklistItem(db, task.id, { text: 'Two' });

		updateChecklistItem(db, task.id, first.id, { done: true });
		updateChecklistItem(db, task.id, second.id, { done: true });

		expect(listChecklistItems(db, task.id).every((item) => item.done)).toBe(true);
		expect(listInboxTasks(db)).toEqual([
			expect.objectContaining({ id: task.id, title: 'Does not auto-complete', completedAt: null })
		]);
	});

	it('rejects checklist changes on Completed Tasks, invalid text, missing Tasks and items', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Read-only checklist' });
		const item = addChecklistItem(db, task.id, { text: 'Keep me' });

		expect(() => addChecklistItem(db, task.id, { text: '   ' })).toThrow(ChecklistValidationError);
		expect(() => updateChecklistItem(db, task.id, item.id, { text: '   ' })).toThrow(
			ChecklistValidationError
		);
		expect(() => reorderChecklistItems(db, task.id, [item.id, 999])).toThrow(
			ChecklistValidationError
		);
		expect(() => updateChecklistItem(db, task.id, 999, { done: true })).toThrow(
			ChecklistItemNotFoundError
		);
		expect(() => deleteChecklistItem(db, task.id, 999)).toThrow(ChecklistItemNotFoundError);
		expect(() => addChecklistItem(db, 999, { text: 'Missing Task' })).toThrow(
			expect.objectContaining({ name: 'TaskNotFoundError' })
		);

		completeTask(db, task.id);
		expect(() => addChecklistItem(db, task.id, { text: 'After complete' })).toThrow(
			TaskReadOnlyError
		);
		expect(() => updateChecklistItem(db, task.id, item.id, { done: true })).toThrow(
			TaskReadOnlyError
		);
		expect(() => reorderChecklistItems(db, task.id, [item.id])).toThrow(TaskReadOnlyError);
		expect(() => deleteChecklistItem(db, task.id, item.id)).toThrow(TaskReadOnlyError);
	});
});
