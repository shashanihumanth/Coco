<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { Plus } from '@lucide/svelte';
	import AppShell from '#lib/components/AppShell.svelte';
	import DetailsPanel from '#lib/components/DetailsPanel.svelte';
	import EmptyInbox from '#lib/components/EmptyInbox.svelte';
	import QuickAdd from '#lib/components/QuickAdd.svelte';
	import { captureDefaults } from '#lib/domain/capture-context';
	import { validateTaskTitle } from '#lib/domain/task-title';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let newTaskButton: HTMLButtonElement | undefined = $state();
	let quickAddInput: HTMLInputElement | undefined = $state();

	let quickAddOpen = $state(false);
	let draft = $state('');
	let captureError = $state<string | null>(null);
	let saving = $state(false);
	let selectedTaskId = $state<number | null>(null);

	const selectedTask = $derived(data.inbox.find((task) => task.id === selectedTaskId) ?? null);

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
		captureError = null;
		void tick().then(() => newTaskButton?.focus());
	}

	function clearCaptureError() {
		if (captureError) {
			captureError = null;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;

		// Shortcuts never fire while the owner is typing in a field.
		if (isTypingTarget(event.target)) return;

		if ((event.key === 'n' || event.key === 'N') && !event.repeat) {
			event.preventDefault();
			openQuickAdd();
		} else if (event.key === 'Escape' && quickAddOpen) {
			event.preventDefault();
			closeQuickAdd();
		}
	}

	async function captureTask() {
		if (saving) return;

		const validation = validateTaskTitle(draft);
		if (!validation.ok) {
			captureError = validation.message;
			return;
		}

		saving = true;
		try {
			const response = await fetch('/api/tasks', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					title: validation.title,
					...captureDefaults({ kind: 'inbox' })
				})
			});
			const payload = await response.json();

			if (!response.ok) {
				captureError =
					payload?.error?.fields?.title ??
					payload?.error?.message ??
					'Coco could not save that Task.';
				return;
			}

			draft = '';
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
	current="inbox"
	areas={data.sidebarAreas}
	title="Inbox"
	countText={`${data.inbox.length} open`}
	countAriaLabel={`${data.inbox.length} open Tasks`}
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
			<Plus size={18} aria-hidden="true" />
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
			onSubmit={() => void captureTask()}
			onClose={closeQuickAdd}
			onDraftChange={clearCaptureError}
		/>
	</section>

	{#if data.inbox.length === 0}
		<EmptyInbox />
	{:else}
		<ul class="task-list" aria-label="Inbox Tasks">
			{#each data.inbox as task (task.id)}
				<li>
					<button
						type="button"
						class="task-row"
						class:is-selected={selectedTaskId === task.id}
						data-task-id={task.id}
						aria-expanded={selectedTaskId === task.id}
						aria-controls="task-details"
						onclick={() => selectTask(task.id)}
					>
						<span class="task-title">{task.title}</span>
					</button>
				</li>
			{/each}
		</ul>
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

	.task-title {
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 500;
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
