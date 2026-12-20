<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { Menu, Plus } from '@lucide/svelte';
	import AppSidebar from '#lib/components/AppSidebar.svelte';
	import DetailsPanel from '#lib/components/DetailsPanel.svelte';
	import EmptyInbox from '#lib/components/EmptyInbox.svelte';
	import QuickAdd from '#lib/components/QuickAdd.svelte';
	import { validateTaskTitle } from '#lib/domain/task-title';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let sidebarOpen = $state(false);
	let menuButton: HTMLButtonElement | undefined = $state();
	let newTaskButton: HTMLButtonElement | undefined = $state();
	let quickAddInput: HTMLInputElement | undefined = $state();

	let quickAddOpen = $state(false);
	let draft = $state('');
	let captureError = $state<string | null>(null);
	let saving = $state(false);
	let selectedTaskId = $state<number | null>(null);

	const selectedTask = $derived(data.inbox.find((task) => task.id === selectedTaskId) ?? null);

	async function closeSidebar() {
		sidebarOpen = false;
		await tick();
		if (menuButton && menuButton.offsetParent !== null) {
			menuButton.focus();
		}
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

	function openQuickAdd() {
		quickAddOpen = true;
		captureError = null;
		void tick().then(() => quickAddInput?.focus());
	}

	function closeQuickAdd() {
		quickAddOpen = false;
		draft = '';
		captureError = null;
		void tick().then(() => newTaskButton?.focus());
	}

	function clearCaptureError() {
		if (captureError) {
			captureError = null;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;

		// Shortcuts never fire while the owner is typing in a field.
		if (isTypingTarget(event.target)) return;

		if (event.key === 'Escape' && sidebarOpen) {
			event.preventDefault();
			void closeSidebar();
			return;
		}

		if ((event.key === 'n' || event.key === 'N') && !event.repeat) {
			event.preventDefault();
			openQuickAdd();
		} else if (event.key === 'Escape' && quickAddOpen) {
			event.preventDefault();
			closeQuickAdd();
		}
	}

	async function captureTask() {
		if (saving) return;

		const validation = validateTaskTitle(draft);
		if (!validation.ok) {
			captureError = validation.message;
			return;
		}

		saving = true;
		try {
			const response = await fetch('/api/tasks', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ title: validation.title })
			});
			const payload = await response.json();

			if (!response.ok) {
				captureError =
					payload?.error?.fields?.title ??
					payload?.error?.message ??
					'Coco could not save that Task.';
				return;
			}

			draft = '';
			captureError = null;
			await invalidateAll();
			await tick();
			quickAddInput?.focus();
		} catch {
			captureError = 'Coco could not reach the server. Try again.';
		} finally {
			saving = false;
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
	<title>Inbox · Coco</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<a class="skip-link" href="#main-content">Skip to content</a>

<div class="app-shell">
	<AppSidebar open={sidebarOpen} onClose={() => void closeSidebar()} />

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
				<h1 class="view-title">Inbox</h1>
			</div>
			<div class="topbar-right">
				<p class="view-count" aria-label={`${data.inbox.length} open Tasks`}>
					{data.inbox.length} open
				</p>
				<button
					bind:this={newTaskButton}
					type="button"
					class="new-task-button"
					aria-label="New Task"
					aria-expanded={quickAddOpen}
					aria-controls="quick-add"
					onclick={openQuickAdd}
				>
					<Plus size={18} aria-hidden="true" />
					<span class="new-task-label">New Task</span>
					<kbd class="keycap new-task-key">n</kbd>
				</button>
			</div>
		</header>

		<main id="main-content" class="main-content" tabindex="-1">
			<section
				id="quick-add"
				class="quick-add-region"
				aria-label="Capture a Task"
				hidden={!quickAddOpen}
			>
				<QuickAdd
					bind:title={draft}
					bind:input={quickAddInput}
					error={captureError}
					{saving}
					onSubmit={() => void captureTask()}
					onClose={closeQuickAdd}
					onDraftChange={clearCaptureError}
				/>
			</section>

			{#if data.inbox.length === 0}
				<EmptyInbox />
			{:else}
				<ul class="task-list" aria-label="Inbox Tasks">
					{#each data.inbox as task (task.id)}
						<li>
							<button
								type="button"
								class="task-row"
								class:is-selected={selectedTaskId === task.id}
								onclick={() => (selectedTaskId = task.id)}
							>
								<span class="task-title">{task.title}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</main>
	</div>

	<DetailsPanel task={selectedTask} />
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

	.new-task-button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 40px;
		padding: 0 12px;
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

	.new-task-button:hover {
		background-color: var(--terracotta-deep);
		border-color: var(--terracotta-deep);
	}

	.new-task-key {
		border-color: color-mix(in srgb, var(--terracotta-ink) 35%, transparent);
		background-color: color-mix(in srgb, var(--terracotta-ink) 12%, transparent);
		box-shadow: none;
		color: var(--terracotta-ink);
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

	.quick-add-region {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.quick-add-region[hidden] {
		display: none;
	}

	.task-list {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.task-row {
		display: flex;
		align-items: center;
		width: 100%;
		height: var(--row-height);
		padding: 0 8px;
		border: 0;
		border-bottom: 1px solid var(--rule);
		border-radius: var(--radius-xs, 5px);
		background-color: transparent;
		text-align: left;
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.task-row:hover {
		background-color: var(--paper-raised);
	}

	.task-row.is-selected {
		background-color: var(--terracotta-soft);
	}

	.task-title {
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 500;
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

		.new-task-label,
		.new-task-key {
			display: none;
		}

		.new-task-button {
			width: 40px;
			padding: 0;
			justify-content: center;
		}
	}
</style>
