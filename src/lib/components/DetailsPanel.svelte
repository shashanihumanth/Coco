<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import {
		Check,
		CircleAlert,
		Eye,
		PanelRight,
		Pencil,
		RotateCcw,
		Trash2,
		X
	} from '@lucide/svelte';
	import { formatDueDateLabel } from '#lib/domain/due-date';
	import { formatCompletedAt } from '#lib/domain/format-date';
	import { renderMarkdown } from '#lib/domain/markdown';
	import { PRIORITIES, PRIORITY_LABELS, type Priority } from '#lib/domain/priority';
	import { validateTaskTitle } from '#lib/domain/task-title';
	import type { SidebarAreaView } from '#lib/domain/view-types';
	import { isGChordPending } from '#lib/shortcuts-runtime';
	import type { TagRecord } from '#lib/server/repositories/tags';
	import type { ChecklistItemRecord } from '#lib/server/repositories/tasks';
	import ChecklistSection from './ChecklistSection.svelte';
	import TagsSection from './TagsSection.svelte';

	interface TaskDetail {
		id: number;
		projectId: number | null;
		title: string;
		notes: string;
		dueDate: string | null;
		dueTime: string | null;
		priority: Priority;
		completedAt: string | null;
		checklist: ChecklistItemRecord[];
		tags: TagRecord[];
	}

	interface Props {
		task?: TaskDetail | null;
		areas?: SidebarAreaView[];
		onClose?: (removed?: boolean) => void;
	}

	let { task = null, areas = [], onClose = () => {} }: Props = $props();

	let titleDraft = $state(untrack(() => task?.title ?? ''));
	let titleInput: HTMLInputElement | undefined = $state();
	let titleError = $state<string | null>(null);
	let titleSaving = $state(false);
	let titleSavePromise: Promise<boolean> | null = null;

	let notesDraft = $state(untrack(() => task?.notes ?? ''));
	let noteMode = $state<'edit' | 'preview'>('edit');
	let noteError = $state<string | null>(null);
	let noteSaving = $state(false);

	let dueDateDraft = $state(untrack(() => task?.dueDate ?? ''));
	let dueTimeDraft = $state(untrack(() => task?.dueTime ?? ''));
	let scheduleError = $state<string | null>(null);
	let scheduleSaving = $state(false);
	let priorityDraft = $state<Priority>(untrack(() => task?.priority ?? 'none'));
	let priorityError = $state<string | null>(null);
	let prioritySaving = $state(false);

	let busy = $state(false);
	let actionError = $state<string | null>(null);
	let projectError = $state<string | null>(null);
	let projectSaving = $state(false);
	let confirmingDelete = $state(false);
	let deleteButton: HTMLButtonElement | undefined = $state();
	let cancelDeleteButton: HTMLButtonElement | undefined = $state();

	const isCompleted = $derived(task !== null && task.completedAt !== null);
	const noteDirty = $derived(task !== null && notesDraft !== task.notes);
	const previewHtml = $derived(renderMarkdown(notesDraft));
	const dueDateSet = $derived(dueDateDraft.length > 0);
	const completedDueLabel = $derived(
		task?.dueDate ? formatDueDateLabel(task.dueDate, task.dueTime, new Date()) : ''
	);

	async function readJson(response: Response): Promise<unknown> {
		try {
			return await response.json();
		} catch {
			return null;
		}
	}

	function failureMessage(payload: unknown, fallback: string, field?: string): string {
		if (payload && typeof payload === 'object') {
			const error = (
				payload as {
					error?: { message?: unknown; fields?: Record<string, unknown> };
				}
			).error;
			if (field && error?.fields && typeof error.fields[field] === 'string') {
				return error.fields[field];
			}
			if (typeof error?.message === 'string') return error.message;
		}
		return fallback;
	}

	async function persistTitle(): Promise<boolean> {
		if (!task || isCompleted) return false;
		const validation = validateTaskTitle(titleDraft);
		if (!validation.ok) {
			titleError = validation.message;
			return false;
		}
		if (validation.title === task.title) {
			titleDraft = validation.title;
			titleError = null;
			return true;
		}

		titleSaving = true;
		titleError = null;
		try {
			const response = await fetch(`/api/tasks/${task.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ title: validation.title })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				titleError = failureMessage(payload, 'Coco could not save the title.', 'title');
				return false;
			}
			const saved = (payload as { task?: { title?: string } }).task;
			titleDraft = saved?.title ?? validation.title;
			await invalidateAll();
			return true;
		} catch {
			titleError = 'Coco could not reach the server. Try again.';
			return false;
		} finally {
			titleSaving = false;
		}
	}

	function saveTitle(): Promise<boolean> {
		if (titleSavePromise) return titleSavePromise;
		titleSavePromise = persistTitle().finally(() => {
			titleSavePromise = null;
		});
		return titleSavePromise;
	}

	async function settlePendingTitle(): Promise<void> {
		if (titleSavePromise) {
			await titleSavePromise;
			return;
		}
		if (task && !isCompleted && titleDraft !== task.title) {
			await saveTitle();
		}
	}

	function handleTitleKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			void saveTitle();
		}
	}

	function isTypingTarget(target: EventTarget | null): boolean {
		const element = target as HTMLElement | null;
		if (!element || typeof element.tagName !== 'string') return false;
		return (
			element.tagName === 'INPUT' ||
			element.tagName === 'TEXTAREA' ||
			element.tagName === 'SELECT' ||
			element.isContentEditable
		);
	}

	function handleShortcutKeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat) {
			return;
		}
		if (isTypingTarget(event.target)) return;
		if (isGChordPending()) return;
		if (document.querySelector('[data-overlay-open="true"]')) return;
		if (!task || isCompleted) return;
		const key = event.key.toLowerCase();
		if (key === 'c' && !busy && !confirmingDelete) {
			event.preventDefault();
			void completeExisting();
		} else if (key === 'e' && !busy) {
			event.preventDefault();
			void tick().then(() => titleInput?.focus());
		}
	}

	async function saveNote() {
		if (!task || noteSaving) return;
		noteSaving = true;
		noteError = null;
		try {
			const response = await fetch(`/api/tasks/${task.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ notes: notesDraft })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				noteError = failureMessage(payload, 'Coco could not save the note.');
				return;
			}
			const saved = (payload as { task?: { notes?: string } }).task;
			if (typeof saved?.notes === 'string') notesDraft = saved.notes;
			await invalidateAll();
		} catch {
			noteError = 'Coco could not reach the server. Try again.';
		} finally {
			noteSaving = false;
		}
	}

	async function changeProject(event: Event) {
		if (!task || isCompleted || projectSaving) return;
		const select = event.currentTarget as HTMLSelectElement;
		const projectId = select.value === '' ? null : Number(select.value);
		if (projectId === task.projectId) return;

		await settlePendingTitle();
		if (projectSaving) return;

		projectSaving = true;
		projectError = null;
		try {
			const response = await fetch(`/api/tasks/${task.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ projectId })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				projectError = failureMessage(payload, 'Coco could not move that Task.', 'projectId');
				select.value = task.projectId === null ? '' : String(task.projectId);
				return;
			}
			await invalidateAll();
			onClose(true);
		} catch {
			projectError = 'Coco could not reach the server. Try again.';
			select.value = task.projectId === null ? '' : String(task.projectId);
		} finally {
			projectSaving = false;
		}
	}

	async function persistSchedule(nextDate: string, nextTime: string) {
		if (!task || isCompleted || scheduleSaving) return;
		const dueDate = nextDate || null;
		const dueTime = dueDate && nextTime ? nextTime : null;

		if (dueDate === (task.dueDate ?? null) && dueTime === (task.dueTime ?? null)) {
			scheduleError = null;
			return;
		}

		scheduleSaving = true;
		scheduleError = null;
		try {
			const response = await fetch(`/api/tasks/${task.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ dueDate, dueTime })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				scheduleError = failureMessage(payload, 'Coco could not save the due date.');
				dueDateDraft = task.dueDate ?? '';
				dueTimeDraft = task.dueTime ?? '';
				return;
			}
			const saved = (payload as { task?: { dueDate?: string | null; dueTime?: string | null } })
				.task;
			dueDateDraft = saved?.dueDate ?? '';
			dueTimeDraft = saved?.dueTime ?? '';
			await invalidateAll();
		} catch {
			scheduleError = 'Coco could not reach the server. Try again.';
			dueDateDraft = task.dueDate ?? '';
			dueTimeDraft = task.dueTime ?? '';
		} finally {
			scheduleSaving = false;
		}
	}

	function handleDueDateChange(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		dueDateDraft = value;
		if (!value) dueTimeDraft = '';
		void persistSchedule(dueDateDraft, dueTimeDraft);
	}

	function handleDueTimeChange(event: Event) {
		dueTimeDraft = (event.currentTarget as HTMLInputElement).value;
		void persistSchedule(dueDateDraft, dueTimeDraft);
	}

	function clearDueDate() {
		dueDateDraft = '';
		dueTimeDraft = '';
		void persistSchedule('', '');
	}

	async function changePriority(next: Priority) {
		if (!task || isCompleted || prioritySaving) return;
		priorityDraft = next;
		if (next === task.priority) {
			priorityError = null;
			return;
		}

		prioritySaving = true;
		priorityError = null;
		try {
			const response = await fetch(`/api/tasks/${task.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ priority: next })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				priorityError = failureMessage(payload, 'Coco could not save the Priority.');
				priorityDraft = task.priority;
				return;
			}
			const saved = (payload as { task?: { priority?: Priority } }).task;
			priorityDraft = saved?.priority ?? next;
			await invalidateAll();
		} catch {
			priorityError = 'Coco could not reach the server. Try again.';
			priorityDraft = task.priority;
		} finally {
			prioritySaving = false;
		}
	}

	async function completeExisting() {
		if (!task || busy) return;
		await settlePendingTitle();
		if (busy) return;
		busy = true;
		actionError = null;
		try {
			const response = await fetch(`/api/tasks/${task.id}/complete`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{}'
			});
			const payload = await readJson(response);
			if (!response.ok) {
				actionError = failureMessage(payload, 'Coco could not complete that Task.');
				return;
			}
			await invalidateAll();
			onClose(true);
		} catch {
			actionError = 'Coco could not reach the server. Try again.';
		} finally {
			busy = false;
		}
	}

	async function reopenExisting() {
		if (!task || busy) return;
		busy = true;
		actionError = null;
		try {
			const response = await fetch(`/api/tasks/${task.id}/reopen`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{}'
			});
			const payload = await readJson(response);
			if (!response.ok) {
				actionError = failureMessage(payload, 'Coco could not reopen that Task.');
				return;
			}
			await invalidateAll();
			onClose(true);
		} catch {
			actionError = 'Coco could not reach the server. Try again.';
		} finally {
			busy = false;
		}
	}

	function askDelete() {
		confirmingDelete = true;
		actionError = null;
		void tick().then(() => cancelDeleteButton?.focus());
	}

	function cancelDelete() {
		confirmingDelete = false;
		void tick().then(() => deleteButton?.focus());
	}

	async function confirmDelete() {
		if (!task || busy) return;
		busy = true;
		actionError = null;
		try {
			const response = await fetch(`/api/tasks/${task.id}`, {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' }
			});
			const payload = await readJson(response);
			if (!response.ok) {
				actionError = failureMessage(payload, 'Coco could not delete that Task.');
				return;
			}
			await invalidateAll();
			onClose(true);
		} catch {
			actionError = 'Coco could not reach the server. Try again.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:window onkeydown={handleShortcutKeydown} />

<aside
	id="task-details"
	class="detail-panel"
	class:is-open={task !== null}
	aria-label="Task details"
>
	<div class="detail-header">
		<span class="detail-label">Details</span>
		{#if task}
			<button
				type="button"
				class="close-button detail-close"
				aria-label="Close details"
				onclick={() => onClose(false)}
			>
				<X aria-hidden="true" size={20} strokeWidth={1.5} />
			</button>
		{/if}
	</div>

	{#if task}
		<div class="detail-body">
			{#if isCompleted}
				<section class="detail-section" aria-labelledby="completed-task-title">
					<p class="completed-banner">
						<Check aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>Completed {formatCompletedAt(task.completedAt)}</span>
					</p>
					<h2 id="completed-task-title" class="detail-task-title">{task.title}</h2>
					{#if task.dueDate || task.priority !== 'none'}
						<dl class="completed-meta">
							{#if task.dueDate}
								<div class="completed-meta-row">
									<dt>Due</dt>
									<dd>{completedDueLabel}</dd>
								</div>
							{/if}
							{#if task.priority !== 'none'}
								<div class="completed-meta-row">
									<dt>Priority</dt>
									<dd>{PRIORITY_LABELS[task.priority]}</dd>
								</div>
							{/if}
						</dl>
					{/if}
				</section>

				<section class="detail-section" aria-labelledby="completed-note-heading">
					<h3 id="completed-note-heading" class="field-label">Note</h3>
					{#if task.notes.trim().length > 0}
						<!-- eslint-disable-next-line svelte/no-at-html-tags -->
						<div class="note-preview">{@html renderMarkdown(task.notes)}</div>
					{:else}
						<p class="note-empty">No note on this Task.</p>
					{/if}
				</section>

				{#if task.checklist.length > 0}
					<ChecklistSection taskId={task.id} items={task.checklist} readOnly />
				{/if}

				<TagsSection taskId={task.id} tags={task.tags} readOnly />

				<p class="read-only-copy">Completed Tasks are read-only until reopened.</p>

				<div class="detail-actions">
					<button
						type="button"
						class="primary-button"
						disabled={busy}
						onclick={() => void reopenExisting()}
					>
						<RotateCcw aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>Reopen Task</span>
					</button>
				</div>
			{:else}
				<form
					class="detail-section"
					novalidate
					onsubmit={(event) => {
						event.preventDefault();
						void saveTitle();
					}}
				>
					<label class="field-label" for="detail-title-input">Title</label>
					<input
						bind:this={titleInput}
						id="detail-title-input"
						class="title-input"
						bind:value={titleDraft}
						type="text"
						autocomplete="off"
						disabled={titleSaving}
						aria-invalid={titleError ? 'true' : undefined}
						aria-describedby={titleError ? 'detail-title-error' : undefined}
						onkeydown={handleTitleKeydown}
						onblur={() => void saveTitle()}
					/>
					{#if titleError}
						<p id="detail-title-error" class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{titleError}</span>
						</p>
					{/if}
				</form>

				<section class="detail-section" aria-labelledby="detail-project-heading">
					<label class="field-label" id="detail-project-heading" for="detail-project-select">
						Project
					</label>
					<select
						id="detail-project-select"
						class="project-select"
						value={task.projectId === null ? '' : String(task.projectId)}
						disabled={projectSaving || busy}
						aria-invalid={projectError ? 'true' : undefined}
						aria-describedby={projectError ? 'detail-project-error' : 'detail-project-hint'}
						onchange={(event) => void changeProject(event)}
					>
						<option value="">Inbox</option>
						{#each areas as area (area.id)}
							<optgroup label={area.name}>
								{#each area.projects as project (project.id)}
									<option value={String(project.id)}>{project.name}</option>
								{/each}
							</optgroup>
						{/each}
					</select>
					{#if projectError}
						<p id="detail-project-error" class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{projectError}</span>
						</p>
					{:else}
						<p id="detail-project-hint" class="field-hint">
							Moving a Task appends it to the end of the destination.
						</p>
					{/if}
				</section>

				<div class="detail-section">
					<h3 id="due-date-heading" class="field-label">Due date</h3>
					<div class="schedule-grid">
						<input
							id="detail-due-date"
							class="schedule-input"
							type="date"
							aria-label="Due date"
							bind:value={dueDateDraft}
							disabled={scheduleSaving}
							onchange={handleDueDateChange}
						/>
						<input
							id="detail-due-time"
							class="schedule-input"
							type="time"
							aria-label="Due time"
							bind:value={dueTimeDraft}
							disabled={scheduleSaving || !dueDateSet}
							onchange={handleDueTimeChange}
						/>
					</div>
					<div class="schedule-footer">
						{#if dueDateSet}
							<button
								type="button"
								class="clear-due-button"
								disabled={scheduleSaving}
								onclick={clearDueDate}
							>
								Clear due date
							</button>
						{:else}
							<p class="field-hint">Optional calendar day and time.</p>
						{/if}
					</div>
					{#if scheduleError}
						<p class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{scheduleError}</span>
						</p>
					{/if}
				</div>

				<div class="detail-section" role="radiogroup" aria-labelledby="priority-heading">
					<h3 id="priority-heading" class="field-label">Priority</h3>
					<div class="priority-options">
						{#each PRIORITIES as option (option)}
							<label class="priority-option" class:is-selected={priorityDraft === option}>
								<input
									type="radio"
									name="detail-priority"
									value={option}
									checked={priorityDraft === option}
									disabled={prioritySaving}
									onchange={() => void changePriority(option)}
								/>
								<span>{PRIORITY_LABELS[option]}</span>
							</label>
						{/each}
					</div>
					{#if priorityError}
						<p class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{priorityError}</span>
						</p>
					{/if}
				</div>

				<TagsSection taskId={task.id} tags={task.tags} />

				<section class="detail-section" aria-labelledby="note-heading">
					<div class="note-heading-row">
						<h3 id="note-heading" class="field-label">Note</h3>
						<div class="mode-toggle" role="group" aria-label="Note view">
							<button
								type="button"
								class="toggle-button"
								aria-pressed={noteMode === 'edit'}
								onclick={() => (noteMode = 'edit')}
							>
								<Pencil aria-hidden="true" size={20} strokeWidth={1.5} />
								<span>Edit</span>
							</button>
							<button
								type="button"
								class="toggle-button"
								aria-pressed={noteMode === 'preview'}
								onclick={() => (noteMode = 'preview')}
							>
								<Eye aria-hidden="true" size={20} strokeWidth={1.5} />
								<span>Preview</span>
							</button>
						</div>
					</div>

					{#if noteMode === 'edit'}
						<textarea
							id="detail-note-input"
							class="note-input"
							bind:value={notesDraft}
							rows="7"
							placeholder="Write a Markdown note…"
							aria-labelledby="note-heading"
							aria-describedby="note-hint"></textarea>
						<p id="note-hint" class="field-hint">
							Markdown supported. Raw HTML is stripped from the preview.
						</p>
					{:else if notesDraft.trim().length > 0}
						<!-- eslint-disable-next-line svelte/no-at-html-tags -->
						<div class="note-preview">{@html previewHtml}</div>
					{:else}
						<p class="note-empty">Nothing to preview yet.</p>
					{/if}

					{#if noteError}
						<p class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{noteError}</span>
						</p>
					{/if}

					<div class="note-actions">
						<button
							type="button"
							class="secondary-button"
							disabled={noteSaving || !noteDirty}
							onclick={() => void saveNote()}
						>
							{noteSaving ? 'Saving…' : 'Save note'}
						</button>
					</div>
				</section>

				<ChecklistSection taskId={task.id} items={task.checklist} />

				<div class="detail-actions">
					<button
						type="button"
						class="primary-button"
						disabled={busy}
						onclick={() => void completeExisting()}
					>
						<Check aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>Complete Task</span>
					</button>
				</div>
			{/if}

			{#if actionError}
				<p class="field-error" role="alert">
					<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>{actionError}</span>
				</p>
			{/if}

			{#if confirmingDelete}
				<div
					class="delete-confirm"
					role="alertdialog"
					aria-labelledby="delete-confirm-title"
					aria-describedby="delete-confirm-copy"
				>
					<h3 id="delete-confirm-title" class="confirm-title">Delete this Task?</h3>
					<p id="delete-confirm-copy" class="confirm-copy">
						This permanently removes “{task.title}” and cannot be undone.
					</p>
					<div class="confirm-actions">
						<button
							bind:this={cancelDeleteButton}
							type="button"
							class="secondary-button"
							onclick={cancelDelete}
						>
							Cancel
						</button>
						<button
							type="button"
							class="destructive-button"
							disabled={busy}
							onclick={() => void confirmDelete()}
						>
							Delete permanently
						</button>
					</div>
				</div>
			{:else}
				<button
					bind:this={deleteButton}
					type="button"
					class="delete-trigger"
					disabled={busy}
					onclick={askDelete}
				>
					<Trash2 aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Delete Task</span>
				</button>
			{/if}
		</div>
	{:else}
		<div class="detail-empty">
			<PanelRight aria-hidden="true" size={20} strokeWidth={1.5} />
			<h2 class="detail-title">Nothing selected</h2>
			<p class="detail-copy">Select a Task to edit its title, Note, and complete it here.</p>
		</div>
	{/if}
</aside>

<style>
	.detail-panel {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		width: var(--detail-width);
		height: 100dvh;
		background-color: var(--paper-detail);
		border-left: 1px solid var(--rule);
	}

	.detail-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-shrink: 0;
		min-height: 81px;
		padding: 0 24px;
		border-bottom: 1px solid var(--rule);
	}

	.detail-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.close-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		padding: 0;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.close-button:hover {
		background-color: var(--paper-inset);
		color: var(--ink);
	}

	.detail-body {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 22px;
		min-height: 0;
		padding: 22px 24px 28px;
		overflow-y: auto;
	}

	.detail-empty {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		padding: 32px;
		color: var(--ink-muted);
		text-align: center;
	}

	.detail-title {
		margin-top: 4px;
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink-soft);
	}

	.detail-copy {
		max-width: 27ch;
		font-size: 0.875rem;
		line-height: 1.5;
		color: var(--ink-muted);
	}

	.detail-section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.field-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.title-input {
		width: 100%;
		height: 44px;
		padding: 0 12px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink);
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		line-height: 1.15;
	}

	.title-input[aria-invalid='true'] {
		border-color: var(--red);
	}

	.title-input:disabled {
		opacity: 0.65;
	}

	.schedule-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 116px;
		gap: 8px;
	}

	.schedule-input {
		width: 100%;
		height: 40px;
		padding: 0 10px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink);
		font-size: 0.875rem;
	}

	.schedule-input:disabled {
		cursor: not-allowed;
		opacity: 0.6;
	}

	.schedule-footer {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		min-height: 24px;
	}

	.clear-due-button {
		height: 28px;
		padding: 0 8px;
		border: 0;
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink-soft);
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1;
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.clear-due-button:hover:not(:disabled) {
		background-color: var(--paper-inset);
		color: var(--ink);
	}

	.clear-due-button:disabled {
		cursor: not-allowed;
		opacity: 0.6;
	}

	.priority-options {
		display: flex;
		gap: 4px;
	}

	.priority-option {
		position: relative;
		display: inline-flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		min-width: 0;
		height: 36px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1;
		cursor: pointer;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.priority-option:hover {
		color: var(--ink);
	}

	.priority-option.is-selected {
		border-color: var(--terracotta);
		background-color: var(--terracotta-soft);
		color: var(--terracotta-deep);
	}

	.priority-option:has(input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}

	.priority-option input {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: 0;
		opacity: 0;
	}

	.priority-option:has(input:disabled) {
		cursor: not-allowed;
		opacity: 0.6;
	}

	.field-error {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		color: var(--red);
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	.field-error :global(svg) {
		flex-shrink: 0;
		margin-top: 2px;
	}

	.field-hint {
		color: var(--ink-muted);
		font-size: 0.75rem;
		line-height: 1.4;
	}

	.note-heading-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.mode-toggle {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: var(--paper-inset);
	}

	.toggle-button {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 28px;
		padding: 0 9px;
		border: 0;
		border-radius: var(--radius-xs, 5px);
		background-color: transparent;
		color: var(--ink-soft);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.toggle-button:hover {
		color: var(--ink);
	}

	.toggle-button[aria-pressed='true'] {
		background-color: var(--terracotta-soft);
		color: var(--terracotta-deep);
	}

	.project-select {
		width: 100%;
		height: 40px;
		padding: 0 12px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink);
		font-size: 0.875rem;
	}

	.project-select[aria-invalid='true'] {
		border-color: var(--red);
	}

	.project-select:disabled {
		cursor: not-allowed;
		opacity: 0.65;
	}

	.note-input {
		width: 100%;
		min-height: 148px;
		padding: 10px 12px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink);
		font-size: 0.875rem;
		line-height: 1.55;
		resize: vertical;
	}

	.note-input::placeholder {
		color: var(--ink-muted);
	}

	.note-preview {
		padding: 12px 14px;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink);
		font-size: 0.875rem;
		line-height: 1.6;
		overflow-wrap: anywhere;
	}

	.note-preview :global(> * + *) {
		margin-top: 10px;
	}

	.note-preview :global(h1) {
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink);
	}

	.note-preview :global(h2) {
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.35;
		color: var(--ink);
	}

	.note-preview :global(h3),
	.note-preview :global(h4),
	.note-preview :global(h5),
	.note-preview :global(h6) {
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.4;
		color: var(--ink);
	}

	.note-preview :global(ul),
	.note-preview :global(ol) {
		padding-left: 1.25rem;
	}

	.note-preview :global(ul) {
		list-style: disc;
	}

	.note-preview :global(ol) {
		list-style: decimal;
	}

	.note-preview :global(li + li) {
		margin-top: 3px;
	}

	.note-preview :global(a) {
		color: var(--terracotta-deep);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.note-preview :global(code) {
		padding: 1px 4px;
		border-radius: var(--radius-xs, 5px);
		background-color: var(--paper-inset);
		font-family: 'Instrument Sans', ui-sans-serif, system-ui, sans-serif;
		font-size: 0.8125rem;
	}

	.note-preview :global(pre) {
		padding: 10px 12px;
		border-radius: 8px;
		background-color: var(--paper-inset);
		overflow-x: auto;
	}

	.note-preview :global(pre code) {
		padding: 0;
		background-color: transparent;
	}

	.note-preview :global(blockquote) {
		padding: 8px 12px;
		border-radius: 8px;
		background-color: var(--paper-inset);
		color: var(--ink-soft);
	}

	.note-preview :global(hr) {
		border: 0;
		border-top: 1px solid var(--rule);
	}

	.note-preview :global(img) {
		max-width: 100%;
		height: auto;
		border-radius: 8px;
	}

	.note-empty {
		color: var(--ink-muted);
		font-size: 0.875rem;
		line-height: 1.5;
	}

	.note-actions {
		display: flex;
		justify-content: flex-end;
	}

	.completed-banner {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		gap: 6px;
		padding: 4px 10px;
		border-radius: 999px;
		background-color: var(--green-soft);
		color: var(--green);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
	}

	.detail-task-title {
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink);
		overflow-wrap: anywhere;
	}

	.completed-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		margin: 0;
	}

	.completed-meta-row {
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	.completed-meta-row dt {
		color: var(--ink-muted);
		font-weight: 600;
	}

	.completed-meta-row dd {
		margin: 0;
		color: var(--ink-soft);
	}

	.read-only-copy {
		color: var(--ink-muted);
		font-size: 0.8125rem;
		line-height: 1.45;
	}

	.primary-button,
	.secondary-button,
	.destructive-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		height: 40px;
		padding: 0 14px;
		border-radius: 8px;
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.primary-button {
		border: 1px solid var(--terracotta);
		background-color: var(--terracotta);
		color: var(--terracotta-ink);
	}

	.primary-button:hover:not(:disabled) {
		border-color: var(--terracotta-deep);
		background-color: var(--terracotta-deep);
	}

	.secondary-button {
		border: 1px solid var(--rule-strong);
		background-color: var(--paper-raised);
		color: var(--ink-soft);
	}

	.secondary-button:hover:not(:disabled) {
		background-color: var(--paper-inset);
		color: var(--ink);
	}

	.secondary-button:disabled,
	.primary-button:disabled,
	.destructive-button:disabled,
	.delete-trigger:disabled {
		cursor: not-allowed;
		opacity: 0.6;
	}

	.destructive-button {
		border: 1px solid var(--red);
		background-color: transparent;
		color: var(--red);
	}

	.destructive-button:hover:not(:disabled) {
		background-color: var(--red-soft);
	}

	.detail-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		padding-top: 4px;
	}

	.delete-trigger {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		gap: 7px;
		height: 36px;
		margin-top: auto;
		padding: 0 8px;
		border: 0;
		border-radius: 8px;
		background-color: transparent;
		color: var(--red);
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1;
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.delete-trigger:hover:not(:disabled) {
		background-color: var(--red-soft);
	}

	.delete-confirm {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: auto;
		padding: 14px;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: var(--paper-raised);
	}

	.confirm-title {
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.35;
		color: var(--ink);
	}

	.confirm-copy {
		color: var(--ink-soft);
		font-size: 0.8125rem;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}

	.confirm-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 4px;
	}

	@media (max-width: 1023px) {
		.detail-panel {
			position: fixed;
			inset-block: 0;
			right: 0;
			z-index: 50;
			display: none;
			width: min(var(--detail-width), 100vw);
			box-shadow: var(--shadow-drawer);
		}

		.detail-panel.is-open {
			display: flex;
			animation: detail-in var(--motion-base) var(--ease-out) both;
		}
	}

	@media (max-width: 767px) {
		.detail-panel {
			left: 0;
			width: 100%;
			border-left: 0;
		}

		.detail-header {
			min-height: 68px;
			padding: 0 16px;
		}

		.detail-body {
			padding: 18px 16px 24px;
		}

		.primary-button,
		.secondary-button,
		.destructive-button {
			min-height: 44px;
		}

		.toggle-button {
			min-height: 32px;
		}

		.schedule-input {
			min-height: 44px;
		}

		.clear-due-button {
			min-height: 36px;
		}

		.priority-option {
			min-height: 44px;
		}

		.close-button {
			width: 40px;
			height: 40px;
		}
	}

	@keyframes detail-in {
		from {
			opacity: 0;
			transform: translateX(24px);
		}
		to {
			opacity: 1;
			transform: translateX(0);
		}
	}
</style>
