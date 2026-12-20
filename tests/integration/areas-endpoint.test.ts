import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { listAreas } from '#lib/server/repositories/areas';
import { createProject } from '#lib/server/repositories/projects';
import { createTask } from '#lib/server/repositories/tasks';
import { POST as createAreaPost } from '../../src/routes/api/areas/+server';
import { DELETE as deleteArea, PATCH as patchArea } from '../../src/routes/api/areas/[id]/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface AreaPayload {
	id: number;
	name: string;
}

type EndpointPayload =
	| { ok: true; area: AreaPayload }
	| { ok: true }
	| { ok: false; error: { message: string; fields: Record<string, string> } };

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-area-endpoint-'));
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

function areaRequest(url: string, method: string, body?: unknown): Request {
	return new Request(url, {
		method,
		headers: body === undefined ? {} : { 'content-type': 'application/json' },
		body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
	});
}

async function createArea(body: unknown): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await createAreaPost({
		request: areaRequest('http://127.0.0.1/api/areas', 'POST', body)
	} as Parameters<typeof createAreaPost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function renameArea(
	id: number | string,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await patchArea({
		request: areaRequest(`http://127.0.0.1/api/areas/${id}`, 'PATCH', body),
		params: { id: String(id) }
	} as Parameters<typeof patchArea>[0]);
	return { status: response.status, payload: await response.json() };
}

async function removeArea(
	id: number | string
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await deleteArea({
		request: areaRequest(`http://127.0.0.1/api/areas/${id}`, 'DELETE'),
		params: { id: String(id) }
	} as Parameters<typeof deleteArea>[0]);
	return { status: response.status, payload: await response.json() };
}

function expectArea(payload: EndpointPayload): asserts payload is { ok: true; area: AreaPayload } {
	if (!('area' in payload)) {
		throw new Error(`expected an Area, got ${JSON.stringify(payload)}`);
	}
}

function expectRejected(
	payload: EndpointPayload
): asserts payload is { ok: false; error: { message: string; fields: Record<string, string> } } {
	if (!('error' in payload)) {
		throw new Error(`expected a rejection, got ${JSON.stringify(payload)}`);
	}
}

describe('Area endpoints', () => {
	it('POST /api/areas creates a trimmed Area and rejects bad input or duplicates', async () => {
		const created = await createArea({ name: '  Client A  ' });
		expect(created.status).toBe(201);
		expectArea(created.payload);
		expect(created.payload.area.name).toBe('Client A');
		expect(listAreas(getDatabase().db).map((area) => area.name)).toEqual(['Client A']);

		const empty = await createArea({ name: '   ' });
		expect(empty.status).toBe(400);
		expectRejected(empty.payload);
		expect(empty.payload.error.fields.name).toBe('Give the Area a name before saving.');

		const duplicate = await createArea({ name: '  client a ' });
		expect(duplicate.status).toBe(409);
		expectRejected(duplicate.payload);
		expect(duplicate.payload.error.fields.name).toBe('An Area named "client a" already exists.');

		const badJson = await createArea('not json');
		expect(badJson.status).toBe(400);
		expectRejected(badJson.payload);
		expect(listAreas(getDatabase().db)).toHaveLength(1);
	});

	it('PATCH /api/areas/:id renames an Area and validates conflicts and ids', async () => {
		const created = await createArea({ name: 'Work' });
		expectArea(created.payload);
		await createArea({ name: 'Admin' });

		const renamed = await renameArea(created.payload.area.id, { name: '  Client Work  ' });
		expect(renamed.status).toBe(200);
		expectArea(renamed.payload);
		expect(renamed.payload.area.name).toBe('Client Work');

		const conflict = await renameArea(created.payload.area.id, { name: 'admin' });
		expect(conflict.status).toBe(409);
		expectRejected(conflict.payload);

		expect((await renameArea(created.payload.area.id, { name: '  ' })).status).toBe(400);
		expect((await renameArea(999, { name: 'Missing' })).status).toBe(404);
		expect((await renameArea('abc', { name: 'Missing' })).status).toBe(404);
	});

	it('DELETE /api/areas/:id cascades to Projects and Tasks and rejects missing ids', async () => {
		const created = await createArea({ name: 'Client A' });
		expectArea(created.payload);
		const { db, client } = getDatabase();
		const project = createProject(db, { areaId: created.payload.area.id, name: 'Website' });
		createTask(db, { title: 'Draft copy', projectId: project.id });
		createTask(db, { title: 'Inbox Task' });

		const removed = await removeArea(created.payload.area.id);
		expect(removed.status).toBe(200);
		expect(removed.payload).toEqual({ ok: true });

		expect(listAreas(db)).toEqual([]);
		expect(client.prepare('SELECT COUNT(*) AS count FROM projects').get()).toEqual({ count: 0 });
		expect(client.prepare('SELECT COUNT(*) AS count FROM tasks').get()).toEqual({ count: 1 });
		expect((await removeArea(created.payload.area.id)).status).toBe(404);
	});
});
