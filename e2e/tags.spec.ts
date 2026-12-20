import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

function localDate(offsetDays = 0): string {
	const date = new Date();
	date.setDate(date.getDate() + offsetDays);
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

function clearData(): void {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) return;
	const db = new Database(path.join(dataDir, 'coco.db'));
	try {
		db.pragma('foreign_keys = ON');
		db.prepare('DELETE FROM task_tags').run();
		db.prepare('DELETE FROM tags').run();
		db.prepare('DELETE FROM checklist_items').run();
		db.prepare('DELETE FROM tasks').run();
	} finally {
		db.close();
	}
}

interface SeedTask {
	title: string;
	tags?: string[];
	dueDate?: string | null;
	dueTime?: string | null;
	priority?: 'none' | 'low' | 'medium' | 'high';
	completedAt?: string | null;
}

function seedTask(task: SeedTask): number {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) throw new Error('COCO_E2E_DATA_DIR is not set');
	const db = new Database(path.join(dataDir, 'coco.db'));
	try {
		db.pragma('busy_timeout = 5000');
		const row = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks').get() as {
			next: number;
		};
		const result = db
			.prepare(
				`INSERT INTO tasks (project_id, title, notes, due_date, due_time, priority, completed_at, position, created_at)
				 VALUES (NULL, ?, '', ?, ?, ?, ?, ?, ?)`
			)
			.run(
				task.title,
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
		return taskId;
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

function detail(page: Page) {
	return page.getByRole('complementary', { name: 'Task details' });
}

function sidebar(page: Page) {
	return page.getByRole('complementary', { name: 'Sidebar' });
}

function tagLinks(page: Page) {
	return sidebar(page).locator('section[aria-labelledby="tags-heading"] a');
}

function tagLink(page: Page, name: string) {
	return sidebar(page)
		.locator('section[aria-labelledby="tags-heading"]')
		.getByRole('link', { name, exact: true });
}

function row(page: Page, title: string) {
	return page.getByRole('button', { name: title, exact: true });
}

async function capture(page: Page, title: string): Promise<void> {
	if (!(await quickAdd(page).isVisible())) {
		await page.keyboard.press('n');
	}
	await titleInput(page).fill(title);
	await titleInput(page).press('Enter');
}

async function openTask(page: Page, title: string): Promise<void> {
	await row(page, title).click();
	await expect(detail(page)).toBeVisible();
}

function tagChips(page: Page) {
	return detail(page).locator('.tag-chip');
}

test.beforeEach(() => {
	clearData();
});

test.afterAll(() => {
	clearData();
});

test('inline #tag tokens in quick-add create Tags, strip them from the title, and show first-entered casing', async ({
	page
}) => {
	await gotoInbox(page);
	await expect(sidebar(page).getByText('No Tags yet')).toBeVisible();

	await capture(page, '  Draft the brief #Work #home  ');
	await expect(row(page, 'Draft the brief')).toBeVisible();
	await expect(titleInput(page)).toHaveValue('');

	// Case and duplicate variants reuse the existing Tag and keep first-entered casing.
	await capture(page, 'Review notes tomorrow #HOME #work');
	await expect(row(page, 'Review notes')).toBeVisible();
	await expect(row(page, 'Review notes')).toContainText('Tomorrow');
	await titleInput(page).press('Escape');

	await expect(tagLinks(page)).toHaveText(['home', 'Work']);

	await openTask(page, 'Draft the brief');
	await expect(detail(page).getByRole('heading', { name: 'Tags' })).toBeVisible();
	await expect(tagChips(page)).toHaveText(['#home', '#Work']);
	await expect(detail(page).getByRole('button', { name: 'Remove Tag “Work”' })).toBeVisible();

	// A capture containing only Tags is rejected inline and saves nothing.
	await page.keyboard.press('n');
	await titleInput(page).fill('#onlytag');
	await titleInput(page).press('Enter');
	await expect(page.getByRole('alert')).toHaveText('Give the Task a title before saving.');
	await expect(tagLink(page, 'onlytag')).toHaveCount(0);
});

test('the detail panel adds and removes Tags, rejects blank names, and cleans up unused Tags', async ({
	page
}) => {
	await gotoInbox(page);
	await capture(page, 'Tag me by hand');
	await titleInput(page).press('Escape');
	await openTask(page, 'Tag me by hand');

	const addInput = detail(page).getByRole('textbox', { name: 'Add a Tag' });
	await addInput.fill('   ');
	await addInput.press('Enter');
	await expect(detail(page).locator('#tag-add-error')).toContainText(
		'Give the Tag a name before adding it.'
	);
	await expect(addInput).toHaveAttribute('aria-invalid', 'true');

	await addInput.fill('  Urgent  ');
	await addInput.press('Enter');
	await expect(addInput).toHaveValue('');
	await expect(addInput).toBeFocused();
	await expect(tagChips(page)).toHaveText(['#Urgent']);
	await expect(tagLink(page, 'Urgent')).toBeVisible();

	// Adding the same Tag with different casing creates no duplicate.
	await addInput.fill('urgent');
	await addInput.press('Enter');
	await expect(tagChips(page)).toHaveText(['#Urgent']);
	await expect(tagLinks(page)).toHaveCount(1);

	await detail(page).getByRole('button', { name: 'Remove Tag “Urgent”' }).click();
	await expect(tagChips(page)).toHaveCount(0);
	await expect(tagLink(page, 'Urgent')).toHaveCount(0);
	await expect(sidebar(page).getByText('No Tags yet')).toBeVisible();

	// Removing the last use cleans up the Tag; another Task still using it keeps it.
	await detail(page).getByRole('button', { name: 'Close details' }).click();
	await capture(page, 'Second Task #Shared');
	await expect(row(page, 'Second Task')).toBeVisible();
	await titleInput(page).press('Escape');
	await openTask(page, 'Tag me by hand');
	await addInput.fill('shared');
	await addInput.press('Enter');
	await expect(tagChips(page)).toHaveText(['#Shared']);
	await detail(page).getByRole('button', { name: 'Remove Tag “Shared”' }).click();
	await expect(tagChips(page)).toHaveCount(0);
	await expect(tagLink(page, 'Shared')).toBeVisible();
});

test('a Tag page sorts open Tasks, has a collapsible Completed section, and shows Tags read-only on Completed Tasks', async ({
	page
}) => {
	seedTask({
		title: 'Undated high',
		tags: ['Work'],
		priority: 'high'
	});
	seedTask({
		title: 'Zeta',
		tags: ['Work'],
		dueDate: localDate(2),
		priority: 'high'
	});
	seedTask({
		title: 'Alpha',
		tags: ['Work'],
		dueDate: localDate(2),
		priority: 'high'
	});
	seedTask({
		title: 'Medium task',
		tags: ['Work'],
		dueDate: localDate(2),
		priority: 'medium'
	});
	seedTask({
		title: 'Earlier low',
		tags: ['Work'],
		dueDate: localDate(1),
		priority: 'low'
	});
	seedTask({
		title: 'Old done',
		tags: ['Work'],
		completedAt: '2026-03-01T09:00:00.000Z'
	});
	seedTask({
		title: 'New done',
		tags: ['Work'],
		completedAt: '2026-03-03T09:00:00.000Z'
	});
	seedTask({ title: 'Other Tag', tags: ['Home'] });

	await gotoInbox(page);
	await tagLink(page, 'Work').click();
	await expect(page.getByRole('heading', { level: 1, name: '#Work' })).toBeVisible();
	await expect(page).toHaveTitle('#Work · Coco');
	await expect(page.locator('.view-count')).toHaveText('5 open');

	const openList = page.getByRole('list', { name: 'Work Tasks' });
	await expect(openList.locator('.task-title')).toHaveText([
		'Earlier low',
		'Alpha',
		'Zeta',
		'Medium task',
		'Undated high'
	]);
	await expect(row(page, 'Other Tag')).toHaveCount(0);

	const completed = page.locator('details.completed-section');
	await expect(completed.locator('summary')).toContainText('Completed (2)');
	await expect(completed).not.toHaveAttribute('open', '');
	await completed.locator('summary').click();
	await expect(completed).toHaveAttribute('open', '');
	await expect(completed.locator('.task-title')).toHaveText(['New done', 'Old done']);

	await completed.getByRole('button', { name: 'New done' }).click();
	await expect(detail(page)).toBeVisible();
	await expect(detail(page).getByRole('heading', { name: 'Tags' })).toBeVisible();
	await expect(tagChips(page)).toHaveText(['#Work']);
	await expect(detail(page).getByRole('textbox', { name: 'Add a Tag' })).toHaveCount(0);
	await expect(detail(page).getByRole('button', { name: /Remove Tag/ })).toHaveCount(0);
});

test('quick-add in a Tag view applies that Tag by default and combines it with typed tags, while other views stay unaffected', async ({
	page
}) => {
	seedTask({ title: 'Existing Work Task', tags: ['Work'] });
	await gotoInbox(page);

	// Other views do not apply the Tag view default.
	await capture(page, 'Plain Inbox Task #home');
	await expect(row(page, 'Plain Inbox Task')).toBeVisible();
	await titleInput(page).press('Escape');
	await openTask(page, 'Plain Inbox Task');
	await expect(tagChips(page)).toHaveText(['#home']);
	await detail(page).getByRole('button', { name: 'Close details' }).click();

	await tagLink(page, 'Work').click();
	await expect(page.getByRole('heading', { level: 1, name: '#Work' })).toBeVisible();
	await page.keyboard.press('n');
	await expect(quickAdd(page)).toBeVisible();
	await expect(quickAdd(page).getByText('Adds #Work by default')).toBeVisible();

	await titleInput(page).fill('Captured in Tag #work #today');
	await titleInput(page).press('Enter');
	await expect(row(page, 'Captured in Tag')).toBeVisible();
	await expect(titleInput(page)).toHaveValue('');
	await expect(titleInput(page)).toBeFocused();
	await titleInput(page).press('Escape');

	await openTask(page, 'Captured in Tag');
	await expect(tagChips(page)).toHaveText(['#today', '#Work']);
	await expect(tagLinks(page)).toHaveText(['home', 'today', 'Work']);
});

test('Tag controls and the Tag page are keyboard-operable, 360px-friendly, and meet AA contrast', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	seedTask({ title: 'Keyboard tagged', tags: ['Work'], dueDate: localDate(1), priority: 'high' });
	seedTask({
		title: 'Done tagged',
		tags: ['Work'],
		completedAt: '2026-03-03T09:00:00.000Z'
	});

	await gotoInbox(page);
	await openTask(page, 'Keyboard tagged');

	const addInput = detail(page).getByRole('textbox', { name: 'Add a Tag' });
	await addInput.fill('Focus');
	await addInput.press('Enter');
	await expect(tagChips(page)).toHaveText(['#Focus', '#Work']);

	const removeButton = detail(page).getByRole('button', { name: 'Remove Tag “Focus”' });
	await removeButton.focus();
	const focus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
	});
	expect(focus.outlineStyle).toBe('solid');
	expect(focus.outlineWidth).toBe('2px');
	await page.keyboard.press('Enter');
	await expect(tagChips(page)).toHaveText(['#Work']);

	await expectAccessibleContrast(
		page,
		['.tag-chip', '.tag-chip-text', '.tag-remove', '.tag-add-input', '.tag-add-button'],
		4.5,
		4
	);

	await detail(page).getByRole('button', { name: 'Close details' }).click();
	await tagLink(page, 'Work').click();
	await expect(page.getByRole('heading', { level: 1, name: '#Work' })).toBeVisible();
	await expectAccessibleContrast(
		page,
		['.nav-item.is-active', '.tag-page-summary', '.task-title', '.task-due', '.priority-badge'],
		4.5,
		4
	);

	const noOverflow = async () => {
		expect(
			await page.evaluate(
				() =>
					document.documentElement.scrollWidth <= window.innerWidth &&
					document.body.scrollWidth <= window.innerWidth
			)
		).toBe(true);
	};
	await page.setViewportSize({ width: 360, height: 800 });
	await noOverflow();
	await page.getByRole('button', { name: 'Open navigation' }).click();
	await tagLink(page, 'Work').scrollIntoViewIfNeeded();
	await tagLink(page, 'Work').click();
	await expect(page.getByRole('heading', { level: 1, name: '#Work' })).toBeVisible();
	await expect(sidebar(page)).toBeHidden();
	await noOverflow();

	const summary = page.locator('details.completed-section summary');
	await summary.focus();
	await expect(summary).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.locator('details.completed-section')).toHaveAttribute('open', '');
	await noOverflow();

	await openTask(page, 'Keyboard tagged');
	await expect.poll(async () => (await detail(page).boundingBox())?.x ?? -1).toBeCloseTo(0, 0);
	await expect.poll(async () => (await detail(page).boundingBox())?.width ?? 0).toBeCloseTo(360, 0);
	await noOverflow();
	const chipBoxes = await tagChips(page).evaluateAll((chips) =>
		chips.map((chip) => {
			const box = chip.getBoundingClientRect();
			return { left: box.left, right: box.right };
		})
	);
	for (const box of chipBoxes) {
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(360);
	}
});
