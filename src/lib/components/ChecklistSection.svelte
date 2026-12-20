<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { ArrowDown, ArrowUp, CircleAlert, Trash2 } from '@lucide/svelte';
	import { moveChecklistItem, validateChecklistText } from '#lib/domain/checklist';
	import type { ChecklistItemRecord } from '#lib/server/repositories/tasks';

	interface Props {
		taskId: number;
		items: ChecklistItemRecord[];
		readOnly?: boolean;
	}

	let { taskId, items, readOnly = false }: Props = $props();

	let drafts = $state<Record<number, string>>({});
	let itemErrors = $state<Record<number, string>>({});
	let savingIds = $state<Record<number, boolean>>({});
	let addDraft = $state('');
	let addError = $state<string | null>(null);
	let adding = $state(false);
	let ordering = $state(false);
	let listError = $state<string | null>(null);
	let addInput: HTMLInputElement | undefined = $state();
	let listElement: HTMLUListElement | undefined = $state();

	const doneCount = $derived(items.filter((item) => item.done).length);

	function readJson(response: Response): Promise<unknown> {
		return response.json().catch(() => null);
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

	function draftFor(item: ChecklistItemRecord): string {
		return drafts[item.id] ?? item.text;
	}

	function isItemBusy(id: number): boolean {
		return Boolean(savingIds[id]) || ordering;
	}

	async function toggleItem(item: ChecklistItemRecord, checkbox: HTMLInputElement) {
		if (!taskId || isItemBusy(item.id)) {
			checkbox.checked = item.done;
			return;
		}
		savingIds[item.id] = true;
		delete itemErrors[item.id];
		listError = null;
		try {
			const response = await fetch(`/api/tasks/${taskId}/checklist/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ done: checkbox.checked })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				checkbox.checked = item.done;
				itemErrors[item.id] = failureMessage(
					payload,
					'Coco could not update this checklist item.',
					'done'
				);
				return;
			}
			await invalidateAll();
		} catch {
			checkbox.checked = item.done;
			itemErrors[item.id] = 'Coco could not reach the server. Try again.';
		} finally {
			delete savingIds[item.id];
		}
	}

	async function saveItemText(item: ChecklistItemRecord) {
		const draft = draftFor(item);
		const validation = validateChecklistText(draft);
		if (!validation.ok) {
			itemErrors[item.id] = validation.message;
			return;
		}
		if (validation.text === item.text) {
			delete drafts[item.id];
			delete itemErrors[item.id];
			return;
		}
		if (savingIds[item.id]) return;

		savingIds[item.id] = true;
		delete itemErrors[item.id];
		listError = null;
		try {
			const response = await fetch(`/api/tasks/${taskId}/checklist/${item.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ text: validation.text })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				itemErrors[item.id] = failureMessage(
					payload,
					'Coco could not save this checklist item.',
					'text'
				);
				return;
			}
			drafts[item.id] = validation.text;
			await invalidateAll();
			delete drafts[item.id];
		} catch {
			itemErrors[item.id] = 'Coco could not reach the server. Try again.';
		} finally {
			delete savingIds[item.id];
		}
	}

	function handleItemKeydown(item: ChecklistItemRecord, event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			void saveItemText(item);
		}
	}

	async function addItem() {
		if (adding) return;
		const validation = validateChecklistText(addDraft);
		if (!validation.ok) {
			addError = validation.message;
			addInput?.focus();
			return;
		}

		adding = true;
		addError = null;
		listError = null;
		let shouldRefocus = false;
		try {
			const response = await fetch(`/api/tasks/${taskId}/checklist`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ text: validation.text })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				addError = failureMessage(payload, 'Coco could not add that checklist item.', 'text');
				return;
			}
			addDraft = '';
			shouldRefocus = true;
			await invalidateAll();
		} catch {
			addError = 'Coco could not reach the server. Try again.';
		} finally {
			adding = false;
		}
		if (shouldRefocus) {
			await tick();
			addInput?.focus();
		}
	}

	async function moveItem(item: ChecklistItemRecord, direction: 'up' | 'down') {
		if (ordering || isItemBusy(item.id)) return;
		const next = moveChecklistItem(items, item.id, direction);
		if (next.every((entry, index) => entry.id === items[index]?.id)) return;

		ordering = true;
		listError = null;
		try {
			const response = await fetch(`/api/tasks/${taskId}/checklist`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ itemIds: next.map((entry) => entry.id) })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				listError = failureMessage(payload, 'Coco could not reorder the checklist.', 'itemIds');
				return;
			}
			await invalidateAll();
			ordering = false;
			await tick();
			const row = listElement?.querySelector<HTMLElement>(`[data-checklist-id="${item.id}"]`);
			const primary = row?.querySelector<HTMLButtonElement>(
				direction === 'up' ? '[data-move-up]' : '[data-move-down]'
			);
			if (primary && !primary.disabled) {
				primary.focus();
			} else {
				row
					?.querySelector<HTMLButtonElement>(
						direction === 'up' ? '[data-move-down]' : '[data-move-up]'
					)
					?.focus();
			}
		} catch {
			listError = 'Coco could not reach the server. Try again.';
		} finally {
			ordering = false;
		}
	}

	async function deleteItem(item: ChecklistItemRecord, index: number) {
		if (isItemBusy(item.id)) return;
		savingIds[item.id] = true;
		delete itemErrors[item.id];
		listError = null;
		try {
			const response = await fetch(`/api/tasks/${taskId}/checklist/${item.id}`, {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' }
			});
			const payload = await readJson(response);
			if (!response.ok) {
				itemErrors[item.id] = failureMessage(payload, 'Coco could not delete that checklist item.');
				return;
			}
			delete drafts[item.id];
			await invalidateAll();
			delete savingIds[item.id];
			await tick();
			const rows = listElement?.querySelectorAll<HTMLElement>('[data-checklist-id]');
			const nextRow = rows?.[Math.min(index, (rows?.length ?? 0) - 1)];
			const target = nextRow?.querySelector<HTMLInputElement>('.checklist-input') ?? addInput;
			target?.focus();
		} catch {
			itemErrors[item.id] = 'Coco could not reach the server. Try again.';
		} finally {
			delete savingIds[item.id];
		}
	}
