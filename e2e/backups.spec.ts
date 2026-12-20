import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

function dataDir(): string {
	const dir = process.env.COCO_E2E_DATA_DIR;
	if (!dir) throw new Error('COCO_E2E_DATA_DIR is not set');
	return dir;
}

async function gotoSettings(page: Page): Promise<void> {
	await page.goto('/settings');
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

test('Settings Data shows the backup folder and status, and Back up now creates a consistent backup', async ({
	page
}) => {
	const dir = dataDir();
	const backupsFolder = path.join(dir, 'backups');

	// Capture a Task through the real app so the backup has committed WAL data.
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
	await page.keyboard.press('n');
	await page.getByLabel('Task title').fill('Back up this Task');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('listitem').filter({ hasText: 'Back up this Task' })).toBeVisible();
	await page.keyboard.press('Escape');

	await gotoSettings(page);
	const data = page.getByRole('region', { name: 'Data' });
	await expect(data).toBeVisible();
	await expect(data).toContainText(backupsFolder);
	await expect(data.locator('#backup-status')).toContainText(/Last backup:/);
	await expectAccessibleContrast(
		page,
		['.data-label', '.data-path', '.data-status', '.backup-button'],
		4.5,
		4
	);

	const before = fs.existsSync(backupsFolder) ? fs.readdirSync(backupsFolder) : [];
	const responsePromise = page.waitForResponse(
		(response) => response.url().endsWith('/api/backups') && response.request().method() === 'POST'
	);
	await page.getByRole('button', { name: 'Back up now' }).click();
	const response = await responsePromise;
	expect(response.status()).toBe(200);
	await expect(page.getByRole('button', { name: 'Back up now' })).toBeEnabled();
	await expect(data.locator('#backup-status')).toContainText(/Last backup:/);
	await expect(data.locator('#backup-status')).not.toHaveClass(/is-error/);

	const after = fs.readdirSync(backupsFolder);
	const created = after.filter((name) => !before.includes(name) && name.endsWith('.db'));
	expect(created).toHaveLength(1);
	expect(created[0]).toMatch(/^coco-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}-\d{3}\.db$/);

	const backup = new Database(path.join(backupsFolder, created[0]), { readonly: true });
	try {
		const titles = (
			backup.prepare('SELECT title FROM tasks').all() as Array<{ title: string }>
		).map((row) => row.title);
		expect(titles).toContain('Back up this Task');
	} finally {
		backup.close();
	}

	// At 360px the Data section stays inside the viewport and Back up now still works.
	await page.setViewportSize({ width: 360, height: 800 });
	await gotoSettings(page);
	expect(
		await page.evaluate(
			() =>
				document.documentElement.scrollWidth <= window.innerWidth &&
				document.body.scrollWidth <= window.innerWidth
		)
	).toBe(true);
	const dataBoxes = await page
		.getByRole('region', { name: 'Data' })
		.locator('.data-row, .backup-button')
		.evaluateAll((elements) =>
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
	const button = page.getByRole('button', { name: 'Back up now' });
	const buttonBox = await button.boundingBox();
	expect(buttonBox?.height ?? 0).toBeGreaterThanOrEqual(36);
	const beforeMobile = fs.readdirSync(backupsFolder);
	const mobileResponse = page.waitForResponse(
		(response) => response.url().endsWith('/api/backups') && response.request().method() === 'POST'
	);
	await button.click();
	expect((await mobileResponse).status()).toBe(200);
	await expect(page.locator('#backup-status')).toContainText(/Last backup:/);
	expect(fs.readdirSync(backupsFolder).length).toBe(beforeMobile.length + 1);
});

test('a failed Back up now is shown in last-backup status and a later retry recovers', async ({
	page
}) => {
	const dir = dataDir();
	const backupsFolder = path.join(dir, 'backups');
	const saved = `${backupsFolder}.saved`;
	await gotoSettings(page);

	fs.renameSync(backupsFolder, saved);
	fs.writeFileSync(backupsFolder, 'not a directory');
	try {
		const responsePromise = page.waitForResponse(
			(response) =>
				response.url().endsWith('/api/backups') && response.request().method() === 'POST'
		);
		await page.getByRole('button', { name: 'Back up now' }).click();
		expect((await responsePromise).status()).toBe(500);
		const status = page.locator('#backup-status');
		await expect(status).toContainText(/Last backup failed/);
		await expect(status).toHaveClass(/is-error/);
		await expect(page.getByRole('button', { name: 'Back up now' })).toBeEnabled();
		expect(
			await page.evaluate(() =>
				Boolean(document.querySelector('#backup-status')?.getAttribute('aria-live'))
			)
		).toBe(true);
	} finally {
		fs.rmSync(backupsFolder, { force: true });
		fs.renameSync(saved, backupsFolder);
	}

	const retry = page.waitForResponse(
		(response) => response.url().endsWith('/api/backups') && response.request().method() === 'POST'
	);
	await page.getByRole('button', { name: 'Back up now' }).click();
	expect((await retry).status()).toBe(200);
	const status = page.locator('#backup-status');
	await expect(status).toContainText(/Last backup:/);
	await expect(status).not.toHaveClass(/is-error/);
});
