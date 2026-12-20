import { describe, expect, it } from 'vitest';
import { normalizeTaskTitle, validateTaskTitle } from '#lib/domain/task-title';

describe('Task title rules', () => {
	it('trims surrounding whitespace from a captured title', () => {
		expect(normalizeTaskTitle('  Draft the brief  ')).toBe('Draft the brief');
	});

	it('keeps whitespace inside a title', () => {
		expect(normalizeTaskTitle('Call Ana about  the  invoice')).toBe('Call Ana about  the  invoice');
	});

	it('rejects an empty title', () => {
		const result = validateTaskTitle('');
		expect(result.ok).toBe(false);
	});

	it('rejects a whitespace-only title', () => {
		const result = validateTaskTitle('   \t  ');
		expect(result.ok).toBe(false);
	});

	it('accepts a trimmed non-empty title', () => {
		expect(validateTaskTitle('  Draft the brief  ')).toEqual({
			ok: true,
			title: 'Draft the brief'
		});
	});
});
