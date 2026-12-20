import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

async function gotoInbox(page: Page): Promise<void> {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

test('first launch opens an empty Inbox with capture prompt and shortcut hints', async ({
	page
}) => {
	await gotoInbox(page);

	await expect(page).toHaveTitle('Inbox · Coco');
	await expect(page.getByRole('heading', { level: 2, name: 'Your Inbox is clear.' })).toBeVisible();
	await expect(page.getByText('Press n to capture a Task.')).toBeVisible();
	await expect(page.getByText(/Anything without a Project lands here/)).toBeVisible();

	const hints = page.getByRole('list', { name: 'Shortcut hints' });
	await expect(hints.getByText('New Task')).toBeVisible();
	await expect(hints.getByText('Search')).toBeVisible();
	await expect(hints.getByText('Shortcuts')).toBeVisible();
	await expect(hints.locator('kbd')).toHaveText(['n', '/', '?']);

	await expect(page.locator('.task-row')).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Inbox' })).toHaveAttribute('aria-current', 'page');
	await expect(page.getByText('No Areas yet')).toBeVisible();
	await expect(page.getByText('No Tags yet')).toBeVisible();
	await expect(page.getByText('0 open')).toBeVisible();
	await expect(page.getByRole('complementary', { name: 'Task details' })).toContainText(
		'Nothing selected'
	);
});

test('desktop shell presents three panes with self-hosted fonts and visible focus', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoInbox(page);

	const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
	const detail = page.getByRole('complementary', { name: 'Task details' });
	await expect(sidebar).toBeVisible();
	await expect(detail).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'Views' })).toBeVisible();
	await expect(page.getByRole('main')).toBeVisible();

	const sidebarBox = await sidebar.boundingBox();
	const detailBox = await detail.boundingBox();
	expect(sidebarBox?.width).toBeCloseTo(248, 0);
	expect(sidebarBox?.x).toBeCloseTo(0, 0);
	expect(detailBox?.width).toBeCloseTo(400, 0);
	expect((detailBox?.x ?? 0) + (detailBox?.width ?? 0)).toBeCloseTo(1440, 0);

	const typography = await page.evaluate(() => {
		const loaded = Array.from(document.fonts)
			.filter((font) => font.status === 'loaded')
			.map((font) => font.family.replace(/["']/g, ''));
		const h1 = getComputedStyle(document.querySelector('h1') as Element);
		const body = getComputedStyle(document.body);
		return {
			loaded,
			h1Family: h1.fontFamily,
			h1Size: h1.fontSize,
			bodyFamily: body.fontFamily,
			bodyColor: body.color,
			bodyBackground: body.backgroundColor
		};
	});
	expect(typography.loaded.some((family) => family.includes('Instrument Sans'))).toBe(true);
	expect(typography.loaded.some((family) => family.includes('Instrument Serif'))).toBe(true);
	expect(typography.h1Family).toContain('Instrument Serif');
	expect(typography.bodyFamily).toContain('Instrument Sans');
	expect(typography.bodyColor).toBe('rgb(35, 30, 24)');
	expect(typography.bodyBackground).toBe('rgb(247, 242, 232)');

	await page.keyboard.press('Tab');
	await expect
		.poll(async () => (await page.locator('.skip-link').boundingBox())?.y ?? -100)
		.toBeGreaterThanOrEqual(0);
	const skip = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		const rect = active.getBoundingClientRect();
		return {
			className: active.className,
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth,
			outlineColor: style.outlineColor,
			top: rect.top
		};
	});
	expect(skip.className).toContain('skip-link');
	expect(skip.outlineStyle).toBe('solid');
	expect(skip.outlineWidth).toBe('2px');
	expect(skip.top).toBeGreaterThanOrEqual(0);

	await page.keyboard.press('Tab');
	const brandFocus = await page.evaluate(() => {
		const active = document.activeElement as HTMLElement;
		const style = getComputedStyle(active);
		return {
			label: active.getAttribute('aria-label'),
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth
		};
	});
	expect(brandFocus.label).toBe('Coco home');
	expect(brandFocus.outlineStyle).toBe('solid');
	expect(brandFocus.outlineWidth).toBe('2px');

	await expectAccessibleContrast(
		page,
		[
			'h1.view-title',
			'.view-count',
			'.empty-title',
			'.empty-copy',
			'.empty-copy .keycap',
			'.hints li',
			'.nav-item.is-active',
			'.nav-item.is-disabled',
			'.section-label',
			'.section-empty',
			'.sidebar-footer',
			'.detail-label',
			'.detail-title',
			'.detail-copy'
		],
		4.5,
		10
	);
});

