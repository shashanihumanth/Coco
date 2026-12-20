import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { createArea } from '#lib/server/repositories/areas';
import { createProject } from '#lib/server/repositories/projects';
import {
	createInboxTask,
	createTask,
	listInboxTasks,
	listProjectOpenTasks
} from '#lib/server/repositories/tasks';
import { PUT } from '../../src/routes/api/tasks/reorder/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface ReorderedTaskPayload {
	id: number;
	title: string;
	position: number;
}

type EndpointPayload =
	| { ok: true; tasks: ReorderedTaskPayload[] }
	| { ok: false; error: { message: string; fields: Record<string, string> } };

function expectReordered(
	payload: EndpointPayload
): asserts payload is { ok: true; tasks: ReorderedTaskPayload[] } {
	if (!payload.ok) {
		throw new Error(`expected reordered Tasks, got ${JSON.stringify(payload.error)}`);
	}
}

function expectRejected(
	payload: EndpointPayload
): asserts payload is { ok: false; error: { message: string; fields: Record<string, string> } } {
	if (payload.ok) {
		throw new Error(`expected a rejection, got ${JSON.stringify(payload.tasks)}`);
	}
}

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-order-endpoint-'));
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

async function put(body: unknown): Promise<{ status: number; payload: EndpointPayload }> {
	const request = new Request('http://127.0.0.1/api/tasks/reorder', {
		method: 'PUT',
		headers: { 'content-type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});

	const response = await PUT({ request } as Parameters<typeof PUT>[0]);
	return { status: response.status, payload: await response.json() };
}

describe('PUT /api/tasks/reorder', () => {
	it('reorders Inbox Tasks and returns the rebalanced order', async () => {
		const { db } = getDatabase();
		const first = createInboxTask(db, { title: 'First' });
		const second = createInboxTask(db, { title: 'Second' });
		const third = createInboxTask(db, { title: 'Third' });

		const { status, payload } = await put({ taskIds: [third.id, first.id, second.id] });

		expect(status).toBe(200);
		expectReordered(payload);
		expect(payload.tasks.map((task) => task.title)).toEqual(['Third', 'First', 'Second']);
		expect(payload.tasks.map((task) => task.position)).toEqual([0, 1, 2]);
		expect(listInboxTasks(getDatabase().db).map((task) => task.title)).toEqual([
			'Third',
			'First',
			'Second'
		]);
	});

	it('reorders Project Tasks when projectId is supplied', async () => {
		const { db } = getDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		const first = createTask(db, { title: 'First', projectId: project.id });
		const second = createTask(db, { title: 'Second', projectId: project.id });

		const { status, payload } = await put({
			projectId: project.id,
			taskIds: [second.id, first.id]
		});

		expect(status).toBe(200);
		expectReordered(payload);
		expect(listProjectOpenTasks(db, project.id).map((task) => task.title)).toEqual([
			'Second',
			'First'
		]);
	});

	it('rejects a malformed body, invalid order, and missing Project with field errors', async () => {
		const { db } = getDatabase();
		const area = createArea(db, { name: 'Client A' });
		const project = createProject(db, { areaId: area.id, name: 'Website' });
		const first = createInboxTask(db, { title: 'First' });
		const second = createInboxTask(db, { title: 'Second' });
		const projectTask = createTask(db, { title: 'Project Task', projectId: project.id });

		const badJson = await put('not json');
		expect(badJson.status).toBe(400);

		const missing = await put({});
		expect(missing.status).toBe(400);
		expectRejected(missing.payload);
		expect(missing.payload.error.fields.taskIds).toBeTruthy();

		const duplicated = await put({ taskIds: [first.id, first.id] });
		expect(duplicated.status).toBe(400);
		expectRejected(duplicated.payload);
		expect(duplicated.payload.error.fields.taskIds).toBe(
			'Task order must include every open Task in this list exactly once.'
		);

		const foreign = await put({ taskIds: [first.id, second.id, projectTask.id] });
		expect(foreign.status).toBe(400);
		expectRejected(foreign.payload);
		expect(foreign.payload.error.fields.taskIds).toBe(
			'Task order must include every open Task in this list exactly once.'
		);

		const missingProject = await put({ projectId: 999, taskIds: [projectTask.id] });
		expect(missingProject.status).toBe(400);
		expectRejected(missingProject.payload);
		expect(missingProject.payload.error.fields.projectId).toBe('That Project could not be found.');

		expect(listInboxTasks(db).map((task) => task.id)).toEqual([first.id, second.id]);
	});
});
