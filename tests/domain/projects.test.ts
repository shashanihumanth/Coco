import { describe, expect, it } from 'vitest';
import {
	decideProjectCompletion,
	decideProjectReopen,
	PROJECT_ALREADY_COMPLETED_MESSAGE,
	PROJECT_ALREADY_OPEN_MESSAGE
} from '#lib/domain/projects';

describe('Project lifecycle rules', () => {
	it('completes an open Project at the injected time and cascades only to open Tasks', () => {
		const now = new Date('2026-03-10T15:30:00.000Z');
		const decision = decideProjectCompletion(
			{ completedAt: null },
			[
				{ id: 1, completedAt: null },
				{ id: 2, completedAt: '2026-01-02T08:00:00.000Z' },
				{ id: 3, completedAt: null }
			],
			now
		);
		expect(decision).toEqual({
			ok: true,
			completedAt: now.toISOString(),
			openTaskIds: [1, 3]
		});
	});

	it('rejects completing an already-completed Project', () => {
		expect(
			decideProjectCompletion(
				{ completedAt: '2026-01-03T10:00:00.000Z' },
				[{ id: 1, completedAt: null }],
				new Date('2026-03-10T15:30:00.000Z')
			)
		).toEqual({ ok: false, message: PROJECT_ALREADY_COMPLETED_MESSAGE });
	});

	it('reopens only a completed Project and leaves its Tasks untouched', () => {
		expect(decideProjectReopen({ completedAt: '2026-01-03T10:00:00.000Z' })).toEqual({
			ok: true,
			completedAt: null
		});
		expect(decideProjectReopen({ completedAt: null })).toEqual({
			ok: false,
			message: PROJECT_ALREADY_OPEN_MESSAGE
		});
	});
});
