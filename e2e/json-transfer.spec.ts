import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { expectAccessibleContrast } from './contrast';

async function gotoSettings(page: Page): Promise<void> {
	await page.goto('/settings');
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
}

function appOrigin(page: Page): string {
	return new URL(page.url()).origin;
}

async function createAlphaData(
	request: APIRequestContext,
	origin: string
): Promise<{ projectId: number; taskId: number }> {
	const areaResponse = await request.post(`${origin}/api/areas`, {
		data: { name: 'Export Area Alpha' }
	});
	expect(areaResponse.status()).toBe(201);
	const { area } = (await areaResponse.json()) as { area: { id: number } };

	const projectResponse = await request.post(`${origin}/api/projects`, {
		data: { areaId: area.id, name: 'Export Project Alpha' }
	});
	expect(projectResponse.status()).toBe(201);
	const { project } = (await projectResponse.json()) as { project: { id: number } };

	const taskResponse = await request.post(`${origin}/api/tasks`, {
		data: {
			title: 'Exported task Alpha',
			projectId: project.id,
			dueDate: '2026-12-24',
			dueTime: '15:30',
			priority: 'high',
			tagNames: ['Alpha tag']
		}
	});
	expect(taskResponse.status()).toBe(201);
	const { task } = (await taskResponse.json()) as { task: { id: number } };

	expect(
		(
			await request.patch(`${origin}/api/tasks/${task.id}`, {
				data: { notes: 'Exported note alpha' }
			})
		).status()
	).toBe(200);
	const checklistResponse = await request.post(`${origin}/api/tasks/${task.id}/checklist`, {
		data: { text: 'Checklist alpha' }
	});
	expect(checklistResponse.status()).toBe(201);

	return { projectId: project.id, taskId: task.id };
}

async function createTemporaryData(request: APIRequestContext, origin: string): Promise<void> {
	const areaResponse = await request.post(`${origin}/api/areas`, {
		data: { name: 'Temporary Area' }
	});
	expect(areaResponse.status()).toBe(201);
	const { area } = (await areaResponse.json()) as { area: { id: number } };
	const projectResponse = await request.post(`${origin}/api/projects`, {
		data: { areaId: area.id, name: 'Temporary Project' }
	});
	expect(projectResponse.status()).toBe(201);
	const { project } = (await projectResponse.json()) as { project: { id: number } };
	expect(
		(
			await request.post(`${origin}/api/tasks`, {
				data: {
					title: 'Temporary task',
					projectId: project.id,
					tagNames: ['Temporary tag']
				}
			})
		).status()
	).toBe(201);
}

async function exportTitles(request: APIRequestContext, origin: string): Promise<string[]> {
	const response = await request.get(`${origin}/api/export`);
	expect(response.status()).toBe(200);
	const document = (await response.json()) as { tasks: Array<{ title: string }> };
	return document.tasks.map((task) => task.title);
}

