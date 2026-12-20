import path from 'node:path';
import { resolveDataDir } from '../data-dir';
import type { OpenCocoDatabase } from './connection';
import { prepareDatabase } from '../startup';

let cached: OpenCocoDatabase | null = null;
let cachedKey: string | null = null;

export function getMigrationsFolder(): string {
	return process.env.COCO_MIGRATIONS_FOLDER?.trim() || path.resolve(process.cwd(), 'drizzle');
}

/**
 * Shared server-side database handle. Startup already applies migrations in
 * production; calling prepareDatabase here keeps `pnpm dev` and fresh requests
 * in step and is idempotent once migrations have run.
 */
export function getDatabase(): OpenCocoDatabase {
	const dataDir = resolveDataDir();
	const migrationsFolder = getMigrationsFolder();
	const key = `${dataDir}\u0000${migrationsFolder}`;

	if (cached && cachedKey === key) {
		return cached;
	}

	if (cached) {
		cached.client.close();
		cached = null;
		cachedKey = null;
	}

	cached = prepareDatabase({ dataDir, migrationsFolder });
	cachedKey = key;
	return cached;
}

export function closeDatabase(): void {
	if (cached) {
		cached.client.close();
		cached = null;
		cachedKey = null;
	}
}
