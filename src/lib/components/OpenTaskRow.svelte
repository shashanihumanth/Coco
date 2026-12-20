<script lang="ts">
	import { GripVertical } from '@lucide/svelte';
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
		reorderable?: boolean;
		dragging?: boolean;
		dropPlacement?: 'before' | 'after' | null;
		onDragStart?: (id: number, event: DragEvent) => void;
		onDragOver?: (id: number, event: DragEvent) => void;
		onDrop?: (id: number, event: DragEvent) => void;
		onDragEnd?: () => void;
		onMove?: (id: number, delta: number) => void;
	}

	let {
		task,
		selected = false,
		onSelect = () => {},
		reorderable = false,
		dragging = false,
		dropPlacement = null,
		onDragStart = () => {},
		onDragOver = () => {},
		onDrop = () => {},
		onDragEnd = () => {},
		onMove = () => {}
	}: Props = $props();

	const hasMeta = $derived(task.priority !== 'none' || task.dueLabel !== null);
	const metaId = $derived(`task-meta-${task.id}`);

	function handleReorderKeydown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === 'ArrowUp') {
			event.preventDefault();
			onMove(task.id, -1);
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			onMove(task.id, 1);
		}
	}
</script>

<li
	class="task-item"
	class:is-dragging={dragging}
	class:is-drop-before={dropPlacement === 'before'}
	class:is-drop-after={dropPlacement === 'after'}
	data-task-row-id={task.id}
	ondragover={(event) => {
		if (reorderable) onDragOver(task.id, event);
	}}
	ondrop={(event) => {
		if (reorderable) onDrop(task.id, event);
	}}
>
	{#if reorderable}
		<button
			type="button"
			class="drag-handle"
			draggable="true"
			data-reorder-handle={task.id}
			aria-label={`Reorder ${task.title}`}
			aria-describedby="reorder-instructions"
			aria-keyshortcuts="ArrowUp ArrowDown"
			title="Drag to reorder, or use Arrow Up and Arrow Down"
			ondragstart={(event) => onDragStart(task.id, event)}
			ondragend={() => onDragEnd()}
			onkeydown={handleReorderKeydown}
		>
			<GripVertical aria-hidden="true" size={20} strokeWidth={1.5} />
		</button>
	{/if}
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
	.task-item {
		position: relative;
		display: flex;
		align-items: center;
		width: 100%;
		height: var(--row-height);
		border-bottom: 1px solid var(--rule);
		border-radius: var(--radius-xs, 5px);
		transition: opacity var(--motion-fast) var(--ease-out);
	}

	.task-item.is-dragging {
		opacity: 0.55;
	}

	.task-item.is-drop-before::before,
	.task-item.is-drop-after::before {
		content: '';
		position: absolute;
		left: 8px;
		right: 8px;
		z-index: 2;
		height: 2px;
		border-radius: 999px;
		background-color: var(--terracotta);
		pointer-events: none;
	}

	.task-item.is-drop-before::before {
		top: -1px;
	}

	.task-item.is-drop-after::before {
		bottom: -1px;
	}

	.drag-handle {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 36px;
		margin-left: 2px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs, 5px);
		background-color: transparent;
		color: var(--ink-muted);
		cursor: grab;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.drag-handle:hover {
		background-color: var(--paper-raised);
		color: var(--ink-soft);
	}

	.drag-handle:active {
		cursor: grabbing;
	}

	.task-row {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-width: 0;
		height: 100%;
		padding: 0 8px;
		border: 0;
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

		.drag-handle {
			width: 36px;
			height: 36px;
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
