import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	applyMigrations,
	openCocoDatabase,
	type OpenCocoDatabase
} from '#lib/server/db/connection';
import { DataImportError, exportData, importData, validateImport } from '#lib/server/json-transfer';
import { createArea, listAreas } from '#lib/server/repositories/areas';
import { createProject, updateProject } from '#lib/server/repositories/projects';
import {
	addChecklistItem,
	completeTask,
	createTask,
	updateChecklistItem,
	updateTask
} from '#lib/server/repositories/tasks';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-json-transfer-'));
	tempDirs.push(dir);
	const handle = openCocoDatabase(path.join(dir, 'coco.db'));
	handles.push(handle);
	applyMigrations(handle.client, migrationsFolder);
	return handle;
}

function at(iso: string): Date {
	return new Date(iso);
}

/** Seed the full shape the app can store: six entities with links and rich Task fields. */
function seedFullDataset(db: OpenCocoDatabase['db']): void {
	const work = createArea(db, { name: 'Work', now: at('2026-11-01T09:00:00.000Z') });
	const home = createArea(db, { name: 'Home', now: at('2026-11-02T09:00:00.000Z') });
	const launch = createProject(db, {
		areaId: work.id,
		name: 'Launch',
		now: at('2026-11-03T09:00:00.000Z')
	});
	updateProject(db, launch.id, { notes: 'Ship **v1** with care.' });
	const garden = createProject(db, {
		areaId: home.id,
		name: 'Garden',
		now: at('2026-11-04T09:00:00.000Z')
	});

	const inbox = createTask(db, {
		title: 'Call Ana about launch',
		dueDate: '2026-12-24',
		dueTime: '15:30',
		priority: 'high',
		tagNames: ['Client', 'Urgent'],
		now: at('2026-11-05T10:00:00.000Z')
	});
	updateTask(db, inbox.id, { notes: 'Ask about **budget**.\n\n- line two' });
	const firstItem = addChecklistItem(db, inbox.id, {
		text: 'Draft agenda',
		now: at('2026-11-05T10:05:00.000Z')
	});
	addChecklistItem(db, inbox.id, { text: 'Send follow-up', now: at('2026-11-05T10:06:00.000Z') });
	updateChecklistItem(db, inbox.id, firstItem.id, { done: true });

	const projectTask = createTask(db, {
		title: 'Publish announcement',
		projectId: launch.id,
		priority: 'medium',
		tagNames: ['Client'],
		now: at('2026-11-06T10:00:00.000Z')
	});
	const completed = createTask(db, {
		title: 'Book venue',
		projectId: garden.id,
		priority: 'low',
		now: at('2026-11-07T10:00:00.000Z')
	});
	completeTask(db, completed.id, { now: at('2026-11-08T12:00:00.000Z') });

	expect(projectTask.id).toBeTypeOf('number');
}

