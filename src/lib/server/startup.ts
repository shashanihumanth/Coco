import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { databasePath } from './data-dir';
import { runDailyBackup, type BackupLogger } from './backups';
import { applyMigrations, openCocoDatabase, type OpenCocoDatabase } from './db/connection';

export const LOOPBACK_HOST = '127.0.0.1';
export const DEFAULT_PORT = 3000;

export class StartupError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'StartupError';
	}
}

export function resolvePort(env: Record<string, string | undefined> = process.env): number {
	const raw = env.PORT?.trim();
	if (!raw) return DEFAULT_PORT;
	if (!/^\d+$/.test(raw)) {
		throw new StartupError(`PORT must be a number between 1 and 65535 (received "${raw}").`);
	}
	const port = Number(raw);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new StartupError(`PORT must be a number between 1 and 65535 (received "${raw}").`);
	}
	return port;
}

export interface PrepareDatabaseOptions {
	dataDir: string;
	migrationsFolder: string;
	now?: Date;
	logger?: BackupLogger;
}

export function prepareDatabase({
	dataDir,
	migrationsFolder,
	now,
	logger
}: PrepareDatabaseOptions): OpenCocoDatabase {
	try {
		fs.mkdirSync(dataDir, { recursive: true });
		runDailyBackup({ dataDir, now, logger });
		const handle = openCocoDatabase(databasePath(dataDir));
		try {
			applyMigrations(handle.client, migrationsFolder);
		} catch (error) {
			handle.client.close();
			throw error;
		}
		return handle;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new StartupError(`Could not prepare the Coco database in ${dataDir}: ${message}`, {
			cause: error
		});
	}
}

export type RequestHandler = (
	req: IncomingMessage,
	res: ServerResponse,
	next?: () => void
) => unknown | Promise<unknown>;

export type BrowserOpener = (url: string) => void;

export function openInSystemBrowser(url: string): void {
	const commands: Array<[string, string[]]> =
		process.platform === 'darwin'
			? [['open', [url]]]
			: process.platform === 'win32'
				? [['cmd', ['/c', 'start', '', url]]]
				: [['xdg-open', [url]]];

	for (const [command, args] of commands) {
		try {
			const child = spawn(command, args, { detached: true, stdio: 'ignore' });
			child.on('error', () => {
				// Headless machines have no browser opener; the URL is printed by the CLI.
			});
			child.unref();
			return;
		} catch {
			// Try nothing else; the URL has already been logged by the caller.
		}
	}
}

export interface StartServerOptions {
	port: number;
	handler: RequestHandler;
	openBrowser?: boolean;
	openUrl?: BrowserOpener;
	onListening?: (url: string) => void;
}

export interface RunningServer {
	server: http.Server;
	url: string;
	close: () => Promise<void>;
}

export async function startCocoServer(options: StartServerOptions): Promise<RunningServer> {
	const server = http.createServer((req, res) => {
		try {
			const result = options.handler(req, res, () => {
				if (!res.headersSent) {
					res.statusCode = 404;
					res.setHeader('content-type', 'text/plain; charset=utf-8');
				}
				res.end('Not found');
			});
			Promise.resolve(result).catch(() => {
				if (!res.headersSent) {
					res.statusCode = 500;
					res.setHeader('content-type', 'text/plain; charset=utf-8');
				}
				res.end('Internal Server Error');
			});
		} catch {
			if (!res.headersSent) {
				res.statusCode = 500;
				res.setHeader('content-type', 'text/plain; charset=utf-8');
			}
			res.end('Internal Server Error');
		}
	});

	await new Promise<void>((resolve, reject) => {
		const onError = (error: NodeJS.ErrnoException) => {
			server.off('listening', onListening);
			if (error.code === 'EADDRINUSE') {
				reject(
					new StartupError(
						`Port ${options.port} is already in use. Stop the other process or set PORT to another port and try again.`
					)
				);
			} else if (error.code === 'EACCES') {
				reject(
					new StartupError(
						`Port ${options.port} cannot be opened (permission denied). Set PORT to a port above 1023 and try again.`
					)
				);
			} else {
				reject(
					new StartupError(
						`Could not start Coco on ${LOOPBACK_HOST}:${options.port}: ${error.message}`
					)
				);
			}
		};
		const onListening = () => {
			server.off('error', onError);
			resolve();
		};
		server.once('error', onError);
		server.once('listening', onListening);
		server.listen(options.port, LOOPBACK_HOST);
	});

	const address = server.address();
	const port = typeof address === 'object' && address ? address.port : options.port;
	const url = `http://${LOOPBACK_HOST}:${port}`;
	options.onListening?.(url);

	if (options.openBrowser) {
		(options.openUrl ?? openInSystemBrowser)(url);
	}

	return {
		server,
		url,
		close: () =>
			new Promise<void>((resolve, reject) => {
				server.close((error) => {
					if (error) reject(error);
					else resolve();
				});
			})
	};
}
