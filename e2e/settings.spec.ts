import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

const appVersion = (
	JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
		version: string;
	}
).version;

async function gotoInbox(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

async function gotoSettings(page: Page): Promise<void> {
	await page.goto('/settings');
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

function themeRadio(page: Page, name: 'Light' | 'Dark' | 'System') {
	return page.getByRole('radio', { name, exact: true });
}

test('Settings is reachable from the app shell and contains Appearance, Data, Keyboard shortcuts, and About', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoInbox(page);

	const settingsLink = page.getByRole('link', { name: 'Settings', exact: true });
	await expect(settingsLink).toBeVisible();
	await settingsLink.click();

	await expect(page).toHaveURL(/\/settings$/);
	await expect(page).toHaveTitle('Settings · Coco');
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await expect(settingsLink).toHaveAttribute('aria-current', 'page');

	await expect(page.locator('#main-content h2')).toHaveText([
		'Appearance',
		'Data',
		'Keyboard shortcuts',
		'About'
	]);
	await expect(page.getByRole('region', { name: 'Appearance' })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Data' })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Keyboard shortcuts' })).toBeVisible();
	const about = page.getByRole('region', { name: 'About' });
	await expect(about).toBeVisible();
	await expect(about).toContainText(appVersion);

	const mainText = await page.getByRole('main').innerText();
	expect(mainText).not.toMatch(/profile|language|notifications?/i);

	const openShortcuts = page.getByRole('button', { name: 'Open keyboard shortcuts' });
	await openShortcuts.click();
	const cheatsheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(cheatsheet).toBeVisible();
	await expect(cheatsheet).toContainText('Open command palette');
	await page.keyboard.press('Escape');
	await expect(cheatsheet).toBeHidden();
	await expect(openShortcuts).toBeFocused();

	// The command palette also reaches Settings.
	await page.getByRole('link', { name: 'Inbox', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.keyboard.press('Control+k');
	const palette = page.getByRole('dialog', { name: 'Command palette' });
	await expect(palette).toBeVisible();
	await palette.getByRole('combobox', { name: 'Search commands and Tasks' }).fill('settings');
	await expect(palette.getByRole('option', { name: 'Settings', exact: true })).toBeVisible();
	await palette.getByRole('option', { name: 'Settings', exact: true }).click();
	await expect(page).toHaveURL(/\/settings$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
});

test('Appearance defaults to System, persists Light/Dark/System across reloads, and stays in sync with the palette toggle', async ({
	page
}) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	await gotoSettings(page);

	const html = page.locator('html');
	const bodyBackground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	const storedTheme = () => page.evaluate(() => localStorage.getItem('coco.theme'));

	// System is the default and follows the operating system (dark here).
	await expect(themeRadio(page, 'System')).toBeChecked();
	await expect(themeRadio(page, 'Light')).not.toBeChecked();
	await expect(themeRadio(page, 'Dark')).not.toBeChecked();
	await expect(html).not.toHaveAttribute('data-theme');
	expect(await bodyBackground()).toBe('rgb(25, 21, 18)');

	// Explicit Light persists across reloads and applies to the next route.
	await themeRadio(page, 'Light').check();
	await expect(themeRadio(page, 'Light')).toBeChecked();
	await expect(html).toHaveAttribute('data-theme', 'light');
	expect(await storedTheme()).toBe('light');
	expect(await bodyBackground()).toBe('rgb(247, 242, 232)');

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await expect(themeRadio(page, 'Light')).toBeChecked();
	await expect(html).toHaveAttribute('data-theme', 'light');
	expect(await bodyBackground()).toBe('rgb(247, 242, 232)');

	await page.getByRole('link', { name: 'Today', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
	await expect(html).toHaveAttribute('data-theme', 'light');
	expect(await bodyBackground()).toBe('rgb(247, 242, 232)');
	await page.getByRole('link', { name: 'Settings', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

	// Explicit Dark persists across reloads.
	await themeRadio(page, 'Dark').check();
	await expect(themeRadio(page, 'Dark')).toBeChecked();
	await expect(html).toHaveAttribute('data-theme', 'dark');
	expect(await storedTheme()).toBe('dark');
	expect(await bodyBackground()).toBe('rgb(25, 21, 18)');

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await expect(themeRadio(page, 'Dark')).toBeChecked();
	await expect(html).toHaveAttribute('data-theme', 'dark');
	expect(await bodyBackground()).toBe('rgb(25, 21, 18)');

	// System persists and follows the dark operating system again.
	await themeRadio(page, 'System').check();
	await expect(themeRadio(page, 'System')).toBeChecked();
	await expect(html).not.toHaveAttribute('data-theme');
	expect(await storedTheme()).toBe('system');
	expect(await bodyBackground()).toBe('rgb(25, 21, 18)');

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await expect(themeRadio(page, 'System')).toBeChecked();
	await expect(html).not.toHaveAttribute('data-theme');
	expect(await bodyBackground()).toBe('rgb(25, 21, 18)');

	// The palette toggle writes the same preference and Settings reflects it.
	await page.keyboard.press('Control+k');
	const palette = page.getByRole('dialog', { name: 'Command palette' });
	const toggleOption = palette.getByRole('option', { name: 'Toggle theme', exact: true });
	await expect(toggleOption).toContainText('Switch to light');
	await toggleOption.click();
	await expect(palette).toBeHidden();
	await expect(themeRadio(page, 'Light')).toBeChecked();
	await expect(html).toHaveAttribute('data-theme', 'light');
	expect(await storedTheme()).toBe('light');

	// Changing Settings updates what the palette toggle will do next.
	await themeRadio(page, 'Dark').check();
	await page.keyboard.press('Control+k');
	await expect(palette.getByRole('option', { name: 'Toggle theme', exact: true })).toContainText(
		'Switch to light'
	);
	await page.keyboard.press('Escape');
	await expect(palette).toBeHidden();
});

test('Settings is keyboard and screen-reader accessible, meets the quality bar, and works at 360px', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoSettings(page);

	await expect(page.getByRole('group', { name: 'Theme' })).toBeVisible();
	for (const name of ['Light', 'Dark', 'System'] as const) {
		const radio = themeRadio(page, name);
		await expect(radio).toBeVisible();
		await expect(radio).toHaveAttribute('aria-describedby', /\S+/);
	}

	await expectAccessibleContrast(
		page,
		[
			'h1.view-title',
			'.view-count',
			'.settings-heading',
			'.settings-copy',
			'.theme-option-label',
			'.theme-option-description',
			'.theme-option.is-selected .theme-option-label',
			'.theme-option.is-selected .theme-option-description',
			'.shortcuts-button',
			'.shortcuts-button .keycap',
			'.data-label',
			'.data-path',
			'.data-status',
			'.backup-button',
			'.about-version',
			'.about-copy',
			'.settings-link.is-active'
		],
		4.5,
		12
	);

	// Keyboard reaches the radio group; arrow keys change the choice and persist it.
	let reachedRadio = false;
	for (let step = 0; step < 20; step += 1) {
		await page.keyboard.press('Tab');
		const active = await page.evaluate(() => {
			const element = document.activeElement as HTMLElement | null;
			return {
				tag: element?.tagName,
				type: element?.getAttribute('type'),
				name: element?.getAttribute('aria-label')
			};
		});
		if (active.tag === 'INPUT' && active.type === 'radio') {
			reachedRadio = true;
			expect(active.name).toBe('System');
			break;
		}
	}
	expect(reachedRadio).toBe(true);

	const focus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const option = active.closest('.theme-option') as HTMLElement;
		const style = getComputedStyle(option);
		return {
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth
		};
	});
	expect(focus.outlineStyle).toBe('solid');
	expect(focus.outlineWidth).toBe('2px');

	await page.keyboard.press('ArrowUp');
	await expect(themeRadio(page, 'Dark')).toBeChecked();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	expect(await page.evaluate(() => localStorage.getItem('coco.theme'))).toBe('dark');

	await page.keyboard.press('ArrowUp');
	await expect(themeRadio(page, 'Light')).toBeChecked();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	expect(await page.evaluate(() => localStorage.getItem('coco.theme'))).toBe('light');

	// Selected option keeps AA contrast in both themes.
	await expectAccessibleContrast(
		page,
		[
			'.theme-option.is-selected .theme-option-label',
			'.theme-option.is-selected .theme-option-description'
		],
		4.5,
		2
	);
	await page.emulateMedia({ colorScheme: 'dark' });
	await themeRadio(page, 'Dark').check();
	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await expectAccessibleContrast(
		page,
		[
			'.settings-heading',
			'.settings-copy',
			'.theme-option-label',
			'.theme-option-description',
			'.theme-option.is-selected .theme-option-label',
			'.theme-option.is-selected .theme-option-description',
			'.shortcuts-button',
			'.data-label',
			'.data-path',
			'.data-status',
			'.backup-button',
			'.about-version',
			'.about-copy'
		],
		4.5,
		9
	);
	await page.emulateMedia({ colorScheme: 'light' });

	// 360px: reachable through the off-canvas sidebar, no overflow, usable controls.
	await page.evaluate(() => localStorage.setItem('coco.lastView', '/'));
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

	await page.getByRole('button', { name: 'Open navigation' }).click();
	const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
	await expect(sidebar).toBeVisible();
	await sidebar.getByRole('link', { name: 'Settings', exact: true }).click();
	await expect(page).toHaveURL(/\/settings$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await expect(sidebar).toBeHidden();
	await noOverflow();

	const optionBoxes = await page.locator('.theme-option').evaluateAll((elements) =>
		elements.map((element) => {
			const box = element.getBoundingClientRect();
			return { left: box.left, right: box.right, height: box.height };
		})
	);
	expect(optionBoxes).toHaveLength(3);
	for (const box of optionBoxes) {
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(360);
		expect(box.height).toBeGreaterThanOrEqual(44);
	}

	const openShortcuts = page.getByRole('button', { name: 'Open keyboard shortcuts' });
	const openBox = await openShortcuts.boundingBox();
	expect(openBox?.height ?? 0).toBeGreaterThanOrEqual(36);
	const dataRegion = page.getByRole('region', { name: 'Data' });
	await expect(dataRegion).toContainText('Backup folder');
	await expect(dataRegion).toContainText('Last backup');
	const dataBoxes = await dataRegion.locator('.data-row, .backup-button').evaluateAll((elements) =>
		elements.map((element) => {
			const box = element.getBoundingClientRect();
			return { left: box.left, right: box.right, height: box.height };
		})
	);
	expect(dataBoxes.length).toBeGreaterThanOrEqual(3);
	for (const box of dataBoxes) {
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(360);
	}
	const backUpNow = page.getByRole('button', { name: 'Back up now' });
	const backUpBox = await backUpNow.boundingBox();
	expect(backUpBox?.height ?? 0).toBeGreaterThanOrEqual(36);
	await expect(page.getByRole('region', { name: 'About' })).toContainText(appVersion);
	await noOverflow();

	await openShortcuts.click();
	const cheatsheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(cheatsheet).toBeVisible();
	const cheatsheetBox = await cheatsheet.boundingBox();
	expect(cheatsheetBox?.x ?? -1).toBeGreaterThanOrEqual(0);
	expect((cheatsheetBox?.x ?? 0) + (cheatsheetBox?.width ?? 0)).toBeLessThanOrEqual(360);
	await noOverflow();
	await cheatsheet.getByRole('button', { name: 'Close keyboard shortcuts' }).click();
	await expect(cheatsheet).toBeHidden();
	await expect(openShortcuts).toBeFocused();
});
