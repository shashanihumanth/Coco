<script lang="ts">
	import { tick } from 'svelte';
	import AppShell from '#lib/components/AppShell.svelte';
	import DetailsPanel from '#lib/components/DetailsPanel.svelte';
	import EmptyCompleted from '#lib/components/EmptyCompleted.svelte';
	import { formatCompletedAt } from '#lib/domain/format-date';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let selectedTaskId = $state<number | null>(null);

	const selectedTask = $derived(data.completed.find((task) => task.id === selectedTaskId) ?? null);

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

<AppShell
	current="completed"
	tags={data.tags}
	title="Completed"
	countText={`${data.completed.length} completed`}
	countAriaLabel={`${data.completed.length} completed Tasks`}
>
	{#snippet panel()}
		{#key selectedTask?.id ?? 0}
			<DetailsPanel task={selectedTask} onClose={(removed) => void closeDetails(removed)} />
		{/key}
	{/snippet}

	{#if data.completed.length === 0}
		<EmptyCompleted />
	{:else}
		<ul class="task-list" aria-label="Completed Tasks">
			{#each data.completed as task (task.id)}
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
						<span class="task-meta" aria-hidden="true">{formatCompletedAt(task.completedAt)}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</AppShell>

<style>
	.task-list {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.task-row {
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

	.task-row:hover {
		background-color: var(--paper-raised);
	}

	.task-row.is-selected {
		background-color: var(--terracotta-soft);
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

	@media (max-width: 480px) {
		.task-row {
			gap: 10px;
		}

		.task-meta {
			font-size: 0.6875rem;
		}
	}
</style>
