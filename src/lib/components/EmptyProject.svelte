<script lang="ts">
	import CoconutMark from './CoconutMark.svelte';

	interface Props {
		projectName: string;
		hasCompleted?: boolean;
	}

	let { projectName, hasCompleted = false }: Props = $props();
</script>

<section class="empty-card" aria-labelledby="empty-project-title">
	<div class="empty-mark">
		<CoconutMark size={46} />
	</div>
	<h2 id="empty-project-title" class="empty-title">No open Tasks.</h2>
	<p class="empty-copy">
		{#if hasCompleted}
			Everything in this Project is Completed. Press <kbd class="keycap">n</kbd> to capture a new
			Task in {projectName}.
		{:else}
			Press <kbd class="keycap">n</kbd> to capture a Task in {projectName}. It lands at the end of
			this Project's list.
		{/if}
	</p>
	<ul class="hints" aria-label="Shortcut hints">
		<li>
			<kbd class="keycap">n</kbd>
			<span>New Task</span>
		</li>
		<li>
			<kbd class="keycap">Esc</kbd>
			<span>Close quick-add</span>
		</li>
	</ul>
</section>

<style>
	.empty-card {
		width: 100%;
		max-width: 520px;
		margin: 8px auto 0;
		padding: 36px 32px 28px;
		background-color: var(--paper-raised);
		border: 1px solid var(--rule);
		border-radius: 12px;
		box-shadow: var(--shadow-paper);
		text-align: center;
		animation: settle var(--motion-slow) var(--ease-out) both;
	}

	.empty-mark {
		display: flex;
		justify-content: center;
		margin-bottom: 14px;
		transform: rotate(-3deg);
	}

	.empty-title {
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 2rem;
		font-weight: 400;
		line-height: 1.1;
		letter-spacing: -0.015em;
		color: var(--ink);
	}

	.empty-copy {
		max-width: 42ch;
		margin: 12px auto 0;
		color: var(--ink-soft);
		font-size: 0.9375rem;
		line-height: 1.55;
	}

	.empty-copy :global(.keycap) {
		vertical-align: 1px;
		margin: 0 2px;
	}

	.hints {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 10px 20px;
		margin-top: 24px;
		padding-top: 20px;
		border-top: 1px solid var(--rule);
	}

	.hints li {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--ink-muted);
		font-size: 0.8125rem;
		line-height: 1.3;
	}

	@keyframes settle {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (max-width: 480px) {
		.empty-card {
			padding: 28px 20px 22px;
		}

		.empty-title {
			font-size: 1.75rem;
		}

		.hints {
			gap: 10px 14px;
		}
	}
</style>