test('Settings Data exports a versioned JSON file and imports a confirmed replacement', async ({
	page,
	request
}) => {
	const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-e2e-json-'));
	let originalDocument: string | null = null;
	try {
		await page.setViewportSize({ width: 1440, height: 900 });
		await gotoSettings(page);
		const origin = appOrigin(page);
		originalDocument = await (await request.get(`${origin}/api/export`)).text();

		const seeded = await createAlphaData(request, origin);
		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
		await page.evaluate(() => document.fonts.ready);

		const data = page.getByRole('region', { name: 'Data' });
		await expect(data).toBeVisible();
		await expect(data.getByRole('button', { name: 'Export JSON' })).toBeVisible();
		await expect(data.getByRole('button', { name: 'Import JSON' })).toBeDisabled();

		// Export downloads a complete versioned JSON document.
		const downloadPromise = page.waitForEvent('download');
		await data.getByRole('button', { name: 'Export JSON' }).click();
		const download = await downloadPromise;
		expect(download.suggestedFilename()).toMatch(/^coco-export-\d{4}-\d{2}-\d{2}\.json$/);
		const downloadPath = await download.path();
		expect(downloadPath).toBeTruthy();
		const exportedText = fs.readFileSync(downloadPath!, 'utf8');
		const exported = JSON.parse(exportedText) as {
			app: string;
			version: number;
			areas: Array<{ name: string }>;
			projects: Array<{ name: string }>;
			tasks: Array<{
				id: number;
				title: string;
				notes: string;
				dueDate: string | null;
				dueTime: string | null;
				priority: string;
			}>;
			tags: Array<{ name: string }>;
			taskTags: Array<{ taskId: number; tagId: number }>;
			checklistItems: Array<{ taskId: number; text: string }>;
		};
		expect(exported.app).toBe('coco');
		expect(exported.version).toBe(1);
		expect(exported.areas.map((area) => area.name)).toContain('Export Area Alpha');
		expect(exported.projects.map((project) => project.name)).toContain('Export Project Alpha');
		expect(exported.tasks).toContainEqual(
			expect.objectContaining({
				id: seeded.taskId,
				title: 'Exported task Alpha',
				notes: 'Exported note alpha',
				dueDate: '2026-12-24',
				dueTime: '15:30',
				priority: 'high'
			})
		);
		expect(exported.tags.map((tag) => tag.name)).toContain('Alpha tag');
		expect(exported.taskTags.some((link) => link.taskId === seeded.taskId)).toBe(true);
		expect(exported.checklistItems.some((item) => item.taskId === seeded.taskId)).toBe(true);
		await expect(page.locator('#export-status')).toContainText(/Exported coco-export-/);

		// Build a later dataset that the import must completely replace.
		await createTemporaryData(request, origin);
		expect(await exportTitles(request, origin)).toContain('Temporary task');

		const exportFile = path.join(tempDir, 'coco-export-alpha.json');
		fs.writeFileSync(exportFile, exportedText);
		await page.locator('#import-file').setInputFiles(exportFile);
		await expect(data.locator('.file-button')).toContainText('coco-export-alpha.json');

		const importButton = data.getByRole('button', { name: 'Import JSON' });
		await expect(importButton).toBeEnabled();
		await importButton.click();
		const dialog = page.getByRole('alertdialog', { name: 'Replace all Coco data?' });
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText('coco-export-alpha.json');
		await expect(dialog).toContainText('This cannot be undone.');
		await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();

		// Cancelling changes nothing.
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect(dialog).toBeHidden();
		await expect(importButton).toBeFocused();
		expect(await exportTitles(request, origin)).toContain('Temporary task');

		// Confirming replaces all current data in one transaction.
		await importButton.click();
		await expect(dialog).toBeVisible();
		const importResponsePromise = page.waitForResponse(
			(response) => response.url().endsWith('/api/import') && response.request().method() === 'POST'
		);
		await dialog.getByRole('button', { name: 'Replace all data' }).click();
		const importResponse = await importResponsePromise;
		expect(importResponse.status()).toBe(200);
		await expect(dialog).toBeHidden();
		await expect(data.getByRole('status').filter({ hasText: 'Imported' })).toContainText(
			'All current data was replaced.'
		);

		const titles = await exportTitles(request, origin);
		expect(titles).toContain('Exported task Alpha');
		expect(titles).not.toContain('Temporary task');

		// The sidebar and Project page reflect the replacement.
		const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
		await expect(
			sidebar.getByRole('link', { name: 'Export Area Alpha', exact: true })
		).toBeVisible();
		await expect(sidebar.getByRole('link', { name: 'Temporary Area', exact: true })).toHaveCount(0);
		await expect(sidebar.getByRole('link', { name: 'Alpha tag', exact: true })).toBeVisible();
		await expect(sidebar.getByRole('link', { name: 'Temporary tag', exact: true })).toHaveCount(0);
		await sidebar.getByRole('link', { name: 'Export Project Alpha', exact: true }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Export Project Alpha' })
		).toBeVisible();
		await expect(
			page.locator('main').getByRole('button', { name: 'Exported task Alpha', exact: true })
		).toBeVisible();

		// An invalid file is rejected with a clear inline message and leaves data intact.
		await gotoSettings(page);
		const versionless = {
			app: 'coco',
			exportedAt: '2026-12-20T12:00:00.000Z',
			areas: [],
			projects: [],
			tasks: [],
			tags: [],
			taskTags: [],
			checklistItems: []
		};
		const invalidFile = path.join(tempDir, 'versionless.json');
		fs.writeFileSync(invalidFile, JSON.stringify(versionless));
		const dataRegion = page.getByRole('region', { name: 'Data' });
		await page.locator('#import-file').setInputFiles(invalidFile);
		await dataRegion.getByRole('button', { name: 'Import JSON' }).click();
		await expect(dataRegion.getByRole('alert')).toContainText(/no export version/i);
		await expect(page.getByRole('alertdialog')).toBeHidden();
		expect(await exportTitles(request, origin)).toContain('Exported task Alpha');

		// A corrupt file is also rejected inline.
		const corruptFile = path.join(tempDir, 'corrupt.json');
		fs.writeFileSync(corruptFile, '{not json');
		await page.locator('#import-file').setInputFiles(corruptFile);
		await dataRegion.getByRole('button', { name: 'Import JSON' }).click();
		await expect(dataRegion.getByRole('alert')).toContainText(/not valid JSON/i);
		expect(await exportTitles(request, origin)).toContain('Exported task Alpha');
	} finally {
		if (originalDocument !== null) {
			const origin = appOrigin(page);
			await request.post(`${origin}/api/import`, {
				headers: { 'content-type': 'application/json' },
				data: originalDocument
			});
		}
		fs.rmSync(tempDir, { recursive: true, force: true });
	}
});