afterEach(() => {
	for (const handle of handles.splice(0)) {
		handle.client.close();
	}
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('JSON export and import', () => {
	it('exports a versioned document with all six entities, links, and preserved Task fields', () => {
		const { db } = freshDatabase();
		seedFullDataset(db);

		const document = exportData(db, { now: at('2026-12-20T12:00:00.000Z') });

		expect(document.app).toBe('coco');
		expect(document.version).toBe(1);
		expect(document.exportedAt).toBe('2026-12-20T12:00:00.000Z');
		expect(document.areas).toEqual([
			{ id: 1, name: 'Work', createdAt: '2026-11-01T09:00:00.000Z' },
			{ id: 2, name: 'Home', createdAt: '2026-11-02T09:00:00.000Z' }
		]);
		expect(document.projects).toEqual([
			{
				id: 1,
				areaId: 1,
				name: 'Launch',
				notes: 'Ship **v1** with care.',
				completedAt: null,
				createdAt: '2026-11-03T09:00:00.000Z'
			},
			{
				id: 2,
				areaId: 2,
				name: 'Garden',
				notes: '',
				completedAt: null,
				createdAt: '2026-11-04T09:00:00.000Z'
			}
		]);
		expect(document.tags).toEqual([
			{ id: 1, name: 'Client' },
			{ id: 2, name: 'Urgent' }
		]);
		expect(document.tasks).toEqual([
			{
				id: 1,
				projectId: null,
				title: 'Call Ana about launch',
				notes: 'Ask about **budget**.\n\n- line two',
				dueDate: '2026-12-24',
				dueTime: '15:30',
				priority: 'high',
				completedAt: null,
				position: 0,
				createdAt: '2026-11-05T10:00:00.000Z'
			},
			{
				id: 2,
				projectId: 1,
				title: 'Publish announcement',
				notes: '',
				dueDate: null,
				dueTime: null,
				priority: 'medium',
				completedAt: null,
				position: 0,
				createdAt: '2026-11-06T10:00:00.000Z'
			},
			{
				id: 3,
				projectId: 2,
				title: 'Book venue',
				notes: '',
				dueDate: null,
				dueTime: null,
				priority: 'low',
				completedAt: '2026-11-08T12:00:00.000Z',
				position: 0,
				createdAt: '2026-11-07T10:00:00.000Z'
			}
		]);
		expect(document.taskTags).toEqual([
			{ taskId: 1, tagId: 1 },
			{ taskId: 1, tagId: 2 },
			{ taskId: 2, tagId: 1 }
		]);
		expect(document.checklistItems).toEqual([
			{
				id: 1,
				taskId: 1,
				text: 'Draft agenda',
				done: true,
				position: 0,
				createdAt: '2026-11-05T10:05:00.000Z'
			},
			{
				id: 2,
				taskId: 1,
				text: 'Send follow-up',
				done: false,
				position: 1,
				createdAt: '2026-11-05T10:06:00.000Z'
			}
		]);
	});

	it('round-trips every entity and field through export and import, replacing existing data', () => {
		const source = freshDatabase();
		seedFullDataset(source.db);
		const document = exportData(source.db, { now: at('2026-12-20T12:00:00.000Z') });
		const text = JSON.stringify(document);

		const target = freshDatabase();
		const oldArea = createArea(target.db, { name: 'Old area' });
		const oldProject = createProject(target.db, { areaId: oldArea.id, name: 'Old project' });
		createTask(target.db, {
			title: 'Old task',
			projectId: oldProject.id,
			tagNames: ['Old tag']
		});

		const summary = importData(target.db, text);

		expect(summary).toEqual({
			version: 1,
			counts: {
				areas: 2,
				projects: 2,
				tasks: 3,
				tags: 2,
				taskTags: 3,
				checklistItems: 2
			}
		});
		expect(exportData(target.db, { now: at('2026-12-20T12:00:00.000Z') })).toEqual(document);

		// Data created after import keeps working and never collides with imported ids.
		const added = createArea(target.db, { name: 'After import' });
		expect(added.id).toBeGreaterThan(2);
	});

	it('rejects corrupt, versionless, unsupported, and invalid files with clear messages without touching data', () => {
		const { db } = freshDatabase();
		createArea(db, { name: 'Keep me' });
		const empty = {
			app: 'coco',
			version: 1,
			exportedAt: '2026-12-20T12:00:00.000Z',
			areas: [],
			projects: [],
			tasks: [],
			tags: [],
			taskTags: [],
			checklistItems: []
		};

		const cases: Array<{ text: string; message: RegExp }> = [
			{ text: '{not json', message: /not valid JSON/ },
			{ text: '[]', message: /not a Coco export/ },
			{
				text: JSON.stringify({ ...empty, version: undefined }),
				message: /no export version/
			},
			{
				text: JSON.stringify({ ...empty, version: 2 }),
				message: /version 2.*only version 1/
			},
			{
				text: JSON.stringify({ ...empty, app: 'something-else' }),
				message: /not a Coco export/
			},
			{
				text: JSON.stringify({
					...empty,
					tasks: [
						{
							id: 1,
							projectId: null,
							title: 'Bad priority',
							notes: '',
							dueDate: null,
							dueTime: null,
							priority: 'urgent',
							completedAt: null,
							position: 0,
							createdAt: '2026-12-20T12:00:00.000Z'
						}
					]
				}),
				message: /not a valid Coco export.*priority/
			},
			{
				text: JSON.stringify({
					...empty,
					tasks: [
						{
							id: 1,
							projectId: null,
							title: 'Time without date',
							notes: '',
							dueDate: null,
							dueTime: '09:00',
							priority: 'none',
							completedAt: null,
							position: 0,
							createdAt: '2026-12-20T12:00:00.000Z'
						}
					]
				}),
				message: /due time must also have a due date/
			}
		];

		for (const { text, message } of cases) {
			expect(() => importData(db, text)).toThrowError(DataImportError);
			expect(() => importData(db, text)).toThrowError(message);
			expect(() => validateImport(text)).toThrowError(message);
		}
		expect(listAreas(db).map((area) => area.name)).toEqual(['Keep me']);
	});

	it('validates a good file and reports entity counts without writing', () => {
		const source = freshDatabase();
		seedFullDataset(source.db);
		const text = JSON.stringify(exportData(source.db, { now: at('2026-12-20T12:00:00.000Z') }));

		expect(validateImport(text)).toEqual({
			version: 1,
			counts: {
				areas: 2,
				projects: 2,
				tasks: 3,
				tags: 2,
				taskTags: 3,
				checklistItems: 2
			}
		});
	});

	it('rejects duplicate ids, duplicate names, duplicate links, and dangling references without touching data', () => {
		const source = freshDatabase();
		seedFullDataset(source.db);
		const document = exportData(source.db, { now: at('2026-12-20T12:00:00.000Z') });
		const target = freshDatabase();
		createArea(target.db, { name: 'Keep me' });

		const cases: Array<{ label: string; mutate: (doc: typeof document) => void; message: RegExp }> =
			[
				{
					label: 'duplicate Area id',
					mutate: (doc) => {
						doc.areas.push({ ...doc.areas[0], name: 'Another Area' });
					},
					message: /Duplicate Area id 1/
				},
				{
					label: 'duplicate Project id',
					mutate: (doc) => {
						doc.projects.push({ ...doc.projects[0], name: 'Another Project' });
					},
					message: /Duplicate Project id 1/
				},
				{
					label: 'duplicate Task id',
					mutate: (doc) => {
						doc.tasks.push({ ...doc.tasks[0], title: 'Another Task' });
					},
					message: /Duplicate Task id 1/
				},
				{
					label: 'duplicate Tag id',
					mutate: (doc) => {
						doc.tags.push({ ...doc.tags[0], name: 'Another Tag' });
					},
					message: /Duplicate Tag id 1/
				},
				{
					label: 'duplicate checklist item id',
					mutate: (doc) => {
						doc.checklistItems.push({ ...doc.checklistItems[0], text: 'Another item' });
					},
					message: /Duplicate Checklist item id 1/
				},
				{
					label: 'duplicate Area name differing by case',
					mutate: (doc) => {
						doc.areas.push({ id: 99, name: 'work', createdAt: '2026-11-09T09:00:00.000Z' });
					},
					message: /Duplicate Area name "work"/
				},
				{
					label: 'duplicate Tag name differing by case',
					mutate: (doc) => {
						doc.tags.push({ id: 99, name: 'CLIENT' });
					},
					message: /Duplicate Tag name "CLIENT"/
				},
				{
					label: 'duplicate Project name within one Area',
					mutate: (doc) => {
						doc.projects.push({
							id: 99,
							areaId: doc.projects[0].areaId,
							name: 'LAUNCH',
							notes: '',
							completedAt: null,
							createdAt: '2026-11-09T09:00:00.000Z'
						});
					},
					message: /Duplicate Project name "LAUNCH" in Area 1/
				},
				{
					label: 'duplicate Task-Tag link',
					mutate: (doc) => {
						doc.taskTags.push({ ...doc.taskTags[0] });
					},
					message: /Duplicate Task-Tag link for Task 1 and Tag 1/
				},
				{
					label: 'dangling Project areaId',
					mutate: (doc) => {
						doc.projects[0].areaId = 999;
					},
					message: /Project 1 refers to missing Area 999/
				},
				{
					label: 'dangling Task projectId',
					mutate: (doc) => {
						doc.tasks[0].projectId = 999;
					},
					message: /Task 1 refers to missing Project 999/
				},
				{
					label: 'dangling Task-Tag task reference',
					mutate: (doc) => {
						doc.taskTags.push({ taskId: 999, tagId: doc.tags[0].id });
					},
					message: /Task-Tag link refers to missing Task 999/
				},
				{
					label: 'dangling Task-Tag tag reference',
					mutate: (doc) => {
						doc.taskTags.push({ taskId: doc.tasks[0].id, tagId: 999 });
					},
					message: /Task-Tag link refers to missing Tag 999/
				},
				{
					label: 'dangling checklist task reference',
					mutate: (doc) => {
						doc.checklistItems[0].taskId = 999;
					},
					message: /Checklist item 1 refers to missing Task 999/
				}
			];

		for (const { label, mutate, message } of cases) {
			const bad = structuredClone(document);
			mutate(bad);
			const text = JSON.stringify(bad);
			expect(() => validateImport(text), label).toThrowError(DataImportError);
			expect(() => validateImport(text), label).toThrowError(message);
			expect(() => importData(target.db, text), label).toThrowError(DataImportError);
			expect(() => importData(target.db, text), label).toThrowError(message);
		}
		expect(listAreas(target.db).map((area) => area.name)).toEqual(['Keep me']);
	});

	it('rolls back a failed import transaction and leaves existing data untouched', () => {
		const source = freshDatabase();
		seedFullDataset(source.db);
		const document = exportData(source.db, { now: at('2026-12-20T12:00:00.000Z') });

		const target = freshDatabase();
		seedFullDataset(target.db);
		target.client.exec(`
			CREATE TRIGGER fail_import_task
			BEFORE INSERT ON tasks
			WHEN NEW.title = 'Trigger failure'
			BEGIN
				SELECT RAISE(ABORT, 'forced import failure');
			END;
		`);

		const failing = {
			...document,
			exportedAt: '2026-12-21T12:00:00.000Z',
			areas: [
				...document.areas,
				{ id: 99, name: 'New area', createdAt: '2026-12-21T09:00:00.000Z' }
			],
			projects: [
				...document.projects,
				{
					id: 99,
					areaId: 99,
					name: 'New project',
					notes: '',
					completedAt: null,
					createdAt: '2026-12-21T09:00:00.000Z'
				}
			],
			tasks: [
				...document.tasks,
				{
					id: 99,
					projectId: 99,
					title: 'Trigger failure',
					notes: '',
					dueDate: null,
					dueTime: null,
					priority: 'none',
					completedAt: null,
					position: 0,
					createdAt: '2026-12-21T09:00:00.000Z'
				}
			]
		};

		const before = exportData(target.db, { now: at('2026-12-20T12:00:00.000Z') });
		expect(() => importData(target.db, JSON.stringify(failing))).toThrowError(
			/existing data is unchanged/
		);
		expect(exportData(target.db, { now: at('2026-12-20T12:00:00.000Z') })).toEqual(before);
		expect(listAreas(target.db).map((area) => area.name)).toEqual(['Home', 'Work']);
	});
});
