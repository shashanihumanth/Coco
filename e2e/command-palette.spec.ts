import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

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
		db.prepare('DELETE FROM projects').run();
		db.prepare('DELETE FROM areas').run();
	} finally {
		db.close();
	}
}

function seedArea(name: string): number {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) throw new Error('COCO_E2E_DATA_DIR is not set');
	const db = new Database(path.join(dataDir, 'coco.db'));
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

function seedProject(
	areaId: number,
	name: string,
	notes = '',
	completedAt: string | null = null
): number {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) throw new Error('COCO_E2E_DATA_DIR is not set');
	const db = new Database(path.join(dataDir, 'coco.db'));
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

interface SeedTask {
	title: string;
	notes?: string;
	tags?: string[];
	checklist?: string[];
	projectId?: number | null;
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
				 VALUES (?, ?, ?, NULL, NULL, 'none', ?, ?, ?)`
			)
			.run(
				task.projectId ?? null,
				task.title,
				task.notes ?? '',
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

async function gotoInbox(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

function palette(page: Page) {
	return page.getByRole('dialog', { name: 'Command palette' });
}

function paletteInput(page: Page) {
	return palette(page).getByRole('combobox', { name: 'Search commands and Tasks' });
}

async function openPalette(page: Page): Promise<void> {
	await page.keyboard.press('Control+k');
	await expect(palette(page)).toBeVisible();
	await expect(paletteInput(page)).toBeFocused();
}

test.beforeEach(() => {
	clearData();
});

test.afterAll(() => {
	clearData();
});

test('command palette opens with Cmd/Ctrl+K, lists and executes actions, and works with keyboard and mouse', async ({
	page
}) => {
	const areaId = seedArea('Client Alpha');
	const projectId = seedProject(areaId, 'Website Relaunch');
	seedTask({ title: 'Standalone Task', tags: ['Urgent'] });

	await gotoInbox(page);

	const trigger = page.getByRole('button', { name: 'Open command palette' });
	await expect(trigger).toBeVisible();
	await trigger.click();
	await expect(palette(page)).toBeVisible();
	await expect(paletteInput(page)).toBeFocused();

	const options = palette(page).getByRole('option');
	for (const label of [
		'Inbox',
		'Today',
		'Upcoming',
		'All Tasks',
		'Completed',
		'Search',
		'New Task',
		'Toggle theme',
		'Client Alpha',
		'Website Relaunch',
		'#Urgent'
	]) {
		await expect(palette(page).getByRole('option', { name: label, exact: true })).toBeVisible();
	}
	await expect(options.first()).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(palette(page)).toBeHidden();
	await expect(trigger).toBeFocused();

	await openPalette(page);
	await paletteInput(page).fill('today');
	await expect(palette(page).getByRole('option', { name: 'Today', exact: true })).toBeVisible();
	await expect(palette(page).getByRole('option', { name: 'Inbox', exact: true })).toHaveCount(0);
	await paletteInput(page).press('Enter');
	await expect(palette(page)).toBeHidden();
	await expect(page).toHaveURL(/\/today$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

	await openPalette(page);
	await paletteInput(page).fill('completed');
	await palette(page).getByRole('option', { name: 'Completed', exact: true }).click();
	await expect(palette(page)).toBeHidden();
	await expect(page).toHaveURL(/\/completed$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Completed' })).toBeVisible();

	await page.getByRole('link', { name: 'Inbox', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();

	await openPalette(page);
	await paletteInput(page).fill('relaunch');
	await palette(page).getByRole('option', { name: 'Website Relaunch', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/projects/${projectId}$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Website Relaunch' })).toBeVisible();

	await openPalette(page);
	await paletteInput(page).fill('alpha');
	await palette(page).getByRole('option', { name: 'Client Alpha', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/areas/${areaId}$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Client Alpha' })).toBeVisible();

	await openPalette(page);
	await paletteInput(page).fill('urgent');
	await palette(page).getByRole('option', { name: '#Urgent', exact: true }).click();
	await expect(page).toHaveURL(/\/tags\/\d+$/);
	await expect(page.getByRole('heading', { level: 1, name: '#Urgent' })).toBeVisible();

	// Arrow keys move the active option; Enter executes it.
	await openPalette(page);
	await paletteInput(page).fill('new task');
	await expect(
		palette(page).getByRole('option', { name: 'New Task', exact: true })
	).toHaveAttribute('aria-selected', 'true');
	await paletteInput(page).press('ArrowDown');
	await expect(
		palette(page).getByRole('option', { name: 'New Task', exact: true })
	).toHaveAttribute('aria-selected', 'true');
	await paletteInput(page).press('ArrowUp');
	await paletteInput(page).press('Enter');
	await expect(palette(page)).toBeHidden();
	await expect(page.locator('#quick-add')).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Task title' })).toBeFocused();
	await page.getByRole('textbox', { name: 'Task title' }).press('Escape');
});

test('palette Task search reuses Search behavior and selecting a Task opens its detail', async ({
	page
}) => {
	const areaId = seedArea('Client Alpha');
	const projectId = seedProject(areaId, 'Website Relaunch');
	const openTaskId = seedTask({
		title: 'Write launch brief',
		projectId,
		notes: 'Mention the Terracotta Palette and release plan',
		tags: ['Urgent'],
		checklist: ['Review release checklist']
	});
	seedTask({ title: 'Old release notes', completedAt: '2026-03-03T09:00:00.000Z' });
	seedTask({ title: 'Unrelated errand' });

	await gotoInbox(page);
	await openPalette(page);

	const searchResponse = page.waitForResponse((response) =>
		response.url().includes('/api/search?q=release')
	);
	await paletteInput(page).fill('release');
	await searchResponse;

	const results = palette(page).getByRole('listbox', { name: 'Results' });
	await expect(
		palette(page).getByRole('option', { name: 'Write launch brief', exact: true })
	).toBeVisible();
	await expect(
		palette(page).getByRole('option', { name: 'Old release notes', exact: true })
	).toBeVisible();
	await expect(
		palette(page).getByRole('option', { name: 'Unrelated errand', exact: true })
	).toHaveCount(0);
	const taskLabels = await results
		.locator('[data-palette-kind="task"]')
		.evaluateAll((elements) => elements.map((element) => element.getAttribute('aria-label')));
	expect(taskLabels).toEqual(['Write launch brief', 'Old release notes']);

	// Search matches notes, Tags, and checklist text too, just like the Search view.
	await paletteInput(page).fill('terracotta');
	await expect(
		palette(page).getByRole('option', { name: 'Write launch brief', exact: true })
	).toBeVisible();
	await paletteInput(page).fill('urgent');
	await expect(
		palette(page).getByRole('option', { name: 'Write launch brief', exact: true })
	).toBeVisible();

	await paletteInput(page).fill('release');
	await expect(
		palette(page).getByRole('option', { name: 'Write launch brief', exact: true })
	).toBeVisible();
	await palette(page).getByRole('option', { name: 'Write launch brief', exact: true }).click();
	await expect(palette(page)).toBeHidden();
	await expect(page).toHaveURL(new RegExp(`/search\\?q=release&open=${openTaskId}$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();
	const detail = page.getByRole('complementary', { name: 'Task details' });
	await expect(detail).toBeVisible();
	await expect(detail.getByRole('textbox', { name: 'Title' })).toHaveValue('Write launch brief');
	await expect(detail.getByRole('button', { name: 'Complete Task' })).toBeVisible();

