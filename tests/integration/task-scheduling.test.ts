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
	listAllTasks,
	listInboxTasks,
	listTodayTasks,
	listUpcomingTasks,
	updateTask
} from '#lib/server/repositories/tasks';
import { TaskValidationError } from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-scheduling-'));
	tempDirs.push(dir);
	const handle = openCocoDatabase(path.join(dir, 'coco.db'));
	handles.push(handle);
	applyMigrations(handle.client, migrationsFolder);
	return handle;
}

function at(year: number, month: number, day: number, hour = 12, minute = 0): Date {
	return new Date(year, month - 1, day, hour, minute);
}

afterEach(() => {
	for (const handle of handles.splice(0)) {
		handle.client.close();
	}
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('Task due date and Priority persistence', () => {
	it('sets, edits, and clears a due date with optional time and Priority across a reopen', () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-scheduling-restart-'));
		tempDirs.push(dir);
		const dbPath = path.join(dir, 'coco.db');

		const first = openCocoDatabase(dbPath);
		applyMigrations(first.client, migrationsFolder);
		const task = createInboxTask(first.db, { title: 'Ship release' });
		const scheduled = updateTask(first.db, task.id, {
			dueDate: '2026-03-10',
			dueTime: '15:30',
			priority: 'high'
		});
		expect(scheduled).toMatchObject({
			dueDate: '2026-03-10',
			dueTime: '15:30',
			priority: 'high'
		});

		const edited = updateTask(first.db, task.id, {
			dueDate: '2026-03-12',
			dueTime: null,
			priority: 'low'
		});
		expect(edited).toMatchObject({
			dueDate: '2026-03-12',
			dueTime: null,
			priority: 'low'
		});
		first.client.close();

		const second = openCocoDatabase(dbPath);
		handles.push(second);
		expect(listInboxTasks(second.db)[0]).toMatchObject({
			dueDate: '2026-03-12',
			dueTime: null,
			priority: 'low'
		});

		const cleared = updateTask(second.db, task.id, {
			dueDate: null,
			dueTime: null,
			priority: 'none'
		});
		expect(cleared).toMatchObject({ dueDate: null, dueTime: null, priority: 'none' });
	});

	it('clears the optional time when the due date is cleared', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Timed Task' });
		updateTask(db, task.id, { dueDate: '2026-03-10', dueTime: '09:00' });

		const cleared = updateTask(db, task.id, { dueDate: null });
		expect(cleared.dueDate).toBeNull();
		expect(cleared.dueTime).toBeNull();
	});

	it('rejects invalid due dates, times, Priorities, and a time without a due date', () => {
		const { db } = freshDatabase();
		const task = createInboxTask(db, { title: 'Guard fields' });

		const expectField = (field: string, run: () => unknown) => {
			try {
				run();
				throw new Error('expected a validation error');
			} catch (error) {
				expect(error).toBeInstanceOf(TaskValidationError);
				expect((error as TaskValidationError).field).toBe(field);
			}
		};

		expectField('dueDate', () => updateTask(db, task.id, { dueDate: '2026-02-30' }));
		expectField('dueTime', () => updateTask(db, task.id, { dueTime: '25:00' }));
		expectField('dueTime', () => updateTask(db, task.id, { dueDate: null, dueTime: '15:00' }));
		expectField('priority', () => updateTask(db, task.id, { priority: 'urgent' as never }));

		expect(listInboxTasks(db)[0]).toMatchObject({
			dueDate: null,
			dueTime: null,
			priority: 'none'
		});
	});

	it('captures a Task with a due date and rejects an invalid capture date', () => {
		const { db } = freshDatabase();
		const captured = createInboxTask(db, { title: 'From Today', dueDate: '2026-03-10' });
		expect(captured.dueDate).toBe('2026-03-10');
		expect(captured.dueTime).toBeNull();
		expect(captured.priority).toBe('none');

		expect(() => createInboxTask(db, { title: 'Bad date', dueDate: 'not-a-date' })).toThrow(
			TaskValidationError
		);
		expect(() => createInboxTask(db, { title: 'Time only', dueTime: '09:00' })).toThrow(
			TaskValidationError
		);
	});
});

describe('date views', () => {
	it('filters and sorts Today, Upcoming, and All Tasks using an injected clock', () => {
		const { db } = freshDatabase();
		const now = at(2026, 3, 10, 10, 0);

		const overdue = createInboxTask(db, { title: 'Overdue report' });
		updateTask(db, overdue.id, { dueDate: '2026-03-09', priority: 'high' });

		const dueToday = createInboxTask(db, { title: 'Plan the week' });
		updateTask(db, dueToday.id, { dueDate: '2026-03-10', priority: 'low' });

		const dueTodayTimed = createInboxTask(db, { title: 'Standup' });
		updateTask(db, dueTodayTimed.id, { dueDate: '2026-03-10', dueTime: '09:00', priority: 'high' });

		const upcomingSoon = createInboxTask(db, { title: 'Send invoice' });
		updateTask(db, upcomingSoon.id, { dueDate: '2026-03-11', priority: 'medium' });

		const upcomingLater = createInboxTask(db, { title: 'Book dentist' });
		updateTask(db, upcomingLater.id, { dueDate: '2026-03-12', dueTime: '15:30', priority: 'high' });

		const undated = createInboxTask(db, { title: 'Clear inbox' });

		const completed = createInboxTask(db, { title: 'Finished today' });
		updateTask(db, completed.id, { dueDate: '2026-03-10' });
		completeTask(db, completed.id, { now });

		expect(listTodayTasks(db, now).map((task) => task.title)).toEqual([
			'Overdue report',
			'Standup',
			'Plan the week'
		]);
		expect(listUpcomingTasks(db, now).map((task) => task.title)).toEqual([
			'Send invoice',
			'Book dentist'
		]);
		expect(listAllTasks(db).map((task) => task.title)).toEqual([
			'Overdue report',
			'Standup',
			'Plan the week',
			'Send invoice',
			'Book dentist',
			'Clear inbox'
		]);
		expect(listInboxTasks(db).map((task) => task.title)).toEqual([
			'Overdue report',
			'Plan the week',
			'Standup',
			'Send invoice',
			'Book dentist',
			'Clear inbox'
		]);
		expect(undated.dueDate).toBeNull();
	});
});
