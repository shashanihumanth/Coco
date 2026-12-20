import { describe, expect, it } from 'vitest';
import { parseQuickAddInput } from '#lib/domain/quick-add';

function at(year: number, month: number, day: number, hour = 10, minute = 0): Date {
	return new Date(year, month - 1, day, hour, minute, 0, 0);
}

describe('Quick-add natural-language due dates', () => {
	const sunday = at(2026, 12, 20, 10, 0);

	it('parses today and tomorrow and removes the date text from the title', () => {
		expect(parseQuickAddInput('Buy milk tomorrow', sunday)).toEqual({
			title: 'Buy milk',
			dueDate: '2026-12-21',
			dueTime: null
		});
		expect(parseQuickAddInput('Send brief today', sunday)).toEqual({
			title: 'Send brief',
			dueDate: '2026-12-20',
			dueTime: null
		});
	});

	it('parses weekdays and "next monday" as upcoming local days', () => {
		expect(parseQuickAddInput('Call the bank monday', sunday)).toEqual({
			title: 'Call the bank',
			dueDate: '2026-12-21',
			dueTime: null
		});
		expect(parseQuickAddInput('Plan sprint next monday', sunday)).toEqual({
			title: 'Plan sprint',
			dueDate: '2026-12-21',
			dueTime: null
		});
	});

	it('parses relative days like "in 3 days"', () => {
		expect(parseQuickAddInput('Follow up in 3 days', sunday)).toEqual({
			title: 'Follow up',
			dueDate: '2026-12-23',
			dueTime: null
		});
	});

	it('parses month and day like "dec 24" without a time', () => {
		expect(parseQuickAddInput('Wrap gifts dec 24', sunday)).toEqual({
			title: 'Wrap gifts',
			dueDate: '2026-12-24',
			dueTime: null
		});
	});

	it('parses times and combinations like "fri 3pm"', () => {
		expect(parseQuickAddInput('Team sync fri 3pm', sunday)).toEqual({
			title: 'Team sync',
			dueDate: '2026-12-25',
			dueTime: '15:00'
		});
		expect(parseQuickAddInput('Write notes tomorrow 3pm', sunday)).toEqual({
			title: 'Write notes',
			dueDate: '2026-12-21',
			dueTime: '15:00'
		});
		expect(parseQuickAddInput('Dentist 3:30pm', sunday)).toEqual({
			title: 'Dentist',
			dueDate: '2026-12-20',
			dueTime: '15:30'
		});
	});

	it('treats a bare time as today even after that time has passed', () => {
		const lateSunday = at(2026, 12, 20, 16, 0);
		expect(parseQuickAddInput('Call mom 3pm', lateSunday)).toEqual({
			title: 'Call mom',
			dueDate: '2026-12-20',
			dueTime: '15:00'
		});
		expect(parseQuickAddInput('3pm', lateSunday)).toEqual({
			title: '',
			dueDate: '2026-12-20',
			dueTime: '15:00'
		});
	});

	it('keeps unrecognized text in the title with no due date', () => {
		expect(parseQuickAddInput('Buy milk', sunday)).toEqual({
			title: 'Buy milk',
			dueDate: null,
			dueTime: null
		});
		expect(parseQuickAddInput('Review the onboarding flow', sunday)).toEqual({
			title: 'Review the onboarding flow',
			dueDate: null,
			dueTime: null
		});
	});

	it('never throws or forces a date for invalid or ambiguous date text', () => {
		expect(parseQuickAddInput('Feb 30 report', sunday)).toEqual({
			title: 'Feb 30 report',
			dueDate: null,
			dueTime: null
		});
		expect(parseQuickAddInput('Meet on the 32nd', sunday)).toEqual({
			title: 'Meet on the 32nd',
			dueDate: null,
			dueTime: null
		});
		expect(parseQuickAddInput('   ', sunday)).toEqual({
			title: '',
			dueDate: null,
			dueTime: null
		});
	});

	it('leaves ordinary titles with unsupported relative time words untouched', () => {
		expect(parseQuickAddInput('Plan the week', sunday)).toEqual({
			title: 'Plan the week',
			dueDate: null,
			dueTime: null
		});
		expect(parseQuickAddInput('Take 5 minutes to breathe', sunday)).toEqual({
			title: 'Take 5 minutes to breathe',
			dueDate: null,
			dueTime: null
		});
		expect(parseQuickAddInput('This week recap', sunday)).toEqual({
			title: 'This week recap',
			dueDate: null,
			dueTime: null
		});
	});

	it('removes date text from the middle and collapses leftover whitespace', () => {
		expect(parseQuickAddInput('Prepare deck tomorrow for review', sunday)).toEqual({
			title: 'Prepare deck for review',
			dueDate: '2026-12-21',
			dueTime: null
		});
	});
});
