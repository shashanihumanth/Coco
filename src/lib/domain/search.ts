/**
 * Search query rules.
 *
 * Search is a Unicode case-insensitive substring match over Coco's text
 * fields. Text and queries are case-folded the same way on both sides of the
 * comparison, and SQL LIKE uses an explicit escape character so `%`, `_` and
 * `\` typed by the owner are matched literally instead of acting as wildcards.
 */

const LIKE_ESCAPE_CHAR = '\\';

/** Escape wildcard characters so they match literally inside a SQL LIKE pattern. */
export function escapeLikeWildcards(value: string): string {
	return value.replace(/[\\%_]/g, (character) => `${LIKE_ESCAPE_CHAR}${character}`);
}

/** Build the `%query%` pattern for a trimmed query, or null when there is nothing to search. */
export function searchLikePattern(rawQuery: string): string | null {
	const query = rawQuery.trim();
	if (query.length === 0) return null;
	return `%${escapeLikeWildcards(query)}%`;
}

/** Canonical case-folded form used for matching and SQLite's `coco_fold`. */
export function foldSearchText(value: string): string {
	return value.normalize('NFC').toLowerCase();
}

/** Fold a trimmed query before escaping LIKE wildcards for a folded column. */
export function foldedSearchLikePattern(rawQuery: string): string | null {
	const query = foldSearchText(rawQuery.trim());
	if (query.length === 0) return null;
	return `%${escapeLikeWildcards(query)}%`;
}
