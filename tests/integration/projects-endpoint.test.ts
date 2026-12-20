import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { createArea, listAreas } from '#lib/server/repositories/areas';
import {
	createProject as seedProject,
	getProject,
	listCompletedProjects,
	listSidebarAreas
} from '#lib/server/repositories/projects';
import {
	createTask,
	listProjectCompletedTasks,
	listProjectOpenTasks
} from '#lib/server/repositories/tasks';
import { POST as createProjectPost } from '../../src/routes/api/projects/+server';
import {
	DELETE as deleteProject,
	PATCH as patchProject
} from '../../src/routes/api/projects/[id]/+server';
import { POST as completeProjectPost } from '../../src/routes/api/projects/[id]/complete/+server';
import { POST as reopenProjectPost } from '../../src/routes/api/projects/[id]/reopen/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface ProjectPayload {
	id: number;
	areaId: number;
	name: string;
	notes: string;
	completedAt: string | null;
}

type EndpointPayload =
	| { ok: true; project: ProjectPayload }
	| { ok: true }
	| { ok: false; error: { message: string; fields: Record<string, string> } };

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-project-endpoint-'));
	tempDirs.push(dir);
	previousDataDir = process.env.COCO_DATA_DIR;
	process.env.COCO_DATA_DIR = dir;
});

