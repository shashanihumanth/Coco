import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';

function dataDir(): string {
	const dir = process.env.COCO_E2E_DATA_DIR;
	if (!dir) throw new Error('COCO_E2E_DATA_DIR is not set');
	return dir;
}

function clearData(): void {
	const db = new Database(path.join(dataDir(), 'coco.db'));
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

function seedArea(name: string): number {
	const db = new Database(path.join(dataDir(), 'coco.db'));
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

function seedProject(areaId: number, name: string): number {
	const db = new Database(path.join(dataDir(), 'coco.db'));
	try {
		db.pragma('busy_timeout = 5000');
		const result = db
			.prepare(
				'INSERT INTO projects (area_id, name, name_key, notes, completed_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)'
			)
			.run(areaId, name, name.trim().toLowerCase(), '', new Date().toISOString());
		return Number(result.lastInsertRowid);
	} finally {
		db.close();
	}
}

function seedTagWithTask(tagName: string, taskTitle: string): number {
	const db = new Database(path.join(dataDir(), 'coco.db'));
	try {
		db.pragma('busy_timeout = 5000');
		const tag = db
			.prepare('INSERT INTO tags (name, name_key) VALUES (?, ?)')
			.run(tagName, tagName.trim().toLowerCase());
		const tagId = Number(tag.lastInsertRowid);
		const task = db
			.prepare(
				`INSERT INTO tasks (project_id, title, notes, due_date, due_time, priority, completed_at, position, created_at)
				 VALUES (NULL, ?, '', NULL, NULL, 'none', NULL, 0, ?)`
			)
			.run(taskTitle, new Date().toISOString());
		db.prepare('INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)').run(
			Number(task.lastInsertRowid),
			tagId
		);
		return tagId;
	} finally {
		db.close();
	}
}

async function expectHeading(page: Page, name: string): Promise<void> {
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test.beforeEach(() => {
	clearData();
});

test.afterAll(() => {
	clearData();
});

test('restores Search, Tag, Project, Area, and Settings locations on launch and falls back safely', async ({
	page
}) => {
	const areaId = seedArea('Client Alpha');
	const projectId = seedProject(areaId, 'Website Relaunch');
	const tagId = seedTagWithTask('Urgent', 'Tagged launch task');

	// First launch opens the Inbox.
	await page.goto('/');
	await expectHeading(page, 'Inbox');

	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await expectHeading(page, 'Search');
	await page.goto('/');
	await expect(page).toHaveURL(/\/search$/);
	await expectHeading(page, 'Search');

	await page.goto(`/tags/${tagId}`);
	await expectHeading(page, '#Urgent');
	await page.goto('/');
	await expect(page).toHaveURL(new RegExp(`/tags/${tagId}$`));
	await expectHeading(page, '#Urgent');

	await page.goto(`/projects/${projectId}`);
	await expectHeading(page, 'Website Relaunch');
	await page.goto('/');
	await expect(page).toHaveURL(new RegExp(`/projects/${projectId}$`));
	await expectHeading(page, 'Website Relaunch');

	await page.goto(`/areas/${areaId}`);
	await expectHeading(page, 'Client Alpha');
	await page.goto('/');
	await expect(page).toHaveURL(new RegExp(`/areas/${areaId}$`));
	await expectHeading(page, 'Client Alpha');

	await page.getByRole('link', { name: 'Settings', exact: true }).click();
	await expectHeading(page, 'Settings');
	await page.goto('/');
	await expect(page).toHaveURL(/\/settings$/);
	await expectHeading(page, 'Settings');

	// Unknown and unsafe stored locations fall back to the Inbox.
	for (const stored of ['/unknown', '//evil.example', 'https://evil.example/today', '/tags/nope']) {
		await page.evaluate((value) => localStorage.setItem('coco.lastView', value), stored);
		await page.goto('/');
		await expect(page).toHaveURL(/\/$/);
		await expectHeading(page, 'Inbox');
	}
});
