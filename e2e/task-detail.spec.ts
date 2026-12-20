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

async function gotoInbox(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

async function gotoCompleted(page: Page): Promise<void> {
	await page.getByRole('link', { name: 'Completed' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Completed' })).toBeVisible();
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
	await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
	if (await quickAdd(page).isVisible()) {
		await titleInput(page).press('Escape');
	}
}

function detail(page: Page) {
	return page.getByRole('complementary', { name: 'Task details' });
}

async function openTask(page: Page, title: string): Promise<void> {
	await page.getByRole('button', { name: title, exact: true }).click();
	await expect(detail(page)).toBeVisible();
}

async function completeInInbox(page: Page, title: string): Promise<void> {
	await openTask(page, title);
	await detail(page).getByRole('button', { name: 'Complete Task' }).click();
	await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
	clearTasks();
	await gotoInbox(page);
});

test.afterAll(() => {
	clearTasks();
});

test('selecting a Task opens the detail panel and closing it returns focus to the list', async ({
	page
}) => {
	await capture(page, 'Plan the week');
	await openTask(page, 'Plan the week');

	await expect(detail(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Plan the week');
	await expect(detail(page).getByRole('button', { name: 'Complete Task' })).toBeVisible();
	await expect(detail(page).getByRole('button', { name: 'Delete Task' })).toBeVisible();

	await detail(page).getByRole('button', { name: 'Close details' }).click();
	await expect(detail(page)).toContainText('Nothing selected');
	await expect(detail(page).getByRole('textbox', { name: 'Title' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Plan the week', exact: true })).toBeFocused();
});

test('the detail panel is full-screen and usable at 360px', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await capture(page, 'Small window Task');
	await openTask(page, 'Small window Task');

	await expect.poll(async () => (await detail(page).boundingBox())?.x ?? -1).toBeCloseTo(0, 0);
	const panelBox = await detail(page).boundingBox();
	expect(panelBox?.width).toBeCloseTo(360, 0);
	expect(panelBox?.height).toBeCloseTo(800, 0);
	await expect(detail(page).getByRole('textbox', { name: 'Title' })).toBeVisible();
	await expect(detail(page).getByRole('button', { name: 'Close details' })).toBeFocused();

	const noOverflow = await page.evaluate(
		() =>
			document.documentElement.scrollWidth <= window.innerWidth &&
			document.body.scrollWidth <= window.innerWidth
	);
	expect(noOverflow).toBe(true);

	await detail(page).getByRole('button', { name: 'Close details' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Small window Task', exact: true })).toBeFocused();
	const closedPanel = await detail(page).isVisible();
	expect(closedPanel).toBe(false);
});

test('title editing saves trimmed titles and rejects empty titles inline', async ({ page }) => {
	await capture(page, 'Draft title');
	await openTask(page, 'Draft title');
	const input = detail(page).getByRole('textbox', { name: 'Title' });

	await input.fill('   Revised title   ');
	await input.press('Enter');
	await expect(page.getByRole('button', { name: 'Revised title', exact: true })).toBeVisible();
	await expect(input).toHaveValue('Revised title');

	await input.fill('   ');
	await input.press('Enter');
	const error = detail(page).getByRole('alert');
	await expect(error).toContainText('Give the Task a title before saving.');
	await expect(input).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByRole('button', { name: 'Revised title', exact: true })).toBeVisible();

	await page.reload();
	await expect(page.getByRole('button', { name: 'Revised title', exact: true })).toBeVisible();
});

test('Markdown notes persist, preview renders sanitized HTML, and the toggle works', async ({
	page
}) => {
	await capture(page, 'Write docs');
	await openTask(page, 'Write docs');
	const textbox = detail(page).getByRole('textbox', { name: 'Note' });
	const markdown = [
		'# Release plan',
		'',
		'Some **bold** and *italic* text with a [link](https://example.com).',
		'',
		'<script>window.__xss = true</script>',
		'<img src=x onerror="window.__xss = true">',
		'[bad](javascript:window.__xss=true)'
	].join('\n');

	await textbox.fill(markdown);
	await detail(page).getByRole('button', { name: 'Preview' }).click();

	const preview = detail(page).locator('.note-preview');
	await expect(preview.locator('h1')).toHaveText('Release plan');
	await expect(preview.locator('strong')).toHaveText('bold');
	await expect(preview.locator('em')).toHaveText('italic');
	await expect(preview.getByRole('link', { name: 'link' })).toHaveAttribute(
		'href',
		'https://example.com'
	);
	await expect(preview.locator('script')).toHaveCount(0);
	await expect(preview.locator('img')).toHaveCount(0);
	await expect(preview).not.toContainText('window.__xss');
	expect(await page.evaluate(() => (window as { __xss?: boolean }).__xss)).toBeUndefined();

	await expectAccessibleContrast(
		page,
		[
			'.detail-label',
			'.note-preview h1',
			'.note-preview p',
			'.note-preview a',
			'.toggle-button[aria-pressed="true"]',
			'.primary-button',
			'.delete-trigger'
		],
		4.5,
		5
	);

	await detail(page).getByRole('button', { name: 'Edit' }).click();
	await expect(textbox).toHaveValue(markdown);
	await detail(page).getByRole('button', { name: 'Preview' }).click();
	await expect(preview.locator('h1')).toHaveText('Release plan');

	const saveNote = detail(page).getByRole('button', { name: 'Save note' });
	await saveNote.click();
	await expect(saveNote).toBeDisabled();

	await page.reload();
	await openTask(page, 'Write docs');
	await expect(detail(page).getByRole('textbox', { name: 'Note' })).toHaveValue(markdown);
	await detail(page).getByRole('button', { name: 'Preview' }).click();
	await expect(detail(page).locator('.note-preview h1')).toHaveText('Release plan');
});

test('completing removes a Task from the Inbox, shows Completed newest first, and reopening appends it to the Inbox', async ({
	page
}) => {
	await capture(page, 'First task');
	await capture(page, 'Second task');
	await capture(page, 'Third task');

	await completeInInbox(page, 'First task');
	await expect(page.locator('.view-count')).toHaveText('2 open');
	await expect(detail(page)).toContainText('Nothing selected');

	await completeInInbox(page, 'Second task');
	await expect(page.locator('.view-count')).toHaveText('1 open');

	await gotoCompleted(page);
	await expect(
		page.getByRole('list', { name: 'Completed Tasks' }).locator('.task-title')
	).toHaveText(['Second task', 'First task']);

	const completedRow = page.getByRole('button', { name: 'First task', exact: true });
	await completedRow.focus();
	await page.keyboard.press('Enter');
	await expect(detail(page)).toBeVisible();
	await expect(detail(page).locator('.completed-banner')).toContainText('Completed');
	await expect(detail(page).getByRole('textbox', { name: 'Title' })).toHaveCount(0);
	await expect(detail(page).getByRole('textbox', { name: 'Note' })).toHaveCount(0);
	await expect(detail(page).getByRole('button', { name: 'Preview' })).toHaveCount(0);
	await expect(detail(page)).toContainText('Completed Tasks are read-only until reopened.');

	await detail(page).getByRole('button', { name: 'Reopen Task' }).click();
	await expect(
		page.getByRole('list', { name: 'Completed Tasks' }).locator('.task-title')
	).toHaveText(['Second task']);

	await page.getByRole('link', { name: 'Inbox' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await expect(page.locator('.task-title')).toHaveText(['Third task', 'First task']);
});

test('deleting a Task asks for confirmation, cancel keeps it, and confirm removes it', async ({
	page
}) => {
	await capture(page, 'Keep or delete');
	await openTask(page, 'Keep or delete');

	await detail(page).getByRole('button', { name: 'Delete Task' }).click();
	const confirm = detail(page).getByRole('alertdialog');
	await expect(confirm).toContainText('Delete this Task?');
	await expect(confirm).toContainText('cannot be undone');
	await expect(detail(page).getByRole('button', { name: 'Cancel' })).toBeFocused();

	await detail(page).getByRole('button', { name: 'Cancel' }).click();
	await expect(confirm).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Keep or delete', exact: true })).toBeVisible();
	await expect(detail(page).getByRole('button', { name: 'Delete Task' })).toBeFocused();

	await detail(page).getByRole('button', { name: 'Delete Task' }).click();
	await detail(page).getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page.getByRole('button', { name: 'Keep or delete', exact: true })).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 2, name: 'Your Inbox is clear.' })).toBeVisible();
	await expect(detail(page)).toContainText('Nothing selected');

	await page.reload();
	await expect(page.getByRole('heading', { level: 2, name: 'Your Inbox is clear.' })).toBeVisible();
});

test('Completed view has purposeful empty guidance, keyboard focus and AA contrast', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoCompleted(page);

	await expect(page).toHaveTitle('Completed · Coco');
	await expect(page.getByRole('link', { name: 'Completed' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(
		page.getByRole('heading', { level: 2, name: 'Nothing completed yet.' })
	).toBeVisible();
	await expect(page.getByText(/Finished Tasks collect here, newest first/)).toBeVisible();

	const openInbox = page.getByRole('link', { name: 'Open Inbox' });
	for (let step = 0; step < 10; step += 1) {
		await page.keyboard.press('Tab');
		if (await openInbox.evaluate((element) => element === document.activeElement)) break;
	}
	await expect(openInbox).toBeFocused();
	const focus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
	});
	expect(focus.outlineStyle).toBe('solid');
	expect(focus.outlineWidth).toBe('2px');

	await expectAccessibleContrast(
		page,
		[
			'h1.view-title',
			'.view-count',
			'.empty-title',
			'.empty-copy',
			'.empty-action',
			'.nav-item.is-active',
			'.detail-label',
			'.detail-title',
			'.detail-copy'
		],
		4.5,
		8
	);

	await openInbox.press('Enter');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
});
