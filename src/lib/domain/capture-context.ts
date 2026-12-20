/**
 * Quick-add context defaults.
 *
 * Capturing from a Project view assigns that Project; every other view lands
 * in the Inbox. Typed or parsed values added by later tickets override these.
 */

export type CaptureView =
	| { kind: 'inbox' | 'today' | 'upcoming' | 'all-tasks' | 'area' | 'completed' | 'tag' | 'search' }
	| { kind: 'project'; projectId: number };

export interface CaptureDefaults {
	projectId: number | null;
}

export function captureDefaults(view: CaptureView): CaptureDefaults {
	if (view.kind === 'project') {
		return { projectId: view.projectId };
	}
	return { projectId: null };
}
