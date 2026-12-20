import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDatabase } from '#lib/server/db';
import { backupsFolderPath } from '#lib/server/backups';
import { GET, POST } from '../../src/routes/api/backups/+server';

const tempDirs: string[] = [];
let previousDataDir: string | undefined;

interface StatusPayload {
	folder: string;
	status: 'success' | 'failure' | 'never';
	lastBackupAt: string | null;
	lastBackupFile: string | null;
	error: string | null;
}

type EndpointPayload =
	| { ok: true; status: StatusPayload; backup?: { file: string } }
	| { ok: false; error: { message: string }; status: StatusPayload };

beforeEach(() => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-backup-endpoint-'));
	tempDirs.push(dir);
	previousDataDir = process.env.COCO_DATA_DIR;
	process.env.COCO_DATA_DIR = dir;
});

afterEach(() => {
	vi.restoreAllMocks();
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

async function getStatus(): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await GET({} as Parameters<typeof GET>[0]);
	return { status: response.status, payload: await response.json() };
}

async function postBackup(): Promise<{ status: number; payload: EndpointPayload }> {
	const response = await POST({} as Parameters<typeof POST>[0]);
	return { status: response.status, payload: await response.json() };
}

describe('/api/backups', () => {
	it('reports the backup folder and creates a manual backup', async () => {
		const dataDir = process.env.COCO_DATA_DIR!;
		const before = await getStatus();
		expect(before.status).toBe(200);
		expect(before.payload.ok).toBe(true);
		expect(before.payload.status.folder).toBe(backupsFolderPath(dataDir));
		expect(before.payload.status.status).toBe('never');

		const created = await postBackup();
		expect(created.status).toBe(200);
		expect(created.payload.ok).toBe(true);
		if (!created.payload.ok) throw new Error('expected a manual backup');
		const file = created.payload.backup?.file;
		expect(file).toMatch(/^coco-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}-\d{3}\.db$/);
		expect(fs.existsSync(path.join(backupsFolderPath(dataDir), file!))).toBe(true);
		expect(created.payload.status.status).toBe('success');
		expect(created.payload.status.lastBackupFile).toBe(file);

		const after = await getStatus();
		expect(after.payload.status.lastBackupFile).toBe(file);
	});

	it('returns the failure in status when Back up now fails', async () => {
		const dataDir = process.env.COCO_DATA_DIR!;
		fs.writeFileSync(path.join(dataDir, 'backups'), 'not a directory');
		const logger = vi.spyOn(console, 'error').mockImplementation(() => {});

		const response = await postBackup();

		expect(response.status).toBe(500);
		expect(response.payload.ok).toBe(false);
		expect(response.payload.status.status).toBe('failure');
		expect(response.payload.status.error).toBeTruthy();
		expect(logger).toHaveBeenCalled();

		const status = await getStatus();
		expect(status.payload.status.status).toBe('failure');
		expect(status.payload.status.folder).toBe(backupsFolderPath(dataDir));
	});
});
