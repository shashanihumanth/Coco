import { describe, expect, it } from 'vitest';
import { captureDefaults } from '#lib/domain/capture-context';

describe('quick-add context defaults', () => {
	it('assigns the open Project when capturing from a Project view', () => {
		expect(captureDefaults({ kind: 'project', projectId: 12 })).toEqual({ projectId: 12 });
	});

	it('captures into the Inbox from every other view', () => {
		expect(captureDefaults({ kind: 'inbox' })).toEqual({ projectId: null });
		expect(captureDefaults({ kind: 'today' })).toEqual({ projectId: null });
		expect(captureDefaults({ kind: 'upcoming' })).toEqual({ projectId: null });
		expect(captureDefaults({ kind: 'all-tasks' })).toEqual({ projectId: null });
		expect(captureDefaults({ kind: 'area' })).toEqual({ projectId: null });
		expect(captureDefaults({ kind: 'completed' })).toEqual({ projectId: null });
		expect(captureDefaults({ kind: 'search' })).toEqual({ projectId: null });
	});
});
