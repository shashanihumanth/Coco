export class TaskNotFoundError extends Error {
	constructor(message = 'That Task could not be found.') {
		super(message);
		this.name = 'TaskNotFoundError';
	}
}

export class TaskReadOnlyError extends Error {
	constructor(message = 'Completed Tasks are read-only until reopened.') {
		super(message);
		this.name = 'TaskReadOnlyError';
	}
}

export class TaskStateError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'TaskStateError';
	}
}

export class TaskValidationError extends Error {
	readonly field: string;

	constructor(message: string, field = 'title') {
		super(message);
		this.name = 'TaskValidationError';
		this.field = field;
	}
}

export class ChecklistItemNotFoundError extends Error {
	constructor(message = 'That checklist item could not be found.') {
		super(message);
		this.name = 'ChecklistItemNotFoundError';
	}
}

export class ChecklistValidationError extends Error {
	field: string;

	constructor(message: string, field = 'text') {
		super(message);
		this.name = 'ChecklistValidationError';
		this.field = field;
	}
}

export class TagNotFoundError extends Error {
	constructor(message = 'That Tag is not on this Task.') {
		super(message);
		this.name = 'TagNotFoundError';
	}
}

export class TagValidationError extends Error {
	readonly field = 'name';

	constructor(message: string) {
		super(message);
		this.name = 'TagValidationError';
	}
}
