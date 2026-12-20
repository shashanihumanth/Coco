import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import {
	completeTask,
	createInboxTask,
	listChecklistItems,
	listInboxTasks
} from '#lib/server/repositories/tasks';
import {
	PATCH as reorderPatch,
	POST as addPost
} from '../../src/routes/api/tasks/[id]/checklist/+server';
import {
	DELETE as itemDelete,
	PATCH as itemPatch
} from '../../src/routes/api/tasks/[id]/checklist/[itemId]/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface ItemPayload {
	id: number;
	taskId: number;
	text: string;
	done: boolean;
	position: number;
}

type EndpointPayload =
	| { ok: true; item: ItemPayload }
	| { ok: true; checklist: ItemPayload[] }
	| { ok: true }
	| { ok: false; error: { message: string; fields: Record<string, string> } };

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-checklist-endpoint-'));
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

async function add(
	taskId: number | string,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await addPost({
		request: requestTo(`/api/tasks/${taskId}/checklist`, 'POST', body),
		params: { id: String(taskId) }
	} as Parameters<typeof addPost>[0]);
	return { status: response.status, payload: await response.json() };
}

async function reorder(
	taskId: number | string,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await reorderPatch({
		request: requestTo(`/api/tasks/${taskId}/checklist`, 'PATCH', body),
		params: { id: String(taskId) }
	} as Parameters<typeof reorderPatch>[0]);
	return { status: response.status, payload: await response.json() };
}

async function patchItem(
	taskId: number | string,
	itemId: number | string,
	body: unknown
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await itemPatch({
		request: requestTo(`/api/tasks/${taskId}/checklist/${itemId}`, 'PATCH', body),
		params: { id: String(taskId), itemId: String(itemId) }
	} as Parameters<typeof itemPatch>[0]);
	return { status: response.status, payload: await response.json() };
}

async function removeItem(
	taskId: number | string,
	itemId: number | string
): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await itemDelete({
		request: requestTo(`/api/tasks/${taskId}/checklist/${itemId}`, 'DELETE'),
		params: { id: String(taskId), itemId: String(itemId) }
	} as Parameters<typeof itemDelete>[0]);
	return { status: response.status, payload: await response.json() };
}

function seed(title: string): number {
	const { db } = getDatabase();
	return createInboxTask(db, { title }).id;
}

function expectItem(payload: EndpointPayload): asserts payload is { ok: true; item: ItemPayload } {
	if (!('item' in payload)) throw new Error(`expected an item, got ${JSON.stringify(payload)}`);
}

function expectChecklist(
	payload: EndpointPayload
): asserts payload is { ok: true; checklist: ItemPayload[] } {
	if (!('checklist' in payload)) {
		throw new Error(`expected a checklist, got ${JSON.stringify(payload)}`);
	}
}

function expectRejected(
	payload: EndpointPayload
): asserts payload is { ok: false; error: { message: string; fields: Record<string, string> } } {
	if (!('error' in payload))
		throw new Error(`expected a rejection, got ${JSON.stringify(payload)}`);
}

