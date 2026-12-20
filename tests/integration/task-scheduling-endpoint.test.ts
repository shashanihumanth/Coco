import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { createInboxTask, listInboxTasks } from '#lib/server/repositories/tasks';
import { POST as createPost } from '../../src/routes/api/tasks/+server';
import { PATCH } from '../../src/routes/api/tasks/[id]/+server';
import { POST as completePost } from '../../src/routes/api/tasks/[id]/complete/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface TaskPayload {
	id: number;
	title: string;
	dueDate: string | null;
	dueTime: string | null;
	priority: string;
	completedAt: string | null;
}

type EndpointPayload =
	| { ok: true; task: TaskPayload }
	| { ok: false; error: { message: string; fields: Record<string, string> } };

function jsonRequest(url: string, method: string, body?: unknown): Request {
	return new Request(url, {
		method,
		headers: body === undefined ? {} : { 'content-type': 'application/json' },
		body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
	});
}

async function patch(
	id: number | string,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await PATCH({
		request: jsonRequest(`http://127.0.0.1/api/tasks/${id}`, 'PATCH', body),
		params: { id: String(id) }
	} as Parameters<typeof PATCH>[0]);
	return { status: response.status, payload: await response.json() };
}

async function create(body: unknown): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await createPost({
		request: jsonRequest('http://127.0.0.1/api/tasks', 'POST', body)
	} as Parameters<typeof createPost>[0]);
	return { status: response.status, payload: await response.json() };
}

function expectRejected(
	payload: EndpointPayload
): asserts payload is { ok: false; error: { message: string; fields: Record<string, string> } } {
	if ('error' in payload) return;
	throw new Error(`expected a rejection, got ${JSON.stringify(payload)}`);
}

function expectTask(payload: EndpointPayload): asserts payload is { ok: true; task: TaskPayload } {
	if ('task' in payload) return;
	throw new Error(`expected a Task, got ${JSON.stringify(payload)}`);
}

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-scheduling-endpoint-'));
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

function seed(title: string, dueDate?: string): number {
	const { db } = getDatabase();
	return createInboxTask(db, { title, dueDate }).id;
}

describe('Task scheduling endpoints', () => {
	it('POST captures a Task with the Today default due date', async () => {
		const { status, payload } = await create({ title: 'From Today', dueDate: '2026-03-10' });
		expect(status).toBe(201);
		expectTask(payload);
		expect(payload.task.dueDate).toBe('2026-03-10');
		expect(payload.task.dueTime).toBeNull();
		expect(payload.task.priority).toBe('none');
	});

	it('POST rejects an invalid due date with a field error and saves nothing', async () => {
		const { status, payload } = await create({ title: 'Bad date', dueDate: '2026-02-30' });
		expect(status).toBe(400);
		expectRejected(payload);
		expect(payload.error.fields.dueDate).toBe('Choose a valid due date.');
		expect(listInboxTasks(getDatabase().db)).toEqual([]);
	});

	it('PATCH sets, edits, and clears due date, time, and Priority', async () => {
		const id = seed('Schedule me');

		const set = await patch(id, {
			dueDate: '2026-03-10',
			dueTime: '15:30',
			priority: 'high'
		});
		expect(set.status).toBe(200);
		expectTask(set.payload);
		expect(set.payload.task).toMatchObject({
			dueDate: '2026-03-10',
			dueTime: '15:30',
			priority: 'high'
		});

		const edit = await patch(id, { dueDate: '2026-03-12', dueTime: null, priority: 'medium' });
		expect(edit.status).toBe(200);
		expectTask(edit.payload);
		expect(edit.payload.task).toMatchObject({
			dueDate: '2026-03-12',
			dueTime: null,
			priority: 'medium'
		});

		const clear = await patch(id, { dueDate: null, dueTime: null, priority: 'none' });
		expect(clear.status).toBe(200);
		expectTask(clear.payload);
		expect(clear.payload.task).toMatchObject({
			dueDate: null,
			dueTime: null,
			priority: 'none'
		});
		expect(listInboxTasks(getDatabase().db)[0]).toMatchObject({
			dueDate: null,
			dueTime: null,
			priority: 'none'
		});
	});

	it('PATCH rejects invalid scheduling fields and completed Tasks', async () => {
		const id = seed('Guard me');

		const badDate = await patch(id, { dueDate: '2026-13-01' });
		expect(badDate.status).toBe(400);
		expectRejected(badDate.payload);
		expect(badDate.payload.error.fields.dueDate).toBe('Choose a valid due date.');

		const badTime = await patch(id, { dueDate: '2026-03-10', dueTime: '25:00' });
		expect(badTime.status).toBe(400);
		expectRejected(badTime.payload);
		expect(badTime.payload.error.fields.dueTime).toBe('Choose a valid time.');

		const timeOnly = await patch(id, { dueDate: null, dueTime: '15:00' });
		expect(timeOnly.status).toBe(400);
		expectRejected(timeOnly.payload);
		expect(timeOnly.payload.error.fields.dueTime).toBe('Set a due date before adding a time.');

		const badPriority = await patch(id, { priority: 'urgent' });
		expect(badPriority.status).toBe(400);
		expectRejected(badPriority.payload);
		expect(badPriority.payload.error.fields.priority).toBe('Choose None, Low, Medium, or High.');

		const response = await completePost({
			request: jsonRequest(`http://127.0.0.1/api/tasks/${id}/complete`, 'POST'),
			params: { id: String(id) }
		} as Parameters<typeof completePost>[0]);
		expect(response.status).toBe(200);

		const readOnly = await patch(id, { priority: 'high' });
		expect(readOnly.status).toBe(409);
		expectRejected(readOnly.payload);
	});
});
