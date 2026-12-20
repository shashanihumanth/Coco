import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { createArea, listAreas } from '#lib/server/repositories/areas';
import { createProject } from '#lib/server/repositories/projects';
import { createTask } from '#lib/server/repositories/tasks';
import { GET as exportGet } from '../../src/routes/api/export/+server';
import { POST as importPost } from '../../src/routes/api/import/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface ErrorPayload {
	ok: false;
	error: { message: string };
}

interface SummaryPayload {
	ok: true;
	version: number;
	counts: {
		areas: number;
		projects: number;
		tasks: number;
		tags: number;
		taskTags: number;
		checklistItems: number;
	};
}

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-transfer-endpoint-'));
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

async function exportResponse(): Promise<{ response: Response; text: string; body: unknown }> {
	const response = await exportGet({} as Parameters<typeof exportGet>[0]);
	const text = await response.text();
	return { response, text, body: JSON.parse(text) };
}

async function importResponse(
	text: string,
	options: { validate?: boolean } = {}
): Promise<{ status: number; payload: SummaryPayload | ErrorPayload }> {
	const query = options.validate ? '?validate=1' : '';
	const request = new Request(`http://127.0.0.1/api/import${query}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: text
	});
	const response = await importPost({
		request,
		url: new URL(request.url)
	} as Parameters<typeof importPost>[0]);
	return { status: response.status, payload: await response.json() };
}

function seedExisting(): void {
	const { db } = getDatabase();
	const area = createArea(db, { name: 'Existing area' });
	const project = createProject(db, { areaId: area.id, name: 'Existing project' });
	createTask(db, {
		title: 'Existing task',
		projectId: project.id,
		priority: 'high',
		dueDate: '2026-12-25',
		dueTime: '09:00',
		tagNames: ['Existing tag']
	});
}

describe('/api/export and /api/import', () => {
	it('exports the full versioned JSON document as a download', async () => {
		seedExisting();
		const { response, body } = await exportResponse();

		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toMatch(/application\/json/);
		expect(response.headers.get('content-disposition')).toMatch(
			/^attachment; filename="coco-export-\d{4}-\d{2}-\d{2}\.json"$/
		);
		expect(body).toMatchObject({
			app: 'coco',
			version: 1,
			areas: [{ id: 1, name: 'Existing area' }],
			projects: [{ id: 1, areaId: 1, name: 'Existing project' }],
			tasks: [
				{
					id: 1,
					projectId: 1,
					title: 'Existing task',
					priority: 'high',
					dueDate: '2026-12-25',
					dueTime: '09:00'
				}
			],
			tags: [{ id: 1, name: 'Existing tag' }],
			taskTags: [{ taskId: 1, tagId: 1 }],
			checklistItems: []
		});
	});

	it('validates an import without writing, then replaces all data on confirmation', async () => {
		seedExisting();
		const exported = await exportResponse();
		const exportText = JSON.stringify(exported.body);

		// Change the live dataset so replacement is observable.
		const { db, client } = getDatabase();
		client.prepare('DELETE FROM task_tags').run();
		client.prepare('DELETE FROM checklist_items').run();
		client.prepare('DELETE FROM tasks').run();
		client.prepare('DELETE FROM tags').run();
		client.prepare('DELETE FROM projects').run();
		client.prepare('DELETE FROM areas').run();
		createArea(db, { name: 'Temporary area' });

		const preview = await importResponse(exportText, { validate: true });
		expect(preview.status).toBe(200);
		expect(preview.payload).toEqual({
			ok: true,
			version: 1,
			counts: {
				areas: 1,
				projects: 1,
				tasks: 1,
				tags: 1,
				taskTags: 1,
				checklistItems: 0
			}
		});
		expect(listAreas(db).map((area) => area.name)).toEqual(['Temporary area']);

		const imported = await importResponse(exportText);
		expect(imported.status).toBe(200);
		expect(imported.payload).toMatchObject({ ok: true, version: 1 });
		expect(listAreas(db).map((area) => area.name)).toEqual(['Existing area']);

		const after = await exportResponse();
		const beforeWithoutTime = { ...(exported.body as Record<string, unknown>), exportedAt: '' };
		const afterWithoutTime = { ...(after.body as Record<string, unknown>), exportedAt: '' };
		expect(afterWithoutTime).toEqual(beforeWithoutTime);
	});

	it('rejects invalid payloads with a clear 400 message and leaves existing data intact', async () => {
		seedExisting();
		const { db } = getDatabase();

		for (const text of ['{broken', JSON.stringify({ app: 'coco', areas: [] })]) {
			const result = await importResponse(text);
			expect(result.status).toBe(400);
			if (result.payload.ok) throw new Error('expected rejection');
			expect(result.payload.error.message.length).toBeGreaterThan(0);
			expect(listAreas(db).map((area) => area.name)).toEqual(['Existing area']);
		}
		expect(listAreas(db)).toHaveLength(1);
	});

	it('rejects duplicate or dangling records as invalid with a clear 400 message', async () => {
		seedExisting();
		const exported = await exportResponse();
		const { db } = getDatabase();
		const document = exported.body as {
			areas: Array<{ id: number; name: string; createdAt: string }>;
		};
		const bad = {
			...(exported.body as Record<string, unknown>),
			areas: [
				...document.areas,
				{
					id: 99,
					name: document.areas[0].name.toUpperCase(),
					createdAt: '2026-12-21T09:00:00.000Z'
				}
			]
		};

		const result = await importResponse(JSON.stringify(bad));
		expect(result.status).toBe(400);
		if (result.payload.ok) throw new Error('expected rejection');
		expect(result.payload.error.message).toMatch(/Duplicate Area name/);
		expect(listAreas(db).map((area) => area.name)).toEqual(['Existing area']);
	});

	it('returns a 500 when the database rejects a valid payload mid-transaction and keeps data', async () => {
		seedExisting();
		const exported = await exportResponse();
		const { db, client } = getDatabase();
		client.exec(`
			CREATE TRIGGER fail_endpoint_import
			BEFORE INSERT ON tasks
			BEGIN
				SELECT RAISE(ABORT, 'forced failure');
			END;
		`);
		const payload = {
			...(exported.body as Record<string, unknown>),
			tasks: [
				...((exported.body as { tasks: unknown[] }).tasks ?? []),
				{
					id: 9,
					projectId: null,
					title: 'Should roll back',
					notes: '',
					dueDate: null,
					dueTime: null,
					priority: 'none',
					completedAt: null,
					position: 0,
					createdAt: '2026-12-20T12:00:00.000Z'
				}
			]
		};

		const result = await importResponse(JSON.stringify(payload));
		expect(result.status).toBe(500);
		if (result.payload.ok) throw new Error('expected failure');
		expect(result.payload.error.message).toMatch(/existing data is unchanged/);
		expect(listAreas(db).map((area) => area.name)).toEqual(['Existing area']);
	});
});
