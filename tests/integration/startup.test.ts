import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareDatabase, resolvePort, StartupError, startCocoServer } from '#lib/server/startup';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];

function tempDir(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-startup-'));
	tempDirs.push(dir);
	return dir;
}

afterEach(() => {
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('startup', () => {
	it('defaults the port to 3000 and accepts a PORT override', () => {
		expect(resolvePort({})).toBe(3000);
		expect(resolvePort({ PORT: '4123' })).toBe(4123);
	});

	it('rejects an invalid PORT with a clear error', () => {
		expect(() => resolvePort({ PORT: 'abc' })).toThrow(StartupError);
		expect(() => resolvePort({ PORT: '0' })).toThrow(/PORT/);
		expect(() => resolvePort({ PORT: '70000' })).toThrow(/PORT/);
	});

	it('creates the data directory and applies migrations on startup', () => {
		const dataDir = path.join(tempDir(), 'nested', 'coco-data');
		const handle = prepareDatabase({ dataDir, migrationsFolder });
		try {
			expect(fs.existsSync(path.join(dataDir, 'coco.db'))).toBe(true);
			const tables = (
				handle.client
					.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
					.all() as Array<{
					name: string;
				}>
			).map((row) => row.name);
			expect(tables).toEqual(
				expect.arrayContaining([
					'areas',
					'projects',
					'tasks',
					'tags',
					'task_tags',
					'checklist_items'
				])
			);
		} finally {
			handle.client.close();
		}
	});

	it('aborts with a clear error when a migration fails', async () => {
		const dataDir = tempDir();
		const brokenFolder = tempDir();
		fs.mkdirSync(path.join(brokenFolder, 'meta'), { recursive: true });
		fs.writeFileSync(
			path.join(brokenFolder, 'meta', '_journal.json'),
			JSON.stringify({
				version: '7',
				dialect: 'sqlite',
				entries: [{ idx: 0, version: '6', when: 1000, tag: '0000_broken', breakpoints: true }]
			})
		);
		fs.writeFileSync(
			path.join(brokenFolder, '0000_broken.sql'),
			'CREATE TABLE partial_table (id integer primary key);\n--> statement-breakpoint\nCREATE TABLE broken (;'
		);

		expect(() => prepareDatabase({ dataDir, migrationsFolder: brokenFolder })).toThrow(
			/migration/i
		);

		const check = new (await import('better-sqlite3')).default(path.join(dataDir, 'coco.db'));
		try {
			const tables = (
				check.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{
					name: string;
				}>
			).map((row) => row.name);
			expect(tables).not.toContain('partial_table');
		} finally {
			check.close();
		}
	});

	it('serves on loopback only and opens the browser once listening', async () => {
		const openUrl = vi.fn();
		const running = await startCocoServer({
			port: 0,
			handler: (_req, res) => {
				res.end('ok');
			},
			openBrowser: true,
			openUrl
		});
		try {
			const address = running.server.address();
			expect(typeof address).toBe('object');
			expect(address && typeof address === 'object' ? address.address : '').toBe('127.0.0.1');
			expect(running.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
			const response = await fetch(running.url);
			expect(await response.text()).toBe('ok');
			expect(openUrl).toHaveBeenCalledTimes(1);
			expect(openUrl).toHaveBeenCalledWith(running.url);
		} finally {
			await running.close();
		}
	});

	it('does not open the browser when disabled', async () => {
		const openUrl = vi.fn();
		const running = await startCocoServer({
			port: 0,
			handler: (_req, res) => {
				res.end('ok');
			},
			openBrowser: false,
			openUrl
		});
		try {
			expect(openUrl).not.toHaveBeenCalled();
		} finally {
			await running.close();
		}
	});

	it('fails with a clear error when the port is busy', async () => {
		const first = await startCocoServer({
			port: 0,
			handler: (_req, res) => {
				res.end('first');
			},
			openBrowser: false
		});
		try {
			const port = Number(new URL(first.url).port);
			await expect(
				startCocoServer({
					port,
					handler: (_req, res) => {
						res.end('second');
					},
					openBrowser: false
				})
			).rejects.toThrow(new RegExp(`Port ${port} is already in use`));
		} finally {
			await first.close();
		}
	});
});
