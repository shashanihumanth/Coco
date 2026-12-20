import { z } from 'zod';
import { EMPTY_TAG_NAME_MESSAGE, validateTagName } from '#lib/domain/tags';

/**
 * A Tag name trimmed of surrounding whitespace and an optional leading `#`.
 * Blank names are rejected with the same message the detail panel shows.
 */
export const tagNameSchema = z
	.string({ error: EMPTY_TAG_NAME_MESSAGE })
	.transform((raw) => validateTagName(raw))
	.refine((result) => result.ok, { message: EMPTY_TAG_NAME_MESSAGE })
	.transform((result) => (result.ok ? result.name : ''));

/** Request shape for adding a Tag to a Task. */
export const addTaskTagSchema = z.object({
	name: tagNameSchema
});