afterEach(() => {
	closeDatabase();
	if (previousDataDir === undefined) {
		delete process.env.COCO_DATA_DIR;
	} else {
		process.env.COCO_DATA_DIR = previousDataDir;
	}
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

function requestTo(url: string, method: string, body?: unknown): Request {
	return new Request(url, {
		method,
		headers: body === undefined ? {} : { 'content-type': 'application/json' },
		body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
	});
}

async function createProject(body: unknown): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await createProjectPost({
		request: requestTo('http://127.0.0.1/api/projects', 'POST', body)
	} as Parameters<typeof createProjectPost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function updateProject(
	id: number | string,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await patchProject({
		request: requestTo(`http://127.0.0.1/api/projects/${id}`, 'PATCH', body),
		params: { id: String(id) }
	} as Parameters<typeof patchProject>[0]);
	return { status: response.status, payload: await response.json() };
}

async function removeProject(
	id: number | string
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await deleteProject({
		request: requestTo(`http://127.0.0.1/api/projects/${id}`, 'DELETE'),
		params: { id: String(id) }
	} as Parameters<typeof deleteProject>[0]);
	return { status: response.status, payload: await response.json() };
}

async function completeProject(
	id: number | string
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await completeProjectPost({
		request: requestTo(`http://127.0.0.1/api/projects/${id}/complete`, 'POST'),
		params: { id: String(id) }
	} as Parameters<typeof completeProjectPost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function reopenProject(
	id: number | string
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await reopenProjectPost({
		request: requestTo(`http://127.0.0.1/api/projects/${id}/reopen`, 'POST'),
		params: { id: String(id) }
	} as Parameters<typeof reopenProjectPost>[0]);
	return { status: response.status, payload: await response.json() };
}

function expectProject(
	payload: EndpointPayload
): asserts payload is { ok: true; project: ProjectPayload } {
	if (!('project' in payload)) {
		throw new Error(`expected a Project, got ${JSON.stringify(payload)}`);
	}
}

function expectRejected(
	payload: EndpointPayload
): asserts payload is { ok: false; error: { message: string; fields: Record<string, string> } } {
	if (!('error' in payload)) {
		throw new Error(`expected a rejection, got ${JSON.stringify(payload)}`);
	}
}

describe('Project endpoints', () => {
	it('POST /api/projects creates a trimmed Project and rejects invalid or duplicate names', async () => {
		const { db } = getDatabase();
		const area = createArea(db, { name: 'Client A' });
		const otherArea = createArea(db, { name: 'Client B' });

		const created = await createProject({ areaId: area.id, name: '  Website  ' });
		expect(created.status).toBe(201);
		expectProject(created.payload);
		expect(created.payload.project).toMatchObject({
			areaId: area.id,
			name: 'Website',
			notes: '',
			completedAt: null
		});

		const duplicate = await createProject({ areaId: area.id, name: 'website' });
		expect(duplicate.status).toBe(409);
		expectRejected(duplicate.payload);

		expect((await createProject({ areaId: otherArea.id, name: 'website' })).status).toBe(201);

		const empty = await createProject({ areaId: area.id, name: '   ' });
		expect(empty.status).toBe(400);
		expectRejected(empty.payload);
		expect(empty.payload.error.fields.name).toBe('Give the Project a name before saving.');

		const missingArea = await createProject({ areaId: 999, name: 'Orphan' });
		expect(missingArea.status).toBe(400);
		expectRejected(missingArea.payload);
		expect(missingArea.payload.error.fields.areaId).toBeTruthy();

		const badJson = await createProject('not json');
		expect(badJson.status).toBe(400);
	});

	it('PATCH /api/projects/:id renames, notes, and moves a Project with validation', async () => {
		const { db } = getDatabase();
		const firstArea = createArea(db, { name: 'Client A' });
		const secondArea = createArea(db, { name: 'Client B' });
		const created = await createProject({ areaId: firstArea.id, name: 'Website' });
		expectProject(created.payload);
		seedProject(db, { areaId: secondArea.id, name: 'Site' });

		const updated = await updateProject(created.payload.project.id, {
			name: '  Site  ',
			notes: '# Notes\n\n- One',
			areaId: secondArea.id
		});
		expect(updated.status).toBe(409);
		expectRejected(updated.payload);

		const renamed = await updateProject(created.payload.project.id, {
			name: '  Landing  ',
			notes: '# Notes\n\n- One',
			areaId: firstArea.id
		});
		expect(renamed.status).toBe(200);
		expectProject(renamed.payload);
		expect(renamed.payload.project).toMatchObject({
			name: 'Landing',
			notes: '# Notes\n\n- One',
			areaId: firstArea.id
		});

		const moved = await updateProject(created.payload.project.id, { areaId: secondArea.id });
		expect(moved.status).toBe(200);
		expectProject(moved.payload);
		expect(moved.payload.project.areaId).toBe(secondArea.id);

		const emptyBody = await updateProject(created.payload.project.id, {});
		expect(emptyBody.status).toBe(400);
		expectRejected(emptyBody.payload);

		const emptyName = await updateProject(created.payload.project.id, { name: '  ' });
		expect(emptyName.status).toBe(400);
		expect(emptyName.payload).toMatchObject({
			ok: false,
			error: { fields: { name: 'Give the Project a name before saving.' } }
		});

		const missingArea = await updateProject(created.payload.project.id, { areaId: 999 });
		expect(missingArea.status).toBe(400);
		expectRejected(missingArea.payload);
		expect(missingArea.payload.error.fields.areaId).toBeTruthy();

		expect((await updateProject(999, { name: 'Missing' })).status).toBe(404);
		expect((await updateProject('abc', { name: 'Missing' })).status).toBe(404);
	});

	it('complete and reopen endpoints cascade and preserve Completed status', async () => {
		const { db } = getDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = seedProject(db, { areaId: area.id, name: 'Website' });
		createTask(db, { title: 'First', projectId: project.id });
		createTask(db, { title: 'Second', projectId: project.id });

		const completed = await completeProject(project.id);
		expect(completed.status).toBe(200);
		expectProject(completed.payload);
		expect(completed.payload.project.completedAt).toBeTruthy();

		expect(listProjectOpenTasks(db, project.id)).toEqual([]);
		expect(listProjectCompletedTasks(db, project.id)).toHaveLength(2);
		expect(listCompletedProjects(db).map((item) => item.name)).toEqual(['Website']);
		expect(listSidebarAreas(db)[0].projects).toEqual([]);
		expect((await completeProject(project.id)).status).toBe(409);
		expect((await completeProject(999)).status).toBe(404);
		expect((await completeProject('abc')).status).toBe(404);

		const reopened = await reopenProject(project.id);
		expect(reopened.status).toBe(200);
		expectProject(reopened.payload);
		expect(reopened.payload.project.completedAt).toBeNull();
		expect(listProjectCompletedTasks(db, project.id)).toHaveLength(2);
		expect(listSidebarAreas(db)[0].projects.map((item) => item.name)).toEqual(['Website']);
		expect((await reopenProject(project.id)).status).toBe(409);
		expect((await reopenProject(999)).status).toBe(404);
	});

	it('DELETE /api/projects/:id cascades to Tasks and rejects missing ids', async () => {
		const { db, client } = getDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = seedProject(db, { areaId: area.id, name: 'Website' });
		createTask(db, { title: 'Project Task', projectId: project.id });
		createTask(db, { title: 'Inbox Task' });

		const removed = await removeProject(project.id);
		expect(removed.status).toBe(200);
		expect(removed.payload).toEqual({ ok: true });
		expect(getProject(db, project.id)).toBeNull();
		expect(client.prepare('SELECT COUNT(*) AS count FROM tasks').get()).toEqual({ count: 1 });
		expect(listAreas(db)).toHaveLength(1);
		expect((await removeProject(project.id)).status).toBe(404);
	});
});
