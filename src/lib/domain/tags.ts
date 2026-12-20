import { comparePriority, type Priority } from './priority';

/**
 * Tag rules shared by quick-add, the detail panel, Tag pages and the server.
 *
 * Tags are flat, name-only Tags on Tasks. Names are trimmed, stored with the
 * first-entered casing, and matched case-insensitively through a normalized
 * key. Inline `#tag` tokens in quick-add are stripped from the Task title.
 */

export const EMPTY_TAG_NAME_MESSAGE = 'Give the Tag a name before adding it.';

export type TagNameValidation = { ok: true; name: string } | { ok: false; message: string };

/** Trim a Tag name and remove one optional leading `#`. */
export function normalizeTagName(raw: string): string {
	const trimmed = raw.trim();
	return trimmed.startsWith('#') ? trimmed.slice(1).trim() : trimmed;
}

/**
 * Check that draft text can become a Tag name.
 *
 * Returns the trimmed name when usable, or a message the owner can act on
 * when it is blank.
 */
export function validateTagName(raw: string): TagNameValidation {
	const name = normalizeTagName(raw);
	if (name.length === 0) return { ok: false, message: EMPTY_TAG_NAME_MESSAGE };
	return { ok: true, name };
}

/** Case-insensitive identity key for a Tag name. */
export function tagNameKey(name: string): string {
	return normalizeTagName(name).normalize('NFC').toLowerCase();
}

export interface QuickAddParsed {
	/** The Task title with inline `#tag` tokens removed and whitespace trimmed. */
	title: string;
	/** Tag names in first-entered order, deduplicated case-insensitively. */
	tags: string[];
}

/**
 * Split quick-add input into a Task title and inline `#tag` tokens.
 *
 * A token is a whitespace-delimited word that starts with a single `#` and has
 * a non-empty body without `#`. Tokens are stripped from the title, and
 * duplicates within the same capture keep the first-entered casing.
 */
export function extractInlineTags(rawTitle: string): QuickAddParsed {
	const words = rawTitle.trim().split(/\s+/).filter(Boolean);
	const kept: string[] = [];
	const tags: string[] = [];
	const seen = new Set<string>();

	for (const word of words) {
		if (/^#[^#\s]+$/.test(word)) {
			const name = word.slice(1);
			const key = tagNameKey(name);
			if (!seen.has(key)) {
				seen.add(key);
				tags.push(name);
			}
		} else {
			kept.push(word);
		}
	}

	return { title: kept.join(' '), tags };
}

/** Remove duplicate Tag names case-insensitively, keeping the first casing. */
export function dedupeTagNames(names: readonly string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const raw of names) {
		const validation = validateTagName(raw);
		if (!validation.ok) continue;
		const key = tagNameKey(validation.name);
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(validation.name);
	}
	return result;
}

export type TagNamesValidation = { ok: true; names: string[] } | { ok: false; message: string };

/** Validate explicit Tag names in order, failing on the first blank name. */
export function normalizeTagNames(rawNames: readonly string[]): TagNamesValidation {
	const names: string[] = [];
	for (const raw of rawNames) {
		const validation = validateTagName(raw);
		if (!validation.ok) return { ok: false, message: validation.message };
		names.push(validation.name);
	}
	return { ok: true, names };
}

/**
 * Merge explicit context Tag names with inline quick-add Tag names, keeping
 * the explicit names first and winning their casing when duplicates collide.
 */
export function mergeTagNames(
	explicitNames: readonly string[],
	inlineNames: readonly string[]
): string[] {
	return dedupeTagNames([...explicitNames, ...inlineNames]);
}

/** Resolve explicit and inline Tag names for a new Task. */
export function resolveTaskTagNames(
	explicitRawNames: readonly string[],
	inlineNames: readonly string[]
): TagNamesValidation {
	const explicit = normalizeTagNames(explicitRawNames);
	if (!explicit.ok) return explicit;
	return { ok: true, names: mergeTagNames(explicit.names, inlineNames) };
}

export interface TagSortTask {
	dueDate: string | null;
	priority: Priority;
	title: string;
	id?: number;
}

/**
 * Tag page open Task order: due date ascending with undated last, then
 * Priority (High first), then title alphabetically.
 */
export function compareTagOpenTasks(a: TagSortTask, b: TagSortTask): number {
	if (a.dueDate !== b.dueDate) {
		if (a.dueDate === null) return 1;
		if (b.dueDate === null) return -1;
		return a.dueDate < b.dueDate ? -1 : 1;
	}
	const priority = comparePriority(a.priority, b.priority);
	if (priority !== 0) return priority;
	const title = a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
	if (title !== 0) return title;
	if (a.id !== undefined && b.id !== undefined && a.id !== b.id) return a.id - b.id;
	return 0;
}

export function sortTagOpenTasks<T extends TagSortTask>(tasks: readonly T[]): T[] {
	return [...tasks].sort(compareTagOpenTasks);
}

export interface TagCompletedSortTask {
	completedAt?: string | null;
	id?: number;
}

/** Tag page Completed order: newest completion first, ties by newest id. */
export function compareTagCompletedTasks(a: TagCompletedSortTask, b: TagCompletedSortTask): number {
	const aTime = a.completedAt ?? '';
	const bTime = b.completedAt ?? '';
	if (aTime !== bTime) return aTime < bTime ? 1 : -1;
	if (a.id !== undefined && b.id !== undefined && a.id !== b.id) return b.id - a.id;
	return 0;
}

export function sortTagCompletedTasks<T extends TagCompletedSortTask>(tasks: readonly T[]): T[] {
	return [...tasks].sort(compareTagCompletedTasks);
}

/** Decide whether a Tag can be deleted after detaching it from a Task. */
export function shouldDeleteUnusedTag(remainingUsageCount: number): boolean {
	return remainingUsageCount === 0;
}

/** Tag ids that no Task references, given every Tag id and the used Tag ids. */
export function unusedTagIds(tagIds: readonly number[], usedTagIds: Iterable<number>): number[] {
	const used = new Set(usedTagIds);
	return tagIds.filter((id) => !used.has(id));
}
