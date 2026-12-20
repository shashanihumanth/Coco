import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { clearData, seedArea, seedProject } from './seed';

function dataDir(): string {
	const dir = process.env.COCO_E2E_DATA_DIR;
	if (!dir) throw new Error('COCO_E2E_DATA_DIR is not set');
	return dir;
}

function seedTagWithTask(tagName: string, taskTitle: string): { tagId: number; taskId: number } {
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
		const taskId = Number(task.lastInsertRowid);
		db.prepare('INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)').run(taskId, tagId);
		return { tagId, taskId };
	} finally {
		db.close();
	}
}

async function expectHeading(page: Page, name: string): Promise<void> {
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function deleteViaApp(page: Page, path: string): Promise<void> {
	const result = await page.evaluate(async (url) => {
		const response = await fetch(url, {
			method: 'DELETE',
			headers: { 'content-type': 'application/json' }
		});
		return { ok: response.ok, status: response.status, body: await response.text() };
	}, path);
	expect(result.ok, `DELETE ${path} returned ${result.status}: ${result.body}`).toBe(true);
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
	const { tagId } = seedTagWithTask('Urgent', 'Tagged launch task');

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

	// Unknown, unsafe, and missing numeric stored locations fall back to the Inbox.
	for (const stored of [
		'/unknown',
		'//evil.example',
		'https://evil.example/today',
		'/tags/nope',
		'/areas/999999',
		'/projects/999999',
		'/tags/999999'
	]) {
		await page.evaluate((value) => localStorage.setItem('coco.lastView', value), stored);
		await page.goto('/');
		await expect(page).toHaveURL(/\/$/);
		await expectHeading(page, 'Inbox');
	}
});

test('falls back to the Inbox when the remembered Tag, Project, or Area was deleted', async ({
	page
}) => {
	const areaId = seedArea('Client Alpha');
	const projectId = seedProject(areaId, 'Website Relaunch');
	const { tagId, taskId } = seedTagWithTask('Urgent', 'Tagged launch task');

	// A Tag path whose last Task is deleted (auto-deleting the Tag) returns to the Inbox.
	await page.goto(`/tags/${tagId}`);
	await expectHeading(page, '#Urgent');
	await deleteViaApp(page, `/api/tasks/${taskId}`);
	await page.goto('/');
	await expect(page).toHaveURL(/\/$/);
	await expectHeading(page, 'Inbox');

	// A deleted Project path falls back to the Inbox.
	await page.goto(`/projects/${projectId}`);
	await expectHeading(page, 'Website Relaunch');
	await deleteViaApp(page, `/api/projects/${projectId}`);
	await page.goto('/');
	await expect(page).toHaveURL(/\/$/);
	await expectHeading(page, 'Inbox');

	// A deleted Area path falls back to the Inbox.
	await page.goto(`/areas/${areaId}`);
	await expectHeading(page, 'Client Alpha');
	await deleteViaApp(page, `/api/areas/${areaId}`);
	await page.goto('/');
	await expect(page).toHaveURL(/\/$/);
	await expectHeading(page, 'Inbox');
});
