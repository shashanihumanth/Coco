<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Check,
		ChevronRight,
		CircleAlert,
		Eye,
		Layers,
		Pencil,
		Plus,
		RotateCcw,
		Trash2
	} from '@lucide/svelte';
	import AppShell from '#lib/components/AppShell.svelte';
	import DetailsPanel from '#lib/components/DetailsPanel.svelte';
	import EmptyProject from '#lib/components/EmptyProject.svelte';
	import QuickAdd from '#lib/components/QuickAdd.svelte';
	import TaskList from '#lib/components/TaskList.svelte';
	import { captureDefaults } from '#lib/domain/capture-context';
	import { formatCompletedAt } from '#lib/domain/format-date';
	import { renderMarkdown } from '#lib/domain/markdown';
	import { PROJECT_NAME_REQUIRED_MESSAGE, validateName } from '#lib/domain/names';
	import { parseQuickAddInput } from '#lib/domain/quick-add';
	import { extractInlineTags } from '#lib/domain/tags';
	import { validateTaskTitle } from '#lib/domain/task-title';
	import { consumePendingNewTask, registerNewTaskHandler } from '#lib/shortcuts-runtime';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let newTaskButton: HTMLButtonElement | undefined = $state();
	let quickAddInput: HTMLInputElement | undefined = $state();
	let quickAddOpen = $state(false);
	let draft = $state('');
	let dismissedDueText = $state<string | null>(null);
	let captureError = $state<string | null>(null);
	let saving = $state(false);
	let selectedTaskId = $state<number | null>(null);

	const extractedDraft = $derived(extractInlineTags(draft));
	const parsedDraft = $derived(parseQuickAddInput(extractedDraft.title, new Date()));
	const showParsedDue = $derived(parsedDraft.dueDate !== null && dismissedDueText !== draft);

	let editingProject = $state(false);
	let editName = $state('');
	let editAreaId = $state('');
	let editNotes = $state('');
	let editNoteMode = $state<'edit' | 'preview'>('edit');
	let fieldErrors = $state<Record<string, string>>({});
	let editError = $state<string | null>(null);
	let savingProject = $state(false);
	let editButton: HTMLButtonElement | undefined = $state();
	let nameInput: HTMLInputElement | undefined = $state();

	let confirmingComplete = $state(false);
	let completeButton: HTMLButtonElement | undefined = $state();
	let cancelCompleteButton: HTMLButtonElement | undefined = $state();

	let confirmingDelete = $state(false);
	let deleteButton: HTMLButtonElement | undefined = $state();
	let cancelDeleteButton: HTMLButtonElement | undefined = $state();

	let busy = $state(false);
	let actionError = $state<string | null>(null);

	const selectedTask = $derived(
		data.openTasks.find((task) => task.id === selectedTaskId) ??
			data.completedTasks.find((task) => task.id === selectedTaskId) ??
			null
	);
	const editPreview = $derived(renderMarkdown(editNotes));
	const completeCopy = $derived(
		`Completing “${data.project.name}” will also complete its ${data.openTasks.length} open ${
			data.openTasks.length === 1 ? 'Task' : 'Tasks'
		}. Reopening the Project will leave those Tasks Completed.`
	);
	const deleteCopy = $derived(
		`This permanently deletes “${data.project.name}” and its ${data.deleteCounts.tasks} ${
			data.deleteCounts.tasks === 1 ? 'Task' : 'Tasks'
		}${
			data.deleteCounts.tasks > 0
				? ` (${data.deleteCounts.openTasks} open, ${data.deleteCounts.completedTasks} completed)`
				: ''
		}. This cannot be undone.`
	);

	interface ErrorPayload {
		error?: { message?: string; fields?: Record<string, string> };
	}

	async function readJson(response: Response): Promise<ErrorPayload | null> {
		try {
			return (await response.json()) as ErrorPayload;
		} catch {
			return null;
		}
	}

	function failureMessage(payload: ErrorPayload | null, fallback: string, field?: string): string {
		if (field && payload?.error?.fields && typeof payload.error.fields[field] === 'string') {
			return payload.error.fields[field];
		}
		if (typeof payload?.error?.message === 'string') return payload.error.message;
		return fallback;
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

	function openQuickAdd() {
		quickAddOpen = true;
		captureError = null;
		void tick().then(() => quickAddInput?.focus());
	}

	function closeQuickAdd() {
		quickAddOpen = false;
		draft = '';
		dismissedDueText = null;
		captureError = null;
		void tick().then(() => newTaskButton?.focus());
	}

	function clearCaptureError() {
		if (captureError) {
			captureError = null;
		}
		if (dismissedDueText !== null) {
			dismissedDueText = null;
		}
	}

	function removeParsedDue() {
		dismissedDueText = draft;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
		if (isTypingTarget(event.target)) return;

		if (event.key === 'Escape' && quickAddOpen) {
			event.preventDefault();
			closeQuickAdd();
		}
	}

	onMount(() => {
		const unregister = registerNewTaskHandler(() => openQuickAdd());
		if (consumePendingNewTask()) openQuickAdd();
		return unregister;
	});

	async function captureTask() {
		if (saving) return;
		const extracted = extractInlineTags(draft);
		const parsed = parseQuickAddInput(extracted.title, new Date());
		const useParsedDue = parsed.dueDate !== null && dismissedDueText !== draft;
		const rawTitle = useParsedDue ? parsed.title : extracted.title;
		const validation = validateTaskTitle(rawTitle);
		if (!validation.ok) {
			captureError = validation.message;
			return;
		}

		saving = true;
		try {
			const body: {
				title: string;
				dueDate?: string;
				dueTime?: string;
				projectId?: number | null;
				tagNames?: string[];
			} = {
				title: validation.title,
				...captureDefaults({ kind: 'project', projectId: data.project.id })
			};
			if (useParsedDue && parsed.dueDate) {
				body.dueDate = parsed.dueDate;
				if (parsed.dueTime) body.dueTime = parsed.dueTime;
			}
			if (extracted.tags.length > 0) {
				body.tagNames = extracted.tags;
			}
			const response = await fetch('/api/tasks', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			const payload = await readJson(response);
			if (!response.ok) {
				captureError =
					payload?.error?.fields?.title ??
					payload?.error?.fields?.projectId ??
					payload?.error?.fields?.dueDate ??
					payload?.error?.fields?.tagNames ??
					payload?.error?.message ??
					'Coco could not save that Task.';
				return;
			}
			draft = '';
			dismissedDueText = null;
			captureError = null;
			await invalidateAll();
			await tick();
			quickAddInput?.focus();
		} catch {
			captureError = 'Coco could not reach the server. Try again.';
		} finally {
			saving = false;
		}
	}

	function selectTask(id: number) {
		selectedTaskId = id;
		if (window.matchMedia('(max-width: 1023px)').matches) {
			void tick().then(() => {
				document.querySelector<HTMLElement>('#task-details .detail-close')?.focus();
			});
		}
	}

	async function closeDetails(removed = false) {
		const id = selectedTaskId;
		selectedTaskId = null;
		await tick();
		if (!removed && id !== null) {
			document.querySelector<HTMLElement>(`[data-task-id="${id}"]`)?.focus();
		} else {
			document.getElementById('main-content')?.focus();
		}
	}

	function startEditing() {
		editingProject = true;
		editName = data.project.name;
		editAreaId = String(data.project.areaId);
		editNotes = data.project.notes;
		editNoteMode = 'edit';
		fieldErrors = {};
		editError = null;
		void tick().then(() => nameInput?.focus());
	}

	function cancelEditing() {
		editingProject = false;
		fieldErrors = {};
		editError = null;
		void tick().then(() => editButton?.focus());
	}

	async function saveProjectChanges() {
		if (savingProject) return;
		const validation = validateName(editName, PROJECT_NAME_REQUIRED_MESSAGE);
		if (!validation.ok) {
			fieldErrors = { ...fieldErrors, name: validation.message };
			return;
		}
		const areaId = Number(editAreaId);
		if (!Number.isSafeInteger(areaId) || areaId <= 0) {
			fieldErrors = { ...fieldErrors, areaId: 'Choose an Area for this Project.' };
			return;
		}

		savingProject = true;
		fieldErrors = {};
		editError = null;
		try {
			const response = await fetch(`/api/projects/${data.project.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					name: validation.name,
					notes: editNotes,
					areaId
				})
			});
			const payload = await readJson(response);
			if (!response.ok) {
				const fields = payload?.error?.fields ?? {};
				if (Object.keys(fields).length > 0) {
					fieldErrors = fields;
				} else {
					editError = failureMessage(payload, 'Coco could not save that Project.');
				}
				return;
			}
			await invalidateAll();
			editingProject = false;
			await tick();
			editButton?.focus();
		} catch {
			editError = 'Coco could not reach the server. Try again.';
		} finally {
			savingProject = false;
		}
	}

	function askCompleteProject() {
		if (data.openTasks.length === 0) {
			void completeProjectNow();
			return;
		}
		confirmingComplete = true;
		actionError = null;
		void tick().then(() => cancelCompleteButton?.focus());
	}

	function cancelComplete() {
		confirmingComplete = false;
		void tick().then(() => completeButton?.focus());
	}

	async function completeProjectNow() {
		if (busy) return;
		busy = true;
		actionError = null;
		try {
			const response = await fetch(`/api/projects/${data.project.id}/complete`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{}'
			});
			const payload = await readJson(response);
			if (!response.ok) {
				actionError = failureMessage(payload, 'Coco could not complete that Project.');
				return;
			}
			confirmingComplete = false;
			await invalidateAll();
		} catch {
			actionError = 'Coco could not reach the server. Try again.';
		} finally {
			busy = false;
		}
	}

	async function reopenProjectNow() {
		if (busy) return;
		busy = true;
		actionError = null;
		try {
			const response = await fetch(`/api/projects/${data.project.id}/reopen`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{}'
			});
			const payload = await readJson(response);
			if (!response.ok) {
				actionError = failureMessage(payload, 'Coco could not reopen that Project.');
				return;
			}
			await invalidateAll();
		} catch {
			actionError = 'Coco could not reach the server. Try again.';
		} finally {
			busy = false;
		}
	}

	function askDeleteProject() {
		confirmingDelete = true;
		actionError = null;
		void tick().then(() => cancelDeleteButton?.focus());
	}

	function cancelDeleteProject() {
		confirmingDelete = false;
		void tick().then(() => deleteButton?.focus());
	}

	async function confirmDeleteProject() {
		if (busy) return;
		busy = true;
		actionError = null;
		try {
			const response = await fetch(`/api/projects/${data.project.id}`, {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' }
			});
			const payload = await readJson(response);
			if (!response.ok) {
				actionError = failureMessage(payload, 'Coco could not delete that Project.');
				return;
			}
			await goto(resolve('/areas/[id]', { id: String(data.area.id) }));
			await invalidateAll();
		} catch {
			actionError = 'Coco could not reach the server. Try again.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<AppShell
	current="project"
	currentId={data.project.id}
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	title={data.project.name}
	countText={`${data.openTasks.length} open`}
	countAriaLabel={`${data.openTasks.length} open Tasks`}
>
	{#snippet actions()}
		<button
			bind:this={newTaskButton}
			type="button"
			class="new-task-button"
			aria-label="New Task"
			aria-expanded={quickAddOpen}
			aria-controls="quick-add"
			onclick={openQuickAdd}
		>
			<Plus aria-hidden="true" size={20} strokeWidth={1.5} />
			<span class="new-task-label">New Task</span>
			<kbd class="keycap new-task-key">n</kbd>
		</button>
	{/snippet}

	{#snippet panel()}
		{#key selectedTask?.id ?? 0}
			<DetailsPanel
				task={selectedTask}
				areas={data.sidebarAreas}
				onClose={(removed) => void closeDetails(removed)}
			/>
		{/key}
	{/snippet}

	<div class="page-column">
		<div class="project-topline">
			<a href={resolve('/areas/[id]', { id: String(data.area.id) })} class="area-link">
				<Layers aria-hidden="true" size={20} strokeWidth={1.5} />
				<span>{data.area.name}</span>
			</a>
			<div class="project-actions">
				<button bind:this={editButton} type="button" class="ghost-button" onclick={startEditing}>
					<Pencil aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Edit Project</span>
				</button>
				{#if data.project.completedAt}
					<button
						type="button"
						class="primary-button"
						disabled={busy}
						onclick={() => void reopenProjectNow()}
					>
						<RotateCcw aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>Reopen Project</span>
					</button>
				{:else}
					<button
						bind:this={completeButton}
						type="button"
						class="primary-button"
						disabled={busy}
						onclick={askCompleteProject}
					>
						<Check aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>Complete Project</span>
					</button>
				{/if}
				<button
					bind:this={deleteButton}
					type="button"
					class="delete-trigger"
					disabled={busy}
					onclick={askDeleteProject}
				>
					<Trash2 aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Delete Project</span>
				</button>
			</div>
		</div>

		{#if data.project.completedAt}
			<p class="completed-banner">
				<Check aria-hidden="true" size={20} strokeWidth={1.5} />
				<span>Completed {formatCompletedAt(data.project.completedAt)}</span>
			</p>
		{/if}

		{#if confirmingComplete}
			<div
				class="confirm-panel"
				role="alertdialog"
				aria-labelledby="project-complete-title"
				aria-describedby="project-complete-copy"
			>
				<h2 id="project-complete-title" class="confirm-title">Complete this Project?</h2>
				<p id="project-complete-copy" class="confirm-copy">{completeCopy}</p>
				<div class="confirm-actions">
					<button
						bind:this={cancelCompleteButton}
						type="button"
						class="secondary-button"
						onclick={cancelComplete}
					>
						Cancel
					</button>
					<button
						type="button"
						class="primary-button"
						disabled={busy}
						onclick={() => void completeProjectNow()}
					>
						Complete Project and Tasks
					</button>
				</div>
			</div>
		{/if}

		{#if confirmingDelete}
			<div
				class="confirm-panel"
				role="alertdialog"
				aria-labelledby="project-delete-title"
				aria-describedby="project-delete-copy"
			>
				<h2 id="project-delete-title" class="confirm-title">Delete this Project?</h2>
				<p id="project-delete-copy" class="confirm-copy">{deleteCopy}</p>
				<div class="confirm-actions">
					<button
						bind:this={cancelDeleteButton}
						type="button"
						class="secondary-button"
						onclick={cancelDeleteProject}
					>
						Cancel
					</button>
					<button
						type="button"
						class="destructive-button"
						disabled={busy}
						onclick={() => void confirmDeleteProject()}
					>
						Delete permanently
					</button>
				</div>
			</div>
		{/if}

		{#if actionError}
			<p class="field-error" role="alert">
				<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
				<span>{actionError}</span>
			</p>
		{/if}

		{#if editingProject}
			<form
				class="project-editor"
				aria-label="Edit Project"
				novalidate
				onsubmit={(event) => {
					event.preventDefault();
					void saveProjectChanges();
				}}
			>
				<div class="editor-field">
					<label class="field-label" for="project-name-input">Project name</label>
					<input
						bind:this={nameInput}
						id="project-name-input"
						class="text-input"
						type="text"
						autocomplete="off"
						bind:value={editName}
						aria-invalid={fieldErrors.name ? 'true' : undefined}
						aria-describedby={fieldErrors.name ? 'project-name-error' : undefined}
						oninput={() => {
							if (fieldErrors.name) fieldErrors = { ...fieldErrors, name: '' };
						}}
					/>
					{#if fieldErrors.name}
						<p id="project-name-error" class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{fieldErrors.name}</span>
						</p>
					{/if}
				</div>

				<div class="editor-field">
					<label class="field-label" for="project-area-select">Area</label>
					<select
						id="project-area-select"
						class="select-input"
						bind:value={editAreaId}
						aria-invalid={fieldErrors.areaId ? 'true' : undefined}
						aria-describedby={fieldErrors.areaId ? 'project-area-error' : undefined}
					>
						{#each data.areas as area (area.id)}
							<option value={String(area.id)}>{area.name}</option>
						{/each}
					</select>
					{#if fieldErrors.areaId}
						<p id="project-area-error" class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{fieldErrors.areaId}</span>
						</p>
					{/if}
				</div>

				<div class="editor-field">
					<div class="note-heading-row">
						<h2 id="project-note-edit-heading" class="field-label">Note</h2>
						<div class="mode-toggle" role="group" aria-label="Project note view">
							<button
								type="button"
								class="toggle-button"
								aria-pressed={editNoteMode === 'edit'}
								onclick={() => (editNoteMode = 'edit')}
							>
								<Pencil aria-hidden="true" size={20} strokeWidth={1.5} />
								<span>Edit</span>
							</button>
							<button
								type="button"
								class="toggle-button"
								aria-pressed={editNoteMode === 'preview'}
								onclick={() => (editNoteMode = 'preview')}
							>
								<Eye aria-hidden="true" size={20} strokeWidth={1.5} />
								<span>Preview</span>
							</button>
						</div>
					</div>
					{#if editNoteMode === 'edit'}
						<textarea
							id="project-note-input"
							class="note-input"
							bind:value={editNotes}
							rows="6"
							placeholder="Write a Markdown note…"
							aria-labelledby="project-note-edit-heading"
							aria-describedby="project-note-hint"></textarea>
						<p id="project-note-hint" class="field-hint">
							Markdown supported. Raw HTML is stripped from the preview.
						</p>
					{:else if editNotes.trim().length > 0}
						<!-- eslint-disable-next-line svelte/no-at-html-tags -->
						<div class="note-preview">{@html editPreview}</div>
					{:else}
						<p class="note-empty">Nothing to preview yet.</p>
					{/if}
					{#if fieldErrors.notes}
						<p class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{fieldErrors.notes}</span>
						</p>
					{/if}
				</div>

				{#if editError}
					<p class="field-error" role="alert">
						<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>{editError}</span>
					</p>
				{/if}

				<div class="form-actions">
					<button
						type="button"
						class="secondary-button"
						disabled={savingProject}
						onclick={cancelEditing}
					>
						Cancel
					</button>
					<button type="submit" class="primary-button" disabled={savingProject}>
						{savingProject ? 'Saving…' : 'Save changes'}
					</button>
				</div>
			</form>
		{:else if data.project.notes.trim().length > 0}
			<section class="project-notes" aria-labelledby="project-note-heading">
				<h2 id="project-note-heading" class="field-label">Note</h2>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				<div class="note-preview">{@html renderMarkdown(data.project.notes)}</div>
			</section>
		{/if}

		<section
			id="quick-add"
			class="quick-add-region"
			aria-label="Capture a Task"
			hidden={!quickAddOpen}
		>
			<QuickAdd
				bind:title={draft}
				bind:input={quickAddInput}
				error={captureError}
				{saving}
				defaultLabel={showParsedDue ? null : `Adds to ${data.project.name}`}
				parsedDueDate={showParsedDue ? parsedDraft.dueDate : null}
				parsedDueTime={showParsedDue ? parsedDraft.dueTime : null}
				onSubmit={() => void captureTask()}
				onClose={closeQuickAdd}
				onDraftChange={clearCaptureError}
				onRemoveParsedDue={removeParsedDue}
			/>
		</section>

		<section class="tasks-section" aria-labelledby="project-tasks-heading">
			<h2 id="project-tasks-heading" class="section-title">Tasks</h2>
			{#if data.openTasks.length === 0}
				<EmptyProject
					projectName={data.project.name}
					hasCompleted={data.completedTasks.length > 0}
				/>
			{:else}
				<TaskList
					tasks={data.openTasks}
					listAriaLabel="Project Tasks"
					reorderable
					projectId={data.project.id}
					{selectedTaskId}
					onSelect={selectTask}
				/>
			{/if}
		</section>

		{#if data.completedTasks.length > 0}
			<details class="completed-section">
				<summary class="completed-summary">
					<span class="chevron">
						<ChevronRight aria-hidden="true" size={20} strokeWidth={1.5} />
					</span>
					<span>Completed</span>
					<span class="completed-count">{data.completedTasks.length}</span>
				</summary>
				<ul class="task-list completed-list" aria-label="Completed Project Tasks">
					{#each data.completedTasks as task (task.id)}
						<li>
							<button
								type="button"
								class="task-row completed-row"
								class:is-selected={selectedTaskId === task.id}
								data-task-id={task.id}
								aria-label={task.title}
								aria-expanded={selectedTaskId === task.id}
								aria-controls="task-details"
								onclick={() => selectTask(task.id)}
							>
								<span class="task-title">{task.title}</span>
								<span class="task-meta" aria-hidden="true">
									{formatCompletedAt(task.completedAt)}
								</span>
							</button>
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	</div>
</AppShell>

<style>
	.page-column {
		display: flex;
		flex-direction: column;
		gap: 18px;
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.project-topline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.area-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 8px;
		border-radius: 8px;
		color: var(--ink-soft);
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.area-link:hover {
		background-color: var(--paper-raised);
		color: var(--ink);
	}

	.project-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.new-task-button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 40px;
		padding: 0 12px;
		border: 1px solid var(--terracotta);
		border-radius: 8px;
		background-color: var(--terracotta);
		color: var(--terracotta-ink);
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out);
	}

	.new-task-button:hover {
		background-color: var(--terracotta-deep);
		border-color: var(--terracotta-deep);
	}

	.new-task-key {
		border-color: color-mix(in srgb, var(--terracotta-ink) 35%, transparent);
		background-color: color-mix(in srgb, var(--terracotta-ink) 12%, transparent);
		box-shadow: none;
		color: var(--terracotta-ink);
	}

	.ghost-button {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 36px;
		padding: 0 10px;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink-soft);
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.ghost-button:hover {
		background-color: var(--paper-raised);
		border-color: var(--rule-strong);
		color: var(--ink);
	}

	.delete-trigger {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 36px;
		padding: 0 10px;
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

	.delete-trigger:disabled {
		cursor: not-allowed;
		opacity: 0.6;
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

	.confirm-panel,
	.project-editor {
		display: flex;
		flex-direction: column;
		gap: 10px;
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
	}

	.confirm-actions,
	.form-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 4px;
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

	.destructive-button {
		border: 1px solid var(--red);
		background-color: transparent;
		color: var(--red);
	}

	.destructive-button:hover:not(:disabled) {
		background-color: var(--red-soft);
	}

	.primary-button:disabled,
	.secondary-button:disabled,
	.destructive-button:disabled {
		cursor: not-allowed;
		opacity: 0.6;
	}

	.editor-field,
	.project-notes {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.field-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.text-input,
	.select-input {
		width: 100%;
		height: 40px;
		padding: 0 12px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper);
		color: var(--ink);
		font-size: 0.9375rem;
	}

	.text-input::placeholder {
		color: var(--ink-muted);
	}

	.text-input[aria-invalid='true'],
	.select-input[aria-invalid='true'] {
		border-color: var(--red);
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

	.note-input {
		width: 100%;
		min-height: 132px;
		padding: 10px 12px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper);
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

	.quick-add-region {
		width: 100%;
	}

	.quick-add-region[hidden] {
		display: none;
	}

	.section-title {
		margin-bottom: 6px;
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink);
	}

	.task-list {
		display: flex;
		flex-direction: column;
	}

	.task-row {
		display: flex;
		align-items: center;
		width: 100%;
		height: var(--row-height);
		padding: 0 8px;
		border: 0;
		border-bottom: 1px solid var(--rule);
		border-radius: var(--radius-xs, 5px);
		background-color: transparent;
		text-align: left;
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.task-row:hover {
		background-color: var(--paper-raised);
	}

	.task-row.is-selected {
		background-color: var(--terracotta-soft);
	}

	.completed-row {
		justify-content: space-between;
		gap: 16px;
	}

	.task-title {
		min-width: 0;
		overflow: hidden;
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.task-meta {
		flex-shrink: 0;
		color: var(--ink-muted);
		font-size: 0.75rem;
		line-height: 1.3;
	}

	.completed-section {
		border-top: 1px solid var(--rule);
	}

	.completed-summary {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		padding: 6px 8px;
		border-radius: var(--radius-xs, 5px);
		color: var(--ink-soft);
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
		list-style: none;
	}

	.completed-summary::-webkit-details-marker {
		display: none;
	}

	.completed-summary .chevron {
		flex-shrink: 0;
		color: var(--ink-muted);
		transition: transform var(--motion-fast) var(--ease-out);
	}

	.completed-section[open] .completed-summary .chevron {
		transform: rotate(90deg);
	}

	.completed-count {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 20px;
		height: 20px;
		padding: 0 6px;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		font-size: 0.6875rem;
		font-weight: 600;
		line-height: 1;
	}

	.completed-list {
		margin-top: 4px;
	}

	@media (max-width: 767px) {
		.new-task-label,
		.new-task-key {
			display: none;
		}

		.new-task-button {
			width: 40px;
			padding: 0;
			justify-content: center;
		}

		.toggle-button {
			min-height: 32px;
		}
	}
</style>