</script>

<section class="detail-section checklist-section" aria-labelledby="checklist-heading">
	<div class="checklist-heading-row">
		<h3 id="checklist-heading" class="field-label">Checklist</h3>
		{#if items.length > 0}
			<span class="checklist-progress">{doneCount} of {items.length} done</span>
		{/if}
	</div>

	{#if items.length === 0}
		{#if readOnly}
			<p class="checklist-empty">No checklist items on this Task.</p>
		{:else}
			<p class="checklist-empty">No checklist items yet. Break this Task into steps below.</p>
		{/if}
	{:else}
		<ul class="checklist-list" aria-label="Checklist items" bind:this={listElement}>
			{#each items as item, index (item.id)}
				<li class="checklist-row" class:is-done={item.done} data-checklist-id={item.id}>
					<label class="checklist-check-wrap">
						<input
							type="checkbox"
							class="checklist-check"
							checked={item.done}
							disabled={readOnly || isItemBusy(item.id)}
							aria-label={item.done
								? `Mark “${item.text}” as not done`
								: `Mark “${item.text}” as done`}
							onchange={(event) => void toggleItem(item, event.currentTarget)}
						/>
					</label>

					{#if readOnly}
						<span class="checklist-text" class:is-done={item.done}>{item.text}</span>
					{:else}
						<div class="checklist-main">
							<input
								type="text"
								class="checklist-input"
								class:is-done={item.done}
								value={draftFor(item)}
								disabled={Boolean(savingIds[item.id])}
								aria-label={`Checklist item ${index + 1}`}
								aria-invalid={itemErrors[item.id] ? 'true' : undefined}
								aria-describedby={itemErrors[item.id] ? `checklist-error-${item.id}` : undefined}
								autocomplete="off"
								oninput={(event) => (drafts[item.id] = event.currentTarget.value)}
								onkeydown={(event) => handleItemKeydown(item, event)}
								onblur={() => void saveItemText(item)}
							/>
							{#if itemErrors[item.id]}
								<p id={`checklist-error-${item.id}`} class="field-error" role="alert">
									<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
									<span>{itemErrors[item.id]}</span>
								</p>
							{/if}
						</div>

						<div class="checklist-actions">
							<button
								type="button"
								class="icon-button"
								data-move-up
								aria-label={`Move “${item.text}” up`}
								disabled={index === 0 || isItemBusy(item.id)}
								onclick={() => void moveItem(item, 'up')}
							>
								<ArrowUp aria-hidden="true" size={20} strokeWidth={1.5} />
							</button>
							<button
								type="button"
								class="icon-button"
								data-move-down
								aria-label={`Move “${item.text}” down`}
								disabled={index === items.length - 1 || isItemBusy(item.id)}
								onclick={() => void moveItem(item, 'down')}
							>
								<ArrowDown aria-hidden="true" size={20} strokeWidth={1.5} />
							</button>
							<button
								type="button"
								class="icon-button delete-button"
								aria-label={`Delete “${item.text}”`}
								disabled={isItemBusy(item.id)}
								onclick={() => void deleteItem(item, index)}
							>
								<Trash2 aria-hidden="true" size={20} strokeWidth={1.5} />
							</button>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if !readOnly}
		<form
			class="checklist-add"
			novalidate
			onsubmit={(event) => {
				event.preventDefault();
				void addItem();
			}}
		>
			<input
				bind:this={addInput}
				class="checklist-add-input"
				bind:value={addDraft}
				type="text"
				autocomplete="off"
				placeholder="Add a checklist item…"
				aria-label="Add a checklist item"
				aria-invalid={addError ? 'true' : undefined}
				aria-describedby={addError ? 'checklist-add-error' : undefined}
				disabled={adding}
				oninput={() => {
					if (addError) addError = null;
				}}
			/>
			<button type="submit" class="checklist-add-button" disabled={adding}>
				{adding ? 'Adding…' : 'Add'}
			</button>
		</form>
		{#if addError}
			<p id="checklist-add-error" class="field-error" role="alert">
				<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
				<span>{addError}</span>
			</p>
		{/if}
	{/if}

	{#if listError}
		<p class="field-error" role="alert">
			<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
			<span>{listError}</span>
		</p>
	{/if}
</section>

<style>
	.checklist-section {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}

	.checklist-heading-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.field-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.checklist-progress {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		white-space: nowrap;
	}

	.checklist-empty {
		color: var(--ink-muted);
		font-size: 0.875rem;
		line-height: 1.5;
	}

	.checklist-list {
		display: flex;
		flex-direction: column;
		min-width: 0;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: var(--paper-raised);
		overflow: hidden;
	}

	.checklist-row {
		display: flex;
		align-items: flex-start;
		gap: 4px;
		min-width: 0;
		padding: 3px 4px 3px 2px;
		border-bottom: 1px solid var(--rule);
	}

	.checklist-row:last-child {
		border-bottom: 0;
	}

	.checklist-check-wrap {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 34px;
		height: 36px;
		cursor: pointer;
	}

	.checklist-check {
		width: 18px;
		height: 18px;
		margin: 0;
		accent-color: var(--green);
		cursor: pointer;
	}

	.checklist-check:disabled {
		cursor: default;
		opacity: 0.75;
	}

	.checklist-main {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}

	.checklist-input {
		width: 100%;
		height: 36px;
		padding: 0 6px;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		background-color: transparent;
		color: var(--ink);
		font-size: 0.875rem;
		line-height: 1.4;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out);
	}

	.checklist-input:hover {
		border-color: var(--rule);
		background-color: var(--paper);
	}

	.checklist-input:focus-visible {
		border-color: var(--rule-strong);
		background-color: var(--paper);
	}

	.checklist-input.is-done {
		color: var(--ink-muted);
		text-decoration: line-through;
		text-decoration-thickness: 1px;
	}

	.checklist-input[aria-invalid='true'] {
		border-color: var(--red);
	}

	.checklist-input:disabled {
		opacity: 0.7;
	}

	.checklist-text {
		flex: 1;
		min-width: 0;
		padding: 8px 6px;
		color: var(--ink);
		font-size: 0.875rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	.checklist-text.is-done {
		color: var(--ink-muted);
		text-decoration: line-through;
		text-decoration-thickness: 1px;
	}

	.checklist-actions {
		display: flex;
		align-items: center;
		flex-shrink: 0;
		gap: 1px;
	}

	.icon-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 36px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: var(--ink-muted);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.icon-button:hover:not(:disabled) {
		background-color: var(--paper-inset);
		color: var(--ink);
	}

	.icon-button:disabled {
		cursor: not-allowed;
		opacity: 0.4;
	}

	.delete-button:hover:not(:disabled) {
		background-color: var(--red-soft);
		color: var(--red);
	}

	.checklist-add {
		display: flex;
		gap: 8px;
	}

	.checklist-add-input {
		flex: 1;
		min-width: 0;
		height: 40px;
		padding: 0 12px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink);
		font-size: 0.875rem;
		line-height: 1.4;
	}

	.checklist-add-input::placeholder {
		color: var(--ink-muted);
	}

	.checklist-add-input[aria-invalid='true'] {
		border-color: var(--red);
	}

	.checklist-add-input:disabled {
		opacity: 0.7;
	}

	.checklist-add-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		height: 40px;
		padding: 0 14px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.checklist-add-button:hover:not(:disabled) {
		background-color: var(--paper-inset);
		color: var(--ink);
	}

	.checklist-add-button:disabled {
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

	@media (max-width: 767px) {
		.checklist-check-wrap {
			width: 36px;
			height: 40px;
		}

		.checklist-input {
			height: 40px;
		}

		.icon-button {
			width: 36px;
			height: 40px;
		}

		.checklist-add-input,
		.checklist-add-button {
			min-height: 44px;
		}
	}
</style>
