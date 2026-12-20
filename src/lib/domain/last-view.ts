/**
 * Last-viewed view rules.
 *
 * The remembered view is client-local, never stored in SQLite. Coco opens to
 * the Inbox on first launch and otherwise reopens the last view the owner had
 * open.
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

export function isViewId(value: unknown): value is ViewId {
	return typeof value === 'string' && (VIEW_IDS as readonly string[]).includes(value);
}

export function viewPath(view: ViewId): ViewPath {
	return VIEW_PATHS[view];
}

export function viewIdForPath(pathname: string): ViewId | null {
	const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
	for (const view of VIEW_IDS) {
		if (VIEW_PATHS[view] === normalized) return view;
	}
	return null;
}

/**
 * The path to open when Coco launches at `/`. Returns null when the owner
 * should stay on the Inbox (first launch, Inbox last, or an unknown value).
 */
export function lastViewLaunchPath(stored: unknown): Exclude<ViewPath, '/'> | null {
	if (!isViewId(stored) || stored === 'inbox') return null;
	return VIEW_PATHS[stored] as Exclude<ViewPath, '/'>;
}
