import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { completeTask, createInboxTask, listInboxTasks } from '#lib/server/repositories/tasks';
import { listTagsInUse } from '#lib/server/repositories/tags';
import { POST as createTaskPost } from '../../src/routes/api/tasks/+server';
import { PATCH as patchTask } from '../../src/routes/api/tasks/[id]/+server';
import { POST as addTagPost } from '../../src/routes/api/tasks/[id]/tags/+server';
import { DELETE as removeTagDelete } from '../../src/routes/api/tasks/[id]/tags/[tagId]/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface TagPayload {
	id: number;
	name: string;
	nameKey: string;
}

interface TaskPayload {
	id: number;
	title: string;
	tags: TagPayload[];
	completedAt: string | null;
}

type EndpointPayload =
	| { ok: true; task: TaskPayload }
	| { ok: true; tag: TagPayload }
	| { ok: true }
	| { ok: false; error: { message: string; fields: Record<string, string> } };

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-tags-endpoint-'));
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
	return new Request(`http://127.0.0.1${url}`, {
		method,
		headers: body === undefined ? {} : { 'content-type': 'application/json' },
		body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
	});
}

async function create(body: unknown): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await createTaskPost({
		request: requestTo('/api/tasks', 'POST', body)
	} as Parameters<typeof createTaskPost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function patch(
	id: number,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await patchTask({
		request: requestTo(`/api/tasks/${id}`, 'PATCH', body),
		params: { id: String(id) }
	} as Parameters<typeof patchTask>[0]);
	return { status: response.status, payload: await response.json() };
}

async function addTag(
	taskId: number | string,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await addTagPost({
		request: requestTo(`/api/tasks/${taskId}/tags`, 'POST', body),
		params: { id: String(taskId) }
	} as Parameters<typeof addTagPost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function removeTag(
	taskId: number | string,
	tagId: number | string
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await removeTagDelete({
		request: requestTo(`/api/tasks/${taskId}/tags/${tagId}`, 'DELETE'),
		params: { id: String(taskId), tagId: String(tagId) }
	} as Parameters<typeof removeTagDelete>[0]);
	return { status: response.status, payload: await response.json() };
}

function expectRejected(
	payload: EndpointPayload
): asserts payload is { ok: false; error: { message: string; fields: Record<string, string> } } {
	if (!('error' in payload)) throw new Error(`expected rejection, got ${JSON.stringify(payload)}`);
}

function expectTask(payload: EndpointPayload): asserts payload is { ok: true; task: TaskPayload } {
	if (!('task' in payload)) throw new Error(`expected Task, got ${JSON.stringify(payload)}`);
}

function expectTag(payload: EndpointPayload): asserts payload is { ok: true; tag: TagPayload } {
	if (!('tag' in payload)) throw new Error(`expected Tag, got ${JSON.stringify(payload)}`);
}

function seed(title: string): number {
	return createInboxTask(getDatabase().db, { title }).id;
}

describe('Task Tag endpoints', () => {
	it('POST captures inline #tags, strips them from the title, and combines context tagNames', async () => {
		const { status, payload } = await create({
			title: '  Draft the brief #Home #home  ',
			tagNames: ['Work']
		});
		expect(status).toBe(201);
		expectTask(payload);
		expect(payload.task.title).toBe('Draft the brief');
		expect(payload.task.tags.map((tag) => tag.name)).toEqual(['Home', 'Work']);

		const second = await create({ title: 'Second #WORK', tagNames: ['work'] });
		expect(second.status).toBe(201);
		expectTask(second.payload);
		expect(second.payload.task.tags.map((tag) => tag.name)).toEqual(['Work']);
		expect(listTagsInUse(getDatabase().db).map((tag) => tag.name)).toEqual(['Home', 'Work']);
	});

	it('POST rejects tag-only titles and blank context Tags without saving', async () => {
		const onlyTags = await create({ title: '   #work   ' });
		expect(onlyTags.status).toBe(400);
		expectRejected(onlyTags.payload);
		expect(onlyTags.payload.error.fields.title).toBe('Give the Task a title before saving.');

		const blankContext = await create({ title: 'Has a title', tagNames: ['   '] });
		expect(blankContext.status).toBe(400);
		expectRejected(blankContext.payload);
		expect(listInboxTasks(getDatabase().db)).toEqual([]);
		expect(listTagsInUse(getDatabase().db)).toEqual([]);
	});

	it('PATCH updates the title and returns the Task with its Tags intact', async () => {
		const id = seed('Old #work');
		const result = await patch(id, { title: 'New title' });
		expect(result.status).toBe(200);
		expectTask(result.payload);
		expect(result.payload.task.title).toBe('New title');
		expect(result.payload.task.tags.map((tag) => tag.name)).toEqual(['work']);
	});

	it('POST adds a trimmed Tag case-insensitively and is idempotent on duplicates', async () => {
		const taskId = seed('Tag me');
		const first = await addTag(taskId, { name: '  Work  ' });
		expect(first.status).toBe(201);
		expectTag(first.payload);
		expect(first.payload.tag).toMatchObject({ name: 'Work', nameKey: 'work' });

		const duplicate = await addTag(taskId, { name: 'work' });
		expect(duplicate.status).toBe(201);
		expectTag(duplicate.payload);
		expect(duplicate.payload.tag.id).toBe(first.payload.tag.id);

		const { db } = getDatabase();
		expect(listInboxTasks(db)[0].tags.map((tag) => tag.name)).toEqual(['Work']);
		expect(listTagsInUse(db)).toHaveLength(1);
	});

	it('POST rejects blank names, bad JSON, bad ids, missing Tasks, and Completed Tasks', async () => {
		const taskId = seed('Guard');
		const blank = await addTag(taskId, { name: '   ' });
		expect(blank.status).toBe(400);
		expectRejected(blank.payload);
		expect(blank.payload.error.fields.name).toBe('Give the Tag a name before adding it.');

		expect((await addTag(taskId, 'not json')).status).toBe(400);
		expect((await addTag(taskId, {})).status).toBe(400);
		expect((await addTag(999, { name: 'Work' })).status).toBe(404);
		expect((await addTag('abc', { name: 'Work' })).status).toBe(404);

		completeTask(getDatabase().db, taskId);
		const readOnly = await addTag(taskId, { name: 'Later' });
		expect(readOnly.status).toBe(409);
		expectRejected(readOnly.payload);
	});

	it('DELETE removes a Tag link, deletes an orphaned Tag, and returns 404/409 as appropriate', async () => {
		const taskId = seed('First #shared');
		const secondId = seed('Second #shared');
		const { db } = getDatabase();
		const tag = listTagsInUse(db)[0];
		expect(tag.name).toBe('shared');

		expect((await removeTag(taskId, tag.id)).status).toBe(200);
		expect(listInboxTasks(db).find((task) => task.id === taskId)?.tags).toEqual([]);
		expect(listTagsInUse(db).map((entry) => entry.name)).toEqual(['shared']);

		expect((await removeTag(secondId, tag.id)).status).toBe(200);
		expect(listTagsInUse(db)).toEqual([]);
		expect((await removeTag(secondId, tag.id)).status).toBe(404);
		expect((await removeTag(secondId, 'abc')).status).toBe(404);
		expect((await removeTag(999, 1)).status).toBe(404);

		const guarded = seed('Guarded #keep');
		const guardedTag = listTagsInUse(db).find((entry) => entry.name === 'keep')!;
		completeTask(db, guarded);
		const readOnly = await removeTag(guarded, guardedTag.id);
		expect(readOnly.status).toBe(409);
		expectRejected(readOnly.payload);
	});
});
