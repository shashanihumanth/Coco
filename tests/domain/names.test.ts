import { describe, expect, it } from 'vitest';
import { isValidName, nameKey, trimName } from '#lib/domain/names';

describe('name rules', () => {
	it('trims surrounding whitespace from a name', () => {
		expect(trimName('  Client A  ')).toBe('Client A');
	});

	it('rejects empty and whitespace-only names', () => {
		expect(isValidName('')).toBe(false);
		expect(isValidName('   ')).toBe(false);
		expect(isValidName('Admin')).toBe(true);
	});

	it('produces one key for names that differ only by case or surrounding whitespace', () => {
		expect(nameKey('Work')).toBe('work');
		expect(nameKey('  WORK  ')).toBe('work');
		expect(nameKey('Work')).toBe(nameKey('work'));
	});

	it('treats canonically equivalent unicode names as the same key', () => {
		expect(nameKey('Cafe\u0301')).toBe(nameKey('Caf\u00e9'));
	});
});
