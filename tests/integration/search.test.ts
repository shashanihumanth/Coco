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

	it('matches accented text case-insensitively across every searchable field', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Café Studio' });
		const project = createProject(db, { areaId: area.id, name: 'Crème Brûlée Launch' });

		const titleTask = createInboxTask(db, { title: 'CAFÉ planning' });
		updateTask(db, titleTask.id, { notes: 'Résumé notes for later' });
		const checklistTask = createInboxTask(db, { title: 'Menu tasting' });
		addChecklistItem(db, checklistTask.id, { text: 'Déjà vu check' });
		createInboxTask(db, { title: 'Order supplies #Éclair' });
		createTask(db, { title: 'Launch tasting', projectId: project.id });

		expect(searchCoco(db, 'café').tasks.map((task) => task.title)).toEqual(['CAFÉ planning']);
		expect(searchCoco(db, 'CAFÉ').areas.map((entry) => entry.name)).toEqual(['Café Studio']);
		expect(searchCoco(db, 'CRÈME').projects.map((entry) => entry.name)).toEqual([
			'Crème Brûlée Launch'
		]);
		expect(searchCoco(db, 'RÉSUMÉ').tasks.map((task) => task.title)).toEqual(['CAFÉ planning']);
		expect(searchCoco(db, 'déjà').tasks.map((task) => task.title)).toEqual(['Menu tasting']);
		expect(searchCoco(db, 'éclair').tasks.map((task) => task.title)).toEqual(['Order supplies']);
	});

	it('folds multi-character Unicode cases like ß/SS and Greek final sigma across fields', () => {
		const { db } = freshDatabase();
		const area = createArea(db, { name: 'Straße Studio' });
		const project = createProject(db, { areaId: area.id, name: 'GROSSE Straße Plan' });

		createInboxTask(db, { title: 'Straße permit' });
		createInboxTask(db, { title: 'STRASSE planning' });
		createInboxTask(db, { title: 'ΟΔΟΣ report' });
		createInboxTask(db, { title: 'ΣΑΣ notes' });
		createTask(db, { title: 'Project Task', projectId: project.id });

		expect(searchCoco(db, 'STRASSE').tasks.map((task) => task.title)).toEqual([
			'Straße permit',
			'STRASSE planning'
		]);
		expect(searchCoco(db, 'straße').tasks.map((task) => task.title)).toEqual([
			'Straße permit',
			'STRASSE planning'
		]);
		expect(searchCoco(db, 'strasse').projects.map((entry) => entry.name)).toEqual([
			'GROSSE Straße Plan'
		]);
		expect(searchCoco(db, 'STRASSE').areas.map((entry) => entry.name)).toEqual(['Straße Studio']);

		expect(searchCoco(db, 'οδος').tasks.map((task) => task.title)).toEqual(['ΟΔΟΣ report']);
		expect(searchCoco(db, 'ΟΔΟΣ').tasks.map((task) => task.title)).toEqual(['ΟΔΟΣ report']);
		expect(searchCoco(db, 'σας').tasks.map((task) => task.title)).toEqual(['ΣΑΣ notes']);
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
