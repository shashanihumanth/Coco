import { json } from '@sveltejs/kit';
import { getBackupStatus, runManualBackup } from '#lib/server/backups';
import { resolveDataDir } from '#lib/server/data-dir';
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

/**
 * Create a manual SQLite backup for the Back up now action.
 */
export const POST: RequestHandler = () => {
	const dataDir = resolveDataDir();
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
