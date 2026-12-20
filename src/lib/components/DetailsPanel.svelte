<script lang="ts">
	import { PanelRight } from '@lucide/svelte';

	interface SelectedTask {
		id: number;
		title: string;
	}

	let { task = null }: { task?: SelectedTask | null } = $props();
</script>

<aside class="detail-panel" aria-label="Task details">
	<div class="detail-header">
		<span class="detail-label">Details</span>
	</div>
	{#if task}
		<div class="detail-selected">
			<h2 class="detail-title">{task.title}</h2>
			<p class="detail-copy">An open Task in the Inbox.</p>
		</div>
	{:else}
		<div class="detail-empty">
			<PanelRight size={22} aria-hidden="true" />
			<h2 class="detail-title">Nothing selected</h2>
			<p class="detail-copy">Select a Task to open its Note, Checklist and due date here.</p>
		</div>
	{/if}
</aside>

<style>
	.detail-panel {
		display: none;
		flex-direction: column;
		flex-shrink: 0;
		width: var(--detail-width);
		height: 100dvh;
		background-color: var(--paper-detail);
		border-left: 1px solid var(--rule);
	}

	.detail-header {
		display: flex;
		align-items: center;
		height: 81px;
		padding: 0 24px;
		border-bottom: 1px solid var(--rule);
	}

	.detail-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.detail-empty,
	.detail-selected {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		padding: 32px;
		color: var(--ink-muted);
		text-align: center;
	}

	.detail-title {
		margin-top: 4px;
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink-soft);
	}

	.detail-copy {
		max-width: 26ch;
		font-size: 0.875rem;
		line-height: 1.5;
		color: var(--ink-muted);
	}

	@media (min-width: 1024px) {
		.detail-panel {
			display: flex;
		}
	}
</style>
