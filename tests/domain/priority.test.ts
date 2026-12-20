import { describe, expect, it } from 'vitest';
import {
	comparePriority,
	isPriority,
	PRIORITIES,
	PRIORITY_LABELS,
	priorityRank
} from '#lib/domain/priority';

describe('Priority rules', () => {
	it('offers None, Low, Medium, and High in ascending importance', () => {
		expect(PRIORITIES).toEqual(['none', 'low', 'medium', 'high']);
		expect(PRIORITY_LABELS).toEqual({
			none: 'None',
			low: 'Low',
			medium: 'Medium',
			high: 'High'
		});
	});

	it('sorts High before Medium, Medium before Low, and Low before None', () => {
		const ordered = (['none', 'low', 'high', 'medium'] as const).toSorted(comparePriority);
		expect(ordered).toEqual(['high', 'medium', 'low', 'none']);
		expect(priorityRank('high')).toBeLessThan(priorityRank('medium'));
		expect(priorityRank('medium')).toBeLessThan(priorityRank('low'));
		expect(priorityRank('low')).toBeLessThan(priorityRank('none'));
	});

	it('recognizes only the four Priority values', () => {
		expect(isPriority('high')).toBe(true);
		expect(isPriority('urgent')).toBe(false);
		expect(isPriority('')).toBe(false);
		expect(isPriority(null)).toBe(false);
	});
});
