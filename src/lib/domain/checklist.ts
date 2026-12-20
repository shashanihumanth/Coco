/**
 * Checklist rules shared by the detail panel and the server.
 *
 * A checklist item is a short piece of text on a single Task. Text is stored
 * trimmed, may not be blank, and items are ordered one level deep.
 */

export const EMPTY_CHECKLIST_TEXT_MESSAGE = 'Give the checklist item some text before saving.';
export const CHECKLIST_ORDER_MESSAGE = 'Checklist order must include every item exactly once.';

export type ChecklistTextValidation = { ok: true; text: string } | { ok: false; message: string };

/** Trim surrounding whitespace from checklist item text. */
export function normalizeChecklistText(raw: string): string {
	return raw.trim();
}

/**
 * Check that draft text can become a checklist item.
 *
 * Returns the trimmed text when usable, or a message the owner can act on
 * when it is empty or whitespace only.
 */
export function validateChecklistText(raw: string): ChecklistTextValidation {
	const text = normalizeChecklistText(raw);
	if (text.length === 0) {
		return { ok: false, message: EMPTY_CHECKLIST_TEXT_MESSAGE };
	}
	return { ok: true, text };
}

/**
 * Move an item one place up or down in an ordered checklist.
 *
 * Moving past either end returns the same order without changing anything.
 */
export function moveChecklistItem<T extends { id: number }>(
	items: readonly T[],
	id: number,
	direction: 'up' | 'down'
): T[] {
	const index = items.findIndex((item) => item.id === id);
	if (index === -1) return [...items];
	const target = direction === 'up' ? index - 1 : index + 1;
	if (target < 0 || target >= items.length) return [...items];
	const next = [...items];
	[next[index], next[target]] = [next[target], next[index]];
	return next;
}

export type ChecklistOrderValidation = { ok: true } | { ok: false; message: string };

/**
 * Check that a reordered list names every existing checklist item exactly
 * once, with no duplicates or unknown ids.
 */
export function validateChecklistOrder(
	orderedIds: readonly number[],
	existingIds: readonly number[]
): ChecklistOrderValidation {
	const uniqueIds = new Set(orderedIds);
	const existing = new Set(existingIds);
	const matches =
		uniqueIds.size === orderedIds.length &&
		orderedIds.length === existingIds.length &&
		orderedIds.every((id) => existing.has(id));
	return matches ? { ok: true } : { ok: false, message: CHECKLIST_ORDER_MESSAGE };
}
