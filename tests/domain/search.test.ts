import { describe, expect, it } from 'vitest';
import { escapeLikeWildcards, searchLikePattern } from '#lib/domain/search';

describe('search query helpers', () => {
	it('escapes SQL LIKE wildcards and the escape character itself', () => {
		expect(escapeLikeWildcards('50% off_now\\path')).toBe('50\\% off\\_now\\\\path');
		expect(escapeLikeWildcards('plain text')).toBe('plain text');
	});

	it('builds a trimmed substring pattern and returns null for blank queries', () => {
		expect(searchLikePattern('  Report  ')).toBe('%Report%');
		expect(searchLikePattern('%')).toBe('%\\%%');
		expect(searchLikePattern('')).toBeNull();
		expect(searchLikePattern('   ')).toBeNull();
	});
});
