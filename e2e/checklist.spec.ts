import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

function clearData(): void {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) return;
	const db = new Database(path.join(dataDir, 'coco.db'));
	try {
		db.prepare('DELETE FROM checklist_items').run();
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

function addInput(page: Page) {
	return detail(page).getByRole('textbox', { name: 'Add a checklist item' });
}

function itemInput(page: Page, index: number) {
	return detail(page).getByRole('textbox', { name: `Checklist item ${index + 1}` });
}

function checkbox(page: Page, text: string, done = false) {
	return detail(page).getByRole('checkbox', {
		name: done ? `Mark “${text}” as not done` : `Mark “${text}” as done`
	});
}

async function itemTexts(page: Page): Promise<string[]> {
	return detail(page)
		.locator('.checklist-input')
		.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
}

async function addChecklistItem(page: Page, text: string): Promise<void> {
	await addInput(page).fill(text);
	await addInput(page).press('Enter');
	await expect(checkbox(page, text.trim())).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	clearData();
	await gotoInbox(page);
});

test.afterAll(() => {
	clearData();
});

test('adds and edits checklist items inline, validates blank text, deletes items, and never shows them as Task rows', async ({
	page
}) => {
	await capture(page, 'Plan the launch');
	await openTask(page, 'Plan the launch');

	await expect(detail(page).getByRole('heading', { name: 'Checklist' })).toBeVisible();
	await expect(
		detail(page).getByText('No checklist items yet. Break this Task into steps below.')
	).toBeVisible();

	await addChecklistItem(page, '  Draft the outline  ');
	await expect(addInput(page)).toHaveValue('');
	await expect(addInput(page)).toBeFocused();
	await addChecklistItem(page, 'Send the invites');

	await expect(itemInput(page, 0)).toHaveValue('Draft the outline');
	await expect(itemInput(page, 1)).toHaveValue('Send the invites');
	await expect(detail(page).locator('.checklist-progress')).toHaveText('0 of 2 done');

	// Checklist items are not Task rows in the Inbox.
	await expect(page.locator('.task-row')).toHaveCount(1);
	await expect(page.locator('.task-row .task-title')).toHaveText(['Plan the launch']);

	await itemInput(page, 0).fill('   Draft the outline v2   ');
	await itemInput(page, 0).press('Enter');
	await expect(itemInput(page, 0)).toHaveValue('Draft the outline v2');
	await expect(checkbox(page, 'Draft the outline v2')).toBeVisible();

	await addInput(page).fill('   ');
	await addInput(page).press('Enter');
	await expect(detail(page).locator('#checklist-add-error')).toContainText(
		'Give the checklist item some text before saving.'
	);
	await expect(addInput(page)).toHaveAttribute('aria-invalid', 'true');
	await expect(detail(page).getByRole('checkbox')).toHaveCount(2);

	await itemInput(page, 1).fill('   ');
	await itemInput(page, 1).press('Enter');
	await expect(detail(page).locator('.checklist-row').nth(1).getByRole('alert')).toContainText(
		'Give the checklist item some text before saving.'
	);
	await expect(itemInput(page, 1)).toHaveAttribute('aria-invalid', 'true');

	await detail(page).getByRole('button', { name: 'Delete “Send the invites”' }).click();
	await expect(detail(page).getByRole('checkbox')).toHaveCount(1);
	await expect(itemInput(page, 1)).toHaveCount(0);

	await page.reload();
	await openTask(page, 'Plan the launch');
	await expect(itemInput(page, 0)).toHaveValue('Draft the outline v2');
	await expect(checkbox(page, 'Draft the outline v2')).toBeVisible();
	await expect(page.locator('.task-row .task-title')).toHaveText(['Plan the launch']);
});

