/**
 * Last-viewed view rules.
 *
 * The remembered view is client-local, never stored in SQLite. Coco opens to
 * the Inbox on first launch or when the stored location is unknown or unsafe,
 * and otherwise reopens the last view or page the owner had open.
 */

export const LAST_VIEW_STORAGE_KEY = 'coco.lastView';

export const VIEW_IDS = ['inbox', 'today', 'upcoming', 'all-tasks', 'completed'] as const;

export type ViewId = (typeof VIEW_IDS)[number];

export type ViewPath = '/' | '/today' | '/upcoming' | '/all-tasks' | '/completed';

const VIEW_PATHS: Record<ViewId, ViewPath> = {
	inbox: '/',
	today: '/today',
	upcoming: '/upcoming',
	'all-tasks': '/all-tasks',
	completed: '/completed'
};

const STATIC_PATHS = new Set(['/search', '/settings']);
const DYNAMIC_PATH = /^\/(areas|projects|tags)\/([1-9]\d*)$/;

function normalizePathname(pathname: string): string {
	return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

/**
 * True for a same-site absolute path with no query, hash, backslash, control
 * characters, or parent-directory segment. Used before storing or navigating
 * to a remembered location.
 */
export function isSafeInternalPath(value: unknown): value is string {
	if (typeof value !== 'string' || !value.startsWith('/')) return false;
	if (value.startsWith('//')) return false;
	if (/[\\?#\s]/.test(value)) return false;
	for (const character of value) {
		const code = character.charCodeAt(0);
		if (code <= 0x1f || code === 0x7f) return false;
	}
	if (value.split('/').includes('..')) return false;
	return true;
}

/**
 * The canonical path to remember for an app location, or null for an unknown
 * route. Every view, Area, Project, Tag, Search, and Settings page qualifies.
 */
export function rememberablePath(pathname: string): string | null {
	if (!isSafeInternalPath(pathname)) return null;
	const normalized = normalizePathname(pathname);
	const view = viewIdForPath(normalized);
	if (view) return VIEW_PATHS[view];
	if (STATIC_PATHS.has(normalized)) return normalized;
	const dynamic = DYNAMIC_PATH.exec(normalized);
	if (dynamic) {
		const id = Number(dynamic[2]);
		if (Number.isSafeInteger(id) && id > 0) return `/${dynamic[1]}/${id}`;
	}
	return null;
}

export function isViewId(value: unknown): value is ViewId {
	return typeof value === 'string' && (VIEW_IDS as readonly string[]).includes(value);
}

export function viewPath(view: ViewId): ViewPath {
	return VIEW_PATHS[view];
}

export function viewIdForPath(pathname: string): ViewId | null {
	const normalized = normalizePathname(pathname);
	for (const view of VIEW_IDS) {
		if (VIEW_PATHS[view] === normalized) return view;
	}
	return null;
}

/**
 * The path to open when Coco launches at `/`. Returns null when the owner
 * should stay on the Inbox (first launch, Inbox last, or an unknown/unsafe
 * stored value). Legacy stored view ids remain supported.
 */
export function lastViewLaunchPath(stored: unknown): string | null {
	if (isViewId(stored)) {
		return stored === 'inbox' ? null : VIEW_PATHS[stored];
	}
	if (typeof stored !== 'string') return null;
	const path = rememberablePath(stored);
	if (path === null || path === '/') return null;
	return path;
}
