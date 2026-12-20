import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export default async function globalTeardown(): Promise<void> {
	let dataDir = process.env.COCO_E2E_DATA_DIR;
	try {
		if (!dataDir) {
			dataDir = fs.readFileSync('.tmp/e2e-data-dir', 'utf8').trim();
		}
	} catch {
		// No temp directory was recorded.
	}

	if (
		dataDir &&
		path.dirname(dataDir) === os.tmpdir() &&
		path.basename(dataDir).startsWith('coco-e2e-')
	) {
		fs.rmSync(dataDir, { recursive: true, force: true });
	}

	try {
		fs.rmSync('.tmp/e2e-data-dir', { force: true });
	} catch {
		// Ignore cleanup failures.
	}
}
