const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: 'medium',
	timeStyle: 'short'
});

/** Format a stored ISO timestamp in the owner's locale and local time zone. */
export function formatCompletedAt(value: string | null): string {
	if (!value) return '';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '';
	return dateTimeFormatter.format(date);
}
