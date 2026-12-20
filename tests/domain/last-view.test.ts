import { describe, expect, it } from 'vitest';
import {
	isSafeInternalPath,
	isViewId,
	lastViewLaunchPath,
	rememberablePath,
	viewIdForPath,
	viewPath
} from '#lib/domain/last-view';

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

	it('remembers and restores every app page through a safe internal path', () => {
		for (const pathname of [
			'/',
			'/today',
			'/upcoming',
			'/all-tasks',
			'/completed',
			'/search',
			'/settings',
			'/areas/4',
			'/projects/12',
			'/tags/7'
		]) {
			expect(rememberablePath(pathname)).toBe(pathname);
		}
		expect(rememberablePath('/today/')).toBe('/today');
		expect(rememberablePath('/tags/7/')).toBe('/tags/7');
		expect(rememberablePath('/unknown')).toBeNull();
		expect(rememberablePath('/tags/not-a-number')).toBeNull();
		expect(rememberablePath('/tags/0')).toBeNull();
		expect(rememberablePath('//evil.example')).toBeNull();
		expect(rememberablePath('https://evil.example/today')).toBeNull();

		expect(lastViewLaunchPath('/search')).toBe('/search');
		expect(lastViewLaunchPath('/settings')).toBe('/settings');
		expect(lastViewLaunchPath('/areas/4')).toBe('/areas/4');
		expect(lastViewLaunchPath('/projects/12')).toBe('/projects/12');
		expect(lastViewLaunchPath('/tags/7')).toBe('/tags/7');
		expect(lastViewLaunchPath('/')).toBeNull();
		expect(lastViewLaunchPath('/unknown')).toBeNull();
		expect(lastViewLaunchPath('/tags/not-a-number')).toBeNull();
		expect(lastViewLaunchPath('//evil.example')).toBeNull();
		expect(lastViewLaunchPath('https://evil.example/today')).toBeNull();
		expect(lastViewLaunchPath('/\\evil.example')).toBeNull();
	});

	it('falls back to the Inbox when a stored Area, Project, or Tag id no longer exists', () => {
		const known = { areas: [4], projects: [12], tags: [7] };
		expect(lastViewLaunchPath('/areas/4', known)).toBe('/areas/4');
		expect(lastViewLaunchPath('/projects/12', known)).toBe('/projects/12');
		expect(lastViewLaunchPath('/tags/7', known)).toBe('/tags/7');
		expect(lastViewLaunchPath('/search', known)).toBe('/search');
		expect(lastViewLaunchPath('today', known)).toBe('/today');
		expect(lastViewLaunchPath('/areas/999', known)).toBeNull();
		expect(lastViewLaunchPath('/projects/999', known)).toBeNull();
		expect(lastViewLaunchPath('/tags/999', known)).toBeNull();
		expect(lastViewLaunchPath('//evil.example', known)).toBeNull();
	});

	it('validates stored locations as safe same-site paths', () => {
		expect(isSafeInternalPath('/today')).toBe(true);
		expect(isSafeInternalPath('/tags/7')).toBe(true);
		expect(isSafeInternalPath('/')).toBe(true);
		expect(isSafeInternalPath('today')).toBe(false);
		expect(isSafeInternalPath('//evil.example')).toBe(false);
		expect(isSafeInternalPath('https://evil.example')).toBe(false);
		expect(isSafeInternalPath('/\\evil.example')).toBe(false);
		expect(isSafeInternalPath('/../secret')).toBe(false);
		expect(isSafeInternalPath('/search?q=secret')).toBe(false);
		expect(isSafeInternalPath(null)).toBe(false);
	});

	it('recognizes only known view ids', () => {
		expect(isViewId('today')).toBe(true);
		expect(isViewId('search')).toBe(false);
		expect(isViewId(3)).toBe(false);
	});
});
