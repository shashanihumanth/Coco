import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { createArea } from '#lib/server/repositories/areas';
import { createProject } from '#lib/server/repositories/projects';
import {
	completeTask,
	createInboxTask,
	createTask as createProjectTask,
	listInboxTasks,
	listProjectOpenTasks
} from '#lib/server/repositories/tasks';
import { POST as createTaskPost } from '../../src/routes/api/tasks/+server';
import { PATCH as patchTask } from '../../src/routes/api/tasks/[id]/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface TaskPayload {
	id: number;
	projectId: number | null;
	title: string;
	notes: string;
	completedAt: string | null;
	position: number;
}

type EndpointPayload =
	| { ok: true; task: TaskPayload }
	| { ok: false; error: { message: string; fields: Record<string, string> } };

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-task-projects-endpoint-'));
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

async function postTask(body: unknown): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await createTaskPost({
		request: requestTo('http://127.0.0.1/api/tasks', 'POST', body)
	} as Parameters<typeof createTaskPost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function patch(
	id: number | string,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await patchTask({
		request: requestTo(`http://127.0.0.1/api/tasks/${id}`, 'PATCH', body),
		params: { id: String(id) }
	} as Parameters<typeof patchTask>[0]);
	return { status: response.status, payload: await response.json() };
}

function expectTask(payload: EndpointPayload): asserts payload is { ok: true; task: TaskPayload } {
	if (!('task' in payload)) {
		throw new Error(`expected a Task, got ${JSON.stringify(payload)}`);
	}
}

function expectRejected(
	payload: EndpointPayload
): asserts payload is { ok: false; error: { message: string; fields: Record<string, string> } } {
	if (!('error' in payload)) {
		throw new Error(`expected a rejection, got ${JSON.stringify(payload)}`);
	}
}

describe('Task endpoints with Projects', () => {
	it('POST /api/tasks captures into the given Project and rejects a missing Project', async () => {
		const { db } = getDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });

		const created = await postTask({ title: '  Draft copy  ', projectId: project.id });
		expect(created.status).toBe(201);
		expectTask(created.payload);
		expect(created.payload.task.projectId).toBe(project.id);
		expect(created.payload.task.title).toBe('Draft copy');
		expect(listProjectOpenTasks(db, project.id).map((task) => task.title)).toEqual(['Draft copy']);
		expect(listInboxTasks(db)).toEqual([]);

		const missing = await postTask({ title: 'Orphan', projectId: 999 });
		expect(missing.status).toBe(400);
		expectRejected(missing.payload);
		expect(missing.payload.error.fields.projectId).toBeTruthy();

		const invalid = await postTask({ title: 'Bad id', projectId: 'abc' });
		expect(invalid.status).toBe(400);
		expectRejected(invalid.payload);
		expect(listProjectOpenTasks(db, project.id)).toHaveLength(1);
	});

	it('PATCH /api/tasks/:id moves a Task between Projects and the Inbox', async () => {
		const { db } = getDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		createProject(db, { areaId: area.id, name: 'Launch' });
		const inbox = createInboxTask(db, { title: 'Inbox Task' });
		createInboxTask(db, { title: 'Stays in Inbox' });
		createTaskForProject(project.id, 'Project Task');

		const movedIn = await patch(inbox.id, { projectId: project.id });
		expect(movedIn.status).toBe(200);
		expectTask(movedIn.payload);
		expect(movedIn.payload.task.projectId).toBe(project.id);
		expect(listInboxTasks(db).map((task) => task.title)).toEqual(['Stays in Inbox']);
		expect(listProjectOpenTasks(db, project.id).map((task) => task.title)).toEqual([
			'Project Task',
			'Inbox Task'
		]);

		const movedOut = await patch(inbox.id, { projectId: null });
		expect(movedOut.status).toBe(200);
		expectTask(movedOut.payload);
		expect(movedOut.payload.task.projectId).toBeNull();
		expect(listInboxTasks(db).map((task) => task.title)).toEqual(['Stays in Inbox', 'Inbox Task']);
	});

	it('rejects moving to a missing Project and editing a completed Task', async () => {
		const { db } = getDatabase();
		const task = createInboxTask(db, { title: 'Open Task' });
		const completed = createInboxTask(db, { title: 'Finished' });
		completeTask(db, completed.id);

		const missing = await patch(task.id, { projectId: 999 });
		expect(missing.status).toBe(400);
		expectRejected(missing.payload);
		expect(missing.payload.error.fields.projectId).toBeTruthy();

		const readOnly = await patch(completed.id, { projectId: null });
		expect(readOnly.status).toBe(409);
		expectRejected(readOnly.payload);

		const empty = await patch(task.id, {});
		expect(empty.status).toBe(400);
		expectRejected(empty.payload);
	});
});

function createTaskForProject(projectId: number, title: string): number {
	const { db } = getDatabase();
	return createProjectTask(db, { title, projectId }).id;
}
