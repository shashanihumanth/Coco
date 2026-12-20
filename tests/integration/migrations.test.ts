import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { applyMigrations, openDatabase } from '#lib/server/db/connection';

const migrationsFolder = path.resolve('drizzle');

const tempDirs: string[] = [];

function tempDir(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-test-'));
	tempDirs.push(dir);
	return dir;
}

afterEach(() => {
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

function tableNames(db: Database.Database): string[] {
	return (
		db
			.prepare(
				"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
			)
			.all() as Array<{ name: string }>
	).map((row) => row.name);
}

describe('database and v1 migrations', () => {
	it('opens a fresh database in WAL mode with foreign keys enabled', () => {
		const dbPath = path.join(tempDir(), 'coco.db');
		const db = openDatabase(dbPath);
		try {
			expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
			expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
		} finally {
			db.close();
		}
	});

	it('creates the six-table v1 schema with empty tables', () => {
		const db = openDatabase(path.join(tempDir(), 'coco.db'));
		try {
			applyMigrations(db, migrationsFolder);

			const tables = tableNames(db);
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
			expect(tables).not.toContain('coconuts');
			expect(tables).toHaveLength(7); // six tables plus drizzle's migration table

			for (const table of ['areas', 'projects', 'tasks', 'tags', 'task_tags', 'checklist_items']) {
				const count = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as {
					count: number;
				};
				expect(count.count, `${table} starts empty`).toBe(0);
			}
		} finally {
			db.close();
		}
	});

	it('is idempotent when migrations are applied twice', () => {
		const db = openDatabase(path.join(tempDir(), 'coco.db'));
		try {
			applyMigrations(db, migrationsFolder);
			expect(() => applyMigrations(db, migrationsFolder)).not.toThrow();
			const applied = db.prepare('SELECT COUNT(*) AS count FROM __drizzle_migrations').get() as {
				count: number;
			};
			expect(applied.count).toBe(1);
		} finally {
			db.close();
		}
	});

	it('enforces case-insensitive unique name keys', () => {
		const db = openDatabase(path.join(tempDir(), 'coco.db'));
		try {
			applyMigrations(db, migrationsFolder);
			const insert = db.prepare('INSERT INTO areas (name, name_key, created_at) VALUES (?, ?, ?)');
			insert.run('Work', 'work', '2026-01-01T00:00:00.000Z');
			expect(() => insert.run('work', 'work', '2026-01-01T00:00:00.000Z')).toThrow();
		} finally {
			db.close();
		}
	});

	it('cascades deletes from areas through projects and tasks to checklist items and tags', () => {
		const db = openDatabase(path.join(tempDir(), 'coco.db'));
		try {
			applyMigrations(db, migrationsFolder);
			const now = '2026-01-01T00:00:00.000Z';
			const areaId = db
				.prepare('INSERT INTO areas (name, name_key, created_at) VALUES (?, ?, ?)')
				.run('Client A', 'client a', now).lastInsertRowid;
			const projectId = db
				.prepare('INSERT INTO projects (area_id, name, name_key, created_at) VALUES (?, ?, ?, ?)')
				.run(areaId, 'Website', 'website', now).lastInsertRowid;
			const taskId = db
				.prepare('INSERT INTO tasks (project_id, title, position, created_at) VALUES (?, ?, ?, ?)')
				.run(projectId, 'Draft outline', 0, now).lastInsertRowid;
			const tagId = db
				.prepare('INSERT INTO tags (name, name_key) VALUES (?, ?)')
				.run('Work', 'work').lastInsertRowid;
			db.prepare('INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)').run(taskId, tagId);
			db.prepare(
				'INSERT INTO checklist_items (task_id, text, position, created_at) VALUES (?, ?, ?, ?)'
			).run(taskId, 'First step', 0, now);

			db.prepare('DELETE FROM areas WHERE id = ?').run(areaId);

			expect(db.prepare('SELECT COUNT(*) AS count FROM projects').get()).toEqual({ count: 0 });
			expect(db.prepare('SELECT COUNT(*) AS count FROM tasks').get()).toEqual({ count: 0 });
			expect(db.prepare('SELECT COUNT(*) AS count FROM checklist_items').get()).toEqual({
				count: 0
			});
			expect(db.prepare('SELECT COUNT(*) AS count FROM task_tags').get()).toEqual({ count: 0 });
			// Tags are only removed by Tag cleanup rules, not by cascade from Tasks.
			expect(db.prepare('SELECT COUNT(*) AS count FROM tags').get()).toEqual({ count: 1 });
		} finally {
			db.close();
		}
	});

	it('rolls back a failed migration and reports a clear error', () => {
		const db = openDatabase(path.join(tempDir(), 'coco.db'));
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
		try {
			expect(() => applyMigrations(db, brokenFolder)).toThrow(/migration/i);
			expect(tableNames(db)).not.toContain('partial_table');
		} finally {
			db.close();
		}
	});
});
