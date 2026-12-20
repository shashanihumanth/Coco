<script lang="ts">
	import { tick, type Component } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Briefcase,
		CalendarDays,
		CalendarRange,
		CircleCheck,
		Inbox,
		Layers,
		ListChecks,
		Moon,
		Plus,
		Search as SearchIcon,
		Settings,
		Sun,
		Tag as TagIcon,
		X
	} from '@lucide/svelte';
	import type { EffectiveTheme } from '#lib/domain/theme';
	import type { PaletteProjectView, SidebarAreaView } from '#lib/domain/view-types';
	import type { TagRecord } from '#lib/server/repositories/tags';

	interface PaletteTask {
		id: number;
		title: string;
		completedAt: string | null;
	}

	interface SearchResponse {
		ok: true;
		tasks: PaletteTask[];
	}

	interface PaletteItem {
		id: string;
		kind: 'action' | 'task';
		label: string;
		meta: string;
		group: string;
		icon: Component;
		run: () => void | Promise<void>;
	}

	interface ActionSeed {
		id: string;
		label: string;
		meta: string;
		group: string;
		icon: Component;
		keywords?: string;
		run: () => void | Promise<void>;
	}

	interface Props {
		open: boolean;
		areas?: SidebarAreaView[];
		projects?: PaletteProjectView[];
		tags?: TagRecord[];
		effectiveTheme: EffectiveTheme;
		onClose: (restoreFocus?: boolean) => void;
		onToggleTheme: () => void;
		onNewTask: () => void;
	}

	let {
		open,
		areas = [],
		projects = [],
		tags = [],
		effectiveTheme,
		onClose,
		onToggleTheme,
		onNewTask
	}: Props = $props();

	let query = $state('');
	let taskResults = $state<PaletteTask[]>([]);
	let tasksLoading = $state(false);
	let activeIndex = $state(0);
	let input: HTMLInputElement | undefined = $state();
	let dialog: HTMLDivElement | undefined = $state();
	let requestSeq = 0;
	let abortController: AbortController | null = null;

	const trimmedQuery = $derived(query.trim());

	function navigate(path: string) {
		onClose(false);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(path);
	}

	const actionSeeds = $derived.by((): ActionSeed[] => {
		const seeds: ActionSeed[] = [
			{
				id: 'view-inbox',
				label: 'Inbox',
				meta: 'View',
				group: 'Views',
				icon: Inbox,
				keywords: 'home',
				run: () => navigate(resolve('/'))
			},
			{
				id: 'view-today',
				label: 'Today',
				meta: 'View',
				group: 'Views',
				icon: CalendarDays,
				run: () => navigate(resolve('/today'))
			},
			{
				id: 'view-upcoming',
				label: 'Upcoming',
				meta: 'View',
				group: 'Views',
				icon: CalendarRange,
				run: () => navigate(resolve('/upcoming'))
			},
			{
				id: 'view-all-tasks',
				label: 'All Tasks',
				meta: 'View',
				group: 'Views',
				icon: ListChecks,
				keywords: 'every open',
				run: () => navigate(resolve('/all-tasks'))
			},
			{
				id: 'view-completed',
				label: 'Completed',
				meta: 'View',
				group: 'Views',
				icon: CircleCheck,
				keywords: 'done finished',
				run: () => navigate(resolve('/completed'))
			},
			{
				id: 'view-search',
				label: 'Search',
				meta: 'View',
				group: 'Views',
				icon: SearchIcon,
				keywords: 'find',
				run: () => navigate(resolve('/search'))
			},
			{
				id: 'view-settings',
				label: 'Settings',
				meta: 'View',
				group: 'Views',
				icon: Settings,
				keywords: 'appearance theme shortcuts about version preferences',
				run: () => navigate(resolve('/settings'))
			},
			{
				id: 'action-new-task',
				label: 'New Task',
				meta: 'Capture a Task',
				group: 'Actions',
				icon: Plus,
				keywords: 'create add capture',
				run: () => {
					onNewTask();
					onClose(false);
				}
			},
			{
				id: 'action-toggle-theme',
				label: 'Toggle theme',
				meta: `Switch to ${effectiveTheme === 'dark' ? 'light' : 'dark'}`,
				group: 'Actions',
				icon: effectiveTheme === 'dark' ? Sun : Moon,
				keywords: 'appearance dark light',
				run: () => {
					onToggleTheme();
					onClose(false);
				}
			}
		];

		for (const area of areas) {
			seeds.push({
				id: `area-${area.id}`,
				label: area.name,
				meta: 'Area',
				group: 'Areas',
				icon: Layers,
				keywords: 'area',
				run: () => navigate(resolve('/areas/[id]', { id: String(area.id) }))
			});
		}

		for (const project of projects) {
			seeds.push({
				id: `project-${project.id}`,
				label: project.name,
				meta: project.completedAt ? 'Completed Project' : 'Project',
				group: 'Projects',
				icon: Briefcase,
				keywords: project.completedAt ? 'project completed' : 'project',
				run: () => navigate(resolve('/projects/[id]', { id: String(project.id) }))
			});
		}

		for (const tag of tags) {
			seeds.push({
				id: `tag-${tag.id}`,
				label: `#${tag.name}`,
				meta: 'Tag',
				group: 'Tags',
				icon: TagIcon,
				keywords: 'tag',
				run: () => navigate(resolve('/tags/[id]', { id: String(tag.id) }))
			});
		}

		return seeds;
	});

	const filteredActions = $derived.by((): PaletteItem[] => {
		const needle = trimmedQuery.toLowerCase();
		const matching =
			needle.length === 0
				? actionSeeds
				: actionSeeds.filter((seed) => {
						const haystack = `${seed.label} ${seed.keywords ?? ''}`.toLowerCase();
						return haystack.includes(needle);
					});
		return matching.map((seed) => ({
			id: seed.id,
			kind: 'action',
			label: seed.label,
			meta: seed.meta,
			group: seed.group,
			icon: seed.icon,
			run: seed.run
		}));
	});

	const taskItems = $derived.by((): PaletteItem[] =>
		taskResults.map((task) => ({
			id: `task-${task.id}`,
			kind: 'task',
			label: task.title,
			meta: task.completedAt ? 'Completed Task' : 'Task',
			group: 'Tasks',
			icon: task.completedAt ? CircleCheck : ListChecks,
			run: () => {
				const params = new URLSearchParams({ q: trimmedQuery, open: String(task.id) });
				navigate(`${resolve('/search')}?${params.toString()}`);
			}
		}))
	);

	const items = $derived<PaletteItem[]>([...filteredActions, ...taskItems]);

	const grouped = $derived.by(() => {
		const groups: { title: string; entries: { item: PaletteItem; index: number }[] }[] = [];
		items.forEach((item, index) => {
			let group = groups.find((candidate) => candidate.title === item.group);
			if (!group) {
				group = { title: item.group, entries: [] };
				groups.push(group);
			}
			group.entries.push({ item, index });
		});
		return groups;
	});

	const clampedIndex = $derived(items.length === 0 ? -1 : Math.min(activeIndex, items.length - 1));
	const activeItem = $derived(clampedIndex >= 0 ? items[clampedIndex] : null);
	const activeDescendant = $derived(activeItem ? `palette-option-${activeItem.id}` : undefined);

	const statusText = $derived.by(() => {
		if (trimmedQuery.length === 0) {
			return `${items.length} commands available.`;
		}
		if (tasksLoading && taskItems.length === 0 && filteredActions.length === 0) {
			return `Searching for ${trimmedQuery}.`;
		}
		const taskCount = taskItems.length;
		const actionCount = filteredActions.length;
		if (taskCount + actionCount === 0) return `No matches for ${trimmedQuery}.`;
		const parts: string[] = [];
		if (actionCount > 0) {
			parts.push(`${actionCount} ${actionCount === 1 ? 'command' : 'commands'}`);
		}
		if (taskCount > 0) parts.push(`${taskCount} ${taskCount === 1 ? 'Task' : 'Tasks'}`);
		return `${parts.join(', ')} for ${trimmedQuery}.`;
	});

	$effect(() => {
		if (open) {
			query = '';
			taskResults = [];
			tasksLoading = false;
			activeIndex = 0;
			void tick().then(() => input?.focus());
		} else {
			requestSeq += 1;
			abortController?.abort();
			abortController = null;
		}
	});

	$effect(() => {
		void trimmedQuery;
		activeIndex = 0;
	});

	$effect(() => {
		if (!open) return;
		const q = trimmedQuery;
		requestSeq += 1;
		const seq = requestSeq;
		abortController?.abort();
		abortController = null;
		if (q.length === 0) {
			taskResults = [];
			tasksLoading = false;
			return;
		}
		const controller = new AbortController();
		abortController = controller;
		tasksLoading = true;
		void fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
			.then(async (response) => {
				if (!response.ok) throw new Error('Search failed');
				return (await response.json()) as SearchResponse;
			})
			.then((payload) => {
				if (seq !== requestSeq) return;
				taskResults = payload.tasks ?? [];
				tasksLoading = false;
			})
			.catch((caught: unknown) => {
				if (caught instanceof DOMException && caught.name === 'AbortError') return;
				if (seq !== requestSeq) return;
				taskResults = [];
				tasksLoading = false;
			});
		return () => {
			controller.abort();
		};
	});

	function handleInputKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onClose(true);
			return;
		}
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			if (items.length > 0) activeIndex = (clampedIndex + 1) % items.length;
			return;
		}
		if (event.key === 'ArrowUp') {
			event.preventDefault();
			if (items.length > 0) activeIndex = (clampedIndex - 1 + items.length) % items.length;
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			const item = activeItem;
			if (item) void item.run();
		}
	}

	function handleDialogKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onClose(true);
			return;
		}
		if (event.key !== 'Tab' || !dialog) return;
		const focusable = Array.from(
			dialog.querySelectorAll<HTMLElement>('input, button:not([tabindex="-1"])')
		).filter((element) => !element.hasAttribute('disabled'));
		if (focusable.length === 0) return;
		const current = focusable.indexOf(document.activeElement as HTMLElement);
		event.preventDefault();
		if (event.shiftKey) {
			focusable[(current - 1 + focusable.length) % focusable.length]?.focus();
		} else {
			focusable[(current + 1) % focusable.length]?.focus();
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
			bind:this={dialog}
			class="palette"
			role="dialog"
			aria-modal="true"
			tabindex="-1"
			aria-label="Command palette"
			onkeydown={handleDialogKeydown}
		>
			<div class="search-row">
				<div class="search-field">
					<span class="search-icon" aria-hidden="true">
						<SearchIcon size={20} strokeWidth={1.5} />
					</span>
					<label class="sr-only" for="command-palette-input">Search commands and Tasks</label>
					<input
						bind:this={input}
						id="command-palette-input"
						class="palette-input"
						type="text"
						role="combobox"
						aria-label="Search commands and Tasks"
						aria-expanded="true"
						aria-controls="palette-listbox"
						aria-autocomplete="list"
						aria-activedescendant={activeDescendant}
						placeholder="Search commands and Tasks…"
						autocomplete="off"
						autocapitalize="off"
						spellcheck="false"
						bind:value={query}
						onkeydown={handleInputKeydown}
					/>
				</div>
				<button
					type="button"
					class="close-button"
					aria-label="Close command palette"
					onclick={() => onClose(true)}
				>
					<X aria-hidden="true" size={20} strokeWidth={1.5} />
				</button>
			</div>

			<div id="palette-listbox" class="palette-list" role="listbox" aria-label="Results">
				{#if grouped.length === 0}
					<p class="palette-empty" role="presentation">
						{#if trimmedQuery.length === 0}
							No commands available.
						{:else if tasksLoading}
							Searching for “{trimmedQuery}”…
						{:else}
							No matches for “{trimmedQuery}”.
						{/if}
					</p>
				{:else}
					{#each grouped as group (group.title)}
						<div class="palette-group" role="group" aria-label={group.title}>
							<p class="group-label" aria-hidden="true">{group.title}</p>
							{#each group.entries as entry (entry.item.id)}
								{@const item = entry.item}
								{@const Icon = item.icon}
								<button
									id={`palette-option-${item.id}`}
									type="button"
									role="option"
									tabindex="-1"
									class="palette-option"
									class:is-active={entry.index === clampedIndex}
									aria-selected={entry.index === clampedIndex}
									data-palette-kind={item.kind}
									aria-label={item.label}
									onmousedown={(event) => event.preventDefault()}
									onmousemove={() => (activeIndex = entry.index)}
									onclick={() => void item.run()}
								>
									<Icon aria-hidden="true" size={20} strokeWidth={1.5} />
									<span class="option-label">{item.label}</span>
									<span class="option-meta" aria-hidden="true">{item.meta}</span>
								</button>
							{/each}
						</div>
					{/each}
				{/if}
				{#if tasksLoading && trimmedQuery.length > 0 && grouped.length > 0}
					<p class="palette-searching" role="presentation">Searching Tasks…</p>
				{/if}
			</div>

			<div class="palette-footer" aria-hidden="true">
				<span class="footer-hint">
					<kbd class="keycap">↑</kbd>
					<kbd class="keycap">↓</kbd>
					<span>Move</span>
				</span>
				<span class="footer-hint">
					<kbd class="keycap">Enter</kbd>
					<span>Run</span>
				</span>
				<span class="footer-hint">
					<kbd class="keycap">Esc</kbd>
					<span>Close</span>
				</span>
			</div>

			<p class="sr-only" role="status" aria-live="polite">{statusText}</p>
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

	.palette {
		position: relative;
		display: flex;
		flex-direction: column;
		width: min(620px, 100%);
		max-height: min(72dvh, 560px);
		overflow: hidden;
		background-color: var(--paper-raised);
		border: 1px solid var(--rule-strong);
		border-radius: 12px;
		box-shadow: var(--shadow-drawer);
		animation: palette-in var(--motion-base) var(--ease-out) both;
	}

	.search-row {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		gap: 8px;
		padding: 10px 12px;
		border-bottom: 1px solid var(--rule);
	}

	.search-field {
		position: relative;
		display: flex;
		flex: 1;
		align-items: center;
		min-width: 0;
	}

	.search-icon {
		position: absolute;
		left: 12px;
		display: inline-flex;
		color: var(--ink-muted);
		pointer-events: none;
	}

	.palette-input {
		width: 100%;
		height: 44px;
		padding: 0 12px 0 38px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper);
		color: var(--ink);
		font-size: 0.9375rem;
		line-height: 1.4;
	}

	.palette-input::placeholder {
		color: var(--ink-muted);
	}

	.close-button {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink-soft);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.close-button:hover {
		background-color: var(--paper-inset);
		border-color: var(--rule);
		color: var(--ink);
	}

	.palette-list {
		flex: 1;
		min-height: 0;
		padding: 6px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.palette-group + .palette-group {
		margin-top: 4px;
	}

	.group-label {
		padding: 8px 10px 4px;
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.palette-option {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 44px;
		padding: 0 10px;
		border: 0;
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink);
		text-align: left;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.palette-option :global(svg) {
		flex-shrink: 0;
		color: var(--ink-muted);
		transition: color var(--motion-fast) var(--ease-out);
	}

	.palette-option:hover {
		background-color: var(--paper-inset);
	}

	.palette-option.is-active {
		background-color: var(--terracotta-soft);
		color: var(--terracotta-deep);
	}

	.palette-option.is-active :global(svg) {
		color: var(--terracotta-deep);
	}

	.option-label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		font-size: 0.9375rem;
		font-weight: 500;
		line-height: 1.35;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.palette-option.is-active .option-label {
		font-weight: 600;
	}

	.option-meta {
		flex-shrink: 0;
		max-width: 45%;
		overflow: hidden;
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1.3;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.palette-option.is-active .option-meta {
		color: var(--terracotta-deep);
	}

	.palette-empty,
	.palette-searching {
		padding: 20px 14px;
		color: var(--ink-soft);
		font-size: 0.875rem;
		line-height: 1.5;
		text-align: center;
	}

	.palette-searching {
		padding: 10px 14px;
		color: var(--ink-muted);
		font-size: 0.75rem;
	}

	.palette-footer {
		display: flex;
		flex-shrink: 0;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 14px;
		padding: 8px 14px;
		border-top: 1px solid var(--rule);
		background-color: var(--paper-muted);
		color: var(--ink-muted);
		font-size: 0.75rem;
		line-height: 1.3;
	}

	.footer-hint {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	@keyframes scrim-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes palette-in {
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

		.palette {
			width: 100%;
			max-height: calc(100dvh - 24px);
		}

		.close-button {
			width: 40px;
			height: 40px;
		}
	}
</style>
