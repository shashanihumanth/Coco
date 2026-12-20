import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backupsFolderPath, getBackupStatus, runManualBackup } from '#lib/server/backups';
import { createTask } from '#lib/server/repositories/tasks';
import { prepareDatabase } from '#lib/server/startup';

const migrationsFolder = path.resolve('drizzle');
const tempDirs: string[] = [];

function tempDir(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-backups-'));
	tempDirs.push(dir);
	return dir;
}

function day(year: number, month: number, date: number, hours = 9, minutes = 30): Date {
	return new Date(year, month - 1, date, hours, minutes, 0, 0);
}

function backupNames(dataDir: string): string[] {
	return fs
		.readdirSync(backupsFolderPath(dataDir))
		.filter((name) => name.endsWith('.db'))
		.sort();
}

function addTask(dataDir: string, title: string): void {
	const handle = prepareDatabase({ dataDir, migrationsFolder, now: day(2026, 12, 1) });
	try {
		createTask(handle.db, { title });
	} finally {
		handle.client.close();
	}
}

function backupTitles(file: string): string[] {
	const db = new Database(file, { readonly: true });
	try {
		return (
			db.prepare('SELECT title FROM tasks ORDER BY id').all() as Array<{ title: string }>
		).map((row) => row.title);
	} finally {
		db.close();
	}
}

