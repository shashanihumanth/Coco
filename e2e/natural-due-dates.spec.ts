import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

function clearTasks(): void {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) return;
	const db = new Database(path.join(dataDir, 'coco.db'));
	try {
		db.prepare('DELETE FROM tasks').run();
	} finally {
		db.close();
	}
}

function localDate(offsetDays = 0): string {
	const date = new Date();
	date.setDate(date.getDate() + offsetDays);
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

async function gotoInbox(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

async function gotoView(page: Page, view: string): Promise<void> {
	await page.goto(`/${view}`);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

function quickAdd(page: Page) {
	return page.locator('#quick-add');
}

function titleInput(page: Page) {
	return page.getByRole('textbox', { name: 'Task title' });
}

function dueChip(page: Page) {
	return quickAdd(page).locator('.due-chip');
}

function row(page: Page, title: string) {
	return page.getByRole('button', { name: title, exact: true });
}

function detail(page: Page) {
	return page.getByRole('complementary', { name: 'Task details' });
}

async function openTask(page: Page, title: string): Promise<void> {
	await row(page, title).click();
	await expect(detail(page)).toBeVisible();
}

test.beforeEach(() => {
	clearTasks();
});

test.afterAll(() => {
	clearTasks();
});

test('quick-add parses a due date and time into a chip and preserves the Task title', async ({
	page
}) => {
	await gotoInbox(page);
	await page.keyboard.press('n');

	const input = titleInput(page);
	await input.fill('Send brief tomorrow 3pm');
	await expect(dueChip(page)).toContainText('Tomorrow');
	await expect(dueChip(page)).toContainText('3:00');

	await input.press('Enter');
	await expect(row(page, 'Send brief')).toBeVisible();
	await expect(row(page, 'Send brief')).toContainText('Tomorrow');

	await page.reload();
	await openTask(page, 'Send brief');
	await expect(detail(page).getByLabel('Due date')).toHaveValue(localDate(1));
	await expect(detail(page).getByLabel('Due time')).toHaveValue('15:00');
});

test('removing the due chip clears the parsed date and keeps the typed title', async ({ page }) => {
	await gotoInbox(page);
	await page.keyboard.press('n');

	const input = titleInput(page);
	await input.fill('Call mom tomorrow');
	await expect(dueChip(page)).toContainText('Tomorrow');

	await quickAdd(page).getByRole('button', { name: 'Remove due date' }).click();
	await expect(dueChip(page)).toHaveCount(0);

	await input.press('Enter');
	await expect(row(page, 'Call mom tomorrow')).toBeVisible();
	await expect(row(page, 'Call mom tomorrow')).not.toContainText('Tomorrow');

	await page.reload();
	await openTask(page, 'Call mom tomorrow');
	await expect(detail(page).getByLabel('Due date')).toHaveValue('');
	await expect(detail(page).getByLabel('Due time')).toHaveValue('');
});

test('a parsed date overrides the Today default', async ({ page }) => {
	await gotoView(page, 'today');
	await page.keyboard.press('n');

	const input = titleInput(page);
	await input.fill('Send brief tomorrow');
	await expect(dueChip(page)).toContainText('Tomorrow');

	await input.press('Enter');
	await expect(row(page, 'Send brief')).toHaveCount(0);
	await expect(page.locator('.view-count')).toHaveText('0 open');
	await expect(input).toHaveValue('');
	await input.press('Escape');

	await page.getByRole('link', { name: 'Upcoming' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Upcoming' })).toBeVisible();
	await expect(row(page, 'Send brief')).toContainText('Tomorrow');
	await openTask(page, 'Send brief');
	await expect(detail(page).getByLabel('Due date')).toHaveValue(localDate(1));
	await expect(detail(page).getByLabel('Due time')).toHaveValue('');
});

test('a bare time parses as today with that local time', async ({ page }) => {
	await gotoView(page, 'today');
	await page.keyboard.press('n');

	const input = titleInput(page);
	await input.fill('Call mom 3pm');
	await expect(dueChip(page)).toContainText('Today');

	await input.press('Enter');
	await expect(row(page, 'Call mom')).toBeVisible();
	await expect(page.locator('.view-count')).toHaveText('1 open');

	await openTask(page, 'Call mom');
	await expect(detail(page).getByLabel('Due date')).toHaveValue(localDate(0));
	await expect(detail(page).getByLabel('Due time')).toHaveValue('15:00');
});

test('invalid date text never blocks saving a valid title', async ({ page }) => {
	await gotoInbox(page);
	await page.keyboard.press('n');
	const input = titleInput(page);

	await input.fill('Feb 30 report');
	await expect(dueChip(page)).toHaveCount(0);
	await input.press('Enter');
	await expect(row(page, 'Feb 30 report')).toBeVisible();
	await input.press('Escape');

	await openTask(page, 'Feb 30 report');
	await expect(detail(page).getByLabel('Due date')).toHaveValue('');
});

test('a date phrase alone does not bypass the Task title requirement', async ({ page }) => {
	await gotoInbox(page);
	await page.keyboard.press('n');
	const input = titleInput(page);

	await input.fill('tomorrow');
	await expect(dueChip(page)).toContainText('Tomorrow');
	await input.press('Enter');

	await expect(page.getByRole('alert')).toHaveText('Give the Task a title before saving.');
	await expect(page.locator('.task-row')).toHaveCount(0);
});

test('the due chip meets the quality bar and AA contrast at desktop and 360px', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoInbox(page);
	await page.keyboard.press('n');
	const input = titleInput(page);
	await input.fill('Review the brief tomorrow 3pm');
	await expect(dueChip(page)).toBeVisible();

	await expectAccessibleContrast(
		page,
		['.due-chip', '.due-chip-label', '.due-chip-remove'],
		4.5,
		3
	);

	const remove = quickAdd(page).getByRole('button', { name: 'Remove due date' });
	await remove.focus();
	const focus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
	});
	expect(focus.outlineStyle).toBe('solid');
	expect(focus.outlineWidth).toBe('2px');

	await page.setViewportSize({ width: 360, height: 800 });
	await expect(dueChip(page)).toBeVisible();
	expect(
		await page.evaluate(
			() =>
				document.documentElement.scrollWidth <= window.innerWidth &&
				document.body.scrollWidth <= window.innerWidth
		)
	).toBe(true);
});
