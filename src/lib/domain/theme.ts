/**
 * Theme preference rules.
 *
 * The chosen theme is client-local and shared by every control that changes
 * it (the command palette now, Settings later). System follows the operating
 * system; an explicit Light or Dark choice is persisted.
 */

export const THEME_STORAGE_KEY = 'coco.theme';

export const THEMES = ['light', 'dark', 'system'] as const;

export type ThemePreference = (typeof THEMES)[number];

export type EffectiveTheme = 'light' | 'dark';

export function isThemePreference(value: unknown): value is ThemePreference {
	return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

/** Parse a stored preference, falling back to System for missing or unknown values. */
export function parseThemePreference(value: unknown): ThemePreference {
	return isThemePreference(value) ? value : 'system';
}

/** Resolve the theme that should render for a preference and OS colour scheme. */
export function resolveTheme(
	preference: ThemePreference,
	systemPrefersDark: boolean
): EffectiveTheme {
	if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
	return preference;
}

/** The explicit theme to persist when the owner toggles the theme. */
export function toggleThemePreference(
	preference: ThemePreference,
	systemPrefersDark: boolean
): EffectiveTheme {
	return resolveTheme(preference, systemPrefersDark) === 'dark' ? 'light' : 'dark';
}
