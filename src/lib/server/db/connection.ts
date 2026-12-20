import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { foldSearchText } from '#lib/domain/search';
import * as schema from './schema';

export type CocoDatabase = BetterSQLite3Database<typeof schema>;

export interface OpenCocoDatabase {
	client: Database.Database;
	db: CocoDatabase;
	dbPath: string;
}

/**
 * Open a SQLite file for Coco with WAL and foreign keys enabled.
 */
export function openDatabase(dbPath: string): Database.Database {
	const client = new Database(dbPath);
	try {
		client.pragma('journal_mode = WAL');
		client.pragma('foreign_keys = ON');
		client.pragma('busy_timeout = 5000');
		client.function('coco_fold', { deterministic: true }, (value: unknown) =>
			typeof value === 'string' ? foldSearchText(value) : ''
		);
		return client;
	} catch (error) {
		client.close();
		throw error;
	}
}

export function wrapDatabase(client: Database.Database): CocoDatabase {
	return drizzle(client, { schema });
}

export function openCocoDatabase(dbPath: string): OpenCocoDatabase {
	const client = openDatabase(dbPath);
	return { client, db: wrapDatabase(client), dbPath };
}

/**
 * Apply all pending Drizzle migrations in one transaction. Drizzle's SQLite
 * migrator wraps pending migrations in BEGIN/COMMIT and rolls back on failure.
 */
export function applyMigrations(client: Database.Database, migrationsFolder: string): void {
	try {
		migrate(wrapDatabase(client), { migrationsFolder });
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new Error(`Failed to apply database migrations: ${message}`, { cause: error });
	}
}
