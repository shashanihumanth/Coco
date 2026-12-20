import { asc } from 'drizzle-orm';
import { z } from 'zod';
import type { CocoDatabase } from './db/connection';
import { areas, checklistItems, projects, tags, taskTags, tasks } from './db/schema';
import { isValidDueDate, isValidDueTime } from '#lib/domain/due-date';
import { AREA_NAME_REQUIRED_MESSAGE, isValidName, nameKey } from '#lib/domain/names';
import { PRIORITIES, type Priority } from '#lib/domain/priority';
import { tagNameKey, validateTagName } from '#lib/domain/tags';

export const EXPORT_APP = 'coco';
export const EXPORT_VERSION = 1;

export interface ExportArea {
	id: number;
	name: string;
	createdAt: string;
}

export interface ExportProject {
	id: number;
	areaId: number;
	name: string;
	notes: string;
	completedAt: string | null;
	createdAt: string;
}

export interface ExportTask {
	id: number;
	projectId: number | null;
	title: string;
	notes: string;
	dueDate: string | null;
	dueTime: string | null;
	priority: Priority;
	completedAt: string | null;
	position: number;
	createdAt: string;
}

export interface ExportTag {
	id: number;
	name: string;
}

export interface ExportTaskTag {
	taskId: number;
	tagId: number;
}

export interface ExportChecklistItem {
	id: number;
	taskId: number;
	text: string;
	done: boolean;
	position: number;
	createdAt: string;
}

export interface ExportDocument {
	app: typeof EXPORT_APP;
	version: typeof EXPORT_VERSION;
	exportedAt: string;
	areas: ExportArea[];
	projects: ExportProject[];
	tasks: ExportTask[];
	tags: ExportTag[];
	taskTags: ExportTaskTag[];
	checklistItems: ExportChecklistItem[];
}

export interface ExportOptions {
	/** Clock injection point for deterministic tests. */
	now?: Date;
}

export interface ImportCounts {
	areas: number;
	projects: number;
	tasks: number;
	tags: number;
	taskTags: number;
	checklistItems: number;
}

export interface ImportSummary {
	version: typeof EXPORT_VERSION;
	counts: ImportCounts;
}

/**
 * A rejected or failed import. The message is written for the owner and shown
 * inline in Settings.
 */
export type DataImportErrorKind = 'invalid' | 'failed';

export class DataImportError extends Error {
	readonly kind: DataImportErrorKind;

	constructor(message: string, kind: DataImportErrorKind = 'invalid') {
		super(message);
		this.name = 'DataImportError';
		this.kind = kind;
	}
}

const idSchema = z.number({ error: 'Ids must be whole positive numbers.' }).int().positive();

const timestampSchema = z
	.string({ error: 'Timestamps must be ISO date-time text.' })
	.refine((value) => value.trim().length > 0 && !Number.isNaN(Date.parse(value)), {
		message: 'Timestamps must be ISO date-time text.'
	});

const nullableTimestampSchema = timestampSchema.nullable();

const dueDateSchema = z
	.string({ error: 'Due dates must be valid calendar days.' })
	.refine(isValidDueDate, { message: 'Due dates must be valid calendar days.' })
	.nullable();

const dueTimeSchema = z
	.string({ error: 'Due times must be valid HH:mm times.' })
	.refine(isValidDueTime, { message: 'Due times must be valid HH:mm times.' })
	.nullable();

const prioritySchema = z.enum(PRIORITIES, {
	error: 'Task priority must be None, Low, Medium, or High.'
});

const positionSchema = z.number({ error: 'Positions must be whole numbers.' }).int().nonnegative();

const areaSchema = z.object({
	id: idSchema,
	name: z
		.string({ error: AREA_NAME_REQUIRED_MESSAGE })
		.refine(isValidName, { message: AREA_NAME_REQUIRED_MESSAGE }),
	createdAt: timestampSchema
});

