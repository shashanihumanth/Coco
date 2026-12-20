import { json } from '@sveltejs/kit';
import { getDatabase } from '#lib/server/db';
import { DataImportError, importData, validateImport } from '#lib/server/json-transfer';
import type { RequestHandler } from './$types';

interface ImportApiError {
	ok: false;
	error: {
		message: string;
	};
}

/**
 * Validate or apply a Coco JSON export. `?validate=1` checks the file and
 * reports its entity counts without writing; a plain POST replaces all data
 * in one transaction.
 */
export const POST: RequestHandler = async ({ request, url }) => {
	let text: string;
	try {
		text = await request.text();
	} catch {
		return json(
			{
				ok: false,
				error: { message: 'That file could not be read. Choose a JSON file exported from Coco.' }
			} satisfies ImportApiError,
			{ status: 400 }
		);
	}

	try {
		const summary =
			url.searchParams.get('validate') === '1'
				? validateImport(text)
				: importData(getDatabase().db, text);
		return json({ ok: true, ...summary });
	} catch (error) {
		if (error instanceof DataImportError) {
			return json({ ok: false, error: { message: error.message } } satisfies ImportApiError, {
				status: error.kind === 'failed' ? 500 : 400
			});
		}
		return json(
			{
				ok: false,
				error: { message: 'Coco could not import that file. Your existing data is unchanged.' }
			} satisfies ImportApiError,
			{ status: 500 }
		);
	}
};
