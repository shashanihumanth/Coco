import { describe, expect, it } from 'vitest';
import {
	THEME_STORAGE_KEY,
	isThemePreference,
	parseThemePreference,
	resolveTheme,
	toggleThemePreference
} from '#lib/domain/theme';

describe('theme preference rules', () => {
	it('uses one client-local preference key shared by the palette and Settings', () => {
		expect(THEME_STORAGE_KEY).toBe('coco.theme');
	});

	it('recognizes only Light, Dark, and System and falls back to System', () => {
		expect(isThemePreference('light')).toBe(true);
		expect(isThemePreference('dark')).toBe(true);
		expect(isThemePreference('system')).toBe(true);
		expect(isThemePreference('blue')).toBe(false);
		expect(isThemePreference(null)).toBe(false);
		expect(parseThemePreference('light')).toBe('light');
		expect(parseThemePreference('dark')).toBe('dark');
		expect(parseThemePreference('system')).toBe('system');
		expect(parseThemePreference('nonsense')).toBe('system');
		expect(parseThemePreference(null)).toBe('system');
		expect(parseThemePreference(undefined)).toBe('system');
	});

	it('resolves System against the operating system and keeps explicit choices', () => {
		expect(resolveTheme('light', true)).toBe('light');
		expect(resolveTheme('dark', false)).toBe('dark');
		expect(resolveTheme('system', true)).toBe('dark');
		expect(resolveTheme('system', false)).toBe('light');
	});

	it('toggles to the opposite of the effective theme and persists an explicit choice', () => {
		expect(toggleThemePreference('light', false)).toBe('dark');
		expect(toggleThemePreference('dark', false)).toBe('light');
		expect(toggleThemePreference('system', false)).toBe('dark');
		expect(toggleThemePreference('system', true)).toBe('light');
	});
});