const projectSchema = z.object({
	id: idSchema,
	areaId: idSchema,
	name: z
		.string({ error: 'Project names must not be empty.' })
		.refine(isValidName, { message: 'Project names must not be empty.' }),
	notes: z.string({ error: 'Project notes must be text.' }),
	completedAt: nullableTimestampSchema,
	createdAt: timestampSchema
});

const taskSchema = z
	.object({
		id: idSchema,
		projectId: idSchema.nullable(),
		title: z
			.string({ error: 'Task titles must not be empty.' })
			.refine((value) => value.trim().length > 0, { message: 'Task titles must not be empty.' }),
		notes: z.string({ error: 'Task notes must be text.' }),
		dueDate: dueDateSchema,
		dueTime: dueTimeSchema,
		priority: prioritySchema,
		completedAt: nullableTimestampSchema,
		position: positionSchema,
		createdAt: timestampSchema
	})
	.refine((value) => value.dueTime === null || value.dueDate !== null, {
		message: 'A Task with a due time must also have a due date.',
		path: ['dueTime']
	});

const tagSchema = z.object({
	id: idSchema,
	name: z
		.string({ error: 'Tag names must not be empty.' })
		.refine((value) => validateTagName(value).ok, { message: 'Tag names must not be empty.' })
});

const taskTagSchema = z.object({
	taskId: idSchema,
	tagId: idSchema
});

const checklistItemSchema = z.object({
	id: idSchema,
	taskId: idSchema,
	text: z
		.string({ error: 'Checklist items need text.' })
		.refine((value) => value.trim().length > 0, { message: 'Checklist items need text.' }),
	done: z.boolean({ error: 'Checklist done states must be true or false.' }),
	position: positionSchema,
	createdAt: timestampSchema
});

const exportDocumentSchema = z.object({
	app: z.literal(EXPORT_APP, { error: 'That file is not a Coco export.' }),
	version: z.literal(EXPORT_VERSION, {
		error: `This version of Coco can import only version ${EXPORT_VERSION} exports.`
	}),
	exportedAt: timestampSchema,
	areas: z.array(areaSchema, { error: 'Areas must be a list.' }),
	projects: z.array(projectSchema, { error: 'Projects must be a list.' }),
	tasks: z.array(taskSchema, { error: 'Tasks must be a list.' }),
	tags: z.array(tagSchema, { error: 'Tags must be a list.' }),
	taskTags: z.array(taskTagSchema, { error: 'Task-Tag links must be a list.' }),
	checklistItems: z.array(checklistItemSchema, { error: 'Checklist items must be a list.' })
});

function invalidImport(message: string): never {
	throw new DataImportError(`That file is not a valid Coco export: ${message}`);
}

function assertUniqueIds<T extends { id: number }>(kind: string, items: readonly T[]): void {
	const seen = new Set<number>();
	for (const item of items) {
		if (seen.has(item.id)) invalidImport(`Duplicate ${kind} id ${item.id}.`);
		seen.add(item.id);
	}
}