test('Settings JSON controls are keyboard accessible, meet contrast, and work at 360px', async ({
	page
}) => {
	const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-e2e-json-360-'));
	try {
		await page.setViewportSize({ width: 1440, height: 900 });
		await gotoSettings(page);
		const data = page.getByRole('region', { name: 'Data' });
		await expect(data).toBeVisible();

		await expectAccessibleContrast(
			page,
			['.secondary-action', '.file-button', '.data-subheading'],
			4.5,
			3
		);
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.getByRole('radio', { name: 'Dark', exact: true }).check();
		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
		await expectAccessibleContrast(
			page,
			['.secondary-action', '.file-button', '.data-subheading'],
			4.5,
			3
		);
		await page.emulateMedia({ colorScheme: 'light' });
		await page.getByRole('radio', { name: 'Light', exact: true }).check();
		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

		// Keyboard reaches Export JSON and the file input; both show a focus ring.
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		let reachedExport = false;
		let reachedFile = false;
		for (let step = 0; step < 40 && !(reachedExport && reachedFile); step += 1) {
			await page.keyboard.press('Tab');
			const active = await page.evaluate(() => {
				const element = document.activeElement as HTMLElement | null;
				return {
					tag: element?.tagName,
					id: element?.id,
					text: element?.textContent?.trim() ?? ''
				};
			});
			if (active.tag === 'BUTTON' && active.text.includes('Export JSON')) {
				reachedExport = true;
				const outline = await page.evaluate(() => {
					const element = document.activeElement as HTMLElement;
					const style = getComputedStyle(element);
					return { style: style.outlineStyle, width: style.outlineWidth };
				});
				expect(outline.style).toBe('solid');
				expect(outline.width).toBe('2px');
			}
			if (active.tag === 'INPUT' && active.id === 'import-file') {
				reachedFile = true;
				const outline = await page.evaluate(() => {
					const label = document.querySelector('.file-button') as HTMLElement;
					const style = getComputedStyle(label);
					return { style: style.outlineStyle, width: style.outlineWidth };
				});
				expect(outline.style).toBe('solid');
				expect(outline.width).toBe('2px');
			}
		}
		expect(reachedExport).toBe(true);
		expect(reachedFile).toBe(true);

		// 360px: controls fit, remain usable, and the confirmation fits too.
		await page.setViewportSize({ width: 360, height: 800 });
		await gotoSettings(page);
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
		const dataRegion = page.getByRole('region', { name: 'Data' });
		const boxes = await dataRegion
			.locator('.data-actions button, .file-button, .import-controls button')
			.evaluateAll((elements) =>
				elements.map((element) => {
					const box = element.getBoundingClientRect();
					return { left: box.left, right: box.right, height: box.height };
				})
			);
		expect(boxes.length).toBeGreaterThanOrEqual(4);
		for (const box of boxes) {
			expect(box.left).toBeGreaterThanOrEqual(0);
			expect(box.right).toBeLessThanOrEqual(360);
			expect(box.height).toBeGreaterThanOrEqual(36);
		}

		const validFile = path.join(tempDir, 'valid-empty.json');
		fs.writeFileSync(
			validFile,
			JSON.stringify({
				app: 'coco',
				version: 1,
				exportedAt: '2026-12-20T12:00:00.000Z',
				areas: [],
				projects: [],
				tasks: [],
				tags: [],
				taskTags: [],
				checklistItems: []
			})
		);
		await page.locator('#import-file').setInputFiles(validFile);
		await dataRegion.getByRole('button', { name: 'Import JSON' }).click();
		const dialog = page.getByRole('alertdialog', { name: 'Replace all Coco data?' });
		await expect(dialog).toBeVisible();
		await noOverflow();
		const dialogBox = await dialog.boundingBox();
		expect(dialogBox?.x ?? -1).toBeGreaterThanOrEqual(0);
		expect((dialogBox?.x ?? 0) + (dialogBox?.width ?? 0)).toBeLessThanOrEqual(360);
		await expectAccessibleContrast(page, ['.confirm-copy', '.danger-action'], 4.5, 2);
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect(dialog).toBeHidden();

		// Invalid import error is visible and fits at 360px.
		const invalidFile = path.join(tempDir, 'invalid-360.json');
		fs.writeFileSync(invalidFile, '{"app":"coco"}');
		await page.locator('#import-file').setInputFiles(invalidFile);
		await dataRegion.getByRole('button', { name: 'Import JSON' }).click();
		const error = dataRegion.getByRole('alert');
		await expect(error).toContainText(/no export version/i);
		await noOverflow();
		await expectAccessibleContrast(page, ['.import-error'], 4.5, 1);
	} finally {
		fs.rmSync(tempDir, { recursive: true, force: true });
	}
});