test('dark theme swaps the warm paper tokens and keeps AA contrast', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await gotoInbox(page);

	const theme = await page.evaluate(() => {
		const body = getComputedStyle(document.body);
		const active = getComputedStyle(document.querySelector('.nav-item.is-active') as Element);
		return {
			colorScheme: getComputedStyle(document.documentElement).colorScheme,
			bodyColor: body.color,
			bodyBackground: body.backgroundColor,
			activeColor: active.color,
			activeBackground: active.backgroundColor
		};
	});
	expect(theme.colorScheme).toBe('dark');
	expect(theme.bodyColor).toBe('rgb(244, 237, 226)');
	expect(theme.bodyBackground).toBe('rgb(25, 21, 18)');
	expect(theme.activeColor).toBe('rgb(242, 168, 141)');
	expect(theme.activeBackground).toBe('rgb(58, 36, 28)');

	await expectAccessibleContrast(
		page,
		[
			'h1.view-title',
			'.view-count',
			'.empty-title',
			'.empty-copy',
			'.empty-copy .keycap',
			'.hints li',
			'.nav-item.is-active',
			'.nav-item.is-disabled',
			'.section-label',
			'.section-empty',
			'.sidebar-footer',
			'.detail-label',
			'.detail-title',
			'.detail-copy'
		],
		4.5,
		10
	);
});

test('narrow 360px layout stays usable with an off-canvas sidebar', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await gotoInbox(page);

	const noOverflow = await page.evaluate(
		() =>
			document.documentElement.scrollWidth <= window.innerWidth &&
			document.body.scrollWidth <= window.innerWidth
	);
	expect(noOverflow).toBe(true);

	const menuButton = page.getByRole('button', { name: 'Open navigation' });
	const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
	await expect(menuButton).toBeVisible();
	await expect(sidebar).toBeHidden();
	await expect(menuButton).toHaveAttribute('aria-expanded', 'false');

	const menuBox = await menuButton.boundingBox();
	expect(menuBox?.width ?? 0).toBeGreaterThanOrEqual(36);
	expect(menuBox?.height ?? 0).toBeGreaterThanOrEqual(36);

	const cardBox = await page.locator('.empty-card').boundingBox();
	expect(cardBox?.x ?? -1).toBeGreaterThanOrEqual(0);
	expect((cardBox?.x ?? 0) + (cardBox?.width ?? 0)).toBeLessThanOrEqual(360);
	await expect(page.getByRole('heading', { level: 2, name: 'Your Inbox is clear.' })).toBeVisible();
	await expect(
		page.getByRole('list', { name: 'Shortcut hints' }).getByText('New Task')
	).toBeVisible();

	await menuButton.click();
	await expect(sidebar).toBeVisible();
	await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
	expect(await page.evaluate(() => document.activeElement?.closest('#app-sidebar') !== null)).toBe(
		true
	);

	await page.keyboard.press('Escape');
	await expect(sidebar).toBeHidden();
	await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
	await expect(menuButton).toBeFocused();

	await menuButton.click();
	await expect(sidebar).toBeVisible();
	await sidebar.getByRole('button', { name: 'Close navigation' }).click();
	await expect(sidebar).toBeHidden();
	await expect(menuButton).toBeFocused();
});

test('motion defaults are 150-200ms and collapse under reduced motion', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await gotoInbox(page);

	const normal = await page.evaluate(() => {
		const card = getComputedStyle(document.querySelector('.empty-card') as Element);
		const brand = getComputedStyle(document.querySelector('.brand-link') as Element);
		return {
			animationDuration: card.animationDuration,
			transitionDuration: brand.transitionDuration,
			easing: brand.transitionTimingFunction
		};
	});
	expect(normal.animationDuration).toBe('0.2s');
	expect(normal.transitionDuration).toBe('0.15s');
	expect(normal.easing).toContain('cubic-bezier');

	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	const reduced = await page.evaluate(() => {
		const card = getComputedStyle(document.querySelector('.empty-card') as Element);
		const brand = getComputedStyle(document.querySelector('.brand-link') as Element);
		const parse = (value: string) => {
			const numeric = parseFloat(value);
			return value.trim().endsWith('ms') ? numeric / 1000 : numeric;
		};
		return {
			animationDuration: parse(card.animationDuration),
			transitionDuration: parse(brand.transitionDuration)
		};
	});
	expect(reduced.animationDuration).toBeLessThanOrEqual(0.001);
	expect(reduced.transitionDuration).toBeLessThanOrEqual(0.001);
});
