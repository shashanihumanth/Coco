import { describe, expect, it } from 'vitest';
import {
	escapeLikeWildcards,
	foldSearchText,
	foldedSearchLikePattern,
	searchLikePattern
} from '#lib/domain/search';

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

	it('folds Unicode case and escapes wildcards for folded matching', () => {
		expect(foldSearchText('  CAFÉ  ')).toBe('  café  ');
		expect(foldSearchText('Éclair')).toBe('éclair');
		expect(foldedSearchLikePattern('  CAFÉ  ')).toBe('%café%');
		expect(foldedSearchLikePattern('50%_off\\path')).toBe('%50\\%\\_off\\\\path%');
		expect(foldedSearchLikePattern('   ')).toBeNull();
	});
});
