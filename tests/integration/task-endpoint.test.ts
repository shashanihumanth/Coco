import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { listInboxTasks } from '#lib/server/repositories/tasks';
import { POST } from '../../src/routes/api/tasks/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface CapturedTaskPayload {
	id: number;
	title: string;
	projectId: number | null;
	completedAt: string | null;
}

type EndpointPayload =
	| { ok: true; task: CapturedTaskPayload }
	| { ok: false; error: { message: string; fields: Record<string, string> } };

function expectCaptured(
	payload: EndpointPayload
): asserts payload is { ok: true; task: CapturedTaskPayload } {
	if (!payload.ok) {
		throw new Error(`expected a captured Task, got ${JSON.stringify(payload.error)}`);
	}
}

function expectRejected(
	payload: EndpointPayload
): asserts payload is { ok: false; error: { message: string; fields: Record<string, string> } } {
	if (payload.ok) {
		throw new Error(`expected a rejection, got ${JSON.stringify(payload.task)}`);
	}
}

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-endpoint-'));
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

async function post(body: unknown): Promise<{ status: number; payload: EndpointPayload }> {
	const request = new Request('http://127.0.0.1/api/tasks', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});

	const response = await POST({ request } as Parameters<typeof POST>[0]);
	return { status: response.status, payload: await response.json() };
}

describe('POST /api/tasks', () => {
	it('captures a Task and returns it', async () => {
		const { status, payload } = await post({ title: '  Draft the brief  ' });

		expect(status).toBe(201);
		expect(payload.ok).toBe(true);
		expectCaptured(payload);
		expect(payload.task.title).toBe('Draft the brief');
		expect(payload.task.projectId).toBeNull();
		expect(payload.task.completedAt).toBeNull();
	});

	it('appends captured Tasks to the end of the Inbox', async () => {
		await post({ title: 'First capture' });
		await post({ title: 'Second capture' });

		const { db } = getDatabase();
		expect(listInboxTasks(db).map((task) => task.title)).toEqual([
			'First capture',
			'Second capture'
		]);
	});

	it('rejects a whitespace-only title with a field error and saves nothing', async () => {
		const { status, payload } = await post({ title: '   ' });

		expect(status).toBe(400);
		expect(payload.ok).toBe(false);
		expectRejected(payload);
		expect(payload.error.fields.title).toBe('Give the Task a title before saving.');

		const { db } = getDatabase();
		expect(listInboxTasks(db)).toEqual([]);
	});

	it('rejects a missing title with a field error', async () => {
		const { status, payload } = await post({});

		expect(status).toBe(400);
		expect(payload.ok).toBe(false);
		expectRejected(payload);
		expect(payload.error.fields.title).toBeTruthy();
	});

	it('rejects a body that is not JSON', async () => {
		const { status, payload } = await post('not json');

		expect(status).toBe(400);
		expect(payload.ok).toBe(false);
	});
});