afterEach(() => {
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('daily backups', () => {
	it('creates a daily SQLite backup in the sibling backups folder on startup', () => {
		const dataDir = path.join(tempDir(), 'coco-data');
		const handle = prepareDatabase({
			dataDir,
			migrationsFolder,
			now: day(2026, 12, 20)
		});
		handle.client.close();

		const folder = backupsFolderPath(dataDir);
		expect(folder).toBe(path.join(dataDir, 'backups'));
		expect(backupNames(dataDir)).toEqual(['coco-2026-12-20.db']);

		const backup = new Database(path.join(folder, 'coco-2026-12-20.db'), { readonly: true });
		try {
			expect(backup.prepare('SELECT 1 AS ok').get()).toEqual({ ok: 1 });
			expect(getBackupStatus(dataDir).status).toBe('success');
		} finally {
			backup.close();
		}
	});

	it('creates at most one daily backup per day', () => {
		const dataDir = path.join(tempDir(), 'coco-data');
		const first = prepareDatabase({ dataDir, migrationsFolder, now: day(2026, 12, 20) });
		createTask(first.db, { title: 'Saved after the daily backup' });
		first.client.close();
		const backupFile = path.join(backupsFolderPath(dataDir), 'coco-2026-12-20.db');
		const firstMtime = fs.statSync(backupFile).mtimeMs;

		const second = prepareDatabase({
			dataDir,
			migrationsFolder,
			now: day(2026, 12, 20, 18, 45)
		});
		second.client.close();

		expect(backupNames(dataDir)).toEqual(['coco-2026-12-20.db']);
		expect(fs.statSync(backupFile).mtimeMs).toBe(firstMtime);
	});

	it('captures committed data consistently when a new day starts', () => {
		const dataDir = path.join(tempDir(), 'coco-data');
		addTask(dataDir, 'Carried from yesterday');
		const handle = prepareDatabase({ dataDir, migrationsFolder, now: day(2026, 12, 20) });
		handle.client.close();

		expect(backupNames(dataDir)).toEqual(['coco-2026-12-01.db', 'coco-2026-12-20.db']);
		expect(backupTitles(path.join(backupsFolderPath(dataDir), 'coco-2026-12-20.db'))).toEqual([
			'Carried from yesterday'
		]);
	});

	it('backs up before migrations run', () => {
		const dataDir = path.join(tempDir(), 'coco-data');
		addTask(dataDir, 'Before the failing migration');
		const brokenFolder = tempDir();
		fs.mkdirSync(path.join(brokenFolder, 'meta'), { recursive: true });
		fs.writeFileSync(
			path.join(brokenFolder, 'meta', '_journal.json'),
			JSON.stringify({
				version: '7',
				dialect: 'sqlite',
				entries: [
					{ idx: 0, version: '6', when: 2000000000000, tag: '0000_broken', breakpoints: true }
				]
			})
		);
		fs.writeFileSync(
			path.join(brokenFolder, '0000_broken.sql'),
			'CREATE TABLE partial_table (id integer primary key);\n--> statement-breakpoint\nCREATE TABLE broken (;'
		);

		expect(() =>
			prepareDatabase({
				dataDir,
				migrationsFolder: brokenFolder,
				now: day(2026, 12, 20)
			})
		).toThrow(/migration/i);

		const backupFile = path.join(backupsFolderPath(dataDir), 'coco-2026-12-20.db');
		expect(fs.existsSync(backupFile)).toBe(true);
		expect(backupTitles(backupFile)).toEqual(['Before the failing migration']);
	});

	it('keeps the last 7 daily copies and prunes older ones', () => {
		const dataDir = path.join(tempDir(), 'coco-data');
		const folder = backupsFolderPath(dataDir);
		fs.mkdirSync(folder, { recursive: true });
		for (let date = 1; date <= 8; date += 1) {
			fs.writeFileSync(path.join(folder, `coco-2026-12-0${date}.db`), `old ${date}`);
		}
		fs.writeFileSync(path.join(folder, 'notes.txt'), 'keep unrelated files');

		const handle = prepareDatabase({ dataDir, migrationsFolder, now: day(2026, 12, 20) });
		handle.client.close();

		expect(backupNames(dataDir)).toEqual([
			'coco-2026-12-03.db',
			'coco-2026-12-04.db',
			'coco-2026-12-05.db',
			'coco-2026-12-06.db',
			'coco-2026-12-07.db',
			'coco-2026-12-08.db',
			'coco-2026-12-20.db'
		]);
		expect(fs.existsSync(path.join(folder, 'notes.txt'))).toBe(true);
	});

	it('keeps the last 7 daily copies when manual backups are created repeatedly', () => {
		const dataDir = path.join(tempDir(), 'coco-data');
		const folder = backupsFolderPath(dataDir);
		const handle = prepareDatabase({ dataDir, migrationsFolder, now: day(2026, 12, 1) });
		handle.client.close();
		for (let date = 2; date <= 10; date += 1) {
			fs.writeFileSync(
				path.join(folder, `coco-2026-12-${String(date).padStart(2, '0')}.db`),
				`daily ${date}`
			);
		}

		const manualFiles: string[] = [];
		for (let minute = 0; minute < 10; minute += 1) {
			const manual = runManualBackup({ dataDir, now: day(2026, 12, 20, 11, minute) });
			manualFiles.push(manual.file);
		}

		const names = backupNames(dataDir);
		const dailyNames = names.filter((name) => /^coco-\d{4}-\d{2}-\d{2}\.db$/.test(name));
		expect(dailyNames).toEqual([
			'coco-2026-12-04.db',
			'coco-2026-12-05.db',
			'coco-2026-12-06.db',
			'coco-2026-12-07.db',
			'coco-2026-12-08.db',
			'coco-2026-12-09.db',
			'coco-2026-12-10.db'
		]);
		for (const manualFile of manualFiles) {
			expect(names).toContain(manualFile);
		}
	});

	it('logs a backup failure and records it without blocking startup', () => {
		const dataDir = path.join(tempDir(), 'coco-data');
		fs.mkdirSync(dataDir, { recursive: true });
		fs.writeFileSync(path.join(dataDir, 'backups'), 'not a directory');
		const logger = vi.fn();

		const handle = prepareDatabase({
			dataDir,
			migrationsFolder,
			now: day(2026, 12, 20),
			logger
		});
		try {
			const tables = (
				handle.client
					.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
					.all() as Array<{
					name: string;
				}>
			).map((row) => row.name);
			expect(tables).toContain('tasks');
		} finally {
			handle.client.close();
		}

		expect(logger).toHaveBeenCalledTimes(1);
		expect(logger.mock.calls[0]?.[0]).toMatch(/daily backup/i);
		const status = getBackupStatus(dataDir);
		expect(status.status).toBe('failure');
		expect(status.error).toBeTruthy();
		expect(status.folder).toBe(path.join(dataDir, 'backups'));
	});

	it('creates a manual backup and updates status', () => {
		const dataDir = path.join(tempDir(), 'coco-data');
		addTask(dataDir, 'Manual backup contents');
		const handle = prepareDatabase({ dataDir, migrationsFolder, now: day(2026, 12, 20) });
		handle.client.close();

		const backup = runManualBackup({ dataDir, now: day(2026, 12, 20, 11, 5) });

		expect(backup.file).toBe('coco-2026-12-20-11-05-00-000.db');
		expect(backup.kind).toBe('manual');
		expect(backupTitles(backup.path)).toEqual(['Manual backup contents']);
		const status = getBackupStatus(dataDir);
		expect(status.status).toBe('success');
		expect(status.lastBackupFile).toBe(backup.file);
		expect(status.error).toBeNull();
	});
});
