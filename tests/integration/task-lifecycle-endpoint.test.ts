import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import {
	createInboxTask,
	listCompletedTasks,
	listInboxTasks
} from '#lib/server/repositories/tasks';
import { DELETE, PATCH } from '../../src/routes/api/tasks/[id]/+server';
import { POST as completePost } from '../../src/routes/api/tasks/[id]/complete/+server';
import { POST as reopenPost } from '../../src/routes/api/tasks/[id]/reopen/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface TaskPayload {
	id: number;
	title: string;
	notes: string;
	completedAt: string | null;
	position: number;
}

type EndpointPayload =
	| { ok: true; task: TaskPayload }
	| { ok: false; error: { message: string; fields: Record<string, string> } }
	| { ok: true };

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-lifecycle-endpoint-'));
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

function requestTo(id: string, method: string, body?: unknown): Request {
	return new Request(`http://127.0.0.1/api/tasks/${id}`, {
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
		request: requestTo(String(id), 'PATCH', body),
		params: { id: String(id) }
	} as Parameters<typeof PATCH>[0]);
	return { status: response.status, payload: await response.json() };
}

async function complete(
	id: number | string
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await completePost({
		request: requestTo(String(id), 'POST'),
		params: { id: String(id) }
	} as Parameters<typeof completePost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function reopen(id: number | string): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await reopenPost({
		request: requestTo(String(id), 'POST'),
		params: { id: String(id) }
	} as Parameters<typeof reopenPost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function remove(id: number | string): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await DELETE({
		request: requestTo(String(id), 'DELETE'),
		params: { id: String(id) }
	} as Parameters<typeof DELETE>[0]);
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

function seed(title: string): number {
	const { db } = getDatabase();
	return createInboxTask(db, { title }).id;
}

describe('Task detail and lifecycle endpoints', () => {
	it('PATCH saves a trimmed title and a Markdown note', async () => {
		const id = seed('Old title');
		const { status, payload } = await patch(id, {
			title: '  New title  ',
			notes: '# Notes\n\n- One\n- Two'
		});

		expect(status).toBe(200);
		expectTask(payload);
		expect(payload.task.title).toBe('New title');
		expect(payload.task.notes).toBe('# Notes\n\n- One\n- Two');

		const { db } = getDatabase();
		expect(listInboxTasks(db)[0]).toMatchObject({
			title: 'New title',
			notes: '# Notes\n\n- One\n- Two'
		});
	});

	it('PATCH rejects an empty title and empty update bodies without saving', async () => {
		const id = seed('Keep me');
		const emptyTitle = await patch(id, { title: '   ' });
		expect(emptyTitle.status).toBe(400);
		expectRejected(emptyTitle.payload);
		expect(emptyTitle.payload.error.fields.title).toBe('Give the Task a title before saving.');

		const emptyBody = await patch(id, {});
		expect(emptyBody.status).toBe(400);
		expectRejected(emptyBody.payload);

		const badJson = await patch(id, 'not json');
		expect(badJson.status).toBe(400);

		const { db } = getDatabase();
		expect(listInboxTasks(db)[0].title).toBe('Keep me');
	});

	it('PATCH rejects missing or invalid Task ids and completed Tasks', async () => {
		expect((await patch(999, { title: 'Missing' })).status).toBe(404);
		expect((await patch('abc', { title: 'Missing' })).status).toBe(404);

		const id = seed('Done soon');
		await complete(id);
		const readOnly = await patch(id, { title: 'Changed' });
		expect(readOnly.status).toBe(409);
		expectRejected(readOnly.payload);
		expect(readOnly.payload.error.message).toBe('Completed Tasks are read-only until reopened.');
	});

	it('complete moves a Task from the Inbox to Completed and rejects repeats', async () => {
		const first = seed('First');
		const second = seed('Second');

		const firstResult = await complete(first);
		expect(firstResult.status).toBe(200);
		expectTask(firstResult.payload);
		expect(firstResult.payload.task.completedAt).toBeTruthy();

		const secondResult = await complete(second);
		expect(secondResult.status).toBe(200);

		const { db } = getDatabase();
		expect(listInboxTasks(db)).toEqual([]);
		expect(listCompletedTasks(db).map((task) => task.title)).toEqual(['Second', 'First']);

		const repeat = await complete(first);
		expect(repeat.status).toBe(409);
		expect((await complete(999)).status).toBe(404);
	});

	it('reopen puts a completed Task back at the end of the Inbox', async () => {
		const first = seed('First');
		seed('Second');
		seed('Third');
		await complete(first);

		const result = await reopen(first);
		expect(result.status).toBe(200);
		expectTask(result.payload);
		expect(result.payload.task.completedAt).toBeNull();

		const { db } = getDatabase();
		expect(listCompletedTasks(db)).toEqual([]);
		expect(listInboxTasks(db).map((task) => task.title)).toEqual(['Second', 'Third', 'First']);

		const second = listInboxTasks(db)[0].id;
		expect((await reopen(second)).status).toBe(409);
		expect((await reopen(999)).status).toBe(404);
	});

	it('DELETE permanently removes a Task and rejects missing ids', async () => {
		const open = seed('Open');
		const completed = seed('Completed');
		await complete(completed);

		const removedOpen = await remove(open);
		expect(removedOpen.status).toBe(200);
		const removedCompleted = await remove(completed);
		expect(removedCompleted.status).toBe(200);

		const { db } = getDatabase();
		expect(listInboxTasks(db)).toEqual([]);
		expect(listCompletedTasks(db)).toEqual([]);
		expect((await remove(open)).status).toBe(404);
	});
});
