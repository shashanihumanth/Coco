<script lang="ts">
	import { onMount, tick, type Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { ChevronRight, Plus } from '@lucide/svelte';
	import { captureDefaults } from '#lib/domain/capture-context';
	import { formatCompletedAt } from '#lib/domain/format-date';
	import type { Priority } from '#lib/domain/priority';
	import { parseQuickAddInput } from '#lib/domain/quick-add';
	import { extractInlineTags } from '#lib/domain/tags';
	import { validateTaskTitle } from '#lib/domain/task-title';
	import type { PaletteProjectView, SidebarAreaView } from '#lib/domain/view-types';
	import type { TagRecord } from '#lib/server/repositories/tags';
	import type { ChecklistItemRecord } from '#lib/server/repositories/tasks';
	import { consumePendingNewTask, registerNewTaskHandler } from '#lib/shortcuts-runtime';
	import AppShell from './AppShell.svelte';
	import DetailsPanel from './DetailsPanel.svelte';
	import EmptyView from './EmptyView.svelte';
	import OpenTaskRow from './OpenTaskRow.svelte';
	import QuickAdd from './QuickAdd.svelte';
	import TaskList from './TaskList.svelte';

	interface RowTask {
		id: number;
		projectId: number | null;
		title: string;
		notes: string;
		priority: Priority;
		dueDate: string | null;
		dueTime: string | null;
		completedAt: string | null;
		position: number;
		createdAt: string;
		dueLabel: string | null;
		overdue: boolean;
		checklist: ChecklistItemRecord[];
		tags: TagRecord[];
	}

	interface TaskGroup {
		date: string;
		heading: string;
		tasks: RowTask[];
	}

	interface Props {
		current: 'inbox' | 'today' | 'upcoming' | 'all-tasks' | 'tag';
		currentTagId?: number | null;
		tags?: TagRecord[];
		title: string;
		tasks?: RowTask[];
		groups?: TaskGroup[];
		completedTasks?: RowTask[];
		listAriaLabel: string;
		emptyTitle?: string;
		emptyCopy?: string;
		empty?: Snippet;
		quickAddDueDate?: string | null;
		quickAddDefaultLabel?: string | null;
		areas?: SidebarAreaView[];
		projects?: PaletteProjectView[];
		contextTagName?: string | null;
	}

	let {
		current,
		currentTagId = null,
		tags = [],
		title,
		tasks = [],
		groups,
		completedTasks,
		listAriaLabel,
		emptyTitle = '',
		emptyCopy = '',
		empty,
		quickAddDueDate = null,
		quickAddDefaultLabel = null,
		areas = [],
		projects = [],
		contextTagName = null
	}: Props = $props();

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
	const flatTasks = $derived(groups ? groups.flatMap((group) => group.tasks) : tasks);
	const count = $derived(flatTasks.length);
	const selectableTasks = $derived([...flatTasks, ...(completedTasks ?? [])]);
	const selectedTask = $derived(selectableTasks.find((task) => task.id === selectedTaskId) ?? null);
	const hasItems = $derived(count > 0);

	$effect(() => {
		if (selectedTaskId !== null && selectedTask === null) {
			selectedTaskId = null;
			void tick().then(() => document.getElementById('main-content')?.focus());
		}
	});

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
				...captureDefaults({ kind: current })
			};
			if (useParsedDue && parsed.dueDate) {
				body.dueDate = parsed.dueDate;
				if (parsed.dueTime) body.dueTime = parsed.dueTime;
			} else if (current === 'today' && quickAddDueDate) {
				body.dueDate = quickAddDueDate;
			}
			const tagNames = [...(contextTagName ? [contextTagName] : []), ...extracted.tags];
			if (tagNames.length > 0) {
				body.tagNames = tagNames;
			}
			const response = await fetch('/api/tasks', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			const payload = await response.json();

			if (!response.ok) {
				captureError =
					payload?.error?.fields?.title ??
					payload?.error?.fields?.projectId ??
					payload?.error?.fields?.dueDate ??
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
</script>

<svelte:window onkeydown={handleKeydown} />

<AppShell
	{current}
	{areas}
	{projects}
	{currentTagId}
	{tags}
	{title}
	countText={`${count} open`}
	countAriaLabel={`${count} open Tasks`}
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
			<DetailsPanel task={selectedTask} {areas} onClose={(removed) => void closeDetails(removed)} />
		{/key}
	{/snippet}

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
			defaultLabel={showParsedDue ? null : quickAddDefaultLabel}
			parsedDueDate={showParsedDue ? parsedDraft.dueDate : null}
			parsedDueTime={showParsedDue ? parsedDraft.dueTime : null}
			onSubmit={() => void captureTask()}
			onClose={closeQuickAdd}
			onDraftChange={clearCaptureError}
			onRemoveParsedDue={removeParsedDue}
		/>
	</section>

	{#if current === 'tag'}
		{#if tasks.length === 0}
			{#if empty}
				{@render empty()}
			{:else}
				<EmptyView title={emptyTitle} copy={emptyCopy} />
			{/if}
		{:else}
			<ul class="task-list" aria-label={listAriaLabel}>
				{#each tasks as task (task.id)}
					<OpenTaskRow {task} selected={selectedTaskId === task.id} onSelect={selectTask} />
				{/each}
			</ul>
		{/if}

		{#if completedTasks && completedTasks.length > 0}
			<details class="completed-section">
				<summary class="tag-page-summary">
					<span class="summary-chevron" aria-hidden="true">
						<ChevronRight size={20} strokeWidth={1.5} />
					</span>
					<span>Completed ({completedTasks.length})</span>
				</summary>
				<ul
					class="task-list completed-tag-list"
					aria-label={`Completed Tasks tagged ${contextTagName ?? title}`}
				>
					{#each completedTasks as task (task.id)}
						<li>
							<button
								type="button"
								class="task-row"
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
	{:else if !hasItems}
		{#if empty}
			{@render empty()}
		{:else}
			<EmptyView title={emptyTitle} copy={emptyCopy} />
		{/if}
	{:else if groups}
		<div class="task-groups">
			{#each groups as group (group.date)}
				<section class="task-group" aria-labelledby={`group-${group.date}`}>
					<h2 id={`group-${group.date}`} class="group-heading">
						<time datetime={group.date}>{group.heading}</time>
					</h2>
					<ul class="task-list" aria-label={`${group.heading} Tasks`}>
						{#each group.tasks as task (task.id)}
							<OpenTaskRow {task} selected={selectedTaskId === task.id} onSelect={selectTask} />
						{/each}
					</ul>
				</section>
			{/each}
		</div>
	{:else}
		<TaskList
			{tasks}
			{listAriaLabel}
			reorderable={current === 'inbox'}
			projectId={null}
			{selectedTaskId}
			onSelect={selectTask}
		/>
	{/if}
</AppShell>

<style>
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

	.quick-add-region {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.quick-add-region[hidden] {
		display: none;
	}

	.task-list {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.task-groups {
		display: flex;
		flex-direction: column;
		gap: 28px;
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.task-group {
		width: 100%;
	}

	.group-heading {
		padding: 0 8px 6px;
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink);
	}

	.completed-section {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
		border-top: 1px solid var(--rule);
	}

	.tag-page-summary {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 10px 8px;
		border-radius: var(--radius-sm, 8px);
		color: var(--ink-soft);
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.3;
		list-style: none;
		cursor: pointer;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.tag-page-summary::-webkit-details-marker {
		display: none;
	}

	.tag-page-summary:hover {
		background-color: var(--paper-raised);
		color: var(--ink);
	}

	.summary-chevron {
		flex-shrink: 0;
		color: var(--ink-muted);
		transition: transform var(--motion-fast) var(--ease-out);
	}

	.completed-section[open] .summary-chevron {
		transform: rotate(90deg);
	}

	.completed-tag-list {
		margin-top: 4px;
	}

	.completed-tag-list .task-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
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

	.completed-tag-list .task-row:hover {
		background-color: var(--paper-raised);
	}

	.completed-tag-list .task-row.is-selected {
		background-color: var(--terracotta-soft);
	}

	.completed-tag-list .task-title {
		min-width: 0;
		overflow: hidden;
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.completed-tag-list .task-meta {
		flex-shrink: 0;
		color: var(--ink-muted);
		font-size: 0.75rem;
		line-height: 1.3;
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
	}
</style>
