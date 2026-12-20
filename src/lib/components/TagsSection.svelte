<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { CircleAlert, X } from '@lucide/svelte';
	import { EMPTY_TAG_NAME_MESSAGE, validateTagName } from '#lib/domain/tags';
	import type { TagRecord } from '#lib/server/repositories/tags';

	interface Props {
		taskId: number;
		tags: TagRecord[];
		readOnly?: boolean;
	}

	let { taskId, tags, readOnly = false }: Props = $props();

	let draft = $state('');
	let addError = $state<string | null>(null);
	let adding = $state(false);
	let removingIds = $state<Record<number, boolean>>({});
	let listError = $state<string | null>(null);
	let addInput: HTMLInputElement | undefined = $state();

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

	async function addTag() {
		if (adding) return;
		const validation = validateTagName(draft);
		if (!validation.ok) {
			addError = validation.message || EMPTY_TAG_NAME_MESSAGE;
			addInput?.focus();
			return;
		}

		adding = true;
		addError = null;
		listError = null;
		let shouldRefocus = false;
		try {
			const response = await fetch(`/api/tasks/${taskId}/tags`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: validation.name })
			});
			const payload = await readJson(response);
			if (!response.ok) {
				addError = failureMessage(payload, 'Coco could not add that Tag.', 'name');
				return;
			}
			draft = '';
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

	async function removeTag(tag: TagRecord) {
		if (removingIds[tag.id]) return;
		removingIds[tag.id] = true;
		listError = null;
		try {
			const response = await fetch(`/api/tasks/${taskId}/tags/${tag.id}`, {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' }
			});
			const payload = await readJson(response);
			if (!response.ok) {
				listError = failureMessage(payload, 'Coco could not remove that Tag.');
				return;
			}
			await invalidateAll();
			await tick();
			addInput?.focus();
		} catch {
			listError = 'Coco could not reach the server. Try again.';
		} finally {
			delete removingIds[tag.id];
		}
	}
</script>

<section class="detail-section tags-section" aria-labelledby="tags-heading">
	<h3 id="tags-heading" class="field-label">Tags</h3>

	{#if tags.length === 0}
		<p class="tags-empty">
			{readOnly ? 'No Tags on this Task.' : 'No Tags yet. Add one below or type #tag in quick-add.'}
		</p>
	{:else}
		<ul class="tag-list" aria-label="Tags on this Task">
			{#each tags as tag (tag.id)}
				<li>
					<span class="tag-chip">
						<span class="tag-chip-text">#{tag.name}</span>
						{#if !readOnly}
							<button
								type="button"
								class="tag-remove"
								aria-label={`Remove Tag “${tag.name}”`}
								disabled={removingIds[tag.id]}
								onclick={() => void removeTag(tag)}
							>
								<X aria-hidden="true" size={20} strokeWidth={1.5} />
							</button>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	{/if}

	{#if !readOnly}
		<form
			class="tag-add"
			novalidate
			onsubmit={(event) => {
				event.preventDefault();
				void addTag();
			}}
		>
			<input
				bind:this={addInput}
				class="tag-add-input"
				bind:value={draft}
				type="text"
				autocomplete="off"
				placeholder="Add a Tag…"
				aria-label="Add a Tag"
				aria-invalid={addError ? 'true' : undefined}
				aria-describedby={addError ? 'tag-add-error' : undefined}
				disabled={adding}
				oninput={() => {
					if (addError) addError = null;
				}}
			/>
			<button type="submit" class="tag-add-button" disabled={adding}>
				{adding ? 'Adding…' : 'Add Tag'}
			</button>
		</form>
		{#if addError}
			<p id="tag-add-error" class="field-error" role="alert">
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
	.tags-section {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}

	.field-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.tags-empty {
		color: var(--ink-muted);
		font-size: 0.875rem;
		line-height: 1.5;
	}

	.tag-list {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		min-width: 0;
	}

	.tag-chip {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		max-width: 100%;
		min-height: 28px;
		padding: 0 4px 0 9px;
		border: 1px solid var(--rule);
		border-radius: var(--radius-xs, 5px);
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1.2;
	}

	.tag-chip:not(:has(.tag-remove)) {
		padding-right: 9px;
	}

	.tag-chip-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--ink-soft);
	}

	.tag-remove {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 24px;
		height: 24px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs, 5px);
		background-color: transparent;
		color: var(--ink-muted);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.tag-remove:hover:not(:disabled) {
		background-color: var(--red-soft);
		color: var(--red);
	}

	.tag-remove:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.tag-add {
		display: flex;
		gap: 8px;
	}

	.tag-add-input {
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

	.tag-add-input::placeholder {
		color: var(--ink-muted);
	}

	.tag-add-input[aria-invalid='true'] {
		border-color: var(--red);
	}

	.tag-add-input:disabled {
		opacity: 0.7;
	}

	.tag-add-button {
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

	.tag-add-button:hover:not(:disabled) {
		background-color: var(--paper-inset);
		color: var(--ink);
	}

	.tag-add-button:disabled {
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
		.tag-chip {
			min-height: 34px;
			padding-left: 10px;
			font-size: 0.875rem;
		}

		.tag-remove {
			width: 32px;
			height: 32px;
		}

		.tag-add-input,
		.tag-add-button {
			min-height: 44px;
		}
	}
</style>
