import { and, asc, isNull } from 'drizzle-orm';
import type { CocoDatabase } from '../db/connection';
import { tasks } from '../db/schema';

export type Priority = 'none' | 'low' | 'medium' | 'high';

export interface InboxTask {
	id: number;
	title: string;
	priority: Priority;
	dueDate: string | null;
	dueTime: string | null;
	position: number;
	createdAt: string;
}

export function listInboxTasks(db: CocoDatabase): InboxTask[] {
	return db
		.select({
			id: tasks.id,
			title: tasks.title,
			priority: tasks.priority,
			dueDate: tasks.dueDate,
			dueTime: tasks.dueTime,
			position: tasks.position,
			createdAt: tasks.createdAt
		})
		.from(tasks)
		.where(and(isNull(tasks.projectId), isNull(tasks.completedAt)))
		.orderBy(asc(tasks.position), asc(tasks.id))
		.all();
}
