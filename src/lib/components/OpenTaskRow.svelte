<script lang="ts">
	import { PRIORITY_LABELS, type Priority } from '#lib/domain/priority';

	interface RowTask {
		id: number;
		title: string;
		priority: Priority;
		dueLabel: string | null;
		overdue: boolean;
	}

	interface Props {
		task: RowTask;
		selected?: boolean;
		onSelect?: (id: number) => void;
	}

	let { task, selected = false, onSelect = () => {} }: Props = $props();

	const hasMeta = $derived(task.priority !== 'none' || task.dueLabel !== null);
	const metaId = $derived(`task-meta-${task.id}`);
</script>

<li>
	<button
		type="button"
		class="task-row"
		class:is-selected={selected}
		data-task-id={task.id}
		aria-label={task.title}
		aria-expanded={selected}
		aria-controls="task-details"
		aria-describedby={hasMeta ? metaId : undefined}
		onclick={() => onSelect(task.id)}
	>
		<span class="task-title">{task.title}</span>
		{#if hasMeta}
			<span class="task-meta" id={metaId}>
				{#if task.dueLabel !== null}
					<span class="task-due" class:is-overdue={task.overdue}>
						{task.overdue ? `Overdue · ${task.dueLabel}` : task.dueLabel}
					</span>
				{/if}
				{#if task.priority !== 'none'}
					<span class="priority-badge">{PRIORITY_LABELS[task.priority]}</span>
				{/if}
			</span>
		{/if}
	</button>
</li>

<style>
	.task-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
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
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		gap: 8px;
		color: var(--ink-muted);
		font-size: 0.75rem;
		line-height: 1.3;
	}

	.task-due.is-overdue {
		color: var(--red);
		font-weight: 600;
	}

	.priority-badge {
		display: inline-flex;
		align-items: center;
		height: 22px;
		padding: 0 7px;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}

	@media (max-width: 480px) {
		.task-row {
			gap: 8px;
		}

		.task-meta {
			gap: 6px;
			font-size: 0.6875rem;
		}

		.priority-badge {
			height: 20px;
			padding: 0 6px;
			font-size: 0.6875rem;
		}
	}
</style>
