<script lang="ts">
	import { CalendarDays, CircleAlert, X } from '@lucide/svelte';
	import { formatDueDateLabel } from '#lib/domain/due-date';

	interface Props {
		title?: string;
		error?: string | null;
		saving?: boolean;
		defaultLabel?: string | null;
		parsedDueDate?: string | null;
		parsedDueTime?: string | null;
		onSubmit?: () => void;
		onClose?: () => void;
		onDraftChange?: () => void;
		onRemoveParsedDue?: () => void;
		input?: HTMLInputElement | undefined;
	}

	let {
		title = $bindable(''),
		error = null,
		saving = false,
		defaultLabel = null,
		parsedDueDate = null,
		parsedDueTime = null,
		onSubmit = () => {},
		onClose = () => {},
		onDraftChange = () => {},
		onRemoveParsedDue = () => {},
		input = $bindable()
	}: Props = $props();

	const dueLabel = $derived(
		parsedDueDate ? formatDueDateLabel(parsedDueDate, parsedDueTime, new Date()) : ''
	);

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onClose();
		}
	}
</script>

<form
	class="quick-add"
	novalidate
	onsubmit={(event) => {
		event.preventDefault();
		onSubmit();
	}}
>
	<div class="quick-add-row">
		<label class="sr-only" for="quick-add-title">Task title</label>
		<input
			id="quick-add-title"
			bind:this={input}
			bind:value={title}
			class="quick-add-input"
			type="text"
			placeholder="Capture a Task…"
			autocomplete="off"
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? 'quick-add-error' : 'quick-add-hint'}
			onkeydown={handleKeydown}
			oninput={onDraftChange}
		/>
		<button type="submit" class="add-button" disabled={saving}>
			{saving ? 'Saving…' : 'Add Task'}
		</button>
	</div>

	{#if parsedDueDate}
		<div class="quick-add-chips" aria-label="Parsed due date">
			<span class="due-chip">
				<CalendarDays aria-hidden="true" size={20} strokeWidth={1.5} />
				<span class="due-chip-label">{dueLabel}</span>
				<button
					type="button"
					class="due-chip-remove"
					aria-label="Remove due date"
					onclick={onRemoveParsedDue}
				>
					<X aria-hidden="true" size={20} strokeWidth={1.5} />
				</button>
			</span>
		</div>
	{/if}

	{#if error}
		<p class="quick-add-error" id="quick-add-error" role="alert">
			<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
			<span>{error}</span>
		</p>
	{:else}
		<p class="quick-add-hint" id="quick-add-hint">
			<kbd class="keycap">Enter</kbd>
			<span>to save</span>
			<span class="hint-sep" aria-hidden="true">·</span>
			<kbd class="keycap">Esc</kbd>
			<span>to close</span>
			{#if defaultLabel}
				<span class="hint-sep" aria-hidden="true">·</span>
				<span class="quick-add-default">{defaultLabel}</span>
			{/if}
		</p>
	{/if}
</form>

<style>
	.quick-add {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		background-color: var(--paper-raised);
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 8px);
		box-shadow: var(--shadow-paper);
	}

	.quick-add-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.quick-add-input {
		flex: 1;
		min-width: 0;
		height: 40px;
		padding: 0 12px;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm, 8px);
		background-color: var(--paper);
		color: var(--ink);
		font-size: 0.9375rem;
	}

	.quick-add-input::placeholder {
		color: var(--ink-muted);
	}

	.quick-add-input[aria-invalid='true'] {
		border-color: var(--red);
	}

	.add-button {
		flex-shrink: 0;
		height: 40px;
		padding: 0 16px;
		border: 1px solid transparent;
		border-radius: var(--radius-sm, 8px);
		background-color: var(--terracotta);
		color: var(--terracotta-ink);
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.add-button:hover:not(:disabled) {
		background-color: var(--terracotta-deep);
	}

	.add-button:disabled {
		cursor: not-allowed;
		opacity: 0.6;
	}

	.quick-add-error {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--red);
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	.quick-add-hint {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--ink-muted);
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	.hint-sep {
		opacity: 0.7;
	}

	.quick-add-default {
		color: var(--ink-muted);
		font-weight: 500;
	}

	.quick-add-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.due-chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 30px;
		padding: 1px 3px 1px 10px;
		border: 1px solid color-mix(in srgb, var(--terracotta) 32%, var(--rule));
		border-radius: 999px;
		background-color: var(--terracotta-soft);
		color: var(--terracotta-deep);
		font-size: 0.8125rem;
		font-weight: 500;
		line-height: 1.2;
	}

	.due-chip-label {
		white-space: nowrap;
	}

	.due-chip-remove {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background-color: transparent;
		color: inherit;
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.due-chip-remove:hover {
		background-color: color-mix(in srgb, var(--terracotta) 16%, transparent);
	}

	@media (max-width: 480px) {
		.quick-add-row {
			flex-wrap: wrap;
		}

		.add-button {
			flex: 1;
		}
	}

	@media (max-width: 767px) {
		.due-chip {
			min-height: 36px;
		}

		.due-chip-remove {
			width: 32px;
			height: 32px;
		}
	}
</style>
