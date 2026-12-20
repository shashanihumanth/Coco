<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { CircleAlert } from '@lucide/svelte';
	import type { Priority } from '#lib/domain/priority';
	import { insertTaskRelative, moveTaskBy } from '#lib/domain/task-order';
	import OpenTaskRow from './OpenTaskRow.svelte';

	interface TaskListItem {
		id: number;
		title: string;
		priority: Priority;
		dueLabel: string | null;
		overdue: boolean;
	}

	interface Props {
		tasks: TaskListItem[];
		listAriaLabel: string;
		reorderable?: boolean;
		projectId?: number | null;
		selectedTaskId?: number | null;
		onSelect?: (id: number) => void;
	}

	let {
		tasks,
		listAriaLabel,
		reorderable = false,
		projectId = null,
		selectedTaskId = null,
		onSelect = () => {}
	}: Props = $props();

	let items = $derived(tasks);
	let syncing = $state(false);
	let pendingOrder: { taskIds: number[]; focusId?: number } | null = null;
	let errorMessage = $state<string | null>(null);
	let statusMessage = $state('');
	let draggedId = $state<number | null>(null);
	let dropTargetId = $state<number | null>(null);
	let dropPlacement = $state<'before' | 'after' | null>(null);

	function sameOrder(first: number[], second: number[]): boolean {
		return first.length === second.length && first.every((id, index) => id === second[index]);
	}

	function focusHandle(id: number) {
		void tick().then(() => {
			document.querySelector<HTMLElement>(`[data-reorder-handle="${id}"]`)?.focus();
		});
	}

	function queueOrder(nextIds: number[], focusId?: number) {
		const byId = new Map(items.map((task) => [task.id, task]));
		items = nextIds
			.map((id) => byId.get(id))
			.filter((task): task is TaskListItem => task !== undefined);
		if (focusId !== undefined) focusHandle(focusId);
		pendingOrder = { taskIds: nextIds, focusId };
		if (!syncing) void flushOrder();
	}

	async function flushOrder() {
		syncing = true;
		errorMessage = null;
		let failed = false;
		try {
			while (pendingOrder) {
				const { taskIds, focusId } = pendingOrder;
				pendingOrder = null;
				let response: Response;
				try {
					response = await fetch('/api/tasks/reorder', {
						method: 'PUT',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify({ projectId, taskIds })
					});
				} catch {
					failed = true;
					errorMessage = 'Coco could not reach the server. Try again.';
					break;
				}
				if (!response.ok) {
					let message = 'Coco could not save the new Task order.';
					try {
						const payload = (await response.json()) as { error?: { message?: string } };
						if (typeof payload?.error?.message === 'string') message = payload.error.message;
					} catch {
						// Keep the fallback message when the response is not JSON.
					}
					failed = true;
					errorMessage = message;
					break;
				}
				if (focusId !== undefined) {
					await tick();
					document.querySelector<HTMLElement>(`[data-reorder-handle="${focusId}"]`)?.focus();
				}
			}
		} finally {
			if (failed) {
				pendingOrder = null;
			}
			try {
				await invalidateAll();
			} catch {
				items = tasks;
			}
			syncing = false;
			if (pendingOrder) void flushOrder();
		}
	}

	function moveBy(id: number, delta: number) {
		if (!reorderable) return;
		const currentIds = items.map((task) => task.id);
		const nextIds = moveTaskBy(currentIds, id, delta);
		if (sameOrder(currentIds, nextIds)) return;
		const title = items.find((task) => task.id === id)?.title ?? '';
		const position = nextIds.indexOf(id) + 1;
		statusMessage = `Moved “${title}” to position ${position} of ${nextIds.length}.`;
		queueOrder(nextIds, id);
	}

	function clearDragState() {
		draggedId = null;
		dropTargetId = null;
		dropPlacement = null;
	}

	function handleDragStart(id: number, event: DragEvent) {
		if (!reorderable) {
			event.preventDefault();
			return;
		}
		draggedId = id;
		dropTargetId = null;
		dropPlacement = null;
		errorMessage = null;
		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = 'move';
			event.dataTransfer.setData('text/plain', String(id));
		}
	}

	function handleDragOver(targetId: number, event: DragEvent) {
		if (draggedId === null || draggedId === targetId) {
			dropTargetId = null;
			dropPlacement = null;
			return;
		}
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		const row = event.currentTarget as HTMLElement | null;
		if (!row) return;
		const rect = row.getBoundingClientRect();
		dropTargetId = targetId;
		dropPlacement = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
	}

	function handleDrop(targetId: number, event: DragEvent) {
		if (draggedId === null) return;
		event.preventDefault();
		const dragged = draggedId;
		const placement = dropPlacement ?? 'before';
		clearDragState();
		if (dragged === targetId) return;
		const currentIds = items.map((task) => task.id);
		const nextIds = insertTaskRelative(currentIds, dragged, targetId, placement);
		if (sameOrder(currentIds, nextIds)) return;
		const title = items.find((task) => task.id === dragged)?.title ?? '';
		const position = nextIds.indexOf(dragged) + 1;
		statusMessage = `Moved “${title}” to position ${position} of ${nextIds.length}.`;
		queueOrder(nextIds, dragged);
	}
</script>

{#if reorderable}
	<p id="reorder-instructions" class="sr-only">
		Drag a Task's handle to reorder it, or focus its handle and press Arrow Up or Arrow Down.
	</p>
{/if}

{#if errorMessage}
	<p class="reorder-error" role="alert">
		<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
		<span>{errorMessage}</span>
	</p>
{/if}

<p class="sr-only" role="status" aria-live="polite">{statusMessage}</p>

<ul class="task-list" aria-label={listAriaLabel}>
	{#each items as task (task.id)}
		<OpenTaskRow
			{task}
			selected={selectedTaskId === task.id}
			{onSelect}
			{reorderable}
			dragging={draggedId === task.id}
			dropPlacement={dropTargetId === task.id ? dropPlacement : null}
			onDragStart={handleDragStart}
			onDragOver={handleDragOver}
			onDrop={handleDrop}
			onDragEnd={clearDragState}
			onMove={moveBy}
		/>
	{/each}
</ul>

<style>
	.task-list {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.reorder-error {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		width: 100%;
		max-width: 720px;
		margin: 0 auto 8px;
		color: var(--red);
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	.reorder-error :global(svg) {
		flex-shrink: 0;
		margin-top: 2px;
	}
</style>
