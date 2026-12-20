/**
 * Keyboard shortcut rules.
 *
 * The same shortcut catalogue feeds both the global key handler and the `?`
 * cheatsheet so the two never drift apart.
 */

export interface ShortcutEntry {
	keys: string[];
	label: string;
}

export interface ShortcutSection {
	title: string;
	entries: ShortcutEntry[];
}

const GOTO_PATHS: Record<string, string> = {
	i: '/',
	t: '/today',
	u: '/upcoming',
	a: '/all-tasks',
	c: '/completed'
};

/** Resolve the second key of a `g` chord to its view path, or null if unmapped. */
export function gotoPathForKey(key: string): string | null {
	const normalized = key.toLowerCase();
	return GOTO_PATHS[normalized] ?? null;
}

/** The three primary shortcuts shown in empty states across the app. */
export const EMPTY_STATE_SHORTCUT_HINTS: ShortcutEntry[] = [
	{ keys: ['n'], label: 'New Task' },
	{ keys: ['/'], label: 'Search' },
	{ keys: ['?'], label: 'Shortcuts' }
];

export const SHORTCUT_SECTIONS: ShortcutSection[] = [
	{
		title: 'General',
		entries: [
			{ keys: ['Cmd/Ctrl', 'K'], label: 'Open command palette' },
			{ keys: ['n'], label: 'New Task' },
			{ keys: ['c'], label: 'Complete selected Task' },
			{ keys: ['e'], label: 'Edit selected Task' },
			{ keys: ['/'], label: 'Search' },
			{ keys: ['?'], label: 'Keyboard shortcuts' },
			{ keys: ['Esc'], label: 'Close palette or overlay' }
		]
	},
	{
		title: 'Jump to',
		entries: [
			{ keys: ['g', 'i'], label: 'Inbox' },
			{ keys: ['g', 't'], label: 'Today' },
			{ keys: ['g', 'u'], label: 'Upcoming' },
			{ keys: ['g', 'a'], label: 'All Tasks' },
			{ keys: ['g', 'c'], label: 'Completed' }
		]
	}
];
