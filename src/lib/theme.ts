import { THEME_STORAGE_KEY, parseThemePreference, type ThemePreference } from '#lib/domain/theme';

/** Read the stored theme preference; unavailable storage falls back to System. */
export function readThemePreference(): ThemePreference {
	try {
		return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
	} catch {
		return 'system';
	}
}

/** Apply a preference to the document root; System hands control back to CSS. */
export function applyThemePreference(preference: ThemePreference): void {
	const root = document.documentElement;
	if (preference === 'system') {
		root.removeAttribute('data-theme');
	} else {
		root.dataset.theme = preference;
	}
}

/** Persist an explicit or System preference in the shared client-local key. */
export function persistThemePreference(preference: ThemePreference): void {
	try {
		window.localStorage.setItem(THEME_STORAGE_KEY, preference);
	} catch {
		// Storage may be unavailable; the applied theme still holds for this page.
	}
}

/** Whether the operating system currently asks for the dark colour scheme. */
export function systemPrefersDark(): boolean {
	return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}
