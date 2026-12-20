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
	addTagToTask,
	getTagById,
	listTagsInUse,
	removeTagFromTask,
	TagNotFoundError,
	TagValidationError
} from '#lib/server/repositories/tags';
import {
	completeTask,
	createInboxTask,
	deleteTask,
	listCompletedTasksForTag,
	listInboxTasks,
	listOpenTasksForTag,
	TaskReadOnlyError,
	updateTask
} from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-tags-'));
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

describe('Task Tags', () => {
	it('strips inline #tag tokens from captured titles, creates Tags, and persists after reopening', () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-tags-restart-'));
		tempDirs.push(dir);
		const dbPath = path.join(dir, 'coco.db');

		const first = openCocoDatabase(dbPath);
		applyMigrations(first.client, migrationsFolder);
		const task = createInboxTask(first.db, { title: '  Draft the brief #Work #clientA  ' });
		expect(task.title).toBe('Draft the brief');
		expect(task.tags.map((tag) => tag.name)).toEqual(['clientA', 'Work']);
		first.client.close();

		const second = openCocoDatabase(dbPath);
		handles.push(second);
		expect(listInboxTasks(second.db)[0].title).toBe('Draft the brief');
		expect(listInboxTasks(second.db)[0].tags.map((tag) => tag.name)).toEqual(['clientA', 'Work']);
		expect(listTagsInUse(second.db).map((tag) => tag.name)).toEqual(['clientA', 'Work']);
	});

	it('matches Tag names case-insensitively and keeps the first-entered casing', () => {
		const { db } = freshDatabase();
		const first = createInboxTask(db, { title: 'First Task #Work' });
		const second = createInboxTask(db, { title: 'Second Task #work', tagNames: ['  WORK  '] });
		const third = createInboxTask(db, { title: 'Third Task #WoRk' });

		expect(first.tags.map((tag) => tag.name)).toEqual(['Work']);
		expect(second.tags.map((tag) => tag.name)).toEqual(['Work']);
		expect(third.tags.map((tag) => tag.name)).toEqual(['Work']);
		expect(second.tags[0].id).toBe(first.tags[0].id);
		expect(listTagsInUse(db)).toHaveLength(1);
		expect(listTagsInUse(db)[0].name).toBe('Work');

		const updated = updateTask(db, second.id, { title: 'Second Task renamed' });
		expect(updated.tags.map((tag) => tag.name)).toEqual(['Work']);

		const added = addTagToTask(db, third.id, '  work  ');
		expect(added.name).toBe('Work');
		expect(listTagsInUse(db)).toHaveLength(1);
	});

	it('deduplicates repeated inline tokens and combines explicit context Tags with typed Tags', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, {
			title: 'Plan #Work and #work #Home',
			tagNames: ['Work']
		});

		expect(task.title).toBe('Plan and');
		expect(task.tags.map((tag) => tag.name)).toEqual(['Home', 'Work']);
		expect(listTagsInUse(db)).toHaveLength(2);
	});

	it('adds and removes Tags in the detail path and cleans up unused Tags automatically', () => {
		const { db } = freshDatabase();
		const first = createInboxTask(db, { title: 'First Task' });
		const second = createInboxTask(db, { title: 'Second Task' });

		const work = addTagToTask(db, first.id, 'Work');
		expect(work).toMatchObject({ name: 'Work', nameKey: 'work' });
		addTagToTask(db, second.id, 'work');
		addTagToTask(db, first.id, 'Work');
		expect(listTagsInUse(db).map((tag) => tag.name)).toEqual(['Work']);

		removeTagFromTask(db, first.id, work.id);
		expect(getTagById(db, work.id)).not.toBeNull();
		expect(listTagsInUse(db).map((tag) => tag.name)).toEqual(['Work']);

		removeTagFromTask(db, second.id, work.id);
		expect(getTagById(db, work.id)).toBeNull();
		expect(listTagsInUse(db)).toEqual([]);
		expect(() => removeTagFromTask(db, second.id, work.id)).toThrow(TagNotFoundError);

		const deleted = createInboxTask(db, { title: 'Delete me #orphan' });
		const orphan = deleted.tags[0];
		deleteTask(db, deleted.id);
		expect(getTagById(db, orphan.id)).toBeNull();
		expect(listTagsInUse(db)).toEqual([]);
	});

	it('keeps a Tag in use while a Completed Task still carries it', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Finished #archive' });
		const tag = task.tags[0];
		completeTask(db, task.id);

		expect(listTagsInUse(db).map((entry) => entry.name)).toEqual(['archive']);
		expect(listOpenTasksForTag(db, tag.id)).toEqual([]);
		expect(listCompletedTasksForTag(db, tag.id).map((entry) => entry.title)).toEqual(['Finished']);
	});

	it('rejects blank Tag names, missing Tasks, and Tag changes on Completed Tasks', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Guard me #keep' });
		const tag = task.tags[0];

		expect(() => addTagToTask(db, task.id, '   ')).toThrow(TagValidationError);
		expect(() => addTagToTask(db, 999, 'Work')).toThrow(
			expect.objectContaining({ name: 'TaskNotFoundError' })
		);
		expect(() => removeTagFromTask(db, 999, tag.id)).toThrow(
			expect.objectContaining({ name: 'TaskNotFoundError' })
		);
		expect(() => removeTagFromTask(db, task.id, 999)).toThrow(TagNotFoundError);

		completeTask(db, task.id);
		expect(() => addTagToTask(db, task.id, 'Later')).toThrow(TaskReadOnlyError);
		expect(() => removeTagFromTask(db, task.id, tag.id)).toThrow(TaskReadOnlyError);
	});

	it('lists Tag page open Tasks sorted by due date (undated last), Priority, then title', () => {
		const { db } = freshDatabase();
		const create = (
			title: string,
			extra: Omit<Parameters<typeof createInboxTask>[1], 'title'> = {}
		) => createInboxTask(db, { title: `${title} #shared`, ...extra });
		create('Undated high', { priority: 'high' });
		create('Zeta', { dueDate: '2026-03-10', priority: 'high' });
		create('Alpha', { dueDate: '2026-03-10', priority: 'high' });
		create('Medium task', {
			dueDate: '2026-03-10',
			priority: 'medium'
		});
		create('Earlier low', {
			dueDate: '2026-03-09',
			priority: 'low'
		});
		createInboxTask(db, { title: 'Other Tag only #other' });
		const completed = create('Done');
		completeTask(db, completed.id);

		const tag = listTagsInUse(db).find((entry) => entry.name === 'shared');
		expect(tag).toBeTruthy();
		expect(listOpenTasksForTag(db, tag!.id).map((task) => task.title)).toEqual([
			'Earlier low',
			'Alpha',
			'Zeta',
			'Medium task',
			'Undated high'
		]);
		expect(listCompletedTasksForTag(db, tag!.id).map((task) => task.title)).toEqual(['Done']);
	});

	it('sorts Tag page Completed Tasks newest-completed first', () => {
		const { db } = freshDatabase();
		const first = createInboxTask(db, { title: 'Oldest #done' });
		const second = createInboxTask(db, { title: 'Newest #done' });
		const third = createInboxTask(db, { title: 'Middle #done' });
		completeTask(db, first.id, { now: new Date('2026-03-01T09:00:00.000Z') });
		completeTask(db, second.id, { now: new Date('2026-03-03T09:00:00.000Z') });
		completeTask(db, third.id, { now: new Date('2026-03-02T09:00:00.000Z') });

		const tag = listTagsInUse(db).find((entry) => entry.name === 'done');
		expect(listCompletedTasksForTag(db, tag!.id).map((task) => task.title)).toEqual([
			'Newest',
			'Middle',
			'Oldest'
		]);
	});

	it('rejects or strips Tags when a capture has only tag tokens', () => {
		const { db } = freshDatabase();
		expect(() => createInboxTask(db, { title: '#onlytag' })).toThrow(
			expect.objectContaining({ name: 'TaskValidationError' })
		);
		expect(listInboxTasks(db)).toEqual([]);
		expect(listTagsInUse(db)).toEqual([]);
	});
});
