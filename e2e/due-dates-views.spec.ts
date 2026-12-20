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

interface SeedTask {
	title: string;
	dueDate?: string | null;
	dueTime?: string | null;
	priority?: 'none' | 'low' | 'medium' | 'high';
	completedAt?: string | null;
}

function seedTask(task: SeedTask): void {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) throw new Error('COCO_E2E_DATA_DIR is not set');
	const db = new Database(path.join(dataDir, 'coco.db'));
	try {
		db.pragma('busy_timeout = 5000');
		const row = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks').get() as {
			next: number;
		};
		db.prepare(
			`INSERT INTO tasks (project_id, title, notes, due_date, due_time, priority, completed_at, position, created_at)
			 VALUES (NULL, ?, '', ?, ?, ?, ?, ?, ?)`
		).run(
			task.title,
			task.dueDate ?? null,
			task.dueTime ?? null,
			task.priority ?? 'none',
			task.completedAt ?? null,
			row.next,
			new Date().toISOString()
		);
	} finally {
		db.close();
	}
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

function detail(page: Page) {
	return page.getByRole('complementary', { name: 'Task details' });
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

async function openTask(page: Page, title: string): Promise<void> {
	await page.getByRole('button', { name: title, exact: true }).click();
	await expect(detail(page)).toBeVisible();
}

async function patchWhile(page: Page, action: () => Promise<void>): Promise<void> {
	const response = page.waitForResponse(
		(candidate) =>
			candidate.url().includes('/api/tasks/') &&
			candidate.request().method() === 'PATCH' &&
			candidate.status() === 200
	);
	await action();
	await response;
}

function row(page: Page, title: string) {
	return page.getByRole('button', { name: title, exact: true });
}

test.beforeEach(() => {
	clearTasks();
});

test.afterAll(() => {
	clearTasks();
});

test('detail panel sets, edits, and clears due date, time, and Priority and persists', async ({
	page
}) => {
	await gotoInbox(page);
	await capture(page, 'Schedule the release');
	await openTask(page, 'Schedule the release');

	const dueDate = detail(page).getByLabel('Due date');
	const dueTime = detail(page).getByLabel('Due time');
	const clearDue = detail(page).getByRole('button', { name: 'Clear due date' });

	await expect(dueTime).toBeDisabled();

	await patchWhile(page, () => dueDate.fill(localDate(0)));
	await expect(dueTime).toBeEnabled();
	await patchWhile(page, () => dueTime.fill('15:30'));
	await patchWhile(page, () => detail(page).getByRole('radio', { name: 'High' }).check());

	await detail(page).getByRole('button', { name: 'Close details' }).click();
	await expect(row(page, 'Schedule the release')).toContainText('Today');
	await expect(row(page, 'Schedule the release')).toContainText('High');

	await page.reload();
	await expect(row(page, 'Schedule the release')).toContainText('Today');
	await expect(row(page, 'Schedule the release')).toContainText('High');
	await openTask(page, 'Schedule the release');
	await expect(dueDate).toHaveValue(localDate(0));
	await expect(dueTime).toHaveValue('15:30');
	await expect(detail(page).getByRole('radio', { name: 'High' })).toBeChecked();

	await patchWhile(page, () => dueDate.fill(localDate(1)));
	await expect(detail(page).getByRole('radio', { name: 'High' })).toBeChecked();
	await expect(dueTime).toHaveValue('15:30');
	await detail(page).getByRole('button', { name: 'Close details' }).click();
	await expect(row(page, 'Schedule the release')).toContainText('Tomorrow');

	await openTask(page, 'Schedule the release');
	await patchWhile(page, () => clearDue.click());
	await expect(dueDate).toHaveValue('');
	await expect(dueTime).toHaveValue('');
	await expect(dueTime).toBeDisabled();
	await expect(detail(page).getByRole('button', { name: 'Clear due date' })).toHaveCount(0);

	await patchWhile(page, () => detail(page).getByRole('radio', { name: 'Low' }).check());
	await expect(detail(page).getByRole('radio', { name: 'Low' })).toBeChecked();

	await page.reload();
	await openTask(page, 'Schedule the release');
	await expect(dueDate).toHaveValue('');
	await expect(dueTime).toHaveValue('');
	await expect(detail(page).getByRole('radio', { name: 'Low' })).toBeChecked();
	await detail(page).getByRole('button', { name: 'Close details' }).click();
	await expect(row(page, 'Schedule the release')).not.toContainText('Today');
	await expect(row(page, 'Schedule the release')).not.toContainText('Tomorrow');
	await expect(row(page, 'Schedule the release')).toContainText('Low');
});

test('Priority is keyboard-operable in the detail panel', async ({ page }) => {
	await gotoInbox(page);
	await capture(page, 'Keyboard priority');
	await openTask(page, 'Keyboard priority');

	await detail(page).getByRole('textbox', { name: 'Title' }).focus();
	for (let step = 0; step < 12; step += 1) {
		await page.keyboard.press('Tab');
		const focusedRadio = await page.evaluate(() => {
			const active = document.activeElement as HTMLInputElement | null;
			return active?.tagName === 'INPUT' && active.type === 'radio' ? active.value : null;
		});
		if (focusedRadio !== null) break;
	}
	const radioFocus = await page.evaluate(() => {
		const active = document.activeElement?.closest('.priority-option') as HTMLElement | null;
		const style = active ? getComputedStyle(active) : null;
		return { outlineStyle: style?.outlineStyle, outlineWidth: style?.outlineWidth };
	});
	expect(radioFocus.outlineStyle).toBe('solid');
	expect(radioFocus.outlineWidth).toBe('2px');

	const response = page.waitForResponse(
		(candidate) =>
			candidate.url().includes('/api/tasks/') &&
			candidate.request().method() === 'PATCH' &&
			candidate.status() === 200
	);
	await page.keyboard.press('ArrowRight');
	await response;
	await expect(detail(page).getByRole('radio', { name: 'Low' })).toBeChecked();
});

test('Task rows show locale-friendly due labels and Overdue, and views filter and sort correctly', async ({
	page
}) => {
	const tomorrow = localDate(1);
	const inThreeDays = localDate(3);
	seedTask({ title: 'Overdue high', dueDate: localDate(-1), priority: 'high' });
	seedTask({ title: 'Today high', dueDate: localDate(0), priority: 'high' });
	seedTask({ title: 'Today low', dueDate: localDate(0), dueTime: '18:00', priority: 'low' });
	seedTask({ title: 'Tomorrow high', dueDate: tomorrow, priority: 'high' });
	seedTask({ title: 'Tomorrow medium', dueDate: tomorrow, priority: 'medium' });
	seedTask({ title: 'Later high', dueDate: inThreeDays, priority: 'high' });
	seedTask({ title: 'Undated low', priority: 'low' });
	seedTask({
		title: 'Done today',
		dueDate: localDate(0),
		priority: 'high',
		completedAt: new Date().toISOString()
	});

	await gotoInbox(page);

	const weekday = await page.evaluate((dateValue) => {
		const [year, month, day] = dateValue.split('-').map(Number);
		return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(
			new Date(year, month - 1, day)
		);
	}, inThreeDays);

	await expect(row(page, 'Overdue high')).toContainText('Overdue');
	await expect(row(page, 'Overdue high').locator('.task-due')).toHaveClass(/is-overdue/);
	await expect(row(page, 'Today high').locator('.task-due')).toHaveText('Today');
	await expect(row(page, 'Tomorrow high').locator('.task-due')).toHaveText('Tomorrow');
	await expect(row(page, 'Later high').locator('.task-due')).toHaveText(weekday);

	await page.getByRole('link', { name: 'Today' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
	await expect(page).toHaveTitle('Today · Coco');
	await expect(page.locator('.view-count')).toHaveText('3 open');
	await expect(page.getByRole('list', { name: 'Today Tasks' }).locator('.task-title')).toHaveText([
		'Overdue high',
		'Today high',
		'Today low'
	]);

	await page.getByRole('link', { name: 'Upcoming' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Upcoming' })).toBeVisible();
	await expect(page.locator('.view-count')).toHaveText('3 open');
	await expect(page.locator('.group-heading')).toHaveText(['Tomorrow', weekday]);
	await expect(page.locator('.task-group').nth(0).locator('.task-title')).toHaveText([
		'Tomorrow high',
		'Tomorrow medium'
	]);
	await expect(page.locator('.task-group').nth(1).locator('.task-title')).toHaveText([
		'Later high'
	]);

	await page.getByRole('link', { name: 'All Tasks' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'All Tasks' })).toBeVisible();
	await expect(page.locator('.view-count')).toHaveText('7 open');
	await expect(page.getByRole('list', { name: 'All Tasks' }).locator('.task-title')).toHaveText([
		'Overdue high',
		'Today high',
		'Today low',
		'Tomorrow high',
		'Tomorrow medium',
		'Later high',
		'Undated low'
	]);
	await expect(row(page, 'Done today')).toHaveCount(0);

	await expectAccessibleContrast(
		page,
		[
			'h1.view-title',
			'.view-count',
			'.task-due',
			'.task-due.is-overdue',
			'.priority-badge',
			'.nav-item.is-active',
			'.detail-label'
		],
		4.5,
		5
	);
});

test('date views show purposeful empty states', async ({ page }) => {
	await gotoView(page, 'today');
	await expect(page.getByRole('heading', { level: 2, name: 'Nothing due today.' })).toBeVisible();
	await expect(page.getByText(/Tasks due today or overdue land here/)).toBeVisible();
	await expect(page.getByRole('list', { name: 'Shortcut hints' }).locator('kbd')).toHaveText([
		'n',
		'/',
		'?'
	]);

	await page.getByRole('link', { name: 'Upcoming' }).click();
	await expect(page.getByRole('heading', { level: 2, name: 'Nothing coming up.' })).toBeVisible();
	await expect(page.getByText(/Tasks with a future due date appear here/)).toBeVisible();

	await page.getByRole('link', { name: 'All Tasks' }).click();
	await expect(page.getByRole('heading', { level: 2, name: 'No open Tasks.' })).toBeVisible();
	await expect(page.getByText(/Every open Task lives here/)).toBeVisible();
});

test('quick-add in Today defaults the due date to today, and editing the due date changes or clears it', async ({
	page
}) => {
	await gotoView(page, 'today');
	await expect(page.getByRole('heading', { level: 2, name: 'Nothing due today.' })).toBeVisible();

	await page.keyboard.press('n');
	await expect(quickAdd(page)).toBeVisible();
	await expect(quickAdd(page).getByText('Due Today by default')).toBeVisible();
	await titleInput(page).fill('Captured in view');
	await titleInput(page).press('Enter');

	await expect(row(page, 'Captured in view')).toBeVisible();
	await expect(page.locator('.view-count')).toHaveText('1 open');
	await expect(titleInput(page)).toHaveValue('');
	await expect(titleInput(page)).toBeFocused();
	await titleInput(page).press('Escape');

	await openTask(page, 'Captured in view');
	const dueDate = detail(page).getByLabel('Due date');
	await expect(dueDate).toHaveValue(localDate(0));

	const tomorrow = localDate(1);
	await patchWhile(page, () => dueDate.fill(tomorrow));
	await expect(page.getByRole('heading', { level: 2, name: 'Nothing due today.' })).toBeVisible();
	await expect(detail(page)).toContainText('Nothing selected');

	await page.getByRole('link', { name: 'Upcoming' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Upcoming' })).toBeVisible();
	await expect(row(page, 'Captured in view')).toContainText('Tomorrow');

	await openTask(page, 'Captured in view');
	await patchWhile(page, () =>
		detail(page).getByRole('button', { name: 'Clear due date' }).click()
	);
	await expect(page.getByRole('heading', { level: 2, name: 'Nothing coming up.' })).toBeVisible();

	await page.getByRole('link', { name: 'All Tasks' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'All Tasks' })).toBeVisible();
	await expect(row(page, 'Captured in view')).toBeVisible();
	await expect(row(page, 'Captured in view').locator('.task-due')).toHaveCount(0);
});

test('last-viewed view is restored on launch, with first launch falling back to the Inbox', async ({
	page
}) => {
	await gotoInbox(page);
	await expect(page.getByRole('link', { name: 'Inbox' })).toHaveAttribute('aria-current', 'page');

	await page.getByRole('link', { name: 'Today' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
	await page.goto('/');
	await expect(page).toHaveURL(/\/today$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

	await page.getByRole('link', { name: 'Upcoming' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Upcoming' })).toBeVisible();
	await page.goto('/');
	await expect(page).toHaveURL(/\/upcoming$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Upcoming' })).toBeVisible();
	await page.reload();
	await expect(page).toHaveURL(/\/upcoming$/);

	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();
	await page.goto('/');
	await expect(page).toHaveURL(/\/search$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();

	await page.getByRole('link', { name: 'Inbox' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
});

test('sidebar navigation works with the keyboard at 360px across all views', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	seedTask({
		title: 'Small window due',
		dueDate: localDate(0),
		dueTime: '15:30',
		priority: 'high'
	});
	seedTask({ title: 'Small window later', dueDate: localDate(2), priority: 'low' });

	await gotoInbox(page);

	const expectNoOverflow = async () => {
		expect(
			await page.evaluate(
				() =>
					document.documentElement.scrollWidth <= window.innerWidth &&
					document.body.scrollWidth <= window.innerWidth
			)
		).toBe(true);
	};
	await expectNoOverflow();

	const menuButton = page.getByRole('button', { name: 'Open navigation' });
	const sidebar = page.getByRole('complementary', { name: 'Sidebar' });

	await menuButton.click();
	await expect(sidebar).toBeVisible();
	await expect(sidebar.locator('a[aria-current="page"]')).toHaveText('Inbox');

	await sidebar.getByRole('link', { name: 'Today' }).focus();
	await expect(sidebar.getByRole('link', { name: 'Today' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
	await expect(sidebar).toBeHidden();
	await expectNoOverflow();
	await expect(row(page, 'Small window due')).toBeVisible();

	const navigateWithKeyboard = async (linkName: string, heading: string, path: string) => {
		await menuButton.click();
		await expect(sidebar).toBeVisible();
		const link = sidebar.getByRole('link', { name: linkName });
		await link.focus();
		await expect(link).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(new RegExp(`${path}$`));
		await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
		await expect(sidebar).toBeHidden();
		await expectNoOverflow();
	};

	await navigateWithKeyboard('Upcoming', 'Upcoming', '/upcoming');
	await navigateWithKeyboard('All Tasks', 'All Tasks', '/all-tasks');
	await navigateWithKeyboard('Completed', 'Completed', '/completed');
	await navigateWithKeyboard('Inbox', 'Inbox', '/');

	await menuButton.click();
	await expect(sidebar).toBeVisible();
	await expect(sidebar.getByRole('link', { name: 'Inbox' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	for (const name of ['Inbox', 'Today', 'Upcoming', 'All Tasks', 'Completed']) {
		await expect(sidebar.getByRole('link', { name })).toBeVisible();
	}

	await page.keyboard.press('Tab');
	const activeFocus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return {
			insideSidebar: active.closest('#app-sidebar') !== null,
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth
		};
	});
	expect(activeFocus.insideSidebar).toBe(true);
	expect(activeFocus.outlineStyle).toBe('solid');
	expect(activeFocus.outlineWidth).toBe('2px');
});

test('new views and detail scheduling controls meet the quality bar and AA contrast', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	seedTask({ title: 'Overdue report', dueDate: localDate(-1), priority: 'high' });
	seedTask({ title: 'Today Task', dueDate: localDate(0), dueTime: '15:30', priority: 'medium' });
	seedTask({ title: 'Upcoming Task', dueDate: localDate(3), priority: 'low' });

	await gotoView(page, 'today');
	await openTask(page, 'Today Task');
	await expectAccessibleContrast(
		page,
		[
			'.task-due.is-overdue',
			'.task-due',
			'.priority-badge',
			'.schedule-input',
			'.priority-option',
			'.priority-option.is-selected',
			'.primary-button',
			'.delete-trigger'
		],
		4.5,
		5
	);

	const dateInput = detail(page).getByLabel('Due date');
	await dateInput.focus();
	const focus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
	});
	expect(focus.outlineStyle).toBe('solid');
	expect(focus.outlineWidth).toBe('2px');

	await page.getByRole('link', { name: 'Upcoming' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Upcoming' })).toBeVisible();
	await expect(page.locator('.group-heading')).toBeVisible();
	await expectAccessibleContrast(
		page,
		['h1.view-title', '.group-heading', '.task-due', '.priority-badge', '.nav-item.is-active'],
		4.5,
		5
	);

	await page.getByRole('link', { name: 'All Tasks' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'All Tasks' })).toBeVisible();
	await expectAccessibleContrast(
		page,
		['h1.view-title', '.task-due', '.priority-badge', '.nav-item.is-active'],
		4.5,
		4
	);
});
