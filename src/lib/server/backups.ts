import fs from 'node:fs';
import path from 'node:path';
import { databasePath } from './data-dir';
import { openDatabase } from './db/connection';

export const BACKUP_RETENTION = 7;

export type BackupKind = 'daily' | 'manual';
export type BackupState = 'success' | 'failure' | 'never';

export interface BackupStatus {
	folder: string;
	status: BackupState;
	lastBackupAt: string | null;
	lastBackupFile: string | null;
	error: string | null;
}

export interface BackupResult {
	file: string;
	path: string;
	kind: BackupKind;
	createdAt: string;
}

export interface BackupLogger {
	(message: string, error?: unknown): void;
}

export interface CreateBackupOptions {
	dataDir: string;
	now?: Date;
	kind?: BackupKind;
}

export interface DailyBackupOptions {
	dataDir: string;
	now?: Date;
	logger?: BackupLogger;
}

export interface DailyBackupResult {
	created: boolean;
	backup?: BackupResult;
	error?: string;
}

interface FailureRecord {
	dataDir: string;
	at: string;
	message: string;
}

let lastFailure: FailureRecord | null = null;

function pad(value: number, width = 2): string {
	return String(value).padStart(width, '0');
}

export function localDateStamp(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localManualStamp(date: Date): string {
	return `${localDateStamp(date)}-${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(
		date.getSeconds()
	)}-${pad(date.getMilliseconds(), 3)}`;
}

export function backupsFolderPath(dataDir: string): string {
	return path.join(dataDir, 'backups');
}

const BACKUP_FILE_PATTERN = /^coco-(\d{4}-\d{2}-\d{2})(?:-(\d{2})-(\d{2})-(\d{2})-(\d{3}))?\.db$/;

interface BackupFile {
	file: string;
	path: string;
	kind: BackupKind;
	createdAt: string;
	sortKey: string;
}

function readBackupFiles(dataDir: string): BackupFile[] {
	const folder = backupsFolderPath(dataDir);
	let names: string[];
	try {
		names = fs.readdirSync(folder);
	} catch {
		return [];
	}

	const files: BackupFile[] = [];
	for (const file of names) {
		const match = BACKUP_FILE_PATTERN.exec(file);
		if (!match) continue;
		const filePath = path.join(folder, file);
		let stat: fs.Stats;
		try {
			stat = fs.statSync(filePath);
		} catch {
			continue;
		}
		if (!stat.isFile()) continue;
		const [, date, hours, minutes, seconds, millis] = match;
		const sortKey = `${date}-${hours ? `${hours}-${minutes}-${seconds}-${millis}` : '00-00-00-000'}`;
		files.push({
			file,
			path: filePath,
			kind: hours ? 'manual' : 'daily',
			createdAt: stat.mtime.toISOString(),
			sortKey
		});
	}

	return files.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
}

export function pruneBackups(dataDir: string): string[] {
	const dailyFiles = readBackupFiles(dataDir).filter((entry) => entry.kind === 'daily');
	const removed: string[] = [];
	for (const entry of dailyFiles.slice(BACKUP_RETENTION)) {
		try {
			fs.rmSync(entry.path, { force: true });
			removed.push(entry.file);
		} catch {
			// A file that cannot be removed stays; startup and status still work.
		}
	}
	return removed;
}

function nextManualFileName(dataDir: string, now: Date): string {
	const folder = backupsFolderPath(dataDir);
	let candidate = now;
	for (let attempt = 0; attempt < 1000; attempt += 1) {
		const file = `coco-${localManualStamp(candidate)}.db`;
		if (!fs.existsSync(path.join(folder, file))) return file;
		candidate = new Date(candidate.getTime() + 1);
	}
	throw new Error('Could not choose a unique backup file name.');
}

/**
 * Create a consistent copy of the SQLite database using a snapshot read.
 * `VACUUM INTO` writes committed WAL content and a compact, valid database.
 */
export function createBackup(options: CreateBackupOptions): BackupResult {
	const now = options.now ?? new Date();
	const kind = options.kind ?? 'daily';
	const dataDir = path.resolve(options.dataDir);
	const folder = backupsFolderPath(dataDir);
	fs.mkdirSync(dataDir, { recursive: true });
	fs.mkdirSync(folder, { recursive: true });

	const file =
		kind === 'daily' ? `coco-${localDateStamp(now)}.db` : nextManualFileName(dataDir, now);
	const destination = path.join(folder, file);
	const temp = path.join(
		folder,
		`.${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`
	);

	const client = openDatabase(databasePath(dataDir));
	try {
		client.prepare('VACUUM INTO ?').run(temp);
	} catch (error) {
		try {
			fs.rmSync(temp, { force: true });
		} catch {
			// Ignore temporary cleanup failures.
		}
		throw error;
	} finally {
		client.close();
	}

	fs.renameSync(temp, destination);
	pruneBackups(dataDir);
	const stat = fs.statSync(destination);
	return {
		file,
		path: destination,
		kind,
		createdAt: stat.mtime.toISOString()
	};
}

function recordFailure(dataDir: string, message: string, now: Date): void {
	lastFailure = { dataDir: path.resolve(dataDir), at: now.toISOString(), message };
}

function clearFailure(dataDir: string): void {
	if (lastFailure?.dataDir === path.resolve(dataDir)) {
		lastFailure = null;
	}
}

export function runDailyBackup(options: DailyBackupOptions): DailyBackupResult {
	const now = options.now ?? new Date();
	const dataDir = path.resolve(options.dataDir);
	const folder = backupsFolderPath(dataDir);
	const existing = path.join(folder, `coco-${localDateStamp(now)}.db`);

	try {
		fs.mkdirSync(folder, { recursive: true });
		if (fs.existsSync(existing)) {
			pruneBackups(dataDir);
			return { created: false };
		}
		const backup = createBackup({ dataDir, now, kind: 'daily' });
		clearFailure(dataDir);
		return { created: true, backup };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		recordFailure(dataDir, message, now);
		const logger = options.logger ?? console.error;
		logger(`Coco could not create the daily backup: ${message}`, error);
		return { created: false, error: message };
	}
}

export function runManualBackup(options: DailyBackupOptions): BackupResult {
	const now = options.now ?? new Date();
	const dataDir = path.resolve(options.dataDir);
	try {
		const backup = createBackup({ dataDir, now, kind: 'manual' });
		clearFailure(dataDir);
		return backup;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		recordFailure(dataDir, message, now);
		const logger = options.logger ?? console.error;
		logger(`Coco could not create a backup: ${message}`, error);
		throw error;
	}
}

export function getBackupStatus(dataDir: string): BackupStatus {
	const resolved = path.resolve(dataDir);
	const folder = backupsFolderPath(resolved);
	const latest = readBackupFiles(resolved)[0] ?? null;
	const failure = lastFailure?.dataDir === resolved ? lastFailure : null;

	if (failure) {
		return {
			folder,
			status: 'failure',
			lastBackupAt: latest?.createdAt ?? null,
			lastBackupFile: latest?.file ?? null,
			error: failure.message
		};
	}
	if (latest) {
		return {
			folder,
			status: 'success',
			lastBackupAt: latest.createdAt,
			lastBackupFile: latest.file,
			error: null
		};
	}
	return {
		folder,
		status: 'never',
		lastBackupAt: null,
		lastBackupFile: null,
		error: null
	};
}
