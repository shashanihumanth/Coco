/**
 * Priority rules shared by Task detail editing, views and tests.
 *
 * Priority has four values from None to High. Sorting places High first.
 */

export const PRIORITIES = ['none', 'low', 'medium', 'high'] as const;

export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABELS: Record<Priority, string> = {
	high: 'High',
	medium: 'Medium',
	low: 'Low',
	none: 'None'
};

export function isPriority(value: unknown): value is Priority {
	return typeof value === 'string' && (PRIORITIES as readonly string[]).includes(value);
}

export function priorityRank(priority: Priority): number {
	switch (priority) {
		case 'high':
			return 0;
		case 'medium':
			return 1;
		case 'low':
			return 2;
		default:
			return 3;
	}
}

/** Sort comparator that places High before Medium, Low, and None. */
export function comparePriority(a: Priority, b: Priority): number {
	return priorityRank(a) - priorityRank(b);
}
