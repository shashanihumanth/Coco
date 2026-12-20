import { describe, expect, it } from 'vitest';
import { SHORTCUT_SECTIONS, gotoPathForKey } from '#lib/domain/shortcuts';

describe('direct shortcut rules', () => {
	it('maps the g chord to each view path', () => {
		expect(gotoPathForKey('i')).toBe('/');
		expect(gotoPathForKey('t')).toBe('/today');
		expect(gotoPathForKey('u')).toBe('/upcoming');
		expect(gotoPathForKey('a')).toBe('/all-tasks');
		expect(gotoPathForKey('c')).toBe('/completed');
	});

	it('ignores unmapped chord keys and normalizes case', () => {
		expect(gotoPathForKey('I')).toBe('/');
		expect(gotoPathForKey('x')).toBeNull();
		expect(gotoPathForKey('')).toBeNull();
	});

	it('lists every direct shortcut and the palette in the cheatsheet data', () => {
		const entries = SHORTCUT_SECTIONS.flatMap((section) => section.entries);
		const labels = entries.map((entry) => entry.label);
		expect(entries.length).toBeGreaterThan(0);
		for (const expected of [
			'Open command palette',
			'New Task',
			'Complete selected Task',
			'Edit selected Task',
			'Search',
			'Keyboard shortcuts',
			'Inbox',
			'Today',
			'Upcoming',
			'All Tasks',
			'Completed'
		]) {
			expect(labels).toContain(expected);
		}
		expect(entries.find((entry) => entry.label === 'Open command palette')?.keys).toEqual([
			'Cmd/Ctrl',
			'K'
		]);
		expect(entries.find((entry) => entry.label === 'Completed')?.keys).toEqual(['g', 'c']);
	});
});
