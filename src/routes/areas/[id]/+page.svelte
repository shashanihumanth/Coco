<script lang="ts">
	import { tick } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { CircleAlert, Pencil, Plus, Trash2 } from '@lucide/svelte';
	import AppShell from '#lib/components/AppShell.svelte';
	import EmptyArea from '#lib/components/EmptyArea.svelte';
	import {
		AREA_NAME_REQUIRED_MESSAGE,
		PROJECT_NAME_REQUIRED_MESSAGE,
		validateName
	} from '#lib/domain/names';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let newProjectOpen = $state(false);
	let projectDraft = $state('');
	let projectError = $state<string | null>(null);
	let projectSaving = $state(false);
	let newProjectButton: HTMLButtonElement | undefined = $state();
	let projectInput: HTMLInputElement | undefined = $state();

	let renamingArea = $state(false);
	let areaNameDraft = $state('');
	let areaRenameError = $state<string | null>(null);
	let areaSaving = $state(false);
	let renameAreaButton: HTMLButtonElement | undefined = $state();
	let renameInput: HTMLInputElement | undefined = $state();

	let confirmingDeleteArea = $state(false);
	let deleteAreaButton: HTMLButtonElement | undefined = $state();
	let cancelDeleteAreaButton: HTMLButtonElement | undefined = $state();
	let busy = $state(false);
	let actionError = $state<string | null>(null);

	const projectCount = $derived(data.projects.length);
	const countText = $derived(`${projectCount} ${projectCount === 1 ? 'project' : 'projects'}`);
	const countAriaLabel = $derived(`${projectCount} ${projectCount === 1 ? 'Project' : 'Projects'}`);
	const deleteCopy = $derived(
		`This permanently deletes “${data.area.name}”, its ${data.deleteCounts.projects} ${
			data.deleteCounts.projects === 1 ? 'Project' : 'Projects'
		}, and its ${data.deleteCounts.tasks} ${
			data.deleteCounts.tasks === 1 ? 'Task' : 'Tasks'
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

	function openNewProject() {
		newProjectOpen = true;
		projectError = null;
		void tick().then(() => projectInput?.focus());
	}

	function closeNewProject() {
		newProjectOpen = false;
		projectDraft = '';
		projectError = null;
		void tick().then(() => newProjectButton?.focus());
	}

	async function createProject() {
		if (projectSaving) return;
		const validation = validateName(projectDraft, PROJECT_NAME_REQUIRED_MESSAGE);
		if (!validation.ok) {
			projectError = validation.message;
			return;
		}

		projectSaving = true;
		projectError = null;
		try {
			const response = await fetch('/api/projects', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ areaId: data.area.id, name: validation.name })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				projectError = failureMessage(payload, 'Coco could not create that Project.', 'name');
				return;
			}
			projectDraft = '';
			newProjectOpen = false;
			await invalidateAll();
			await tick();
			newProjectButton?.focus();
		} catch {
			projectError = 'Coco could not reach the server. Try again.';
		} finally {
			projectSaving = false;
		}
	}

	function startRename() {
		renamingArea = true;
		areaNameDraft = data.area.name;
		areaRenameError = null;
		void tick().then(() => {
			renameInput?.focus();
			renameInput?.select();
		});
	}

	function cancelRename() {
		renamingArea = false;
		areaRenameError = null;
		void tick().then(() => renameAreaButton?.focus());
	}

	async function saveRename() {
		if (areaSaving) return;
		const validation = validateName(areaNameDraft, AREA_NAME_REQUIRED_MESSAGE);
		if (!validation.ok) {
			areaRenameError = validation.message;
			return;
		}

		areaSaving = true;
		areaRenameError = null;
		try {
			const response = await fetch(`/api/areas/${data.area.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: validation.name })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				areaRenameError = failureMessage(payload, 'Coco could not rename that Area.', 'name');
				return;
			}
			await invalidateAll();
			renamingArea = false;
			await tick();
			renameAreaButton?.focus();
		} catch {
			areaRenameError = 'Coco could not reach the server. Try again.';
		} finally {
			areaSaving = false;
		}
	}

	function askDeleteArea() {
		confirmingDeleteArea = true;
		actionError = null;
		void tick().then(() => cancelDeleteAreaButton?.focus());
	}

	function cancelDeleteArea() {
		confirmingDeleteArea = false;
		void tick().then(() => deleteAreaButton?.focus());
	}

	async function confirmDeleteArea() {
		if (busy) return;
		busy = true;
		actionError = null;
		try {
			const response = await fetch(`/api/areas/${data.area.id}`, {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' }
			});
			const payload = await readJson(response);
			if (!response.ok) {
				actionError = failureMessage(payload, 'Coco could not delete that Area.');
				return;
			}
			await goto(resolve('/'));
			await invalidateAll();
		} catch {
			actionError = 'Coco could not reach the server. Try again.';
		} finally {
			busy = false;
		}
	}
</script>

<AppShell
	current="area"
	currentId={data.area.id}
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	title={data.area.name}
	{countText}
	{countAriaLabel}
