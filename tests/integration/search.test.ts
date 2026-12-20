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
import { createProject, updateProject } from '#lib/server/repositories/projects';
import { searchCoco } from '#lib/server/repositories/search';
import {
	addChecklistItem,
	completeTask,
	createInboxTask,
	createTask,
	updateTask
} from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-search-'));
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

describe('Search repository', () => {
	it('matches Task titles, notes, checklist text, Tag names, Projects and Areas case-insensitively', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Client Alpha' });
		const project = createProject(db, { areaId: area.id, name: 'Website Relaunch' });

		createInboxTask(db, { title: 'Quarterly REPORT' });
		const noted = createInboxTask(db, { title: 'Meeting prep' });
		updateTask(db, noted.id, { notes: 'Mention the Terracotta Palette' });
		const checked = createInboxTask(db, { title: 'Ship the thing' });
		addChecklistItem(db, checked.id, { text: 'Review release checklist' });
		createInboxTask(db, { title: 'Pay invoice #Finance' });
		createTask(db, { title: 'Project Task', projectId: project.id });

		const titleResult = searchCoco(db, 'report');
		expect(titleResult.tasks.map((task) => task.title)).toEqual(['Quarterly REPORT']);

		const notesResult = searchCoco(db, 'terracotta');
		expect(notesResult.tasks.map((task) => task.title)).toEqual(['Meeting prep']);

		const checklistResult = searchCoco(db, 'release');
		expect(checklistResult.tasks.map((task) => task.title)).toEqual(['Ship the thing']);

		const tagResult = searchCoco(db, 'FINANCE');
		expect(tagResult.tasks.map((task) => task.title)).toEqual(['Pay invoice']);

		const projectResult = searchCoco(db, 'relaunch');
		expect(projectResult.tasks).toEqual([]);
		expect(projectResult.projects).toEqual([
			expect.objectContaining({
				id: project.id,
				name: 'Website Relaunch',
				areaName: 'Client Alpha'
			})
		]);

		const areaResult = searchCoco(db, 'alpha');
		expect(areaResult.areas).toEqual([{ id: area.id, name: 'Client Alpha' }]);
		expect(areaResult.projects).toEqual([]);
	});

	it('treats SQL LIKE wildcards literally and returns no results for a blank query', () => {
		const { db } = freshDatabase();
		createInboxTask(db, { title: 'Battery 100% charged' });
		createInboxTask(db, { title: 'Battery 1000 charged' });
		createInboxTask(db, { title: 'under_score Task' });
		createInboxTask(db, { title: 'underXscore Task' });
		createInboxTask(db, { title: 'back\\slash Task' });
		createInboxTask(db, { title: 'backslash Task' });

		expect(searchCoco(db, '%').tasks.map((task) => task.title)).toEqual(['Battery 100% charged']);
		expect(searchCoco(db, '_').tasks.map((task) => task.title)).toEqual(['under_score Task']);
		expect(searchCoco(db, '\\').tasks.map((task) => task.title)).toEqual(['back\\slash Task']);

		expect(searchCoco(db, '   ')).toEqual({ tasks: [], projects: [], areas: [] });
	});

	it('lists open Tasks before Completed Tasks and orders Projects and Areas alphabetically', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Area Zeta' });
		createArea(db, { name: 'Area Alpha' });
		const zProject = createProject(db, { areaId: area.id, name: 'Project Zeta' });
		createProject(db, { areaId: area.id, name: 'Project Alpha' });
		updateProject(db, zProject.id, { notes: 'Hidden from search' });

		createInboxTask(db, { title: 'Zeta report' });
		const completed = createInboxTask(db, { title: 'Aardvark report' });
		completeTask(db, completed.id, { now: new Date('2026-03-01T09:00:00.000Z') });

		const taskResult = searchCoco(db, 'report');
		expect(taskResult.tasks.map((task) => task.title)).toEqual(['Zeta report', 'Aardvark report']);
		expect(taskResult.tasks[0].completedAt).toBeNull();
		expect(taskResult.tasks[1].completedAt).not.toBeNull();

		expect(searchCoco(db, 'project').projects.map((project) => project.name)).toEqual([
			'Project Alpha',
			'Project Zeta'
		]);
		expect(searchCoco(db, 'area').areas.map((entry) => entry.name)).toEqual([
			'Area Alpha',
			'Area Zeta'
		]);
	});
});
