<script lang="ts">
	import { tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { ChevronRight } from '@lucide/svelte';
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
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	title="Completed"
	countText={`${data.completed.length} completed`}
	countAriaLabel={`${data.completed.length} completed Tasks`}
>
	{#snippet panel()}
		{#key selectedTask?.id ?? 0}
			<DetailsPanel
				task={selectedTask}
				areas={data.sidebarAreas}
				onClose={(removed) => void closeDetails(removed)}
			/>
		{/key}
	{/snippet}

	{#if data.completed.length === 0 && data.completedProjects.length === 0}
		<EmptyCompleted />
	{:else}
		{#if data.completed.length > 0}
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
							<span class="task-meta" aria-hidden="true">
								{formatCompletedAt(task.completedAt)}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="no-tasks-note">No completed Tasks yet.</p>
		{/if}

		{#if data.completedProjects.length > 0}
			<details class="completed-projects">
				<summary class="completed-projects-summary">
					<span class="chevron">
						<ChevronRight aria-hidden="true" size={20} strokeWidth={1.5} />
					</span>
					<span>Completed Projects</span>
					<span class="completed-projects-count">{data.completedProjects.length}</span>
				</summary>
				<ul class="completed-project-list" aria-label="Completed Projects">
					{#each data.completedProjects as project (project.id)}
						<li>
							<a
								href={resolve('/projects/[id]', { id: String(project.id) })}
								class="completed-project-row"
							>
								<span class="project-title">{project.name}</span>
								<span class="project-meta" aria-hidden="true">
									{project.areaName} · {formatCompletedAt(project.completedAt)}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	{/if}
</AppShell>

<style>
	.task-list {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
		flex-shrink: 0;
	}

	.no-tasks-note {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
		color: var(--ink-muted);
		font-size: 0.875rem;
		line-height: 1.5;
	}

	.completed-projects {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
		padding-top: 8px;
		border-top: 1px solid var(--rule);
	}

	.completed-projects-summary {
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

	.completed-projects-summary::-webkit-details-marker {
		display: none;
	}

	.completed-projects-summary .chevron {
		flex-shrink: 0;
		color: var(--ink-muted);
		transition: transform var(--motion-fast) var(--ease-out);
	}

	.completed-projects[open] .completed-projects-summary .chevron {
		transform: rotate(90deg);
	}

	.completed-projects-count {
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

	.completed-project-list {
		display: flex;
		flex-direction: column;
		margin-top: 4px;
	}

	.completed-project-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		height: var(--row-height);
		padding: 0 8px;
		border-bottom: 1px solid var(--rule);
		border-radius: var(--radius-xs, 5px);
		text-align: left;
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.completed-project-row:hover {
		background-color: var(--paper-raised);
	}

	.project-title {
		min-width: 0;
		overflow: hidden;
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.project-meta {
		flex-shrink: 0;
		color: var(--ink-muted);
		font-size: 0.75rem;
		line-height: 1.3;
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
		.task-row,
		.completed-project-row {
			gap: 10px;
		}

		.task-meta,
		.project-meta {
			font-size: 0.6875rem;
		}
	}
</style>
