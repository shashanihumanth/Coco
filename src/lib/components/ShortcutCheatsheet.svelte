<script lang="ts">
	import { tick } from 'svelte';
	import { X } from '@lucide/svelte';
	import { SHORTCUT_SECTIONS } from '#lib/domain/shortcuts';

	interface Props {
		open: boolean;
		onClose: (restoreFocus?: boolean) => void;
	}

	let { open, onClose }: Props = $props();

	let closeButton: HTMLButtonElement | undefined = $state();

	$effect(() => {
		if (open) {
			void tick().then(() => closeButton?.focus());
		}
	});

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onClose(true);
			return;
		}
		if (event.key === 'Tab') {
			event.preventDefault();
			closeButton?.focus();
		}
	}
</script>

{#if open}
	<div class="overlay" data-overlay-open="true">
		<button
			type="button"
			class="scrim"
			tabindex="-1"
			aria-hidden="true"
			onclick={() => onClose(true)}
		></button>
		<div
			class="cheatsheet"
			role="dialog"
			aria-modal="true"
			aria-labelledby="shortcut-cheatsheet-title"
			tabindex="-1"
			onkeydown={handleKeydown}
		>
			<header class="cheatsheet-header">
				<div>
					<h2 id="shortcut-cheatsheet-title" class="cheatsheet-title">Keyboard shortcuts</h2>
					<p class="cheatsheet-copy">Press these keys anywhere outside a text field.</p>
				</div>
				<button
					bind:this={closeButton}
					type="button"
					class="cheatsheet-close"
					aria-label="Close keyboard shortcuts"
					onclick={() => onClose(true)}
				>
					<X aria-hidden="true" size={20} strokeWidth={1.5} />
				</button>
			</header>

			<div class="cheatsheet-body">
				{#each SHORTCUT_SECTIONS as section (section.title)}
					<section class="cheatsheet-section" aria-labelledby={`shortcuts-${section.title}`}>
						<h3 id={`shortcuts-${section.title}`} class="cheatsheet-section-title">
							{section.title}
						</h3>
						<dl class="cheatsheet-list">
							{#each section.entries as entry (entry.label)}
								<div class="cheatsheet-row">
									<dt class="cheatsheet-label">{entry.label}</dt>
									<dd class="cheatsheet-keys">
										{#each entry.keys as key (key)}
											<kbd class="keycap">{key}</kbd>
										{/each}
									</dd>
								</div>
							{/each}
						</dl>
					</section>
				{/each}
			</div>
		</div>
	</div>
{/if}

<style>
	.overlay {
		position: fixed;
		inset: 0;
		z-index: 70;
		display: flex;
		align-items: flex-start;
		justify-content: center;
		padding: 12vh 16px 16px;
	}

	.scrim {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		background-color: rgba(20, 15, 10, 0.42);
		animation: scrim-in var(--motion-base) var(--ease-out) both;
	}

	.cheatsheet {
		position: relative;
		display: flex;
		flex-direction: column;
		width: min(560px, 100%);
		max-height: min(78dvh, 640px);
		overflow: hidden;
		background-color: var(--paper-raised);
		border: 1px solid var(--rule-strong);
		border-radius: 12px;
		box-shadow: var(--shadow-drawer);
		animation: cheatsheet-in var(--motion-base) var(--ease-out) both;
	}

	.cheatsheet-header {
		display: flex;
		flex-shrink: 0;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		padding: 20px 20px 16px;
		border-bottom: 1px solid var(--rule);
	}

	.cheatsheet-title {
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.75rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.015em;
		color: var(--ink);
	}

	.cheatsheet-copy {
		margin-top: 4px;
		color: var(--ink-soft);
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	.cheatsheet-close {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		padding: 0;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink-soft);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.cheatsheet-close:hover {
		background-color: var(--paper-inset);
		color: var(--ink);
	}

	.cheatsheet-body {
		flex: 1;
		min-height: 0;
		padding: 16px 20px 20px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.cheatsheet-section + .cheatsheet-section {
		margin-top: 18px;
		padding-top: 16px;
		border-top: 1px solid var(--rule);
	}

	.cheatsheet-section-title {
		margin-bottom: 8px;
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.cheatsheet-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
	}

	.cheatsheet-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 36px;
		padding: 4px 0;
	}

	.cheatsheet-label {
		color: var(--ink);
		font-size: 0.875rem;
		line-height: 1.4;
	}

	.cheatsheet-keys {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		gap: 4px;
		margin: 0;
	}

	@keyframes scrim-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes cheatsheet-in {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (max-width: 767px) {
		.overlay {
			padding: 12px;
		}

		.cheatsheet {
			width: 100%;
			max-height: calc(100dvh - 24px);
		}

		.cheatsheet-header {
			padding: 16px 16px 12px;
		}

		.cheatsheet-body {
			padding: 14px 16px 16px;
		}

		.cheatsheet-close {
			width: 40px;
			height: 40px;
		}
	}
</style>