>
	{#snippet actions()}
		<button
			bind:this={newProjectButton}
			type="button"
			class="new-project-button"
			aria-label="New Project"
			aria-expanded={newProjectOpen}
			aria-controls="new-project-region"
			onclick={openNewProject}
		>
			<Plus aria-hidden="true" size={20} strokeWidth={1.5} />
			<span class="new-project-label">New Project</span>
		</button>
	{/snippet}

	<div class="page-column">
		<div class="area-toolbar">
			<div class="area-actions">
				<button
					bind:this={renameAreaButton}
					type="button"
					class="ghost-button"
					onclick={startRename}
				>
					<Pencil aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Rename Area</span>
				</button>
				<button
					bind:this={deleteAreaButton}
					type="button"
					class="delete-trigger"
					onclick={askDeleteArea}
				>
					<Trash2 aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Delete Area</span>
				</button>
			</div>
		</div>

		{#if renamingArea}
			<form
				class="inline-edit"
				aria-label="Rename Area"
				novalidate
				onsubmit={(event) => {
					event.preventDefault();
					void saveRename();
				}}
			>
				<label class="field-label" for="area-rename-input">Area name</label>
				<input
					bind:this={renameInput}
					id="area-rename-input"
					class="text-input"
					type="text"
					autocomplete="off"
					bind:value={areaNameDraft}
					aria-invalid={areaRenameError ? 'true' : undefined}
					aria-describedby={areaRenameError ? 'area-rename-error' : undefined}
				/>
				{#if areaRenameError}
					<p id="area-rename-error" class="field-error" role="alert">
						<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>{areaRenameError}</span>
					</p>
				{/if}
				<div class="form-actions">
					<button type="button" class="secondary-button" onclick={cancelRename}>Cancel</button>
					<button type="submit" class="primary-button" disabled={areaSaving}>
						{areaSaving ? 'Saving…' : 'Save name'}
					</button>
				</div>
			</form>
		{/if}

		{#if confirmingDeleteArea}
			<div
				class="confirm-panel"
				role="alertdialog"
				aria-labelledby="area-delete-title"
				aria-describedby="area-delete-copy"
			>
				<h2 id="area-delete-title" class="confirm-title">Delete this Area?</h2>
				<p id="area-delete-copy" class="confirm-copy">{deleteCopy}</p>
				<div class="confirm-actions">
					<button
						bind:this={cancelDeleteAreaButton}
						type="button"
						class="secondary-button"
						onclick={cancelDeleteArea}
					>
						Cancel
					</button>
					<button
						type="button"
						class="destructive-button"
						disabled={busy}
						onclick={() => void confirmDeleteArea()}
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

		{#if newProjectOpen}
			<section id="new-project-region" class="new-project-region" aria-label="Create a Project">
				<form
					class="inline-edit"
					novalidate
					onsubmit={(event) => {
						event.preventDefault();
						void createProject();
					}}
				>
					<label class="field-label" for="new-project-name">Project name</label>
					<input
						bind:this={projectInput}
						id="new-project-name"
						class="text-input"
						type="text"
						placeholder="Project name"
						autocomplete="off"
						bind:value={projectDraft}
						aria-invalid={projectError ? 'true' : undefined}
						aria-describedby={projectError ? 'new-project-error' : undefined}
						oninput={() => {
							if (projectError) projectError = null;
						}}
					/>
					{#if projectError}
						<p id="new-project-error" class="field-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{projectError}</span>
						</p>
					{/if}
					<div class="form-actions">
						<button type="button" class="secondary-button" onclick={closeNewProject}>
							Cancel
						</button>
						<button type="submit" class="primary-button" disabled={projectSaving}>
							{projectSaving ? 'Creating…' : 'Add Project'}
						</button>
					</div>
				</form>
			</section>
		{/if}

		<section class="projects-section" aria-labelledby="area-projects-heading">
			<h2 id="area-projects-heading" class="section-title">Projects</h2>
			{#if data.projects.length === 0}
				<EmptyArea areaName={data.area.name} onCreate={openNewProject} />
			{:else}
				<ul class="project-list-page" aria-label={`Projects in ${data.area.name}`}>
					{#each data.projects as project (project.id)}
						<li>
							<a href={resolve('/projects/[id]', { id: String(project.id) })} class="project-row">
								<span class="project-name">{project.name}</span>
								<span class="project-meta" aria-hidden="true">
									{project.completedAt ? 'Completed' : `${project.openTaskCount} open`}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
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

	.area-toolbar {
		display: flex;
		justify-content: flex-end;
	}

	.area-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.new-project-button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 40px;
		padding: 0 14px;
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

	.new-project-button:hover {
		background-color: var(--terracotta-deep);
		border-color: var(--terracotta-deep);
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

	.delete-trigger:hover {
		background-color: var(--red-soft);
	}

	.inline-edit,
	.confirm-panel {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 14px;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: var(--paper-raised);
	}

	.field-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.text-input {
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

	.text-input[aria-invalid='true'] {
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

	.form-actions,
	.confirm-actions {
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

	.section-title {
		margin-bottom: 6px;
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink);
	}

	.project-list-page {
		display: flex;
		flex-direction: column;
	}

	.project-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 52px;
		padding: 10px 10px;
		border-bottom: 1px solid var(--rule);
		border-radius: var(--radius-xs, 5px);
		color: var(--ink);
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.project-row:hover {
		background-color: var(--paper-raised);
	}

	.project-name {
		min-width: 0;
		overflow: hidden;
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.project-meta {
		flex-shrink: 0;
		color: var(--ink-muted);
		font-size: 0.8125rem;
		line-height: 1.3;
	}

	@media (max-width: 767px) {
		.new-project-label {
			display: none;
		}

		.new-project-button {
			width: 40px;
			padding: 0;
			justify-content: center;
		}

		.area-toolbar {
			justify-content: flex-start;
		}
	}
</style>
