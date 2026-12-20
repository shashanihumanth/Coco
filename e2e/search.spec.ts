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

function seedProject(areaId: number, name: string, notes = ''): number {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) throw new Error('COCO_E2E_DATA_DIR is not set');
	const db = new Database(path.join(dataDir, 'coco.db'));
	try {
		db.pragma('busy_timeout = 5000');
		const result = db
			.prepare(
				'INSERT INTO projects (area_id, name, name_key, notes, completed_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)'
			)
			.run(areaId, name, name.trim().toLowerCase(), notes, new Date().toISOString());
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

async function gotoSearch(page: Page, query?: string): Promise<void> {
	await page.goto(query === undefined ? '/search' : `/search?q=${encodeURIComponent(query)}`);
	await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

function searchbox(page: Page) {
	return page.getByRole('searchbox', { name: 'Search' });
}

function detail(page: Page) {
	return page.getByRole('complementary', { name: 'Task details' });
}

function main(page: Page) {
	return page.getByRole('main');
}

function row(page: Page, title: string) {
	return page.getByRole('button', { name: title, exact: true });
}

async function noOverflow(page: Page): Promise<void> {
	expect(
		await page.evaluate(
			() =>
				document.documentElement.scrollWidth <= window.innerWidth &&
				document.body.scrollWidth <= window.innerWidth
		)
	).toBe(true);
}

test.beforeEach(() => {
	clearData();
});

test.afterAll(() => {
	clearData();
});

test('live search matches every field, lists open Tasks before Completed ones, and opens Task details', async ({
	page
}) => {
	const areaId = seedArea('Client Alpha');
	const projectId = seedProject(areaId, 'Website Relaunch');
	seedTask({
		title: 'Write launch brief',
		projectId,
		notes: 'Mention the Terracotta Palette and release plan',
		tags: ['Urgent'],
		checklist: ['Review release checklist'],
		dueDate: localDate(2),
		priority: 'high'
	});
	seedTask({ title: 'Pay invoice', tags: ['Finance'] });
	seedTask({
		title: 'Old release notes',
		completedAt: '2026-03-03T09:00:00.000Z'
	});
	seedTask({ title: 'Unrelated errand' });

	await page.goto('/');
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await expect(page).toHaveURL(/\/search$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();
	await expect(searchbox(page)).toBeFocused();
	await expect(page.getByRole('heading', { level: 2, name: 'Find anything.' })).toBeVisible();
	await expect(
		page.getByText(
			'Search Task titles, notes, checklist items, Tags, Projects, and Areas as you type.'
		)
	).toBeVisible();

	// Live results update as the owner types, matching notes and checklist text case-insensitively.
	await searchbox(page).pressSequentially('RELEASE', { delay: 10 });
	await expect(row(page, 'Write launch brief')).toBeVisible();
	await expect(row(page, 'Old release notes')).toBeVisible();
	await expect(row(page, 'Unrelated errand')).toHaveCount(0);
	await expect(page.locator('.view-count')).toHaveText('2 results');
	await expect(page.locator('#main-content .task-row .task-title')).toHaveText([
		'Write launch brief',
		'Old release notes'
	]);
	await expect(page.getByRole('heading', { level: 2, name: 'Open Tasks' })).toBeVisible();
	await expect(page.getByRole('heading', { level: 2, name: 'Completed Tasks' })).toBeVisible();

	// Notes, Tag names, and Task titles all match.
	await searchbox(page).fill('terracotta');
	await expect(row(page, 'Write launch brief')).toBeVisible();
	await expect(page.locator('#main-content .task-row')).toHaveCount(1);

	await searchbox(page).fill('FINANCE');
	await expect(row(page, 'Pay invoice')).toBeVisible();
	await expect(row(page, 'Write launch brief')).toHaveCount(0);

	await searchbox(page).fill('brief');
	await expect(row(page, 'Write launch brief')).toBeVisible();

	// Selecting a Task opens its detail panel; closing returns focus to its result row.
	await row(page, 'Write launch brief').click();
	await expect(detail(page)).toBeVisible();
	await expect(detail(page).getByRole('textbox', { name: 'Title' })).toHaveValue(
		'Write launch brief'
	);
	await detail(page).getByRole('button', { name: 'Close details' }).click();
	await expect(detail(page)).toContainText('Nothing selected');
	await expect(row(page, 'Write launch brief')).toBeFocused();

	// Matching Projects and Areas appear as jump results and navigate.
	await searchbox(page).fill('relaunch');
	await expect(main(page).getByRole('heading', { level: 2, name: 'Projects' })).toBeVisible();
	const projectLink = main(page).getByRole('link', { name: 'Website Relaunch', exact: true });
	await expect(projectLink).toBeVisible();
	await expect(projectLink).toContainText('Client Alpha');
	await projectLink.click();
	await expect(page).toHaveURL(new RegExp(`/projects/${projectId}$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Website Relaunch' })).toBeVisible();

	await gotoSearch(page, 'alpha');
	await expect(main(page).getByRole('heading', { level: 2, name: 'Areas' })).toBeVisible();
	const areaLink = main(page).getByRole('link', { name: 'Client Alpha', exact: true });
	await expect(areaLink).toBeVisible();
	await areaLink.click();
	await expect(page).toHaveURL(new RegExp(`/areas/${areaId}$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Client Alpha' })).toBeVisible();
});

test('Search treats wildcards literally, has purposeful empty and no-results states, and is keyboard operable', async ({
	page
}) => {
	seedTask({ title: 'Battery 100% charged' });
	seedTask({ title: 'Battery 1000 charged' });
	seedTask({ title: 'under_score task' });
	seedTask({ title: 'back\\slash task' });
	seedTask({ title: 'Ordinary task' });

	await gotoSearch(page);
	await expect(searchbox(page)).toBeFocused();
	await expect(page.getByRole('heading', { level: 2, name: 'Find anything.' })).toBeVisible();
	await expect(page.getByRole('list', { name: 'Search tips' }).locator('kbd')).toHaveText([
		'/',
		'↑',
		'↓',
		'Enter'
	]);

	await searchbox(page).fill('%');
	await expect(row(page, 'Battery 100% charged')).toBeVisible();
	await expect(row(page, 'Battery 1000 charged')).toHaveCount(0);
	await expect(page.locator('.view-count')).toHaveText('1 result');

	await searchbox(page).fill('_');
	await expect(row(page, 'under_score task')).toBeVisible();
	await expect(row(page, 'Ordinary task')).toHaveCount(0);

	await searchbox(page).fill('\\');
	await expect(row(page, 'back\\slash task')).toBeVisible();
	await expect(page.locator('#main-content .task-row')).toHaveCount(1);

	// No-results state names the query and offers a recovery action.
	await searchbox(page).fill('zzzzzz');
	await expect(
		page.getByRole('heading', { level: 2, name: 'No matches for “zzzzzz”.' })
	).toBeVisible();
	await expect(page.getByText('Try a shorter word or check the spelling.')).toBeVisible();
	await expect(page.getByRole('list', { name: 'Shortcut hints' }).locator('kbd')).toHaveText([
		'/',
		'Esc'
	]);
	await page.getByRole('button', { name: 'Clear search' }).last().click();
	await expect(searchbox(page)).toHaveValue('');
	await expect(searchbox(page)).toBeFocused();
	await expect(page.getByRole('heading', { level: 2, name: 'Find anything.' })).toBeVisible();

	// '/' focuses the search field, arrows move through results, and Enter opens the focused result.
	await page.getByRole('heading', { level: 1, name: 'Search' }).click();
	await page.keyboard.press('/');
	await expect(searchbox(page)).toBeFocused();
	await searchbox(page).fill('battery');
	await expect(row(page, 'Battery 100% charged')).toBeVisible();
	await expect(row(page, 'Battery 1000 charged')).toBeVisible();

	await searchbox(page).press('ArrowDown');
	await expect(row(page, 'Battery 100% charged')).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(row(page, 'Battery 1000 charged')).toBeFocused();
	await page.keyboard.press('ArrowUp');
	await expect(row(page, 'Battery 100% charged')).toBeFocused();
	await page.keyboard.press('ArrowUp');
	await expect(searchbox(page)).toBeFocused();

	await page.keyboard.press('ArrowDown');
	await expect(row(page, 'Battery 100% charged')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(detail(page)).toBeVisible();
	await expect(detail(page).getByRole('textbox', { name: 'Title' })).toHaveValue(
		'Battery 100% charged'
	);
	await detail(page).getByRole('button', { name: 'Close details' }).click();

	// Escape in the search field clears the query; an initial ?q= query loads live results.
	await searchbox(page).fill('battery');
	await searchbox(page).press('Escape');
	await expect(searchbox(page)).toHaveValue('');
	await expect(page.getByRole('heading', { level: 2, name: 'Find anything.' })).toBeVisible();

	await gotoSearch(page, 'battery');
	await expect(row(page, 'Battery 100% charged')).toBeVisible();
	await expect(row(page, 'Battery 1000 charged')).toBeVisible();
});

test('Search meets the quality bar with AA contrast and works at 360px', async ({ page }) => {
	const areaId = seedArea('Launch Team');
	const projectId = seedProject(areaId, 'Launch Plan');
	seedTask({
		title: 'Launch brief',
		projectId,
		notes: 'Prepare launch copy',
		tags: ['Launch'],
		checklist: ['Confirm launch date'],
		dueDate: localDate(1),
		priority: 'high'
	});
	seedTask({ title: 'Old launch notes', completedAt: '2026-03-03T09:00:00.000Z' });

	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoSearch(page);

	await expectAccessibleContrast(
		page,
		['.search-input', '.empty-title', '.empty-copy', '.hints li', '.nav-item.is-active'],
		4.5,
		5
	);

	const inputFocus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return {
			id: active.id,
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth
		};
	});
	expect(inputFocus.id).toBe('search-input');
	expect(inputFocus.outlineStyle).toBe('solid');
	expect(inputFocus.outlineWidth).toBe('2px');

	await searchbox(page).fill('launch');
	await expect(row(page, 'Launch brief')).toBeVisible();
	await expect(row(page, 'Old launch notes')).toBeVisible();
	await expect(main(page).getByRole('link', { name: 'Launch Plan', exact: true })).toBeVisible();
	await expect(main(page).getByRole('link', { name: 'Launch Team', exact: true })).toBeVisible();

	await expectAccessibleContrast(
		page,
		[
			'.view-count',
			'.search-input',
			'.clear-button',
			'.nav-item.is-active',
			'.section-heading',
			'.section-count',
			'.task-title',
			'.task-meta',
			'.jump-name',
			'.jump-meta'
		],
		4.5,
		8
	);

	const clearFocus = await page
		.locator('.clear-button')
		.focus()
		.then(() =>
			page.evaluate(() => {
				const active = document.activeElement as HTMLElement;
				const style = getComputedStyle(active);
				return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
			})
		);
	expect(clearFocus.outlineStyle).toBe('solid');
	expect(clearFocus.outlineWidth).toBe('2px');

	await page.setViewportSize({ width: 360, height: 800 });
	await noOverflow(page);
	await searchbox(page).fill('launch');
	await expect(row(page, 'Launch brief')).toBeVisible();
	await noOverflow(page);

	const resultBoxes = await page
		.locator('#main-content .task-row, #main-content .jump-row')
		.evaluateAll((elements) =>
			elements.map((element) => {
				const box = element.getBoundingClientRect();
				return { left: box.left, right: box.right, width: box.width };
			})
		);
	for (const box of resultBoxes) {
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(360);
		expect(box.width).toBeGreaterThan(200);
	}

	await row(page, 'Launch brief').click();
	await expect.poll(async () => (await detail(page).boundingBox())?.x ?? -1).toBeCloseTo(0, 0);
	await expect.poll(async () => (await detail(page).boundingBox())?.width ?? 0).toBeCloseTo(360, 0);
	await noOverflow(page);
	await detail(page).getByRole('button', { name: 'Close details' }).click();

	// The mobile sidebar reaches Search and the no-results state stays inside 360px.
	await page.getByRole('button', { name: 'Open navigation' }).click();
	const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
	await expect(sidebar.getByRole('link', { name: 'Search', exact: true })).toBeVisible();
	await sidebar.getByRole('link', { name: 'Search', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();
	await expect(sidebar).toBeHidden();
	await noOverflow(page);

	await searchbox(page).fill('averyveryverylongunmatchedqueryvalue');
	await expect(
		page.getByRole('heading', {
			level: 2,
			name: 'No matches for “averyveryverylongunmatchedqueryvalue”.'
		})
	).toBeVisible();
	await noOverflow(page);
});
