/**
 * Client-side coordination for direct shortcuts.
 *
 * Views that own quick-add register a new-Task handler; views that do not
 * fall back to the Inbox. The `g` chord state is shared so other shortcut
 * handlers can ignore a key that belongs to the chord.
 */

export const G_CHORD_TIMEOUT_MS = 1500;

type NewTaskHandler = () => void;
type ShortcutOverlayHandler = () => void;

let newTaskHandler: NewTaskHandler | null = null;
let pendingNewTask = false;
let gChordUntil = 0;
let shortcutOverlayHandler: ShortcutOverlayHandler | null = null;

export function registerNewTaskHandler(handler: NewTaskHandler): () => void {
	newTaskHandler = handler;
	return () => {
		if (newTaskHandler === handler) newTaskHandler = null;
	};
}

/**
 * Ask the current view to open quick-add. Returns false when the view has no
 * quick-add, leaving a pending request for the Inbox to pick up after navigation.
 */
export function requestNewTask(): boolean {
	if (newTaskHandler) {
		newTaskHandler();
		return true;
	}
	pendingNewTask = true;
	return false;
}

export function consumePendingNewTask(): boolean {
	const pending = pendingNewTask;
	pendingNewTask = false;
	return pending;
}

export function beginGChord(now = Date.now()): void {
	gChordUntil = now + G_CHORD_TIMEOUT_MS;
}

export function endGChord(): void {
	gChordUntil = 0;
}

export function isGChordPending(now = Date.now()): boolean {
	return gChordUntil !== 0 && now <= gChordUntil;
}

/** Register the shell's handler that opens the keyboard shortcut cheatsheet. */
export function registerShortcutOverlayHandler(handler: ShortcutOverlayHandler): () => void {
	shortcutOverlayHandler = handler;
	return () => {
		if (shortcutOverlayHandler === handler) shortcutOverlayHandler = null;
	};
}

/** Ask the shell to open the keyboard shortcut cheatsheet. */
export function requestShortcutOverlay(): boolean {
	if (!shortcutOverlayHandler) return false;
	shortcutOverlayHandler();
	return true;
}
