/**
 * Name rules shared by Areas, Projects and Tags.
 *
 * Names are stored trimmed of surrounding whitespace. Uniqueness is enforced on
 * a normalized key so `Work`, `work` and ` WORK ` are the same name.
 */

export function trimName(name: string): string {
	return name.trim();
}

export function isValidName(name: string): boolean {
	return trimName(name).length > 0;
}

export function nameKey(name: string): string {
	return trimName(name).normalize('NFC').toLowerCase();
}
