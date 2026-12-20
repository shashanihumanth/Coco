import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase } from '#lib/server/db';
import { createArea } from '#lib/server/repositories/areas';
import { createProject } from '#lib/server/repositories/projects';
import { addChecklistItem, completeTask, createInboxTask } from '#lib/server/repositories/tasks';
import { GET as searchGet } from '../../src/routes/api/search/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface SearchPayload {
	ok: true;
	query: string;
	tasks: Array<{
		id: number;
		title: string;
		completedAt: string | null;
		dueLabel: string | null;
		overdue: boolean;
	}>;
	projects: Array<{ id: number; name: string; areaName: string }>;
	areas: Array<{ id: number; name: string }>;
}

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-search-endpoint-'));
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

async function search(query: string): Promise<{ status: number; payload: SearchPayload }> {
	const url = new URL(`http://127.0.0.1/api/search?q=${encodeURIComponent(query)}`);
	const response = await searchGet({
		url,
		request: new Request(url, { headers: { 'accept-language': 'en-GB' } })
	} as Parameters<typeof searchGet>[0]);
	return { status: response.status, payload: await response.json() };
}

describe('GET /api/search', () => {
	it('returns matching Tasks with presentation fields, Projects, and Areas', async () => {
		const { db } = getDatabase();
		const area = createArea(db, { name: 'Client Alpha' });
		const project = createProject(db, { areaId: area.id, name: 'Website Relaunch' });
		const task = createInboxTask(db, {
			title: 'Quarterly report',
			dueDate: '2099-01-15',
			priority: 'high'
		});
		addChecklistItem(db, task.id, { text: 'Include release checklist' });
		const done = createInboxTask(db, { title: 'Old report' });
		completeTask(db, done.id, { now: new Date('2026-03-01T09:00:00.000Z') });

		const result = await search('  REPORT  ');
		expect(result.status).toBe(200);
		expect(result.payload.ok).toBe(true);
		expect(result.payload.query).toBe('REPORT');
		expect(result.payload.tasks.map((entry) => entry.title)).toEqual([
			'Quarterly report',
			'Old report'
		]);
		expect(result.payload.tasks[0]).toMatchObject({
			id: task.id,
			dueLabel: expect.any(String),
			overdue: false
		});
		expect(result.payload.tasks[1].completedAt).not.toBeNull();

		const areaJump = await search('alpha');
		expect(areaJump.payload.areas).toEqual([{ id: area.id, name: 'Client Alpha' }]);
		expect(areaJump.payload.projects).toEqual([]);

		const projectJump = await search('relaunch');
		expect(projectJump.payload.projects).toEqual([
			expect.objectContaining({
				id: project.id,
				name: 'Website Relaunch',
				areaName: 'Client Alpha'
			})
		]);
	});

	it('treats wildcards literally and returns empty results for blank queries', async () => {
		const { db } = getDatabase();
		createInboxTask(db, { title: 'Battery 100% charged' });
		createInboxTask(db, { title: 'Battery 1000 charged' });

		const wildcard = await search('%');
		expect(wildcard.status).toBe(200);
		expect(wildcard.payload.tasks.map((task) => task.title)).toEqual(['Battery 100% charged']);

		const blank = await search('   ');
		expect(blank.status).toBe(200);
		expect(blank.payload.query).toBe('');
		expect(blank.payload.tasks).toEqual([]);
		expect(blank.payload.projects).toEqual([]);
		expect(blank.payload.areas).toEqual([]);
	});
});
