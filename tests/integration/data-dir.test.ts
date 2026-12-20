import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { databasePath, resolveDataDir } from '#lib/server/data-dir';

describe('data directory resolution', () => {
	it('uses COCO_DATA_DIR when set', () => {
		const dataDir = resolveDataDir({
			env: { COCO_DATA_DIR: '/tmp/coco-test-data' },
			platform: 'linux',
			homedir: '/home/owner'
		});
		expect(dataDir).toBe(path.resolve('/tmp/coco-test-data'));
		expect(databasePath(dataDir)).toBe(path.resolve('/tmp/coco-test-data/coco.db'));
	});

	it('uses the Linux application-data directory by default', () => {
		expect(resolveDataDir({ env: {}, platform: 'linux', homedir: '/home/owner' })).toBe(
			'/home/owner/.local/share/coco'
		);
	});

	it('uses the macOS application-data directory by default', () => {
		expect(resolveDataDir({ env: {}, platform: 'darwin', homedir: '/Users/owner' })).toBe(
			'/Users/owner/Library/Application Support/Coco'
		);
	});

	it('uses the Windows application-data directory by default', () => {
		expect(
			resolveDataDir({
				env: { APPDATA: 'C:\\Users\\owner\\AppData\\Roaming' },
				platform: 'win32',
				homedir: 'C:\\Users\\owner'
			})
		).toBe(path.join('C:\\Users\\owner\\AppData\\Roaming', 'Coco'));
	});

	it('ignores an empty COCO_DATA_DIR', () => {
		expect(
			resolveDataDir({ env: { COCO_DATA_DIR: '   ' }, platform: 'linux', homedir: '/home/owner' })
		).toBe('/home/owner/.local/share/coco');
	});
});