	// Selecting a Task with the keyboard opens its detail too.
	await detail.getByRole('button', { name: 'Close details' }).click();
	await openPalette(page);
	await paletteInput(page).fill('errand');
	await expect(
		palette(page).getByRole('option', { name: 'Unrelated errand', exact: true })
	).toBeVisible();
	await paletteInput(page).press('Enter');
	await expect(palette(page)).toBeHidden();
	await expect(page).toHaveURL(/\/search\?q=errand&open=\d+$/);
	await expect(detail.getByRole('textbox', { name: 'Title' })).toHaveValue('Unrelated errand');
});

test('command palette includes completed Projects and navigates to them', async ({ page }) => {
	const areaId = seedArea('Client Alpha');
	const projectId = seedProject(areaId, 'Shipped Website', '', '2026-03-01T09:00:00.000Z');

	await gotoInbox(page);
	await openPalette(page);
	const option = palette(page).getByRole('option', { name: 'Shipped Website', exact: true });
	await expect(option).toBeVisible();
	await expect(option).toContainText('Completed Project');

	await paletteInput(page).fill('shipped');
	await expect(option).toBeVisible();
	await option.click();
	await expect(palette(page)).toBeHidden();
	await expect(page).toHaveURL(new RegExp(`/projects/${projectId}$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Shipped Website' })).toBeVisible();
});

test('direct shortcuts work outside inputs, are ignored while typing, and the cheatsheet opens with ? and closes with Esc', async ({
	page
}) => {
	await gotoInbox(page);

	// n opens quick-add and keys typed into the input never trigger shortcuts.
	await page.keyboard.press('n');
	await expect(page.locator('#quick-add')).toBeVisible();
	const quickAddInput = page.getByRole('textbox', { name: 'Task title' });
	await expect(quickAddInput).toBeFocused();
	await quickAddInput.pressSequentially('n / ? g i c');
	await expect(quickAddInput).toHaveValue('n / ? g i c');
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await quickAddInput.fill('Shortcut Task');
	await quickAddInput.press('Enter');
	await expect(page.getByRole('button', { name: 'Shortcut Task', exact: true })).toBeVisible();
	await quickAddInput.press('Escape');
	await expect(page.locator('#quick-add')).toBeHidden();

	// e focuses the selected Task's title; c and e are ignored while typing.
	await page.getByRole('button', { name: 'Shortcut Task', exact: true }).click();
	const detail = page.getByRole('complementary', { name: 'Task details' });
	await expect(detail).toBeVisible();
	await page.keyboard.press('e');
	const titleInput = detail.getByRole('textbox', { name: 'Title' });
	await expect(titleInput).toBeFocused();
	await page.keyboard.press('c');
	await expect(detail.getByRole('button', { name: 'Complete Task' })).toBeVisible();
	await expect(titleInput).not.toHaveValue('Shortcut Task');
	await titleInput.fill('Shortcut Task');
	await titleInput.press('Enter');
	await expect(titleInput).toHaveValue('Shortcut Task');

	// c completes the selected open Task.
	await page.getByRole('heading', { level: 1, name: 'Inbox' }).click();
	await page.keyboard.press('c');
	await expect(page.getByRole('button', { name: 'Shortcut Task', exact: true })).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 2, name: 'Your Inbox is clear.' })).toBeVisible();

	// g then i/t/u/a/c jumps to Inbox, Today, Upcoming, All Tasks, and Completed.
	await page.keyboard.press('g');
	await page.keyboard.press('c');
	await expect(page).toHaveURL(/\/completed$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Completed' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Shortcut Task', exact: true })).toBeVisible();

	await page.keyboard.press('g');
	await page.keyboard.press('t');
	await expect(page).toHaveURL(/\/today$/);
	await page.keyboard.press('g');
	await page.keyboard.press('u');
	await expect(page).toHaveURL(/\/upcoming$/);
	await page.keyboard.press('g');
	await page.keyboard.press('a');
	await expect(page).toHaveURL(/\/all-tasks$/);
	await page.keyboard.press('g');
	await page.keyboard.press('i');
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();

	// '/' navigates to Search and focuses the field; typing shortcut keys there is ignored.
	await page.keyboard.press('/');
	await expect(page).toHaveURL(/\/search$/);
	const searchbox = page.getByRole('searchbox', { name: 'Search' });
	await expect(searchbox).toBeFocused();
	await searchbox.pressSequentially('g i c n e ? /');
	await expect(searchbox).toHaveValue('g i c n e ? /');
	await expect(page).toHaveURL(/\/search$/);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await searchbox.press('Escape');

	await page.getByRole('link', { name: 'Inbox', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();

	// n from a view without quick-add falls back to the Inbox and opens quick-add.
	await page.keyboard.press('g');
	await page.keyboard.press('c');
	await expect(page).toHaveURL(/\/completed$/);
	await page.keyboard.press('n');
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('#quick-add')).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Task title' })).toBeFocused();
	await page.getByRole('textbox', { name: 'Task title' }).press('Escape');
	await expect(page.locator('#quick-add')).toBeHidden();

	// ? opens the cheatsheet, which lists every shortcut and closes with Esc.
	const sidebarShortcuts = page.getByRole('button', { name: 'Keyboard shortcuts' });
	await expect(sidebarShortcuts).toBeVisible();
	await page.getByRole('heading', { level: 1, name: 'Inbox' }).click();
	await page.keyboard.press('Shift+/');
	const cheatsheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(cheatsheet).toBeVisible();
	await expect(cheatsheet).toContainText('Open command palette');
	await expect(cheatsheet).toContainText('New Task');
	await expect(cheatsheet).toContainText('Complete selected Task');
	await expect(cheatsheet).toContainText('Edit selected Task');
	await expect(cheatsheet).toContainText('Search');
	for (const label of ['Inbox', 'Today', 'Upcoming', 'All Tasks', 'Completed']) {
		await expect(cheatsheet.getByText(label, { exact: true })).toBeVisible();
	}
	const cheatsheetKeys = await cheatsheet.locator('kbd').allTextContents();
	for (const key of [
		'Cmd/Ctrl',
		'K',
		'n',
		'c',
		'e',
		'/',
		'?',
		'Esc',
		'g',
		'i',
		't',
		'u',
		'a',
		'c'
	]) {
		expect(cheatsheetKeys).toContain(key);
	}
	await page.keyboard.press('Escape');
	await expect(cheatsheet).toBeHidden();

	// Mouse parity: the sidebar button opens the cheatsheet and its close button closes it.
	await sidebarShortcuts.click();
	await expect(cheatsheet).toBeVisible();
	await expect(cheatsheet.getByRole('button', { name: 'Close keyboard shortcuts' })).toBeFocused();
	await cheatsheet.getByRole('button', { name: 'Close keyboard shortcuts' }).click();
	await expect(cheatsheet).toBeHidden();
	await expect(sidebarShortcuts).toBeFocused();
});

test('palette theme toggle persists the shared theme preference across reloads', async ({
	page
}) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	await gotoInbox(page);
	await expect(page.locator('html')).not.toHaveAttribute('data-theme');
	expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
		'rgb(25, 21, 18)'
	);

	await openPalette(page);
	await expect(
		palette(page).getByRole('option', { name: 'Toggle theme', exact: true })
	).toContainText('Switch to light');
	await palette(page).getByRole('option', { name: 'Toggle theme', exact: true }).click();
	await expect(palette(page)).toBeHidden();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	expect(await page.evaluate(() => localStorage.getItem('coco.theme'))).toBe('light');
	expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
		'rgb(247, 242, 232)'
	);

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
		'rgb(247, 242, 232)'
	);

	await openPalette(page);
	await expect(
		palette(page).getByRole('option', { name: 'Toggle theme', exact: true })
	).toContainText('Switch to dark');
	await palette(page).getByRole('option', { name: 'Toggle theme', exact: true }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	expect(await page.evaluate(() => localStorage.getItem('coco.theme'))).toBe('dark');

	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
		'rgb(25, 21, 18)'
	);
});

test('palette and cheatsheet meet the quality bar and work at 360px', async ({ page }) => {
	const areaId = seedArea('Launch Team');
	const projectId = seedProject(areaId, 'Launch Plan');
	seedTask({
		title: 'Launch brief',
		projectId,
		notes: 'Prepare launch copy',
		tags: ['Launch']
	});

	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoInbox(page);
	await openPalette(page);

	await expectAccessibleContrast(
		page,
		[
			'.palette-input',
			'.palette-option.is-active',
			'.palette-option.is-active .option-label',
			'.palette-option.is-active .option-meta',
			'.group-label',
			'.palette-footer',
			'.footer-hint'
		],
		4.5,
		6
	);
	const focus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return {
			id: active.id,
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth
		};
	});
	expect(focus.id).toBe('command-palette-input');
	expect(focus.outlineStyle).toBe('solid');
	expect(focus.outlineWidth).toBe('2px');
	const optionBox = await palette(page)
		.getByRole('option', { name: 'Inbox', exact: true })
		.boundingBox();
	expect(optionBox?.height ?? 0).toBeGreaterThanOrEqual(44);

	await paletteInput(page).fill('launch');
	await expect(
		palette(page).getByRole('option', { name: 'Launch brief', exact: true })
	).toBeVisible();
	await expectAccessibleContrast(
		page,
		['.palette-option.is-active .option-label', '.palette-option.is-active .option-meta'],
		4.5,
		1
	);
	await page.keyboard.press('Escape');

	await page.getByRole('heading', { level: 1, name: 'Inbox' }).click();
	await page.keyboard.press('Shift+/');
	const cheatsheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(cheatsheet).toBeVisible();
	await expectAccessibleContrast(
		page,
		[
			'.cheatsheet-title',
			'.cheatsheet-copy',
			'.cheatsheet-section-title',
			'.cheatsheet-label',
			'.cheatsheet-keys .keycap'
		],
		4.5,
		5
	);
	const closeFocus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return {
			label: active.getAttribute('aria-label'),
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth
		};
	});
	expect(closeFocus.label).toBe('Close keyboard shortcuts');
	expect(closeFocus.outlineStyle).toBe('solid');
	expect(closeFocus.outlineWidth).toBe('2px');
	await page.keyboard.press('Escape');
	await expect(cheatsheet).toBeHidden();

	// Reduced motion collapses the overlay animation.
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await openPalette(page);
	const reduced = await page.evaluate(() => {
		const panel = document.querySelector('.palette') as Element;
		const value = getComputedStyle(panel).animationDuration;
		const numeric = parseFloat(value);
		return value.trim().endsWith('ms') ? numeric / 1000 : numeric;
	});
	expect(reduced).toBeLessThanOrEqual(0.001);
	await page.keyboard.press('Escape');
	await page.emulateMedia({ reducedMotion: 'no-preference' });

	// 360px layout: palette and cheatsheet stay inside the viewport with no horizontal scroll.
	await page.setViewportSize({ width: 360, height: 800 });
	await gotoInbox(page);
	const noOverflow = async () => {
		expect(
			await page.evaluate(
				() =>
					document.documentElement.scrollWidth <= window.innerWidth &&
					document.body.scrollWidth <= window.innerWidth
			)
		).toBe(true);
	};
	await noOverflow();

	const trigger = page.getByRole('button', { name: 'Open command palette' });
	const triggerBox = await trigger.boundingBox();
	expect(triggerBox?.width ?? 0).toBeGreaterThanOrEqual(36);
	expect(triggerBox?.height ?? 0).toBeGreaterThanOrEqual(36);
	await trigger.click();
	await expect(palette(page)).toBeVisible();
	await noOverflow();
	const paletteBox = await palette(page).boundingBox();
	expect(paletteBox?.x ?? -1).toBeGreaterThanOrEqual(0);
	expect((paletteBox?.x ?? 0) + (paletteBox?.width ?? 0)).toBeLessThanOrEqual(360);
	const optionBoxes = await palette(page)
		.getByRole('option')
		.evaluateAll((elements) =>
			elements.map((element) => {
				const box = element.getBoundingClientRect();
				return { left: box.left, right: box.right, height: box.height };
			})
		);
	for (const box of optionBoxes) {
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(360);
		expect(box.height).toBeGreaterThanOrEqual(43.5);
	}
	await palette(page).getByRole('option', { name: 'Today', exact: true }).click();
	await expect(page).toHaveURL(/\/today$/);
	await noOverflow();

	await page.keyboard.press('Shift+/');
	await expect(cheatsheet).toBeVisible();
	await noOverflow();
	const cheatsheetBox = await cheatsheet.boundingBox();
	expect(cheatsheetBox?.x ?? -1).toBeGreaterThanOrEqual(0);
	expect((cheatsheetBox?.x ?? 0) + (cheatsheetBox?.width ?? 0)).toBeLessThanOrEqual(360);
	expect((cheatsheetBox?.y ?? -1) + (cheatsheetBox?.height ?? 0)).toBeLessThanOrEqual(800);
	await cheatsheet.getByRole('button', { name: 'Close keyboard shortcuts' }).click();
	await expect(cheatsheet).toBeHidden();
	await noOverflow();
});
