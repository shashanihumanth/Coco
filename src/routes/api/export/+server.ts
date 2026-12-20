import { localDateStamp } from '#lib/server/backups';
import { getDatabase } from '#lib/server/db';
import { exportData } from '#lib/server/json-transfer';
import type { RequestHandler } from './$types';

/**
 * Download every stored Area, Project, Task, Tag, task–tag link, and Checklist
 * item as a versioned JSON document.
 */
export const GET: RequestHandler = () => {
	const { db } = getDatabase();
	const document = exportData(db);
	const filename = `coco-export-${localDateStamp(new Date())}.json`;
	return new Response(`${JSON.stringify(document, null, 2)}\n`, {
		status: 200,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'content-disposition': `attachment; filename="${filename}"`,
			'cache-control': 'no-store'
		}
	});
};
