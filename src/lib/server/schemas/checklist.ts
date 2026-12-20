import { z } from 'zod';
import { EMPTY_CHECKLIST_TEXT_MESSAGE, normalizeChecklistText } from '#lib/domain/checklist';

const checklistText = z
	.string({ error: 'A checklist item needs text.' })
	.transform((value) => normalizeChecklistText(value))
	.refine((text) => text.length > 0, { message: EMPTY_CHECKLIST_TEXT_MESSAGE });

/**
 * Request shape for adding a checklist item to a Task.
 *
 * The text is trimmed and must not be empty once trimmed, so the server and
 * the detail panel agree on which items are saveable.
 */
export const createChecklistItemSchema = z.object({
	text: checklistText
});

/**
 * Request shape for editing an open checklist item's text or tick state.
 *
 * At least one field must be present, so an empty request is rejected rather
 * than silently ignored.
 */
export const updateChecklistItemSchema = z
	.object({
		text: checklistText.optional(),
		done: z.boolean({ error: 'Send a true or false done state.' }).optional()
	})
	.refine((value) => value.text !== undefined || value.done !== undefined, {
		message: 'Send text or a done state to update.'
	});

/**
 * Request shape for reordering a Task's checklist.
 *
 * The repository checks that the ids are exactly the Task's items once each.
 */
export const reorderChecklistSchema = z.object({
	itemIds: z.array(z.number({ error: 'Checklist item ids must be numbers.' }).int().positive(), {
		error: 'Send an ordered list of checklist item ids.'
	})
});