function assertExportIntegrity(document: ExportDocument): void {
	assertUniqueIds('Area', document.areas);
	assertUniqueIds('Project', document.projects);
	assertUniqueIds('Task', document.tasks);
	assertUniqueIds('Tag', document.tags);
	assertUniqueIds('Checklist item', document.checklistItems);

	const areaNameKeys = new Set<string>();
	for (const area of document.areas) {
		const key = nameKey(area.name);
		if (areaNameKeys.has(key)) invalidImport(`Duplicate Area name "${area.name}".`);
		areaNameKeys.add(key);
	}

	const tagNameKeys = new Set<string>();
	for (const tag of document.tags) {
		const key = tagNameKey(tag.name);
		if (tagNameKeys.has(key)) invalidImport(`Duplicate Tag name "${tag.name}".`);
		tagNameKeys.add(key);
	}

	const projectNameKeys = new Set<string>();
	for (const project of document.projects) {
		const key = `${project.areaId}\u0000${nameKey(project.name)}`;
		if (projectNameKeys.has(key)) {
			invalidImport(`Duplicate Project name "${project.name}" in Area ${project.areaId}.`);
		}
		projectNameKeys.add(key);
	}

	const areaIds = new Set(document.areas.map((area) => area.id));
	const projectIds = new Set(document.projects.map((project) => project.id));
	const taskIds = new Set(document.tasks.map((task) => task.id));
	const tagIds = new Set(document.tags.map((tag) => tag.id));

	for (const project of document.projects) {
		if (!areaIds.has(project.areaId)) {
			invalidImport(`Project ${project.id} refers to missing Area ${project.areaId}.`);
		}
	}
	for (const task of document.tasks) {
		if (task.projectId !== null && !projectIds.has(task.projectId)) {
			invalidImport(`Task ${task.id} refers to missing Project ${task.projectId}.`);
		}
	}
	const taskTagKeys = new Set<string>();
	for (const link of document.taskTags) {
		const key = `${link.taskId}\u0000${link.tagId}`;
		if (taskTagKeys.has(key)) {
			invalidImport(`Duplicate Task-Tag link for Task ${link.taskId} and Tag ${link.tagId}.`);
		}
		taskTagKeys.add(key);
		if (!taskIds.has(link.taskId)) {
			invalidImport(`Task-Tag link refers to missing Task ${link.taskId}.`);
		}
		if (!tagIds.has(link.tagId)) {
			invalidImport(`Task-Tag link refers to missing Tag ${link.tagId}.`);
		}
	}
	for (const item of document.checklistItems) {
		if (!taskIds.has(item.taskId)) {
			invalidImport(`Checklist item ${item.id} refers to missing Task ${item.taskId}.`);
		}
	}
}

function parseExportDocument(text: string): ExportDocument {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		throw new DataImportError(
			'That file is not valid JSON. Choose a JSON file exported from Coco.'
		);
	}

	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		throw new DataImportError('That file is not a Coco export.');
	}
	const record = raw as Record<string, unknown>;
	const version = record.version;
	if (version === undefined || version === null || version === '') {
		throw new DataImportError('This file has no export version. Choose a file exported from Coco.');
	}
	if (typeof version !== 'number' || !Number.isInteger(version)) {
		throw new DataImportError(
			'This file has an invalid export version. Choose a file exported from Coco.'
		);
	}
	if (version !== EXPORT_VERSION) {
		throw new DataImportError(
			`This export uses version ${version}, but this version of Coco can import only version ${EXPORT_VERSION}.`
		);
	}

	const parsed = exportDocumentSchema.safeParse(raw);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		const where = issue && issue.path.length > 0 ? ` at ${issue.path.join('.')}` : '';
		throw new DataImportError(
			`That file is not a valid Coco export${where}: ${issue?.message ?? 'check its fields'}.`
		);
	}
	assertExportIntegrity(parsed.data);
	return parsed.data;
}

function summarize(document: ExportDocument): ImportSummary {
	return {
		version: EXPORT_VERSION,
		counts: {
			areas: document.areas.length,
			projects: document.projects.length,
			tasks: document.tasks.length,
			tags: document.tags.length,
			taskTags: document.taskTags.length,
			checklistItems: document.checklistItems.length
		}
	};
}

/**
 * Build a versioned snapshot of every stored Area, Project, Task, Tag,
 * task–tag link, and Checklist item, with internal normalized keys derived
 * again on import.
 */
