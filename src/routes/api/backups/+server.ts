import { json } from '@sveltejs/kit';
import { getBackupStatus, runManualBackup } from '#lib/server/backups';
import { resolveDataDir } from '#lib/server/data-dir';
import { createBackupSchema } from '#lib/server/schemas/backups';
import type { RequestHandler } from './$types';

interface BackupApiError {
	ok: false;
	error: {
		message: string;
	};
	status: ReturnType<typeof getBackupStatus>;
}

/**
 * Report where backups live and the last-backup status for Settings.
 */
export const GET: RequestHandler = () => {
	const status = getBackupStatus(resolveDataDir());
	return json({ ok: true, status });
};

function backupRequestError(dataDir: string, message: string) {
	return json(
		{
			ok: false,
			error: { message },
			status: getBackupStatus(dataDir)
		} satisfies BackupApiError,
		{ status: 400 }
	);
}

/**
 * Create a manual SQLite backup for the Back up now action.
 */
export const POST: RequestHandler = async ({ request }) => {
	const dataDir = resolveDataDir();
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return backupRequestError(dataDir, 'Send a JSON body to create a backup.');
	}
	const parsed = createBackupSchema.safeParse(body);
	if (!parsed.success) {
		return backupRequestError(
			dataDir,
			parsed.error.issues[0]?.message ?? 'Send an empty JSON object to create a backup.'
		);
	}
	try {
		const backup = runManualBackup({ dataDir });
		return json({
			ok: true,
			backup: { file: backup.file, createdAt: backup.createdAt },
			status: getBackupStatus(dataDir)
		});
	} catch {
		const status = getBackupStatus(dataDir);
		return json(
			{
				ok: false,
				error: { message: status.error ?? 'Coco could not create a backup.' },
				status
			} satisfies BackupApiError,
			{ status: 500 }
		);
	}
};
