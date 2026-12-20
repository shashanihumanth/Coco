import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.COCO_E2E_PORT ?? 4310);
const baseURL = `http://127.0.0.1:${port}`;

let dataDir = process.env.COCO_E2E_DATA_DIR;
if (!dataDir) {
	dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-e2e-'));
	process.env.COCO_E2E_DATA_DIR = dataDir;
	fs.mkdirSync('.tmp', { recursive: true });
	fs.writeFileSync('.tmp/e2e-data-dir', dataDir);
}

export default defineConfig({
	testDir: './e2e',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	reporter: [['list']],
	globalTeardown: './e2e/global-teardown.ts',
	use: {
		baseURL,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
	],
	webServer: {
		command: 'pnpm build && pnpm start',
		url: baseURL,
		reuseExistingServer: false,
		timeout: 120_000,
		env: {
			PORT: String(port),
			COCO_DATA_DIR: dataDir,
			COCO_NO_OPEN: '1'
		}
	}
});