describe('Task checklist endpoints', () => {
	it('POST adds a trimmed checklist item at the end of the Task checklist', async () => {
		const taskId = seed('Launch');
		const first = await add(taskId, { text: '  Write the copy  ' });
		expect(first.status).toBe(201);
		expectItem(first.payload);
		expect(first.payload.item).toMatchObject({
			taskId,
			text: 'Write the copy',
			done: false,
			position: 0
		});

		const second = await add(taskId, { text: 'Check links' });
		expect(second.status).toBe(201);
		expectItem(second.payload);
		expect(second.payload.item.position).toBe(1);

		const { db } = getDatabase();
		expect(listChecklistItems(db, taskId).map((item) => item.text)).toEqual([
			'Write the copy',
			'Check links'
		]);
	});

	it('POST rejects blank text, bad JSON, completed Tasks, and missing Tasks', async () => {
		const taskId = seed('Validate');
		const blank = await add(taskId, { text: '   ' });
		expect(blank.status).toBe(400);
		expectRejected(blank.payload);
		expect(blank.payload.error.fields.text).toBe(
			'Give the checklist item some text before saving.'
		);

		expect((await add(taskId, 'not json')).status).toBe(400);
		expect((await add(999, { text: 'Missing' })).status).toBe(404);
		expect((await add('abc', { text: 'Bad id' })).status).toBe(404);

		const { db } = getDatabase();
		completeTask(db, taskId);
		const readOnly = await add(taskId, { text: 'After complete' });
		expect(readOnly.status).toBe(409);
		expectRejected(readOnly.payload);
	});

	it('PATCH item edits text and toggles done, and ticking all items leaves the Task open', async () => {
		const taskId = seed('Stay open');
		const first = await add(taskId, { text: 'One' });
		const second = await add(taskId, { text: 'Two' });
		expectItem(first.payload);
		expectItem(second.payload);

		const edited = await patchItem(taskId, first.payload.item.id, {
			text: '  Revised one  ',
			done: true
		});
		expect(edited.status).toBe(200);
		expectItem(edited.payload);
		expect(edited.payload.item).toMatchObject({ text: 'Revised one', done: true });

		const ticked = await patchItem(taskId, second.payload.item.id, { done: true });
		expect(ticked.status).toBe(200);

		const { db } = getDatabase();
		expect(listChecklistItems(db, taskId).every((item) => item.done)).toBe(true);
		expect(listInboxTasks(db).map((task) => task.id)).toEqual([taskId]);
		expect(listInboxTasks(db)[0].completedAt).toBeNull();
	});

	it('PATCH item rejects blank text, empty bodies, bad ids, wrong Task ownership, and completed Tasks', async () => {
		const taskId = seed('Editable');
		const otherTaskId = seed('Other');
		const added = await add(taskId, { text: 'Item' });
		expectItem(added.payload);
		const itemId = added.payload.item.id;

		expect((await patchItem(taskId, itemId, { text: '   ' })).status).toBe(400);
		expect((await patchItem(taskId, itemId, {})).status).toBe(400);
		expect((await patchItem(taskId, itemId, 'not json')).status).toBe(400);
		expect((await patchItem(otherTaskId, itemId, { done: true })).status).toBe(404);
		expect((await patchItem(taskId, 999, { done: true })).status).toBe(404);
		expect((await patchItem(taskId, 'abc', { done: true })).status).toBe(404);

		const { db } = getDatabase();
		completeTask(db, taskId);
		expect((await patchItem(taskId, itemId, { done: true })).status).toBe(409);
	});

	it('PATCH reorders items and rejects orders that are not the exact item set', async () => {
		const taskId = seed('Order');
		const first = await add(taskId, { text: 'First' });
		const second = await add(taskId, { text: 'Second' });
		const third = await add(taskId, { text: 'Third' });
		expectItem(first.payload);
		expectItem(second.payload);
		expectItem(third.payload);

		const result = await reorder(taskId, {
			itemIds: [third.payload.item.id, first.payload.item.id, second.payload.item.id]
		});
		expect(result.status).toBe(200);
		expectChecklist(result.payload);
		expect(result.payload.checklist.map((item) => item.text)).toEqual(['Third', 'First', 'Second']);
		expect(result.payload.checklist.map((item) => item.position)).toEqual([0, 1, 2]);

		expect((await reorder(taskId, { itemIds: [first.payload.item.id] })).status).toBe(400);
		expect(
			(
				await reorder(taskId, {
					itemIds: [first.payload.item.id, first.payload.item.id, second.payload.item.id]
				})
			).status
		).toBe(400);
		expect((await reorder(taskId, { itemIds: 'nope' })).status).toBe(400);
	});

	it('DELETE removes an item and returns 404 for missing or foreign items', async () => {
		const taskId = seed('Delete item');
		const otherTaskId = seed('Other');
		const added = await add(taskId, { text: 'Remove me' });
		const kept = await add(taskId, { text: 'Keep me' });
		expectItem(added.payload);
		expectItem(kept.payload);

		expect((await removeItem(otherTaskId, added.payload.item.id)).status).toBe(404);
		const removed = await removeItem(taskId, added.payload.item.id);
		expect(removed.status).toBe(200);

		const { db } = getDatabase();
		expect(listChecklistItems(db, taskId)).toEqual([
			expect.objectContaining({ id: kept.payload.item.id, text: 'Keep me', position: 0 })
		]);
		expect((await removeItem(taskId, added.payload.item.id)).status).toBe(404);
	});
});
