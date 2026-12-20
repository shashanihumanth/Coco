import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveDataDir } from '../src/lib/server/data-dir';
import {
	prepareDatabase,
	resolvePort,
	StartupError,
	startCocoServer
} from '../src/lib/server/startup';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsFolder = path.join(projectRoot, 'drizzle');
const handlerPath = path.join(projectRoot, 'build', 'handler.js');

async function main(): Promise<void> {
	const noOpen = process.argv.includes('--no-open') || process.env.COCO_NO_OPEN === '1';
	const dataDir = resolveDataDir();
	const port = resolvePort();
	const dbHandle = prepareDatabase({ dataDir, migrationsFolder });

	const handlerExists = fs.existsSync(handlerPath);
	if (!handlerExists) {
		dbHandle.client.close();
		throw new StartupError('No built app found. Run "pnpm build" first, then start Coco again.');
	}

	process.env.COCO_MIGRATIONS_FOLDER = migrationsFolder;

	const build = (await import(pathToFileURL(handlerPath).href)) as {
		handler: (
			req: import('node:http').IncomingMessage,
			res: import('node:http').ServerResponse,
			next?: () => void
		) => unknown;
	};

	const running = await startCocoServer({
		port,
		handler: build.handler,
		openBrowser: !noOpen,
		onListening: (url) => {
			console.log(`Coco is running at ${url}`);
			console.log(`Data directory: ${dataDir}`);
		}
	});

	let shuttingDown = false;
	const shutdown = async (exitCode: number) => {
		if (shuttingDown) return;
		shuttingDown = true;
		try {
			await running.close();
		} finally {
			dbHandle.client.close();
			process.exit(exitCode);
		}
	};

	process.once('SIGINT', () => void shutdown(0));
	process.once('SIGTERM', () => void shutdown(0));
}

try {
	await main();
} catch (error) {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`Coco could not start: ${message}`);
	process.exit(1);
}
