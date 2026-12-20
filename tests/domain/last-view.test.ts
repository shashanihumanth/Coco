import { describe, expect, it } from 'vitest';
import { isViewId, lastViewLaunchPath, viewIdForPath, viewPath } from '#lib/domain/last-view';

describe('last-viewed view rules', () => {
	it('maps each view to its path and back', () => {
		expect(viewPath('inbox')).toBe('/');
		expect(viewPath('today')).toBe('/today');
		expect(viewPath('upcoming')).toBe('/upcoming');
		expect(viewPath('all-tasks')).toBe('/all-tasks');
		expect(viewPath('completed')).toBe('/completed');

		expect(viewIdForPath('/')).toBe('inbox');
		expect(viewIdForPath('/today')).toBe('today');
		expect(viewIdForPath('/upcoming')).toBe('upcoming');
		expect(viewIdForPath('/all-tasks')).toBe('all-tasks');
		expect(viewIdForPath('/completed')).toBe('completed');
		expect(viewIdForPath('/unknown')).toBeNull();
	});

	it('restores a stored view on launch and falls back to the Inbox for missing or unknown values', () => {
		expect(lastViewLaunchPath('today')).toBe('/today');
		expect(lastViewLaunchPath('upcoming')).toBe('/upcoming');
		expect(lastViewLaunchPath('all-tasks')).toBe('/all-tasks');
		expect(lastViewLaunchPath('completed')).toBe('/completed');
		expect(lastViewLaunchPath('inbox')).toBeNull();
		expect(lastViewLaunchPath(null)).toBeNull();
		expect(lastViewLaunchPath('removed-view')).toBeNull();
	});

	it('recognizes only known view ids', () => {
		expect(isViewId('today')).toBe(true);
		expect(isViewId('search')).toBe(false);
		expect(isViewId(3)).toBe(false);
	});
});
