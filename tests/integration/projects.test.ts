import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
	applyMigrations,
	openCocoDatabase,
	type OpenCocoDatabase
} from '#lib/server/db/connection';
import { createArea } from '#lib/server/repositories/areas';
import {
	ProjectNameConflictError,
	ProjectNotFoundError,
	ProjectStateError,
	ProjectValidationError,
	completeProject,
	createProject,
	deleteProject,
	getProject,
	getProjectDeleteCounts,
	listAreaProjects,
	listCompletedProjects,
	listPaletteProjects,
	listSidebarAreas,
	reopenProject,
	updateProject
} from '#lib/server/repositories/projects';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];
const handles: OpenCocoDatabase[] = [];

function freshDatabase(): OpenCocoDatabase {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-projects-'));
	tempDirs.push(dir);
	const handle = openCocoDatabase(path.join(dir, 'coco.db'));
	handles.push(handle);
	applyMigrations(handle.client, migrationsFolder);
	return handle;
}

function seedTask(
	client: Database.Database,
	input: {
		projectId: number | null;
		title: string;
		position: number;
		completedAt?: string | null;
		now?: string;
	}
): number {
	const now = input.now ?? '2026-01-01T00:00:00.000Z';
	return Number(
		client
			.prepare(
				`INSERT INTO tasks (project_id, title, completed_at, position, created_at)
				 VALUES (?, ?, ?, ?, ?)`
			)
			.run(input.projectId, input.title, input.completedAt ?? null, input.position, now)
			.lastInsertRowid
	);
}

