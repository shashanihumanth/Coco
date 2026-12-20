import os from 'node:os';
import path from 'node:path';

export interface DataDirContext {
	env?: Record<string, string | undefined>;
	platform?: NodeJS.Platform;
	homedir?: string;
}

/**
 * Resolve Coco's data directory.
 *
 * `COCO_DATA_DIR` overrides the OS application-data directory. User data is
 * always kept outside the repository.
 */
export function resolveDataDir(context: DataDirContext = {}): string {
	const env = context.env ?? process.env;
	const platform = context.platform ?? process.platform;
	const homedir = context.homedir ?? os.homedir();

	const override = env.COCO_DATA_DIR?.trim();
	if (override) {
		return path.resolve(override);
	}

	if (platform === 'darwin') {
		return path.join(homedir, 'Library', 'Application Support', 'Coco');
	}

	if (platform === 'win32') {
		const appData = env.APPDATA || path.join(homedir, 'AppData', 'Roaming');
		return path.join(appData, 'Coco');
	}

	return path.join(homedir, '.local', 'share', 'coco');
}

export function databasePath(dataDir: string): string {
	return path.join(dataDir, 'coco.db');
}
