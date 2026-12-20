import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

function clearEverything(): void {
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

async function gotoInbox(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

function sidebar(page: Page) {
	return page.getByRole('complementary', { name: 'Sidebar' });
}

function quickAdd(page: Page) {
	return page.locator('#quick-add');
}

function titleInput(page: Page) {
	return page.getByRole('textbox', { name: 'Task title' });
}

function row(page: Page, title: string) {
	return page.locator('main').getByRole('button', { name: title, exact: true });
}

function reorderHandle(page: Page, title: string) {
	return page.getByRole('button', { name: `Reorder ${title}`, exact: true });
}

function taskTitles(page: Page) {
	return page.locator('main .task-list .task-title');
}

async function capture(page: Page, title: string): Promise<void> {
	if (!(await quickAdd(page).isVisible())) {
		await page.keyboard.press('n');
	}
	await titleInput(page).fill(title);
	await titleInput(page).press('Enter');
	await expect(row(page, title)).toBeVisible();
	if (await quickAdd(page).isVisible()) {
		await titleInput(page).press('Escape');
	}
}

async function createArea(page: Page, name: string): Promise<void> {
	await sidebar(page).getByRole('button', { name: 'New Area' }).click();
	await page.getByRole('textbox', { name: 'Area name' }).fill(name);
	await page.getByRole('button', { name: 'Add Area' }).click();
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function createAndOpenProject(page: Page, name: string): Promise<void> {
	await page.getByRole('button', { name: 'New Project' }).click();
	await page.getByRole('textbox', { name: 'Project name' }).fill(name);
	await page.getByRole('button', { name: 'Add Project' }).click();
	await page.locator('main').getByRole('link', { name, exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

test.beforeEach(async ({ page }) => {
	clearEverything();
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoInbox(page);
});

test.afterAll(() => {
	clearEverything();
});

test('dragging Inbox Tasks reorders them and the new order survives a reload', async ({ page }) => {
	await capture(page, 'First task');
	await capture(page, 'Second task');
	await capture(page, 'Third task');
	await expect(taskTitles(page)).toHaveText(['First task', 'Second task', 'Third task']);

	await reorderHandle(page, 'Third task').dragTo(row(page, 'First task'), {
		targetPosition: { x: 24, y: 4 }
	});

	await expect
		.poll(async () => taskTitles(page).allTextContents())
		.toEqual(['Third task', 'First task', 'Second task']);

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await expect(taskTitles(page)).toHaveText(['Third task', 'First task', 'Second task']);

	// A newly captured Task still appends at the end of the custom order.
	await capture(page, 'Fourth task');
	await expect(taskTitles(page)).toHaveText([
		'Third task',
		'First task',
		'Second task',
		'Fourth task'
	]);
});

test('dragging Project Tasks reorders that Project and appends new Tasks at the end', async ({
	page
}) => {
	await createArea(page, 'Client A');
	await createAndOpenProject(page, 'Website');
	await capture(page, 'Write brief');
	await capture(page, 'Review copy');
	await capture(page, 'Send proposal');
	await expect(taskTitles(page)).toHaveText(['Write brief', 'Review copy', 'Send proposal']);

	await reorderHandle(page, 'Send proposal').dragTo(row(page, 'Write brief'), {
		targetPosition: { x: 24, y: 4 }
	});
	await expect
		.poll(async () => taskTitles(page).allTextContents())
		.toEqual(['Send proposal', 'Write brief', 'Review copy']);

	await capture(page, 'Follow up');
	await expect(taskTitles(page)).toHaveText([
		'Send proposal',
		'Write brief',
		'Review copy',
		'Follow up'
	]);

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Website' })).toBeVisible();
	await expect(taskTitles(page)).toHaveText([
		'Send proposal',
		'Write brief',
		'Review copy',
		'Follow up'
	]);

	// Auto-sorted views do not offer manual reordering.
	await sidebar(page).getByRole('link', { name: 'Today' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
	await expect(page.locator('.drag-handle')).toHaveCount(0);
});

test('the reorder handle is labeled, keyboard-operable, and meets the 360px quality bar', async ({
	page
}) => {
	await capture(page, 'First task');
	await capture(page, 'Second task');
	await capture(page, 'Third task');

	const handle = reorderHandle(page, 'Third task');
	await expect(handle).toBeVisible();
	await expect(handle).toHaveAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
	await expect(page.locator('#reorder-instructions')).toContainText('Arrow Up');

	await handle.focus();
	const focus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return {
			tag: active.tagName,
			label: active.getAttribute('aria-label'),
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth
		};
	});
	expect(focus.tag).toBe('BUTTON');
	expect(focus.label).toBe('Reorder Third task');
	expect(focus.outlineStyle).toBe('solid');
	expect(focus.outlineWidth).toBe('2px');

	await page.keyboard.press('ArrowUp');
	await expect(taskTitles(page)).toHaveText(['First task', 'Third task', 'Second task']);
	await expect(handle).toBeFocused();
	await page.keyboard.press('ArrowUp');
	await expect(taskTitles(page)).toHaveText(['Third task', 'First task', 'Second task']);
	await expect(handle).toBeFocused();
	await expect(page.getByRole('status')).toContainText('Moved “Third task” to position 1 of 3.');

	await page.keyboard.press('ArrowUp');
	await expect(taskTitles(page)).toHaveText(['Third task', 'First task', 'Second task']);

	await expectAccessibleContrast(page, ['.task-title', '.task-row', '.drag-handle'], 4.5, 3);

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await expect(taskTitles(page)).toHaveText(['Third task', 'First task', 'Second task']);

	await page.setViewportSize({ width: 360, height: 800 });
	await expect
		.poll(async () =>
			page.evaluate(
				() =>
					document.documentElement.scrollWidth <= window.innerWidth &&
					document.body.scrollWidth <= window.innerWidth
			)
		)
		.toBe(true);
	const box = await reorderHandle(page, 'Third task').boundingBox();
	expect(box?.width ?? 0).toBeGreaterThanOrEqual(36);
	expect(box?.height ?? 0).toBeGreaterThanOrEqual(36);

	// Completed Tasks are automatically sorted and have no reorder handles.
	await row(page, 'First task').click();
	await page
		.getByRole('complementary', { name: 'Task details' })
		.getByRole('button', {
			name: 'Complete Task'
		})
		.click();
	await page.getByRole('button', { name: 'Open navigation' }).click();
	await sidebar(page).getByRole('link', { name: 'Completed' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Completed' })).toBeVisible();
	await expect(page.locator('.drag-handle')).toHaveCount(0);
});

test('Tag pages stay automatically sorted and offer no manual reordering', async ({ page }) => {
	await page.keyboard.press('n');
	await titleInput(page).fill('Later task #work');
	await titleInput(page).press('Enter');
	await expect(row(page, 'Later task')).toBeVisible();
	await titleInput(page).fill('Earlier task #work');
	await titleInput(page).press('Enter');
	await expect(row(page, 'Earlier task')).toBeVisible();
	await titleInput(page).press('Escape');

	await sidebar(page).getByRole('link', { name: 'work' }).click();
	await expect(page.getByRole('heading', { level: 1, name: '#work' })).toBeVisible();
	await expect(taskTitles(page)).toHaveText(['Earlier task', 'Later task']);
	await expect(page.locator('.drag-handle')).toHaveCount(0);
});
