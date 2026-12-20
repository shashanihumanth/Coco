<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { Menu } from '@lucide/svelte';
	import type { ViewId } from '#lib/domain/last-view';
	import type { SidebarAreaView } from '#lib/domain/view-types';
	import type { TagRecord } from '#lib/server/repositories/tags';
	import AppSidebar from './AppSidebar.svelte';

	interface Props {
		current: ViewId | 'area' | 'project' | 'tag' | 'search';
		currentId?: number;
		areas?: SidebarAreaView[];
		currentTagId?: number | null;
		tags?: TagRecord[];
		title: string;
		countText: string;
		countAriaLabel: string;
		actions?: Snippet;
		panel?: Snippet;
		children: Snippet;
	}

	let {
		current,
		currentId,
		areas = [],
		currentTagId = null,
		tags = [],
		title,
		countText,
		countAriaLabel,
		actions,
		panel,
		children
	}: Props = $props();

	let sidebarOpen = $state(false);
	let menuButton: HTMLButtonElement | undefined = $state();

	async function closeSidebar() {
		sidebarOpen = false;
		await tick();
		if (menuButton && menuButton.offsetParent !== null) {
			menuButton.focus();
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === 'Escape' && sidebarOpen) {
			event.preventDefault();
			void closeSidebar();
		}
	}

	$effect(() => {
		if (sidebarOpen) {
			const target = document.querySelector<HTMLElement>(
				'#app-sidebar a[aria-current="page"], #app-sidebar a, #app-sidebar button'
			);
			target?.focus();
		}
	});
</script>

<svelte:head>
	<title>{title} · Coco</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<a class="skip-link" href="#main-content">Skip to content</a>

<div class="app-shell">
	<AppSidebar
		{current}
		{currentId}
		{areas}
		{currentTagId}
		{tags}
		open={sidebarOpen}
		onClose={() => void closeSidebar()}
	/>

	{#if sidebarOpen}
		<button
			type="button"
			class="scrim"
			tabindex="-1"
			aria-hidden="true"
			onclick={() => void closeSidebar()}
		></button>
	{/if}

	<div class="workspace">
		<header class="topbar">
			<div class="topbar-left">
				<button
					bind:this={menuButton}
					type="button"
					class="menu-button"
					aria-label="Open navigation"
					aria-controls="app-sidebar"
					aria-expanded={sidebarOpen}
					onclick={() => (sidebarOpen = true)}
				>
					<Menu size={20} aria-hidden="true" />
				</button>
				<h1 class="view-title">{title}</h1>
			</div>
			<div class="topbar-right">
				<p class="view-count" aria-label={countAriaLabel}>{countText}</p>
				{@render actions?.()}
			</div>
		</header>

		<main id="main-content" class="main-content" tabindex="-1">
			{@render children()}
		</main>
	</div>

	{@render panel?.()}
</div>

<style>
	.skip-link {
		position: fixed;
		top: 8px;
		left: 8px;
		z-index: 60;
		padding: 8px 12px;
		background-color: var(--paper-raised);
		color: var(--ink);
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		font-size: 0.875rem;
		font-weight: 600;
		transform: translateY(-200%);
		transition: transform var(--motion-fast) var(--ease-out);
	}

	.skip-link:focus {
		transform: translateY(0);
	}

	.app-shell {
		display: flex;
		width: 100%;
		height: 100dvh;
		overflow: hidden;
		background-color: var(--paper);
	}

	.workspace {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		height: 100dvh;
	}

	.topbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		flex-shrink: 0;
		min-height: 81px;
		padding: 16px 24px;
		border-bottom: 1px solid var(--rule);
		background-color: var(--paper);
	}

	.topbar-left {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
	}

	.topbar-right {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-shrink: 0;
	}

	.menu-button {
		display: none;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 40px;
		height: 40px;
		padding: 0;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.menu-button:hover {
		background-color: var(--paper-inset);
		color: var(--ink);
	}

	.view-title {
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: clamp(1.75rem, 4vw, 2.5rem);
		font-weight: 400;
		line-height: 1;
		letter-spacing: -0.02em;
		color: var(--ink);
	}

	.view-count {
		flex-shrink: 0;
		padding: 5px 10px;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}

	.main-content {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 24px;
		min-height: 0;
		padding: 32px 24px;
		overflow-y: auto;
	}

	.main-content:focus {
		outline: none;
	}

	.scrim {
		position: fixed;
		inset: 0;
		z-index: 30;
		display: none;
		padding: 0;
		border: 0;
		background-color: rgba(20, 15, 10, 0.42);
		animation: scrim-in var(--motion-base) var(--ease-out) both;
	}

	@keyframes scrim-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@media (max-width: 767px) {
		.menu-button {
			display: inline-flex;
		}

		.scrim {
			display: block;
		}

		.topbar {
			min-height: 68px;
			padding: 12px 16px;
		}

		.main-content {
			padding: 24px 16px;
		}
	}
</style>
