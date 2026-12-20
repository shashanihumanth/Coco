import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';

export const areas = sqliteTable('areas', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull(),
	nameKey: text('name_key').notNull().unique(),
	createdAt: text('created_at').notNull()
});

export const projects = sqliteTable(
	'projects',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		areaId: integer('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		nameKey: text('name_key').notNull(),
		notes: text('notes').notNull().default(''),
		completedAt: text('completed_at'),
		createdAt: text('created_at').notNull()
	},
	(table) => [
		uniqueIndex('projects_area_id_name_key_unique').on(table.areaId, table.nameKey),
		index('projects_area_id_idx').on(table.areaId)
	]
);

export const tasks = sqliteTable(
	'tasks',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		notes: text('notes').notNull().default(''),
		dueDate: text('due_date'),
		dueTime: text('due_time'),
		priority: text('priority', { enum: ['none', 'low', 'medium', 'high'] })
			.notNull()
			.default('none'),
		completedAt: text('completed_at'),
		position: integer('position').notNull(),
		createdAt: text('created_at').notNull()
	},
	(table) => [
		check('tasks_priority_check', sql`${table.priority} IN ('none', 'low', 'medium', 'high')`),
		index('tasks_project_id_idx').on(table.projectId),
		index('tasks_completed_at_idx').on(table.completedAt)
	]
);

export const tags = sqliteTable('tags', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull(),
	nameKey: text('name_key').notNull().unique()
});

export const taskTags = sqliteTable(
	'task_tags',
	{
		taskId: integer('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		tagId: integer('tag_id')
			.notNull()
			.references(() => tags.id, { onDelete: 'cascade' })
	},
	(table) => [
		primaryKey({ columns: [table.taskId, table.tagId] }),
		index('task_tags_tag_id_idx').on(table.tagId)
	]
);

export const checklistItems = sqliteTable(
	'checklist_items',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		taskId: integer('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		text: text('text').notNull(),
		done: integer('done', { mode: 'boolean' }).notNull().default(false),
		position: integer('position').notNull(),
		createdAt: text('created_at').notNull()
	},
	(table) => [index('checklist_items_task_id_idx').on(table.taskId)]
);
