<script lang="ts">
	import { Plus } from '@lucide/svelte';
	import CoconutMark from './CoconutMark.svelte';

	interface Props {
		areaName: string;
		onCreate?: () => void;
	}

	let { areaName, onCreate = () => {} }: Props = $props();
</script>

<section class="empty-card" aria-labelledby="empty-area-title">
	<div class="empty-mark">
		<CoconutMark size={46} />
	</div>
	<h2 id="empty-area-title" class="empty-title">No Projects yet.</h2>
	<p class="empty-copy">
		Projects hold the Tasks for {areaName}. Create one to give this Area's work a home.
	</p>
	<button type="button" class="empty-action" onclick={() => onCreate()}>
		<Plus aria-hidden="true" size={20} strokeWidth={1.5} />
		<span>Create a Project</span>
	</button>
</section>

<style>
	.empty-card {
		width: 100%;
		max-width: 520px;
		margin: auto;
		padding: 32px 32px 28px;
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
		max-width: 44ch;
		margin: 12px auto 0;
		color: var(--ink-soft);
		font-size: 0.9375rem;
		line-height: 1.55;
	}

	.empty-action {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 40px;
		margin-top: 24px;
		padding: 0 16px;
		border: 1px solid var(--terracotta);
		border-radius: 8px;
		background-color: var(--terracotta);
		color: var(--terracotta-ink);
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out);
	}

	.empty-action:hover {
		border-color: var(--terracotta-deep);
		background-color: var(--terracotta-deep);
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
			padding: 24px 20px;
		}

		.empty-title {
			font-size: 1.75rem;
		}
	}
</style>
