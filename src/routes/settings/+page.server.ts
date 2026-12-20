import packageJson from '../../../package.json';
import { getBackupStatus } from '#lib/server/backups';
import { resolveDataDir } from '#lib/server/data-dir';

export function load() {
	const dataDir = resolveDataDir();
	return {
		version: packageJson.version,
		backupStatus: getBackupStatus(dataDir)
	};
}