export function exportData(db: CocoDatabase, options: ExportOptions = {}): ExportDocument {
	const now = options.now ?? new Date();
	return {
		app: EXPORT_APP,
		version: EXPORT_VERSION,
		exportedAt: now.toISOString(),
		areas: db
			.select({ id: areas.id, name: areas.name, createdAt: areas.createdAt })
			.from(areas)
			.orderBy(asc(areas.id))
			.all(),
		projects: db
			.select({
				id: projects.id,
				areaId: projects.areaId,
				name: projects.name,
				notes: projects.notes,
				completedAt: projects.completedAt,
				createdAt: projects.createdAt
			})
			.from(projects)
			.orderBy(asc(projects.id))
			.all(),
		tasks: db
			.select({
				id: tasks.id,
				projectId: tasks.projectId,
				title: tasks.title,
				notes: tasks.notes,
				dueDate: tasks.dueDate,
				dueTime: tasks.dueTime,
				priority: tasks.priority,
				completedAt: tasks.completedAt,
				position: tasks.position,
				createdAt: tasks.createdAt
			})
			.from(tasks)
			.orderBy(asc(tasks.id))
			.all(),
		tags: db.select({ id: tags.id, name: tags.name }).from(tags).orderBy(asc(tags.id)).all(),
		taskTags: db
			.select({ taskId: taskTags.taskId, tagId: taskTags.tagId })
			.from(taskTags)
			.orderBy(asc(taskTags.taskId), asc(taskTags.tagId))
			.all(),
		checklistItems: db
			.select({
				id: checklistItems.id,
				taskId: checklistItems.taskId,
				text: checklistItems.text,
				done: checklistItems.done,
				position: checklistItems.position,
				createdAt: checklistItems.createdAt
			})
			.from(checklistItems)
			.orderBy(asc(checklistItems.taskId), asc(checklistItems.position), asc(checklistItems.id))
			.all()
	};
}

/**
 * Validate import text without writing anything.
 */
export function validateImport(text: string): ImportSummary {
	return summarize(parseExportDocument(text));
}

/**
 * Validate a Coco JSON export and replace all stored data with it in one
 * SQLite transaction. A validation or database failure leaves existing data
 * untouched.
 */
export function importData(db: CocoDatabase, text: string): ImportSummary {
	const document = parseExportDocument(text);
	try {
		db.transaction((tx) => {
			tx.delete(taskTags).run();
			tx.delete(checklistItems).run();
			tx.delete(tasks).run();
			tx.delete(tags).run();
			tx.delete(projects).run();
			tx.delete(areas).run();

			if (document.areas.length > 0) {
				tx.insert(areas)
					.values(
						document.areas.map((area) => ({
							id: area.id,
							name: area.name,
							nameKey: nameKey(area.name),
							createdAt: area.createdAt
						}))
					)
					.run();
			}
			if (document.projects.length > 0) {
				tx.insert(projects)
					.values(
						document.projects.map((project) => ({
							id: project.id,
							areaId: project.areaId,
							name: project.name,
							nameKey: nameKey(project.name),
							notes: project.notes,
							completedAt: project.completedAt,
							createdAt: project.createdAt
						}))
					)
					.run();
			}
			if (document.tasks.length > 0) {
				tx.insert(tasks)
					.values(
						document.tasks.map((task) => ({
							id: task.id,
							projectId: task.projectId,
							title: task.title,
							notes: task.notes,
							dueDate: task.dueDate,
							dueTime: task.dueTime,
							priority: task.priority,
							completedAt: task.completedAt,
							position: task.position,
							createdAt: task.createdAt
						}))
					)
					.run();
			}
			if (document.tags.length > 0) {
				tx.insert(tags)
					.values(
						document.tags.map((tag) => ({
							id: tag.id,
							name: tag.name,
							nameKey: tagNameKey(tag.name)
						}))
					)
					.run();
			}
			if (document.taskTags.length > 0) {
				tx.insert(taskTags)
					.values(
						document.taskTags.map((link) => ({
							taskId: link.taskId,
							tagId: link.tagId
						}))
					)
					.run();
			}
			if (document.checklistItems.length > 0) {
				tx.insert(checklistItems)
					.values(
						document.checklistItems.map((item) => ({
							id: item.id,
							taskId: item.taskId,
							text: item.text,
							done: item.done,
							position: item.position,
							createdAt: item.createdAt
						}))
					)
					.run();
			}
		});
	} catch {
		throw new DataImportError(
			'Coco could not import that file. Your existing data is unchanged.',
			'failed'
		);
	}
	return summarize(document);
}
