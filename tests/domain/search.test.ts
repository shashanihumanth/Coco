import { describe, expect, it } from 'vitest';
import { escapeLikeWildcards, foldSearchText, foldedSearchLikePattern } from '#lib/domain/search';

describe('search query helpers', () => {
	it('escapes SQL LIKE wildcards and the escape character itself', () => {
		expect(escapeLikeWildcards('50% off_now\\path')).toBe('50\\% off\\_now\\\\path');
		expect(escapeLikeWildcards('plain text')).toBe('plain text');
	});

	it('folds Unicode case and builds a trimmed, wildcard-escaped pattern', () => {
		expect(foldSearchText('  CAFÉ  ')).toBe('  café  ');
		expect(foldSearchText('Éclair')).toBe('éclair');
		expect(foldSearchText('Straße')).toBe('strasse');
		expect(foldSearchText('STRASSE')).toBe('strasse');
		expect(foldSearchText('ß')).toBe('ss');
		expect(foldSearchText('ς')).toBe('σ');
		expect(foldSearchText('Σ')).toBe('σ');
		expect(foldSearchText('ΟΔΟΣ')).toBe(foldSearchText('οδος'));

		expect(foldedSearchLikePattern('  CAFÉ  ')).toBe('%café%');
		expect(foldedSearchLikePattern('  STRASSE  ')).toBe('%strasse%');
		expect(foldedSearchLikePattern('50%_off\\path')).toBe('%50\\%\\_off\\\\path%');
		expect(foldedSearchLikePattern('   ')).toBeNull();
	});
});
