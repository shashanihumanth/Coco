import {
	resolveTheme,
	toggleThemePreference,
	type EffectiveTheme,
	type ThemePreference
} from '#lib/domain/theme';
import { applyThemePreference, persistThemePreference, readThemePreference } from '#lib/theme';

let preference = $state<ThemePreference>('system');
let systemPrefersDark = $state(false);
let initialized = false;

/** The current client-local preference shared by the palette and Settings. */
export function getThemePreference(): ThemePreference {
	return preference;
}

/** The theme that is actually rendered for the current preference and OS scheme. */
export function getEffectiveTheme(): EffectiveTheme {
	return resolveTheme(preference, systemPrefersDark);
}

/** Choose Light, Dark, or System, apply it app-wide, and persist it. */
export function setThemePreference(next: ThemePreference): void {
	preference = next;
	applyThemePreference(next);
	persistThemePreference(next);
}

/** Switch to the opposite of the effective theme and persist the explicit choice. */
export function toggleTheme(): void {
	setThemePreference(toggleThemePreference(preference, systemPrefersDark));
}

/** Read the stored preference and start following operating-system changes once. */
export function initializeTheme(): void {
	if (initialized || typeof window === 'undefined') return;
	initialized = true;
	preference = readThemePreference();
	applyThemePreference(preference);
	const media = window.matchMedia('(prefers-color-scheme: dark)');
	systemPrefersDark = media.matches;
	media.addEventListener('change', (event) => {
		systemPrefersDark = event.matches;
	});
}