afterEach(() => {
	for (const handle of handles.splice(0)) {
		handle.client.close();
	}
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('Projects repository', () => {
	it('creates Projects in an Area and lists them alphabetically with task counts', () => {
		const { db, client } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });

		const beta = createProject(db, { areaId: area.id, name: '  Beta  ' });
		const alpha = createProject(db, { areaId: area.id, name: 'alpha' });
		seedTask(client, { projectId: beta.id, title: 'Open one', position: 0 });
		seedTask(client, { projectId: beta.id, title: 'Open two', position: 1 });
		seedTask(client, {
			projectId: beta.id,
			title: 'Finished',
			position: 2,
			completedAt: '2026-01-02T00:00:00.000Z'
		});

		expect(beta).toMatchObject({ areaId: area.id, name: 'Beta', notes: '', completedAt: null });
		const projects = listAreaProjects(db, area.id);
		expect(projects.map((project) => project.name)).toEqual(['alpha', 'Beta']);
		expect(projects[1]).toMatchObject({
			id: beta.id,
			openTaskCount: 2,
			completedTaskCount: 1,
			taskCount: 3
		});
		expect(alpha.id).toBeGreaterThan(0);
	});

	it('enforces per-Area case-insensitive unique names and validates input', () => {
		const { db } = freshDatabase();
		const firstArea = createArea(db, { name: 'Client A' });
		const secondArea = createArea(db, { name: 'Client B' });

		createProject(db, { areaId: firstArea.id, name: 'Website' });
		createProject(db, { areaId: secondArea.id, name: 'Website' });

		expect(() => createProject(db, { areaId: firstArea.id, name: '  website  ' })).toThrow(
			ProjectNameConflictError
		);
		expect(() => createProject(db, { areaId: firstArea.id, name: '   ' })).toThrow(
			ProjectValidationError
		);
		try {
			createProject(db, { areaId: 999, name: 'Orphan' });
			throw new Error('expected a missing Area to be rejected');
		} catch (error) {
			expect(error).toBeInstanceOf(ProjectValidationError);
			expect((error as ProjectValidationError).field).toBe('areaId');
		}
	});

	it('renames a Project, edits notes, moves it between Areas, and rejects conflicts', () => {
		const { db } = freshDatabase();
		const firstArea = createArea(db, { name: 'Client A' });
		const secondArea = createArea(db, { name: 'Client B' });
		const project = createProject(db, { areaId: firstArea.id, name: 'Website' });
		createProject(db, { areaId: secondArea.id, name: 'Launch' });

		expect(() => createProject(db, { areaId: firstArea.id, name: 'Website' })).toThrow(
			ProjectNameConflictError
		);
		expect(() =>
			updateProject(db, project.id, { name: '  Site  ', notes: '# Plan\n\n- Ship it' })
		).not.toThrow();
		expect(getProject(db, project.id)).toMatchObject({
			name: 'Site',
			notes: '# Plan\n\n- Ship it',
			areaId: firstArea.id
		});

		const moved = updateProject(db, project.id, { areaId: secondArea.id });
		expect(moved.areaId).toBe(secondArea.id);

		createProject(db, { areaId: firstArea.id, name: 'Site' });
		expect(() => updateProject(db, project.id, { areaId: firstArea.id })).toThrow(
			ProjectNameConflictError
		);
		expect(() => updateProject(db, project.id, { areaId: 999 })).toThrow(ProjectValidationError);
		expect(() => updateProject(db, 999, { name: 'Missing' })).toThrow(ProjectNotFoundError);
		expect(() => updateProject(db, project.id, { name: '   ' })).toThrow(ProjectValidationError);
	});

	it('conflicts when a move would duplicate a Project name in the destination Area', () => {
		const { db } = freshDatabase();
		const firstArea = createArea(db, { name: 'Client A' });
		const secondArea = createArea(db, { name: 'Client B' });
		const moving = createProject(db, { areaId: firstArea.id, name: 'Website' });
		createProject(db, { areaId: secondArea.id, name: ' website ' });

		expect(() => updateProject(db, moving.id, { areaId: secondArea.id })).toThrow(
			ProjectNameConflictError
		);
		expect(getProject(db, moving.id)?.areaId).toBe(firstArea.id);
	});

	it('completes a Project and its open Tasks together, leaving earlier Completed Tasks untouched', () => {
		const { db, client } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		const earlier = '2026-01-02T08:00:00.000Z';
		const openOne = seedTask(client, {
			projectId: project.id,
			title: 'Open one',
			position: 0,
			completedAt: earlier
		});
		const openTwo = seedTask(client, { projectId: project.id, title: 'Open two', position: 1 });
		const openThree = seedTask(client, { projectId: project.id, title: 'Open three', position: 2 });

		const completedAt = new Date('2026-01-03T10:00:00.000Z');
		const completed = completeProject(db, project.id, { now: completedAt });
		expect(completed.completedAt).toBe(completedAt.toISOString());

		const rows = client.prepare('SELECT id, completed_at FROM tasks ORDER BY id').all() as Array<{
			id: number;
			completed_at: string | null;
		}>;
		const byId = new Map(rows.map((row) => [row.id, row.completed_at]));
		expect(byId.get(openOne)).toBe(earlier);
		expect(byId.get(openTwo)).toBe(completedAt.toISOString());
		expect(byId.get(openThree)).toBe(completedAt.toISOString());
		expect(() => completeProject(db, project.id)).toThrow(ProjectStateError);
		expect(() => completeProject(db, 999)).toThrow(ProjectNotFoundError);
	});

	it('reopening a Project leaves its Tasks Completed', () => {
		const { db, client } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		const taskId = seedTask(client, { projectId: project.id, title: 'Open', position: 0 });
		completeProject(db, project.id, { now: new Date('2026-01-03T10:00:00.000Z') });

		const reopened = reopenProject(db, project.id);
		expect(reopened.completedAt).toBeNull();
		const task = client.prepare('SELECT completed_at FROM tasks WHERE id = ?').get(taskId) as {
			completed_at: string | null;
		};
		expect(task.completed_at).toBe('2026-01-03T10:00:00.000Z');
		expect(() => reopenProject(db, project.id)).toThrow(ProjectStateError);
		expect(() => reopenProject(db, 999)).toThrow(ProjectNotFoundError);
	});

	it('counts and deletes a Project with cascading Tasks', () => {
		const { db, client } = freshDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		seedTask(client, { projectId: project.id, title: 'Open one', position: 0 });
		seedTask(client, { projectId: project.id, title: 'Open two', position: 1 });
		seedTask(client, {
			projectId: project.id,
			title: 'Completed',
			position: 2,
			completedAt: '2026-01-02T00:00:00.000Z'
		});
		seedTask(client, { projectId: null, title: 'Inbox stays', position: 0 });

		expect(getProjectDeleteCounts(db, project.id)).toEqual({
			tasks: 3,
			openTasks: 2,
			completedTasks: 1
		});
		expect(() => getProjectDeleteCounts(db, 999)).toThrow(ProjectNotFoundError);

		deleteProject(db, project.id);

		expect(getProject(db, project.id)).toBeNull();
		expect(client.prepare('SELECT COUNT(*) AS count FROM tasks').get()).toEqual({ count: 1 });
		expect(() => deleteProject(db, project.id)).toThrow(ProjectNotFoundError);
	});

	it('lists sidebar Areas with active Projects alphabetically and hides completed Projects', () => {
		const { db } = freshDatabase();
		const betaArea = createArea(db, { name: 'Beta' });
		const alphaArea = createArea(db, { name: 'alpha' });
		createProject(db, { areaId: betaArea.id, name: 'Zulu' });
		createProject(db, { areaId: betaArea.id, name: 'alpha project' });
		const finished = createProject(db, { areaId: betaArea.id, name: 'Finished' });
		completeProject(db, finished.id);
		createProject(db, { areaId: alphaArea.id, name: 'Only' });

		const sidebar = listSidebarAreas(db);
		expect(sidebar.map((area) => area.name)).toEqual(['alpha', 'Beta']);
		expect(sidebar[1].projects.map((project) => project.name)).toEqual(['alpha project', 'Zulu']);
		expect(sidebar[0].projects.map((project) => project.name)).toEqual(['Only']);

		const paletteProjects = listPaletteProjects(db);
		expect(paletteProjects.map((project) => project.name)).toEqual([
			'Only',
			'alpha project',
			'Finished',
			'Zulu'
		]);
		expect(
			paletteProjects.find((project) => project.name === 'Finished')?.completedAt
		).not.toBeNull();
	});

	it('lists completed Projects newest completion first with their Area name', () => {
		const { db } = freshDatabase();
		const firstArea = createArea(db, { name: 'Client A' });
		const secondArea = createArea(db, { name: 'Client B' });
		const first = createProject(db, { areaId: firstArea.id, name: 'First' });
		const second = createProject(db, { areaId: secondArea.id, name: 'Second' });
		completeProject(db, first.id, { now: new Date('2026-01-03T10:00:00.000Z') });
		completeProject(db, second.id, { now: new Date('2026-01-04T10:00:00.000Z') });

		const completed = listCompletedProjects(db);
		expect(completed.map((project) => project.name)).toEqual(['Second', 'First']);
		expect(completed.map((project) => project.areaName)).toEqual(['Client B', 'Client A']);
		expect(completed[0].completedAt).toBe('2026-01-04T10:00:00.000Z');
	});
});
