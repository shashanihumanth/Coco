/**
 * Name rules shared by Areas, Projects and Tags.
 *
 * Names are stored trimmed of surrounding whitespace. Uniqueness is enforced on
 * a normalized key so `Work`, `work` and ` WORK ` are the same name.
 */

export const AREA_NAME_REQUIRED_MESSAGE = 'Give the Area a name before saving.';
export const PROJECT_NAME_REQUIRED_MESSAGE = 'Give the Project a name before saving.';

export type NameValidation = { ok: true; name: string } | { ok: false; message: string };

export function trimName(name: string): string {
	return name.trim();
}

export function isValidName(name: string): boolean {
	return trimName(name).length > 0;
}

export function nameKey(name: string): string {
	return trimName(name).normalize('NFC').toLowerCase();
}

/**
 * Check that a raw name can become an Area or Project name.
 *
 * Returns the trimmed name when it is usable, or the caller's message when it
 * is empty or whitespace only.
 */
export function validateName(raw: string, emptyMessage: string): NameValidation {
	const name = trimName(raw);
	if (name.length === 0) {
		return { ok: false, message: emptyMessage };
	}
	return { ok: true, name };
}
