import { describe, expect, it } from 'vitest';
import {
	AREA_NAME_REQUIRED_MESSAGE,
	PROJECT_NAME_REQUIRED_MESSAGE,
	isValidName,
	nameKey,
	trimName,
	validateName
} from '#lib/domain/names';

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

	it('returns a trimmed Area name when it is valid', () => {
		expect(validateName('  Client A  ', AREA_NAME_REQUIRED_MESSAGE)).toEqual({
			ok: true,
			name: 'Client A'
		});
	});

	it('rejects an empty Area or Project name with a message that names the entity', () => {
		expect(validateName('   ', AREA_NAME_REQUIRED_MESSAGE)).toEqual({
			ok: false,
			message: 'Give the Area a name before saving.'
		});
		expect(validateName('', PROJECT_NAME_REQUIRED_MESSAGE)).toEqual({
			ok: false,
			message: 'Give the Project a name before saving.'
		});
	});
});
