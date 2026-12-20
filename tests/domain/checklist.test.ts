import { describe, expect, it } from 'vitest';
import {
	moveChecklistItem,
	normalizeChecklistText,
	validateChecklistText
} from '#lib/domain/checklist';

describe('Checklist rules', () => {
	it('trims surrounding whitespace from checklist item text', () => {
		expect(normalizeChecklistText('  Buy milk  ')).toBe('Buy milk');
	});

	it('keeps whitespace inside checklist item text', () => {
		expect(normalizeChecklistText('Call Ana about  the  invoice')).toBe(
			'Call Ana about  the  invoice'
		);
	});

	it('rejects an empty or whitespace-only checklist item', () => {
		expect(validateChecklistText('').ok).toBe(false);
		expect(validateChecklistText('   \t  ').ok).toBe(false);
	});

	it('accepts a trimmed non-empty checklist item', () => {
		expect(validateChecklistText('  Draft the outline  ')).toEqual({
			ok: true,
			text: 'Draft the outline'
		});
	});

	it('moves a checklist item up or down and leaves it in place at the ends', () => {
		const items = [
			{ id: 1, text: 'First' },
			{ id: 2, text: 'Second' },
			{ id: 3, text: 'Third' }
		];

		expect(moveChecklistItem(items, 2, 'up').map((item) => item.id)).toEqual([2, 1, 3]);
		expect(moveChecklistItem(items, 2, 'down').map((item) => item.id)).toEqual([1, 3, 2]);
		expect(moveChecklistItem(items, 1, 'up').map((item) => item.id)).toEqual([1, 2, 3]);
		expect(moveChecklistItem(items, 3, 'down').map((item) => item.id)).toEqual([1, 2, 3]);
	});
});
