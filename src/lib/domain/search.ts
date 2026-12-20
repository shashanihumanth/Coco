/**
 * Search query rules.
 *
 * Search is a case-insensitive substring match over Coco's text fields. It uses
 * SQL LIKE with an explicit escape character so `%`, `_` and `\` typed by the
 * owner are matched literally instead of acting as wildcards.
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
