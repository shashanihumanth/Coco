import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

/**
 * Each test starts from an empty Inbox. The E2E database is a scratch file
 * created for the run, so clearing it here keeps the tests independent of
 * each other and of the shell tests.
 */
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

async function gotoInbox(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

function quickAdd(page: Page) {
	return page.locator('#quick-add');
}

function titleInput(page: Page) {
	return page.getByRole('textbox', { name: 'Task title' });
}

async function capture(page: Page, title: string): Promise<void> {
	if (!(await quickAdd(page).isVisible())) {
		await page.keyboard.press('n');
	}
	await titleInput(page).fill(title);
	await titleInput(page).press('Enter');
}

test.beforeEach(async ({ page }) => {
	clearTasks();
	await gotoInbox(page);
});

test.afterAll(() => {
	clearTasks();
});

test('n and the New Task button open quick-add, and the shortcut is ignored while typing', async ({
	page
}) => {
	const region = quickAdd(page);
	const input = titleInput(page);

	await expect(region).toBeHidden();

	await page.keyboard.press('n');
	await expect(region).toBeVisible();
	await expect(input).toBeFocused();

	// Typing in the input must not trigger the shortcut again.
	await input.press('n');
	await expect(input).toHaveValue('n');
	await expect(region).toBeVisible();

	await input.fill('');
	await input.press('Escape');
	await expect(region).toBeHidden();

	// The visible mouse control opens the same quick-add.
	await page.getByRole('button', { name: 'New Task' }).click();
	await expect(region).toBeVisible();
	await expect(input).toBeFocused();
});

test('Enter saves a trimmed Task, clears the input and keeps quick-add open', async ({ page }) => {
	const input = titleInput(page);
	await page.keyboard.press('n');
	await input.fill('   Draft the brief   ');
	await input.press('Enter');

	await expect(page.getByRole('button', { name: 'Draft the brief', exact: true })).toBeVisible();
	await expect(input).toHaveValue('');
	await expect(input).toBeFocused();
	await expect(quickAdd(page)).toBeVisible();

	await input.press('Escape');
	await expect(quickAdd(page)).toBeHidden();
	await expect(page.getByRole('button', { name: 'New Task' })).toBeFocused();
});

test('a whitespace-only title is rejected inline and nothing is saved', async ({ page }) => {
	const before = await page.locator('.task-row').count();

	await page.keyboard.press('n');
	await titleInput(page).fill('    ');
	await titleInput(page).press('Enter');

	const alert = page.getByRole('alert');
	await expect(alert).toHaveText('Give the Task a title before saving.');
	await expect(titleInput(page)).toHaveAttribute('aria-invalid', 'true');
	await expect(page.locator('.task-row')).toHaveCount(before);
});

test('captured Tasks are appended to the end of the Inbox and survive a restart', async ({
	page
}) => {
	const before = await page.locator('.task-title').allTextContents();

	await capture(page, 'Appended first');
	await expect(page.getByRole('button', { name: 'Appended first', exact: true })).toBeVisible();
	await capture(page, 'Appended second');
	await expect(page.getByRole('button', { name: 'Appended second', exact: true })).toBeVisible();

	const after = await page.locator('.task-title').allTextContents();
	expect(after.slice(before.length)).toEqual(['Appended first', 'Appended second']);

	await page.reload();
	await expect(page.getByRole('button', { name: 'Appended first', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Appended second', exact: true })).toBeVisible();

	const reloaded = await page.locator('.task-title').allTextContents();
	expect(reloaded.slice(before.length)).toEqual(['Appended first', 'Appended second']);
});

test('quick-add and Task rows are keyboard-operable with visible focus and AA contrast', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });

	await page.keyboard.press('n');
	const input = titleInput(page);
	await expect(input).toBeFocused();

	const inputFocus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
	});
	expect(inputFocus.outlineStyle).toBe('solid');
	expect(inputFocus.outlineWidth).toBe('2px');

	await expectAccessibleContrast(
		page,
		['.quick-add-input', '.quick-add-hint', '.quick-add-hint .keycap', '.add-button'],
		4.5,
		4
	);

	await input.fill('   ');
	await input.press('Enter');
	await expectAccessibleContrast(page, ['.quick-add-error'], 4.5, 1);

	await input.fill('Keyboard operated Task');
	await input.press('Enter');
	await expect(
		page.getByRole('button', { name: 'Keyboard operated Task', exact: true })
	).toBeVisible();

	const row = page.getByRole('button', { name: 'Keyboard operated Task', exact: true });
	await row.focus();
	const rowFocus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return {
			tag: active.tagName,
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth
		};
	});
	expect(rowFocus.tag).toBe('BUTTON');
	expect(rowFocus.outlineStyle).toBe('solid');
	expect(rowFocus.outlineWidth).toBe('2px');

	await expectAccessibleContrast(page, ['.task-title', '.task-row'], 4.5, 2);

	await input.press('Escape');
});

test('the Inbox empty state updates once a Task is captured', async ({ page }) => {
	const emptyState = page.getByRole('heading', { level: 2, name: 'Your Inbox is clear.' });
	const rows = page.locator('.task-row');
	const count = page.locator('.view-count');

	await expect(emptyState).toBeVisible();
	await expect(count).toHaveText('0 open');

	await capture(page, 'Fills the Inbox');

	await expect(emptyState).toBeHidden();
	await expect(rows).toHaveCount(1);
	await expect(count).toHaveText('1 open');
});
