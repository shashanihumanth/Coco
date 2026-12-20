/**
 * Project lifecycle rules shared by the server and tests.
 *
 * Completing a Project timestamps it and cascades the same completion time to
 * its open Tasks, leaving earlier Completed Tasks untouched. Reopening a
 * Project clears only the Project's completion timestamp; its Tasks stay
 * Completed.
 */

export const PROJECT_ALREADY_COMPLETED_MESSAGE = 'This Project is already completed.';
export const PROJECT_ALREADY_OPEN_MESSAGE = 'This Project is already open.';

export interface ProjectLifecycleState {
	completedAt: string | null;
}

export interface ProjectTaskState {
	id: number;
	completedAt: string | null;
}

export type ProjectCompletionDecision =
	{ ok: true; completedAt: string; openTaskIds: number[] } | { ok: false; message: string };

/** Decide whether a Project can be completed and which open Tasks to cascade. */
export function decideProjectCompletion(
	project: ProjectLifecycleState,
	tasks: readonly ProjectTaskState[],
	now: Date
): ProjectCompletionDecision {
	if (project.completedAt !== null) {
		return { ok: false, message: PROJECT_ALREADY_COMPLETED_MESSAGE };
	}
	return {
		ok: true,
		completedAt: now.toISOString(),
		openTaskIds: tasks.filter((task) => task.completedAt === null).map((task) => task.id)
	};
}

export type ProjectReopenDecision =
	{ ok: true; completedAt: null } | { ok: false; message: string };

/** Decide whether a Project can be reopened; its Tasks always stay Completed. */
export function decideProjectReopen(project: ProjectLifecycleState): ProjectReopenDecision {
	if (project.completedAt === null) {
		return { ok: false, message: PROJECT_ALREADY_OPEN_MESSAGE };
	}
	return { ok: true, completedAt: null };
}
