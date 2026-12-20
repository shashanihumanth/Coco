import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

function clearEverything(): void {
	const dataDir = process.env.COCO_E2E_DATA_DIR;
	if (!dataDir) return;
	const db = new Database(path.join(dataDir, 'coco.db'));
	try {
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

function detail(page: Page) {
	return page.getByRole('complementary', { name: 'Task details' });
}

async function createArea(page: Page, name: string): Promise<void> {
	await sidebar(page).getByRole('button', { name: 'New Area' }).click();
	const input = page.getByRole('textbox', { name: 'Area name' });
	await input.fill(name);
	await page.getByRole('button', { name: 'Add Area' }).click();
	await expect(page.getByRole('heading', { level: 1, name: name.trim() })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

async function createProject(page: Page, name: string): Promise<void> {
	await page.getByRole('button', { name: 'New Project' }).click();
	const input = page.getByRole('textbox', { name: 'Project name' });
	await input.fill(name);
	await page.getByRole('button', { name: 'Add Project' }).click();
}

async function openProjectFromArea(page: Page, projectName: string): Promise<void> {
	await page.locator('main').getByRole('link', { name: projectName, exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: projectName })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

async function tabTo(page: Page, target: Locator): Promise<void> {
	await page.evaluate(() => {
		(document.activeElement as HTMLElement | null)?.blur();
	});
	for (let step = 0; step < 40; step += 1) {
		await page.keyboard.press('Tab');
		if (await target.evaluate((element) => element === document.activeElement)) return;
	}
	throw new Error('Tab did not reach the target element');
}

async function captureTaskInProject(page: Page, title: string): Promise<void> {
	if (!(await page.locator('#quick-add').isVisible())) {
		await page.keyboard.press('n');
	}
	const input = page.getByRole('textbox', { name: 'Task title' });
	await input.fill(title);
	await input.press('Enter');
	await expect(
		page.locator('main').getByRole('button', { name: title, exact: true })
	).toBeVisible();
	if (await page.locator('#quick-add').isVisible()) {
		await input.press('Escape');
	}
}

async function openTask(page: Page, title: string): Promise<void> {
	await page.locator('main').getByRole('button', { name: title, exact: true }).first().click();
	await expect(detail(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	clearEverything();
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoInbox(page);
});

test.afterAll(() => {
	clearEverything();
});

test('Areas can be created, renamed, and deleted with unique names and cascade confirmation counts', async ({
	page
}) => {
	await createArea(page, 'Client A');
	await expect(sidebar(page).getByRole('link', { name: 'Client A' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(page.getByRole('button', { name: /complete/i })).toHaveCount(0);

	await createArea(page, 'Admin');
	await sidebar(page).getByRole('link', { name: 'Client A' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client A' })).toBeVisible();

	// Rename validation and case-insensitive uniqueness.
	await page.getByRole('button', { name: 'Rename Area' }).click();
	const renameInput = page.getByRole('textbox', { name: 'Area name' });
	await renameInput.fill('   ');
	await page.getByRole('button', { name: 'Save name' }).click();
	await expect(page.getByRole('alert')).toContainText('Give the Area a name before saving.');
	await renameInput.fill(' admin ');
	await page.getByRole('button', { name: 'Save name' }).click();
	await expect(page.getByRole('alert')).toContainText('An Area named "admin" already exists.');
	await renameInput.fill('  Client Alpha  ');
	await page.getByRole('button', { name: 'Save name' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client Alpha' })).toBeVisible();
	await expect(sidebar(page).getByRole('link', { name: 'Client Alpha' })).toBeVisible();

	// Create two Projects in alphabetical order and a couple of Tasks.
	await createProject(page, 'Website');
	await expect(
		page.getByRole('list', { name: 'Projects in Client Alpha' }).locator('.project-name')
	).toHaveText(['Website']);
	await createProject(page, 'Alpha');
	await expect(
		page.getByRole('list', { name: 'Projects in Client Alpha' }).locator('.project-name')
	).toHaveText(['Alpha', 'Website']);
	await openProjectFromArea(page, 'Website');
	await captureTaskInProject(page, 'Draft copy');
	await captureTaskInProject(page, 'Publish');

	await sidebar(page).getByRole('link', { name: 'Client Alpha' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client Alpha' })).toBeVisible();

	// Deleting asks for confirmation with counts and cancel keeps the Area.
	await page.getByRole('button', { name: 'Delete Area' }).click();
	const dialog = page.getByRole('alertdialog');
	await expect(dialog).toContainText('Delete this Area?');
	await expect(dialog).toContainText('2 Projects');
	await expect(dialog).toContainText('2 Tasks');
	await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client Alpha' })).toBeVisible();

	await page.getByRole('button', { name: 'Delete Area' }).click();
	await page.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await expect(sidebar(page).getByRole('link', { name: 'Client Alpha' })).toHaveCount(0);
	await expect(sidebar(page).getByRole('link', { name: 'Admin' })).toBeVisible();
	await page.goto('/completed');
	await expect(
		page.getByRole('heading', { level: 2, name: 'Nothing completed yet.' })
	).toBeVisible();
});

test('Projects can be created, renamed, noted with sanitized preview, moved between Areas, and deleted', async ({
	page
}) => {
	await createArea(page, 'Client A');
	await createArea(page, 'Client B');
	await sidebar(page).getByRole('link', { name: 'Client A' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client A' })).toBeVisible();

	// Empty name and per-Area duplicate validation.
	await page.getByRole('button', { name: 'New Project' }).click();
	const projectInput = page.getByRole('textbox', { name: 'Project name' });
	await projectInput.fill('   ');
	await page.getByRole('button', { name: 'Add Project' }).click();
	await expect(page.getByRole('alert')).toContainText('Give the Project a name before saving.');
	await projectInput.fill(' Website ');
	await page.getByRole('button', { name: 'Add Project' }).click();
	await expect(
		page.getByRole('list', { name: 'Projects in Client A' }).locator('.project-name')
	).toHaveText(['Website']);

	await page.getByRole('button', { name: 'New Project' }).click();
	await page.getByRole('textbox', { name: 'Project name' }).fill(' website ');
	await page.getByRole('button', { name: 'Add Project' }).click();
	await expect(page.getByRole('alert')).toContainText(
		'A Project named "website" already exists in the selected Area.'
	);
	await page.getByRole('textbox', { name: 'Project name' }).fill('Mobile');
	await page.getByRole('button', { name: 'Add Project' }).click();
	await expect(
		page.getByRole('list', { name: 'Projects in Client A' }).locator('.project-name')
	).toHaveText(['Mobile', 'Website']);

	await openProjectFromArea(page, 'Website');
	await page.getByRole('button', { name: 'Edit Project' }).click();
	const form = page.getByRole('form', { name: 'Edit Project' });
	const nameInput = form.getByRole('textbox', { name: 'Project name' });
	await nameInput.fill('  Site  ');
	await form.getByRole('combobox', { name: 'Area' }).selectOption({ label: 'Client B' });
	const markdown = [
		'# Launch plan',
		'',
		'Some **bold** text with a [link](https://example.com).',
		'',
		'<script>window.__xss = true</script>'
	].join('\n');
	await form.getByRole('textbox', { name: 'Note' }).fill(markdown);
	await form.getByRole('button', { name: 'Preview' }).click();
	const preview = form.locator('.note-preview');
	await expect(preview.locator('h1')).toHaveText('Launch plan');
	await expect(preview.locator('strong')).toHaveText('bold');
	await expect(preview.locator('script')).toHaveCount(0);
	await expect(preview).not.toContainText('window.__xss');
	expect(await page.evaluate(() => (window as { __xss?: boolean }).__xss)).toBeUndefined();

	await form.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Site' })).toBeVisible();
	await expect(page.locator('main').getByRole('link', { name: 'Client B' })).toBeVisible();
	await expect(
		sidebar(page).getByRole('list', { name: 'Client B Projects' }).getByRole('link', {
			name: 'Site'
		})
	).toHaveAttribute('aria-current', 'page');
	await expect(
		sidebar(page)
			.getByRole('list', { name: 'Client A Projects' })
			.getByRole('link', { name: 'Site' })
	).toHaveCount(0);

	const savedPreview = page.locator('.project-notes .note-preview');
	await expect(savedPreview.locator('h1')).toHaveText('Launch plan');
	await expect(savedPreview.locator('strong')).toHaveText('bold');
	await expect(savedPreview.locator('script')).toHaveCount(0);

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Site' })).toBeVisible();
	await expect(page.locator('.project-notes .note-preview h1')).toHaveText('Launch plan');
	await expect(page.locator('.project-notes .note-preview script')).toHaveCount(0);

	// Deleting the Project cascades after confirmation.
	await page.getByRole('button', { name: 'Delete Project' }).click();
	const dialog = page.getByRole('alertdialog');
	await expect(dialog).toContainText('Delete this Project?');
	await expect(dialog).toContainText('0 Tasks');
	await page.getByRole('button', { name: 'Cancel' }).click();
	await page.getByRole('button', { name: 'Delete Project' }).click();
	await page.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client B' })).toBeVisible();
	await expect(page.getByRole('heading', { level: 2, name: 'No Projects yet.' })).toBeVisible();
});

test('Area pages and the sidebar list Projects alphabetically, Project quick-add assigns the Project, and Completed Tasks are collapsible', async ({
	page
}) => {
	await createArea(page, 'Beta');
	await createArea(page, 'Client A');
	await sidebar(page).getByRole('link', { name: 'Client A' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client A' })).toBeVisible();

	await createProject(page, 'Website');
	await createProject(page, 'Alpha');
	await createProject(page, 'Mobile');
	await expect(
		page.getByRole('list', { name: 'Projects in Client A' }).locator('.project-name')
	).toHaveText(['Alpha', 'Mobile', 'Website']);
	await expect(
		sidebar(page).getByRole('list', { name: 'Client A Projects' }).getByRole('link')
	).toHaveText(['Alpha', 'Mobile', 'Website']);
	await expect(sidebar(page).getByRole('list', { name: 'Beta Projects' })).toHaveCount(0);

	await openProjectFromArea(page, 'Website');
	await expect(sidebar(page).getByRole('link', { name: 'Website', exact: true })).toHaveAttribute(
		'aria-current',
		'page'
	);

	await captureTaskInProject(page, 'First task');
	await captureTaskInProject(page, 'Second task');
	await captureTaskInProject(page, 'Third task');
	await expect(page.getByRole('list', { name: 'Project Tasks' }).locator('.task-title')).toHaveText(
		['First task', 'Second task', 'Third task']
	);

	await openTask(page, 'Second task');
	await detail(page).getByRole('button', { name: 'Complete Task' }).click();
	await expect(page.getByRole('list', { name: 'Project Tasks' }).locator('.task-title')).toHaveText(
		['First task', 'Third task']
	);

	const completedSection = page.locator('.completed-section');
	await expect(completedSection).toBeVisible();
	await expect(completedSection.locator('summary')).toContainText('Completed');
	await expect(completedSection.locator('summary')).toContainText('1');
	await expect(completedSection.locator('.completed-list')).toBeHidden();
	await completedSection.locator('summary').click();
	await expect(completedSection.locator('.completed-list .task-title')).toHaveText(['Second task']);
	await expect(completedSection.locator('.completed-list')).toBeVisible();

	// Quick-add in the Project view assigned this Project, not the Inbox.
	await page.getByRole('link', { name: 'Inbox' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await expect(page.locator('.task-row')).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 2, name: 'Your Inbox is clear.' })).toBeVisible();
});

test('Completing and reopening a Project cascades Tasks, updates the sidebar and Completed view, and deletion confirms counts', async ({
	page
}) => {
	await createArea(page, 'Client A');
	await createProject(page, 'Website');
	await openProjectFromArea(page, 'Website');

	await captureTaskInProject(page, 'Done one');
	await captureTaskInProject(page, 'Open one');
	await captureTaskInProject(page, 'Open two');
	await openTask(page, 'Done one');
	await detail(page).getByRole('button', { name: 'Complete Task' }).click();
	await expect(page.getByRole('list', { name: 'Project Tasks' }).locator('.task-title')).toHaveText(
		['Open one', 'Open two']
	);

	// Cancel confirmation first.
	await page.getByRole('button', { name: 'Complete Project' }).click();
	const completeDialog = page.getByRole('alertdialog');
	await expect(completeDialog).toContainText('Complete this Project?');
	await expect(completeDialog).toContainText('2 open Tasks');
	await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByRole('button', { name: 'Complete Project' })).toBeVisible();

	await page.getByRole('button', { name: 'Complete Project' }).click();
	await page.getByRole('button', { name: 'Complete Project and Tasks' }).click();
	await expect(page.locator('.completed-banner')).toContainText('Completed');
	await expect(
		page.locator('main').getByRole('heading', { level: 2, name: 'No open Tasks.' })
	).toBeVisible();
	await expect(page.locator('.completed-count')).toHaveText('3');
	await expect(sidebar(page).getByRole('link', { name: 'Website', exact: true })).toHaveCount(0);

	// Completed view has a collapsible Completed Projects section.
	await page.getByRole('link', { name: 'Completed' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Completed' })).toBeVisible();
	await expect(
		page.getByRole('list', { name: 'Completed Tasks' }).locator('.task-title')
	).toHaveText(['Open two', 'Open one', 'Done one']);
	const projectsSection = page.locator('.completed-projects');
	await expect(projectsSection).toBeVisible();
	await expect(projectsSection.locator('summary')).toContainText('Completed Projects');
	await expect(projectsSection.locator('.completed-project-list')).toBeHidden();
	await projectsSection.locator('summary').click();
	await expect(projectsSection.getByRole('link', { name: 'Website' })).toBeVisible();
	await expect(projectsSection.getByRole('link', { name: 'Website' })).toContainText('Client A');

	await projectsSection.getByRole('link', { name: 'Website' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Website' })).toBeVisible();
	await expect(page.locator('.completed-count')).toHaveText('3');

	// Reopen Project leaves Tasks Completed and returns it to the sidebar.
	await page.getByRole('button', { name: 'Reopen Project' }).click();
	await expect(page.getByRole('button', { name: 'Complete Project' })).toBeVisible();
	await expect(page.locator('.completed-count')).toHaveText('3');
	await expect(page.getByRole('heading', { level: 2, name: 'No open Tasks.' })).toBeVisible();
	await expect(sidebar(page).getByRole('link', { name: 'Website', exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Completed' }).click();
	await expect(page.locator('.completed-projects')).toHaveCount(0);
	await expect(
		page.getByRole('list', { name: 'Completed Tasks' }).locator('.task-title')
	).toHaveText(['Open two', 'Open one', 'Done one']);

	// Add an open Task, then delete the Project with counts in the confirmation.
	await sidebar(page).getByRole('link', { name: 'Website', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Website' })).toBeVisible();
	await captureTaskInProject(page, 'Cleanup');
	await page.getByRole('button', { name: 'Delete Project' }).click();
	const deleteDialog = page.getByRole('alertdialog');
	await expect(deleteDialog).toContainText('Delete this Project?');
	await expect(deleteDialog).toContainText('4 Tasks (1 open, 3 completed)');
	await page.getByRole('button', { name: 'Cancel' }).click();
	await page.getByRole('button', { name: 'Delete Project' }).click();
	await page.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client A' })).toBeVisible();
	await expect(page.getByRole('heading', { level: 2, name: 'No Projects yet.' })).toBeVisible();
	await page.getByRole('link', { name: 'Completed' }).click();
	await expect(
		page.getByRole('heading', { level: 2, name: 'Nothing completed yet.' })
	).toBeVisible();
});

test('Tasks move between Projects and the Inbox in the detail panel and append to the destination', async ({
	page
}) => {
	await createArea(page, 'Client A');
	await createProject(page, 'Website');
	await createProject(page, 'Launch');
	await openProjectFromArea(page, 'Website');
	await captureTaskInProject(page, 'Site A');
	await captureTaskInProject(page, 'Site B');
	await sidebar(page).getByRole('link', { name: 'Client A' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Client A' })).toBeVisible();
	await openProjectFromArea(page, 'Launch');
	await captureTaskInProject(page, 'Launch A');

	await page.getByRole('link', { name: 'Inbox' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.keyboard.press('n');
	const input = page.getByRole('textbox', { name: 'Task title' });
	await input.fill('Inbox A');
	await input.press('Enter');
	await expect(
		page.locator('main').getByRole('button', { name: 'Inbox A', exact: true })
	).toBeVisible();
	await input.fill('Inbox B');
	await input.press('Enter');
	await expect(
		page.locator('main').getByRole('button', { name: 'Inbox B', exact: true })
	).toBeVisible();
	await input.press('Escape');

	// Inbox -> Project: appended to the end of Website.
	await openTask(page, 'Inbox A');
	const projectSelect = detail(page).getByRole('combobox', { name: 'Project' });
	await expect(projectSelect).toHaveValue('');
	await projectSelect.selectOption({ label: 'Website' });
	await expect(detail(page)).toContainText('Nothing selected');
	await expect(
		page.locator('main').getByRole('button', { name: 'Inbox B', exact: true })
	).toBeVisible();
	await expect(
		page.locator('main').getByRole('button', { name: 'Inbox A', exact: true })
	).toHaveCount(0);

	await sidebar(page).getByRole('link', { name: 'Website', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Website' })).toBeVisible();
	await expect(page.getByRole('list', { name: 'Project Tasks' }).locator('.task-title')).toHaveText(
		['Site A', 'Site B', 'Inbox A']
	);

	// Project -> another Project: appended to the end of Launch.
	await openTask(page, 'Site A');
	await detail(page).getByRole('combobox', { name: 'Project' }).selectOption({ label: 'Launch' });
	await expect(detail(page)).toContainText('Nothing selected');
	await expect(page.getByRole('list', { name: 'Project Tasks' }).locator('.task-title')).toHaveText(
		['Site B', 'Inbox A']
	);

	await sidebar(page).getByRole('link', { name: 'Launch', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Launch' })).toBeVisible();
	await expect(page.getByRole('list', { name: 'Project Tasks' }).locator('.task-title')).toHaveText(
		['Launch A', 'Site A']
	);

	// Project -> Inbox: appended to the end of the Inbox.
	await openTask(page, 'Launch A');
	await detail(page).getByRole('combobox', { name: 'Project' }).selectOption({ label: 'Inbox' });
	await expect(detail(page)).toContainText('Nothing selected');
	await expect(page.getByRole('list', { name: 'Project Tasks' }).locator('.task-title')).toHaveText(
		['Site A']
	);

	await sidebar(page).getByRole('link', { name: 'Inbox' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await expect(page.getByRole('list', { name: 'Inbox Tasks' }).locator('.task-title')).toHaveText([
		'Inbox B',
		'Launch A'
	]);
});

test('Area and Project pages meet the empty-state, focus, AA contrast, and 360px quality bar', async ({
	page
}) => {
	await createArea(page, 'Client A');
	await expect(page.getByRole('heading', { level: 2, name: 'No Projects yet.' })).toBeVisible();
	await expect(page.getByText(/Projects hold the Tasks for Client A/)).toBeVisible();
	await expect(page.getByRole('list', { name: 'Shortcut hints' }).locator('kbd')).toHaveText([
		'n',
		'/',
		'?'
	]);

	const createButton = page.getByRole('button', { name: 'Create a Project' });
	await tabTo(page, createButton);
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
			'.ghost-button',
			'.delete-trigger',
			'.area-item.is-active',
			'.project-meta'
		],
		4.5,
		6
	);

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
	await expect(page.getByRole('heading', { level: 2, name: 'No Projects yet.' })).toBeVisible();
	const emptyCardPadding = await page.locator('.empty-card').evaluate((element) => {
		const style = getComputedStyle(element);
		return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
	});
	expect(emptyCardPadding).toEqual(['24px', '24px', '24px', '24px']);
	await page.setViewportSize({ width: 1440, height: 900 });

	// Empty Project state and its controls.
	await createProject(page, 'Website');
	await openProjectFromArea(page, 'Website');
	await expect(page.getByRole('heading', { level: 2, name: 'No open Tasks.' })).toBeVisible();
	await expect(page.getByText(/capture a Task in Website/)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Complete Project' })).toBeVisible();
	await expectAccessibleContrast(
		page,
		[
			'h1.view-title',
			'.empty-title',
			'.empty-copy',
			'.empty-copy .keycap',
			'.hints li',
			'.primary-button',
			'.delete-trigger',
			'.area-link',
			'.project-item.is-active'
		],
		4.5,
		6
	);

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
	await expect(page.getByRole('heading', { level: 2, name: 'No open Tasks.' })).toBeVisible();
	const menuButton = page.getByRole('button', { name: 'Open navigation' });
	await menuButton.click();
	await expect(sidebar(page)).toBeVisible();
	await expect(sidebar(page).getByRole('link', { name: 'Website', exact: true })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(sidebar(page)).toBeHidden();
});
