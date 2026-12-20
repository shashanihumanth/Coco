import path from 'node:path';
import Database from 'better-sqlite3';

function databasePath(): string {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) throw new Error('COCO_E2E_DATA_DIR is not set');
	return path.join(dataDir, 'coco.db');
}

export function clearData(): void {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) return;
	const db = new Database(path.join(dataDir, 'coco.db'));
	try {
		db.pragma('foreign_keys = ON');
		db.prepare('DELETE FROM task_tags').run();
		db.prepare('DELETE FROM tags').run();
		db.prepare('DELETE FROM checklist_items').run();
		db.prepare('DELETE FROM tasks').run();
		db.prepare('DELETE FROM projects').run();
		db.prepare('DELETE FROM areas').run();
	} finally {
		db.close();
	}
}

export function seedArea(name: string): number {
	const db = new Database(databasePath());
	try {
		db.pragma('busy_timeout = 5000');
		const result = db
			.prepare('INSERT INTO areas (name, name_key, created_at) VALUES (?, ?, ?)')
			.run(name, name.trim().toLowerCase(), new Date().toISOString());
		return Number(result.lastInsertRowid);
	} finally {
		db.close();
	}
}

export function seedProject(
	areaId: number,
	name: string,
	notes = '',
	completedAt: string | null = null
): number {
	const db = new Database(databasePath());
	try {
		db.pragma('busy_timeout = 5000');
		const result = db
			.prepare(
				'INSERT INTO projects (area_id, name, name_key, notes, completed_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
			)
			.run(areaId, name, name.trim().toLowerCase(), notes, completedAt, new Date().toISOString());
		return Number(result.lastInsertRowid);
	} finally {
		db.close();
	}
}

export interface SeedTask {
	title: string;
	notes?: string;
	tags?: string[];
	checklist?: string[];
	projectId?: number | null;
	dueDate?: string | null;
	dueTime?: string | null;
	priority?: 'none' | 'low' | 'medium' | 'high';
	completedAt?: string | null;
}

export function seedTask(task: SeedTask): number {
	const db = new Database(databasePath());
	try {
		db.pragma('busy_timeout = 5000');
		const row = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks').get() as {
			next: number;
		};
		const result = db
			.prepare(
				`INSERT INTO tasks (project_id, title, notes, due_date, due_time, priority, completed_at, position, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.run(
				task.projectId ?? null,
				task.title,
				task.notes ?? '',
				task.dueDate ?? null,
				task.dueTime ?? null,
				task.priority ?? 'none',
				task.completedAt ?? null,
				row.next,
				new Date().toISOString()
			);
		const taskId = Number(result.lastInsertRowid);
		for (const name of task.tags ?? []) {
			const key = name.trim().toLowerCase();
			let tag = db.prepare('SELECT id FROM tags WHERE name_key = ?').get(key) as
				{ id: number } | undefined;
			if (!tag) {
				const inserted = db
					.prepare('INSERT INTO tags (name, name_key) VALUES (?, ?)')
					.run(name.trim(), key);
				tag = { id: Number(inserted.lastInsertRowid) };
			}
			db.prepare('INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)').run(
				taskId,
				tag.id
			);
		}
		(task.checklist ?? []).forEach((text, index) => {
			db.prepare(
				'INSERT INTO checklist_items (task_id, text, done, position, created_at) VALUES (?, ?, 0, ?, ?)'
			).run(taskId, text, index, new Date().toISOString());
		});
		return taskId;
	} finally {
		db.close();
	}
}
