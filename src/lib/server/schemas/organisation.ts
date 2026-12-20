import { z } from 'zod';
import {
	AREA_NAME_REQUIRED_MESSAGE,
	PROJECT_NAME_REQUIRED_MESSAGE,
	trimName
} from '#lib/domain/names';

const areaName = z
	.string({ error: AREA_NAME_REQUIRED_MESSAGE })
	.transform(trimName)
	.refine((name) => name.length > 0, { message: AREA_NAME_REQUIRED_MESSAGE });

const projectName = z
	.string({ error: PROJECT_NAME_REQUIRED_MESSAGE })
	.transform(trimName)
	.refine((name) => name.length > 0, { message: PROJECT_NAME_REQUIRED_MESSAGE });

const areaId = z.number({ error: 'Choose an Area for this Project.' }).int().positive();

export const areaNameSchema = z.object({ name: areaName });

export const createProjectSchema = z.object({
	areaId,
	name: projectName
});

export const updateProjectSchema = z
	.object({
		name: projectName.optional(),
		notes: z.string({ error: 'A Note must be text.' }).optional(),
		areaId: areaId.optional()
	})
	.refine(
		(value) => value.name !== undefined || value.notes !== undefined || value.areaId !== undefined,
		{
			message: 'Send a name, Area, or Note to update.'
		}
	);
