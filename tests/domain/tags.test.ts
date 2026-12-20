import { describe, expect, it } from 'vitest';
import {
	mergeTagNames,
	normalizeTagNames,
	extractInlineTags,
	resolveTaskTagNames,
	shouldDeleteUnusedTag,
	sortTagCompletedTasks,
	sortTagOpenTasks,
	tagNameKey,
	unusedTagIds,
	validateTagName
} from '#lib/domain/tags';

describe('quick-add inline #tag tokens', () => {
	it('extracts inline tags from the title, trims whitespace, and strips the tokens', () => {
		expect(extractInlineTags('  Draft the brief #work #ClientA  ')).toEqual({
			title: 'Draft the brief',
			tags: ['work', 'ClientA']
		});
		expect(extractInlineTags('#home Call the plumber')).toEqual({
			title: 'Call the plumber',
			tags: ['home']
		});
		expect(extractInlineTags('Ship the release#notatag today')).toEqual({
			title: 'Ship the release#notatag today',
			tags: []
		});
		expect(extractInlineTags('Keep ##double and # a lone hash')).toEqual({
			title: 'Keep ##double and # a lone hash',
			tags: []
		});
	});

	it('deduplicates tags case-insensitively and keeps the first-entered casing', () => {
		expect(extractInlineTags('Plan #Work session and #work review #WORK').tags).toEqual(['Work']);
		expect(extractInlineTags('Plan #work session and #Work review').tags).toEqual(['work']);
	});

	it('returns an empty title when a capture contains only tags', () => {
		expect(extractInlineTags('#work #home')).toEqual({ title: '', tags: ['work', 'home'] });
	});
});

describe('Tag name normalization', () => {
	it('trims surrounding whitespace and optional leading hash', () => {
		expect(validateTagName('  Work  ')).toEqual({ ok: true, name: 'Work' });
		expect(validateTagName('  #Work  ')).toEqual({ ok: true, name: 'Work' });
		expect(validateTagName('# work ')).toEqual({ ok: true, name: 'work' });
	});

	it('rejects blank tags', () => {
		for (const raw of ['', '   ', '#', '  #  ']) {
			expect(validateTagName(raw).ok).toBe(false);
		}
	});

	it('matches names case-insensitively after trimming', () => {
		expect(tagNameKey('  Work  ')).toBe('work');
		expect(tagNameKey('WORK')).toBe('work');
		expect(tagNameKey('#Work')).toBe('work');
	});

	it('normalizes explicit names and merges them with inline names without duplicates', () => {
		expect(normalizeTagNames([' Work ', '#Client'])).toEqual({
			ok: true,
			names: ['Work', 'Client']
		});
		expect(normalizeTagNames(['Work', '  '])).toEqual({
			ok: false,
			message: 'Give the Tag a name before adding it.'
		});
		expect(mergeTagNames(['Work', 'Client'], ['work', 'Urgent', 'CLIENT'])).toEqual([
			'Work',
			'Client',
			'Urgent'
		]);
		expect(resolveTaskTagNames([' Client '], ['#Client', 'Urgent'])).toEqual({
			ok: true,
			names: ['Client', 'Urgent']
		});
	});
});

describe('Tag cleanup rules', () => {
	it('decides a Tag can be deleted only when no Task still uses it', () => {
		expect(shouldDeleteUnusedTag(0)).toBe(true);
		expect(shouldDeleteUnusedTag(1)).toBe(false);
		expect(shouldDeleteUnusedTag(3)).toBe(false);
	});

	it('lists orphaned Tag ids not referenced by any Task', () => {
		expect(unusedTagIds([1, 2, 3, 4], [2, 4])).toEqual([1, 3]);
		expect(unusedTagIds([1, 2], [])).toEqual([1, 2]);
		expect(unusedTagIds([1, 2], [1, 2, 3])).toEqual([]);
		expect(unusedTagIds([], [1])).toEqual([]);
	});
});

interface SortableTask {
	id: number;
	title: string;
	dueDate: string | null;
	priority: 'none' | 'low' | 'medium' | 'high';
	completedAt?: string | null;
}

function compareTitles(tasks: Array<{ title: string }>): string[] {
	return tasks.map((task) => task.title);
}

describe('Tag page sorting', () => {
	it('sorts open Tasks by due date with undated last, then Priority, then title', () => {
		const tasks: SortableTask[] = [
			{ id: 1, title: 'Undated high', dueDate: null, priority: 'high' },
			{ id: 2, title: 'Zeta', dueDate: '2026-03-10', priority: 'high' },
			{ id: 3, title: 'Alpha', dueDate: '2026-03-10', priority: 'high' },
			{ id: 4, title: 'Medium task', dueDate: '2026-03-10', priority: 'medium' },
			{ id: 5, title: 'Earlier low', dueDate: '2026-03-09', priority: 'low' },
			{ id: 6, title: 'Undated low', dueDate: null, priority: 'low' }
		];

		expect(compareTitles(sortTagOpenTasks(tasks))).toEqual([
			'Earlier low',
			'Alpha',
			'Zeta',
			'Medium task',
			'Undated high',
			'Undated low'
		]);
	});

	it('sorts completed Tasks newest-completed first', () => {
		const tasks: SortableTask[] = [
			{
				id: 1,
				title: 'Oldest',
				dueDate: null,
				priority: 'none',
				completedAt: '2026-03-01T09:00:00.000Z'
			},
			{
				id: 2,
				title: 'Newest',
				dueDate: null,
				priority: 'none',
				completedAt: '2026-03-03T09:00:00.000Z'
			},
			{
				id: 3,
				title: 'Middle',
				dueDate: null,
				priority: 'none',
				completedAt: '2026-03-02T09:00:00.000Z'
			}
		];

		expect(compareTitles(sortTagCompletedTasks(tasks))).toEqual(['Newest', 'Middle', 'Oldest']);
	});
});