test('reorders and ticks checklist items, keeps the Task open, and shows checklist read-only on Completed Tasks', async ({
	page
}) => {
	await capture(page, 'Stay open');
	await openTask(page, 'Stay open');

	await addChecklistItem(page, 'One');
	await addChecklistItem(page, 'Two');
	await addChecklistItem(page, 'Three');
	expect(await itemTexts(page)).toEqual(['One', 'Two', 'Three']);
	await expect(detail(page).getByRole('button', { name: 'Move “One” up' })).toBeDisabled();

	await detail(page).getByRole('button', { name: 'Move “Three” up' }).click();
	await expect.poll(() => itemTexts(page)).toEqual(['One', 'Three', 'Two']);
	await detail(page).getByRole('button', { name: 'Move “Three” up' }).click();
	await expect.poll(() => itemTexts(page)).toEqual(['Three', 'One', 'Two']);
	await detail(page).getByRole('button', { name: 'Move “Three” down' }).click();
	await expect.poll(() => itemTexts(page)).toEqual(['One', 'Three', 'Two']);

	for (const text of ['One', 'Three', 'Two']) {
		await checkbox(page, text).click();
		await expect(checkbox(page, text, true)).toBeChecked();
	}
	await expect(detail(page).locator('.checklist-progress')).toHaveText('3 of 3 done');

	// Ticking every item leaves the Task open.
	await expect(page.locator('.view-count')).toHaveText('1 open');
	await expect(page.getByRole('button', { name: 'Stay open', exact: true })).toBeVisible();
	await expect(detail(page).getByRole('button', { name: 'Complete Task' })).toBeVisible();

	await checkbox(page, 'Three', true).click();
	await expect(checkbox(page, 'Three')).not.toBeChecked();
	await expect(detail(page).locator('.checklist-progress')).toHaveText('2 of 3 done');
	await expect(page.locator('.view-count')).toHaveText('1 open');

	await page.reload();
	await openTask(page, 'Stay open');
	expect(await itemTexts(page)).toEqual(['One', 'Three', 'Two']);
	await expect(checkbox(page, 'One', true)).toBeChecked();
	await expect(checkbox(page, 'Three')).not.toBeChecked();
	await expect(checkbox(page, 'Two', true)).toBeChecked();
	await expect(detail(page).locator('.checklist-progress')).toHaveText('2 of 3 done');
	await expect(page.locator('.view-count')).toHaveText('1 open');

	await detail(page).getByRole('button', { name: 'Complete Task' }).click();
	await expect(page.getByRole('button', { name: 'Stay open', exact: true })).toHaveCount(0);
	await page.getByRole('link', { name: 'Completed' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Completed' })).toBeVisible();
	await openTask(page, 'Stay open');

	await expect(detail(page).locator('.completed-banner')).toContainText('Completed');
	await expect(detail(page).getByRole('heading', { name: 'Checklist' })).toBeVisible();
	await expect(detail(page).locator('.checklist-text')).toHaveText(['One', 'Three', 'Two']);
	await expect(detail(page).getByRole('checkbox')).toHaveCount(3);
	for (const box of await detail(page).getByRole('checkbox').all()) {
		await expect(box).toBeDisabled();
	}
	await expect(detail(page).getByRole('textbox', { name: 'Checklist item 1' })).toHaveCount(0);
	await expect(detail(page).getByRole('textbox', { name: 'Add a checklist item' })).toHaveCount(0);
	await expect(detail(page).getByRole('button', { name: /Move “/ })).toHaveCount(0);
	await expect(detail(page).getByRole('button', { name: /Delete “/ })).toHaveCount(0);
});

test('checklist controls are keyboard-operable, 360px-friendly, and meet AA contrast', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await capture(page, 'Keyboard checklist');
	await openTask(page, 'Keyboard checklist');

	await addChecklistItem(page, 'First step');
	await addChecklistItem(page, 'Second step');

	// The add input keeps focus after saving, so Shift+Tab reaches the last row's Delete control.
	await page.keyboard.press('Shift+Tab');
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
	expect(focus.label).toBe('Delete “Second step”');
	expect(focus.outlineStyle).toBe('solid');
	expect(focus.outlineWidth).toBe('2px');

	const moveUp = detail(page).getByRole('button', { name: 'Move “Second step” up' });
	await moveUp.focus();
	await page.keyboard.press('Enter');
	await expect.poll(() => itemTexts(page)).toEqual(['Second step', 'First step']);

	const secondCheckbox = checkbox(page, 'Second step');
	await secondCheckbox.focus();
	await page.keyboard.press('Space');
	await expect(checkbox(page, 'Second step', true)).toBeChecked();

	const firstItem = itemInput(page, 0);
	await firstItem.focus();
	await page.keyboard.press('Control+A');
	await page.keyboard.type('Second step revised');
	await page.keyboard.press('Enter');
	await expect(itemInput(page, 0)).toHaveValue('Second step revised');

	await expectAccessibleContrast(
		page,
		[
			'.checklist-progress',
			'.checklist-input',
			'.checklist-input.is-done',
			'.checklist-add-input',
			'.checklist-add-button',
			'.checklist-check'
		],
		4.5,
		4
	);

	await page.setViewportSize({ width: 360, height: 800 });
	await expect.poll(async () => (await detail(page).boundingBox())?.x ?? -1).toBeCloseTo(0, 0);
	await expect.poll(async () => (await detail(page).boundingBox())?.width ?? 0).toBeCloseTo(360, 0);
	const noOverflow = await page.evaluate(
		() =>
			document.documentElement.scrollWidth <= window.innerWidth &&
			document.body.scrollWidth <= window.innerWidth
	);
	expect(noOverflow).toBe(true);

	const rowBoxes = await detail(page)
		.locator('.checklist-row')
		.evaluateAll((rows) =>
			rows.map((row) => {
				const box = row.getBoundingClientRect();
				return { left: box.left, right: box.right };
			})
		);
	expect(rowBoxes.length).toBe(2);
	for (const box of rowBoxes) {
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(360);
	}

	await addInput(page).scrollIntoViewIfNeeded();
	await addInput(page).fill('Third step');
	await detail(page).getByRole('button', { name: 'Add', exact: true }).click();
	await expect(checkbox(page, 'Third step')).toBeVisible();
});
