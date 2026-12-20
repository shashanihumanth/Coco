<script lang="ts">
	import { onMount, tick, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Menu, Search as SearchIcon } from '@lucide/svelte';
	import type { ViewId } from '#lib/domain/last-view';
	import { gotoPathForKey } from '#lib/domain/shortcuts';
	import {
		resolveTheme,
		toggleThemePreference,
		type EffectiveTheme,
		type ThemePreference
	} from '#lib/domain/theme';
	import type { SidebarAreaView } from '#lib/domain/view-types';
	import type { TagRecord } from '#lib/server/repositories/tags';
	import { beginGChord, endGChord, isGChordPending, requestNewTask } from '#lib/shortcuts-runtime';
	import { applyThemePreference, persistThemePreference, readThemePreference } from '#lib/theme';
	import AppSidebar from './AppSidebar.svelte';
	import CommandPalette from './CommandPalette.svelte';
	import ShortcutCheatsheet from './ShortcutCheatsheet.svelte';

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
	let paletteOpen = $state(false);
	let paletteTrigger: HTMLButtonElement | undefined = $state();
	let previousFocus: HTMLElement | null = null;
	let cheatsheetOpen = $state(false);
	let cheatsheetPreviousFocus: HTMLElement | null = null;
	let themePreference = $state<ThemePreference>('system');
	let systemDark = $state(false);

	const effectiveTheme: EffectiveTheme = $derived(resolveTheme(themePreference, systemDark));

	onMount(() => {
		themePreference = readThemePreference();
		applyThemePreference(themePreference);
		const media = window.matchMedia('(prefers-color-scheme: dark)');
		systemDark = media.matches;
		const onChange = (event: MediaQueryListEvent) => {
			systemDark = event.matches;
		};
		media.addEventListener('change', onChange);
		return () => media.removeEventListener('change', onChange);
	});

	function openPalette() {
		previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		paletteOpen = true;
	}

	function closePalette(restoreFocus = true) {
		paletteOpen = false;
		const target = previousFocus;
		previousFocus = null;
		if (!restoreFocus) return;
		void tick().then(() => {
			if (target && target.isConnected) {
				target.focus();
			} else {
				paletteTrigger?.focus();
			}
		});
	}

	function toggleTheme() {
		const next = toggleThemePreference(themePreference, systemDark);
		themePreference = next;
		applyThemePreference(next);
		persistThemePreference(next);
	}

	function startNewTask() {
		if (!requestNewTask()) {
			void goto(resolve('/'));
		}
	}

	function openCheatsheet() {
		cheatsheetPreviousFocus =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;
		cheatsheetOpen = true;
	}

	function closeCheatsheet(restoreFocus = true) {
		cheatsheetOpen = false;
		const target = cheatsheetPreviousFocus;
		cheatsheetPreviousFocus = null;
		if (!restoreFocus) return;
		void tick().then(() => {
			if (target && target.isConnected) target.focus();
		});
	}

	function isTypingTarget(target: EventTarget | null): boolean {
		const element = target as HTMLElement | null;
		if (!element || typeof element.tagName !== 'string') return false;
		return (
			element.tagName === 'INPUT' ||
			element.tagName === 'TEXTAREA' ||
			element.tagName === 'SELECT' ||
			element.isContentEditable
		);
	}

	function navigateShortcut(target: string) {
		if (target === '/') void goto(resolve('/'));
		else if (target === '/today') void goto(resolve('/today'));
		else if (target === '/upcoming') void goto(resolve('/upcoming'));
		else if (target === '/all-tasks') void goto(resolve('/all-tasks'));
		else if (target === '/completed') void goto(resolve('/completed'));
	}

	async function closeSidebar() {
		sidebarOpen = false;
		await tick();
		if (menuButton && menuButton.offsetParent !== null) {
			menuButton.focus();
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey) {
			event.preventDefault();
			if (paletteOpen) {
				closePalette(true);
			} else {
				openPalette();
			}
			return;
		}
		if (event.defaultPrevented) return;
		if (paletteOpen || cheatsheetOpen) return;
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === 'Escape') {
			endGChord();
			if (sidebarOpen) {
				event.preventDefault();
				void closeSidebar();
			}
			return;
		}
		if (isTypingTarget(event.target)) {
			endGChord();
			return;
		}
		if (event.key === 'g' && !event.repeat && !event.shiftKey) {
			event.preventDefault();
			beginGChord();
			return;
		}
		if (isGChordPending()) {
			const target = event.key.length === 1 ? gotoPathForKey(event.key) : null;
			endGChord();
			event.preventDefault();
			if (target) {
				navigateShortcut(target);
			}
			return;
		}
		if (event.repeat) return;
		const key = event.key;
		if (key === 'n' || key === 'N') {
			event.preventDefault();
			startNewTask();
		} else if (key === '?' || (key === '/' && event.shiftKey)) {
			event.preventDefault();
			openCheatsheet();
		} else if (key === '/') {
			event.preventDefault();
			if (page.url.pathname !== '/search') {
				void goto(resolve('/search'));
			}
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
		onOpenShortcuts={openCheatsheet}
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
				<button
					bind:this={paletteTrigger}
					type="button"
					class="command-button"
					aria-label="Open command palette"
					aria-haspopup="dialog"
					onclick={openPalette}
				>
					<SearchIcon size={18} aria-hidden="true" />
					<span class="command-label">Jump to…</span>
					<kbd class="keycap command-key">Ctrl K</kbd>
				</button>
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

<CommandPalette
	open={paletteOpen}
	{areas}
	{tags}
	{effectiveTheme}
	onClose={closePalette}
	onToggleTheme={toggleTheme}
	onNewTask={startNewTask}
/>

<ShortcutCheatsheet open={cheatsheetOpen} onClose={closeCheatsheet} />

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

	.command-button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 40px;
		padding: 0 10px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		font-size: 0.875rem;
		font-weight: 500;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.command-button:hover {
		background-color: var(--paper-inset);
		border-color: var(--rule);
		color: var(--ink);
	}

	.command-button :global(svg) {
		flex-shrink: 0;
	}

	.command-key {
		height: 22px;
		min-width: 0;
		padding: 0 6px;
		font-size: 0.6875rem;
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

		.topbar-left {
			gap: 8px;
		}

		.view-title {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.command-button {
			width: 40px;
			padding: 0;
			justify-content: center;
		}

		.command-label,
		.command-key {
			display: none;
		}

		.main-content {
			padding: 24px 16px;
		}
	}
</style>
