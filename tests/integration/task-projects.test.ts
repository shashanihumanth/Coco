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
	TaskReadOnlyError,
	TaskValidationError,
	completeTask,
	createInboxTask,
	createTask,
	listInboxTasks,
	listProjectCompletedTasks,
	listProjectOpenTasks,
	updateTask
} from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-task-projects-'));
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

describe('Task capture and moves across Projects', () => {
	it('captures a Task into a Project at the end of that Project order', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });

		const first = createTask(db, { title: 'First', projectId: project.id });
		const second = createTask(db, { title: 'Second', projectId: project.id });
		completeTask(db, second.id);
		const third = createTask(db, { title: '  Third  ', projectId: project.id });

		expect(first.projectId).toBe(project.id);
		expect(third.title).toBe('Third');
		expect(listProjectOpenTasks(db, project.id).map((task) => task.title)).toEqual([
			'First',
			'Third'
		]);
		expect(listInboxTasks(db)).toEqual([]);
	});

	it('rejects capturing into a missing Project', () => {
		const { db } = freshDatabase();

		try {
			createTask(db, { title: 'Orphan', projectId: 999 });
			throw new Error('expected a missing Project to be rejected');
		} catch (error) {
			expect(error).toBeInstanceOf(TaskValidationError);
			expect((error as TaskValidationError).field).toBe('projectId');
		}
		expect(listInboxTasks(db)).toEqual([]);
	});

	it('moves a Task between Projects and the Inbox, appending to the end of the destination', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const firstProject = createProject(db, { areaId: area.id, name: 'Website' });
		const secondProject = createProject(db, { areaId: area.id, name: 'Launch' });

		const inboxOne = createInboxTask(db, { title: 'Inbox one' });
		const inboxTwo = createInboxTask(db, { title: 'Inbox two' });
		const projectOne = createTask(db, { title: 'Project one', projectId: firstProject.id });
		createTask(db, { title: 'Project two', projectId: firstProject.id });
		createTask(db, { title: 'Other project one', projectId: secondProject.id });

		updateTask(db, inboxOne.id, { projectId: firstProject.id });
		expect(listInboxTasks(db).map((task) => task.title)).toEqual(['Inbox two']);
		expect(listProjectOpenTasks(db, firstProject.id).map((task) => task.title)).toEqual([
			'Project one',
			'Project two',
			'Inbox one'
		]);

		updateTask(db, projectOne.id, { projectId: secondProject.id });
		expect(listProjectOpenTasks(db, firstProject.id).map((task) => task.title)).toEqual([
			'Project two',
			'Inbox one'
		]);
		expect(listProjectOpenTasks(db, secondProject.id).map((task) => task.title)).toEqual([
			'Other project one',
			'Project one'
		]);

		updateTask(db, inboxTwo.id, { projectId: secondProject.id });
		updateTask(db, inboxOne.id, { projectId: null });
		expect(listProjectOpenTasks(db, secondProject.id).map((task) => task.title)).toEqual([
			'Other project one',
			'Project one',
			'Inbox two'
		]);
		expect(listInboxTasks(db).map((task) => task.title)).toEqual(['Inbox one']);
	});

	it('keeps a Task in place when moved to its current Project', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		createTask(db, { title: 'First', projectId: project.id });
		const second = createTask(db, { title: 'Second', projectId: project.id });
		createTask(db, { title: 'Third', projectId: project.id });

		const unchanged = updateTask(db, second.id, { projectId: project.id });
		expect(unchanged.position).toBe(second.position);
		expect(listProjectOpenTasks(db, project.id).map((task) => task.title)).toEqual([
			'First',
			'Second',
			'Third'
		]);
	});

	it('rejects moving to a missing Project and moving a Completed Task', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		const task = createInboxTask(db, { title: 'Movable' });
		const completed = createInboxTask(db, { title: 'Finished' });
		completeTask(db, completed.id);

		try {
			updateTask(db, task.id, { projectId: 999 });
			throw new Error('expected a missing Project to be rejected');
		} catch (error) {
			expect(error).toBeInstanceOf(TaskValidationError);
			expect((error as TaskValidationError).field).toBe('projectId');
		}
		expect(() => updateTask(db, completed.id, { projectId: project.id })).toThrow(
			TaskReadOnlyError
		);
		expect(listInboxTasks(db).map((item) => item.title)).toEqual(['Movable']);
	});

	it('lists Project open Tasks in manual order and completed Tasks newest first', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		const first = createTask(db, { title: 'First', projectId: project.id });
		const second = createTask(db, { title: 'Second', projectId: project.id });
		const third = createTask(db, { title: 'Third', projectId: project.id });

		completeTask(db, first.id, { now: new Date('2026-01-01T10:00:00.000Z') });
		completeTask(db, third.id, { now: new Date('2026-01-01T11:00:00.000Z') });

		expect(listProjectOpenTasks(db, project.id).map((task) => task.title)).toEqual(['Second']);
		expect(listProjectCompletedTasks(db, project.id).map((task) => task.title)).toEqual([
			'Third',
			'First'
		]);
		expect(second.completedAt).toBeNull();
	});
});
