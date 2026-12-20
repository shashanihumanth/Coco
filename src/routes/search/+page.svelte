<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Briefcase, Layers, Plus, Search as SearchIcon, X } from '@lucide/svelte';
	import AppShell from '#lib/components/AppShell.svelte';
	import CoconutMark from '#lib/components/CoconutMark.svelte';
	import DetailsPanel from '#lib/components/DetailsPanel.svelte';
	import OpenTaskRow from '#lib/components/OpenTaskRow.svelte';
	import QuickAdd from '#lib/components/QuickAdd.svelte';
	import { captureDefaults } from '#lib/domain/capture-context';
	import { formatCompletedAt } from '#lib/domain/format-date';
	import type { Priority } from '#lib/domain/priority';
	import { parseQuickAddInput } from '#lib/domain/quick-add';
	import { extractInlineTags } from '#lib/domain/tags';
	import { validateTaskTitle } from '#lib/domain/task-title';
	import type { TagRecord } from '#lib/server/repositories/tags';
	import type { ChecklistItemRecord } from '#lib/server/repositories/tasks';
	import { consumePendingNewTask, registerNewTaskHandler } from '#lib/shortcuts-runtime';
	import type { PageData } from './$types';

	interface SearchTask {
		id: number;
		projectId: number | null;
		title: string;
		notes: string;
		priority: Priority;
		dueDate: string | null;
		dueTime: string | null;
		completedAt: string | null;
		position: number;
		createdAt: string;
		dueLabel: string | null;
		overdue: boolean;
		checklist: ChecklistItemRecord[];
		tags: TagRecord[];
	}

	interface SearchProject {
		id: number;
		name: string;
		areaId: number;
		areaName: string;
		completedAt: string | null;
	}

	interface SearchArea {
		id: number;
		name: string;
	}

	interface SearchResponse {
		ok: true;
		query: string;
		tasks: SearchTask[];
		projects: SearchProject[];
		areas: SearchArea[];
	}

	interface ErrorResponse {
		ok: false;
		error?: { message?: string; fields?: Record<string, string> };
	}

	interface TaskErrorPayload {
		error?: { fields?: Record<string, string>; message?: string };
	}

	let { data }: { data: PageData } = $props();

	let query = $state(untrack(() => data.initialQuery));
	let tasks = $state<SearchTask[]>([]);
	let projects = $state<SearchProject[]>([]);
	let areas = $state<SearchArea[]>([]);
	let completedQuery = $state<string | null>(null);
	let error = $state<string | null>(null);
	let searchInput: HTMLInputElement | undefined = $state();
	let requestSeq = 0;
	let abortController: AbortController | null = null;

	let newTaskButton: HTMLButtonElement | undefined = $state();
	let quickAddInput: HTMLInputElement | undefined = $state();
	let quickAddOpen = $state(false);
	let draft = $state('');
	let dismissedDueText = $state<string | null>(null);
	let captureError = $state<string | null>(null);
	let saving = $state(false);
	let selectedTaskId = $state<number | null>(null);

	const extractedDraft = $derived(extractInlineTags(draft));
	const parsedDraft = $derived(parseQuickAddInput(extractedDraft.title, new Date()));
	const showParsedDue = $derived(parsedDraft.dueDate !== null && dismissedDueText !== draft);

	const trimmedQuery = $derived(query.trim());
	const openTasks = $derived(tasks.filter((task) => task.completedAt === null));
	const completedTasks = $derived(tasks.filter((task) => task.completedAt !== null));
	const totalResults = $derived(tasks.length + projects.length + areas.length);
	const settled = $derived(completedQuery === trimmedQuery);
	const showInitial = $derived(trimmedQuery.length === 0);
	const showResults = $derived(!showInitial && !error && totalResults > 0);
	const showNoResults = $derived(!showInitial && !error && settled && totalResults === 0);

	const selectedTask = $derived(tasks.find((task) => task.id === selectedTaskId) ?? null);

	const countText = $derived(
		trimmedQuery.length === 0
			? 'Search all'
			: `${totalResults} ${totalResults === 1 ? 'result' : 'results'}`
	);
	const countAriaLabel = $derived(
		trimmedQuery.length === 0
			? 'Type to search across Tasks, Projects, and Areas'
			: `${totalResults} search ${totalResults === 1 ? 'result' : 'results'} for ${trimmedQuery}`
	);

	const statusText = $derived.by(() => {
		if (trimmedQuery.length === 0) {
			return 'Type to search Task titles, notes, checklist items, Tags, Projects, and Areas.';
		}
		if (error) return 'Search failed. Try again.';
		if (!settled) return `Searching for ${trimmedQuery}.`;
		if (totalResults === 0) return `No results for ${trimmedQuery}.`;
		const parts: string[] = [];
		if (tasks.length > 0) parts.push(`${tasks.length} ${tasks.length === 1 ? 'Task' : 'Tasks'}`);
		if (projects.length > 0) {
			parts.push(`${projects.length} ${projects.length === 1 ? 'Project' : 'Projects'}`);
		}
		if (areas.length > 0) parts.push(`${areas.length} ${areas.length === 1 ? 'Area' : 'Areas'}`);
		return `${parts.join(', ')} for ${trimmedQuery}.`;
	});

	$effect(() => {
		if (selectedTaskId !== null && selectedTask === null) {
			selectedTaskId = null;
			void tick().then(() => document.getElementById('main-content')?.focus());
		}
	});

	async function performSearch(raw: string, openId: number | null = null) {
		const trimmed = raw.trim();
		const seq = ++requestSeq;
		abortController?.abort();
		abortController = null;

		if (trimmed.length === 0) {
			tasks = [];
			projects = [];
			areas = [];
			error = null;
			completedQuery = '';
			return;
		}

		error = null;
		const controller = new AbortController();
		abortController = controller;
		try {
			const response = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
				signal: controller.signal
			});
			if (!response.ok) throw new Error('Search failed');
			const payload = (await response.json()) as SearchResponse | ErrorResponse;
			if (seq !== requestSeq) return;
			if (!('ok' in payload) || !payload.ok) throw new Error('Search failed');
			tasks = payload.tasks;
			projects = payload.projects;
			areas = payload.areas;
			completedQuery = trimmed;
			if (openId !== null && tasks.some((task) => task.id === openId)) {
				selectTask(openId);
			}
		} catch (caught) {
			if (caught instanceof DOMException && caught.name === 'AbortError') return;
			if (seq !== requestSeq) return;
			error = 'Coco could not search right now.';
			completedQuery = trimmed;
		} finally {
			if (abortController === controller) abortController = null;
		}
	}

	function handleInput(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		query = value;
		void performSearch(value);
	}

	function clearSearch() {
		query = '';
		error = null;
		void performSearch('');
		void tick().then(() => {
			searchInput?.focus();
		});
	}

	function retrySearch() {
		void performSearch(query);
	}

	function resultElements(): HTMLElement[] {
		return Array.from(
			document.querySelectorAll<HTMLElement>('#main-content .task-row, #main-content .jump-row')
		);
	}

	function handleSearchKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			if (query.length > 0) {
				event.preventDefault();
				clearSearch();
			}
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			const items = resultElements();
			if (items.length === 0) return;
			event.preventDefault();
			const target = event.key === 'ArrowDown' ? items[0] : items[items.length - 1];
			target?.focus();
		}
	}

	function handleResultNavigation(event: KeyboardEvent, target: HTMLElement): void {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			const items = resultElements();
			const index = items.indexOf(target);
			if (index === -1) return;
			event.preventDefault();
			if (event.key === 'ArrowDown') {
				items[Math.min(index + 1, items.length - 1)]?.focus();
			} else if (index === 0) {
				searchInput?.focus();
			} else {
				items[index - 1]?.focus();
			}
		} else if (event.key === 'Escape') {
			event.preventDefault();
			searchInput?.focus();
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
		dismissedDueText = null;
		captureError = null;
		void tick().then(() => newTaskButton?.focus());
	}

	function clearCaptureError() {
		if (captureError) captureError = null;
		if (dismissedDueText !== null) dismissedDueText = null;
	}

	function removeParsedDue() {
		dismissedDueText = draft;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === '/') {
			if (isTypingTarget(event.target)) return;
			event.preventDefault();
			searchInput?.focus();
			searchInput?.select();
			return;
		}
		const resultTarget = (event.target as HTMLElement | null)?.closest<HTMLElement>(
			'.task-row, .jump-row'
		);
		if (resultTarget && document.getElementById('main-content')?.contains(resultTarget)) {
			handleResultNavigation(event, resultTarget);
			if (event.defaultPrevented) return;
		}

		if (isTypingTarget(event.target)) return;

		if (event.key === 'Escape' && quickAddOpen) {
			event.preventDefault();
			closeQuickAdd();
		}
	}

	async function captureTask() {
		if (saving) return;
		const extracted = extractInlineTags(draft);
		const parsed = parseQuickAddInput(extracted.title, new Date());
		const useParsedDue = parsed.dueDate !== null && dismissedDueText !== draft;
		const rawTitle = useParsedDue ? parsed.title : extracted.title;
		const validation = validateTaskTitle(rawTitle);
		if (!validation.ok) {
			captureError = validation.message;
			return;
		}

		saving = true;
		try {
			const body: {
				title: string;
				dueDate?: string;
				dueTime?: string;
				projectId?: number | null;
				tagNames?: string[];
			} = {
				title: validation.title,
				...captureDefaults({ kind: 'search' })
			};
			if (useParsedDue && parsed.dueDate) {
				body.dueDate = parsed.dueDate;
				if (parsed.dueTime) body.dueTime = parsed.dueTime;
			}
			if (extracted.tags.length > 0) body.tagNames = extracted.tags;

			const response = await fetch('/api/tasks', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			let payload: TaskErrorPayload | null = null;
			try {
				payload = (await response.json()) as TaskErrorPayload;
			} catch {
				payload = null;
			}
			if (!response.ok) {
				captureError =
					payload?.error?.fields?.title ??
					payload?.error?.fields?.projectId ??
					payload?.error?.fields?.dueDate ??
					payload?.error?.fields?.tagNames ??
					payload?.error?.message ??
					'Coco could not save that Task.';
				return;
			}

			draft = '';
			dismissedDueText = null;
			captureError = null;
			await invalidateAll();
			await performSearch(query);
			await tick();
			quickAddInput?.focus();
		} catch {
			captureError = 'Coco could not reach the server. Try again.';
		} finally {
			saving = false;
		}
	}

	function selectTask(id: number) {
		selectedTaskId = id;
		if (window.matchMedia('(max-width: 1023px)').matches) {
			void tick().then(() => {
				document.querySelector<HTMLElement>('#task-details .detail-close')?.focus();
			});
		}
	}

	async function closeDetails(removed = false) {
		const id = selectedTaskId;
		selectedTaskId = null;
		await tick();
		await performSearch(query);
		await tick();
		// Only restore focus if nothing else (for example the command palette) claimed it meanwhile.
		const active = document.activeElement;
		if (active && active !== document.body && active !== document.documentElement) return;
		if (!removed && id !== null) {
			document.querySelector<HTMLElement>(`#main-content [data-task-id="${id}"]`)?.focus();
		} else {
			document.getElementById('main-content')?.focus();
		}
	}

	let appliedRouteKey: string | null = null;

	$effect(() => {
		const key = `${data.initialQuery}\u0000${data.initialOpenId ?? ''}`;
		if (key === appliedRouteKey) return;
		appliedRouteKey = key;
		query = data.initialQuery;
		error = null;
		void performSearch(data.initialQuery, data.initialOpenId);
	});

	onMount(() => {
		searchInput?.focus();
		const unregister = registerNewTaskHandler(() => openQuickAdd());
		if (consumePendingNewTask()) openQuickAdd();
		return () => {
			unregister();
			requestSeq += 1;
			abortController?.abort();
		};
	});
</script>

<svelte:window onkeydown={handleKeydown} />

<AppShell
	current="search"
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	title="Search"
	{countText}
	{countAriaLabel}
>
	{#snippet actions()}
		<button
			bind:this={newTaskButton}
			type="button"
			class="new-task-button"
			aria-label="New Task"
			aria-expanded={quickAddOpen}
			aria-controls="quick-add"
			onclick={openQuickAdd}
		>
			<Plus aria-hidden="true" size={20} strokeWidth={1.5} />
			<span class="new-task-label">New Task</span>
			<kbd class="keycap new-task-key">n</kbd>
		</button>
	{/snippet}

	{#snippet panel()}
		{#key selectedTask?.id ?? 0}
			<DetailsPanel
				task={selectedTask}
				areas={data.sidebarAreas}
				onClose={(removed) => void closeDetails(removed)}
			/>
		{/key}
	{/snippet}

	<form
		class="search-bar"
		role="search"
		aria-label="Search Coco"
		onsubmit={(event) => event.preventDefault()}
	>
		<span class="search-icon" aria-hidden="true">
			<SearchIcon size={20} strokeWidth={1.5} />
		</span>
		<label class="sr-only" for="search-input">Search</label>
		<input
			bind:this={searchInput}
			id="search-input"
			class="search-input"
			type="search"
			placeholder="Search Tasks, notes, checklist, Tags, Projects, Areas"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			value={query}
			aria-describedby="search-status"
			oninput={handleInput}
			onkeydown={handleSearchKeydown}
		/>
		{#if query.length > 0}
			<button
				type="button"
				class="clear-button"
				aria-label="Clear search input"
				onclick={clearSearch}
			>
				<X aria-hidden="true" size={20} strokeWidth={1.5} />
			</button>
		{/if}
	</form>

	<p id="search-status" class="sr-only" role="status" aria-live="polite">{statusText}</p>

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
			defaultLabel={showParsedDue ? null : 'Adds to Inbox'}
			parsedDueDate={showParsedDue ? parsedDraft.dueDate : null}
			parsedDueTime={showParsedDue ? parsedDraft.dueTime : null}
			onSubmit={() => void captureTask()}
			onClose={closeQuickAdd}
			onDraftChange={clearCaptureError}
			onRemoveParsedDue={removeParsedDue}
		/>
	</section>

	{#if error}
		<section class="empty-card" role="alert" aria-labelledby="search-error-title">
			<h2 id="search-error-title" class="empty-title">Search is unavailable.</h2>
			<p class="empty-copy">
				Coco could not reach the local server. Your data is safe on this machine; try again.
			</p>
			<div class="empty-actions">
				<button type="button" class="secondary-button" onclick={retrySearch}>Try again</button>
			</div>
		</section>
	{:else if showInitial}
		<section class="empty-card" aria-labelledby="search-empty-title">
			<div class="empty-mark">
				<CoconutMark size={46} />
			</div>
			<h2 id="search-empty-title" class="empty-title">Find anything.</h2>
			<p class="empty-copy">
				Search Task titles, notes, checklist items, Tags, Projects, and Areas as you type.
			</p>
			<ul class="hints" aria-label="Search tips">
				<li>
					<kbd class="keycap">/</kbd>
					<span>Focus search</span>
				</li>
				<li>
					<span class="hint-keys">
						<kbd class="keycap">↑</kbd>
						<kbd class="keycap">↓</kbd>
					</span>
					<span>Browse results</span>
				</li>
				<li>
					<kbd class="keycap">Enter</kbd>
					<span>Open result</span>
				</li>
			</ul>
		</section>
	{:else if showNoResults}
		<section class="empty-card" aria-labelledby="search-no-results-title">
			<h2 id="search-no-results-title" class="empty-title">
				No matches for “{trimmedQuery}”.
			</h2>
			<p class="empty-copy">
				Try a shorter word or check the spelling. Coco searches Task titles, notes, checklist items,
				Tags, Projects, and Areas.
			</p>
			<div class="empty-actions">
				<button type="button" class="secondary-button" onclick={clearSearch}>Clear search</button>
			</div>
		</section>
	{:else if showResults}
		<div class="search-results" id="search-results">
			{#if openTasks.length > 0}
				<section class="result-section" aria-labelledby="search-open-heading">
					<div class="section-header">
						<h2 id="search-open-heading" class="section-heading">Open Tasks</h2>
						<span class="section-count">{openTasks.length}</span>
					</div>
					<ul class="result-list" aria-label="Matching open Tasks">
						{#each openTasks as task (task.id)}
							<OpenTaskRow {task} selected={selectedTaskId === task.id} onSelect={selectTask} />
						{/each}
					</ul>
				</section>
			{/if}

			{#if completedTasks.length > 0}
				<section class="result-section" aria-labelledby="search-completed-heading">
					<div class="section-header">
						<h2 id="search-completed-heading" class="section-heading">Completed Tasks</h2>
						<span class="section-count">{completedTasks.length}</span>
					</div>
					<ul class="result-list" aria-label="Matching Completed Tasks">
						{#each completedTasks as task (task.id)}
							<li>
								<button
									type="button"
									class="task-row"
									class:is-selected={selectedTaskId === task.id}
									data-task-id={task.id}
									aria-label={task.title}
									aria-expanded={selectedTaskId === task.id}
									aria-controls="task-details"
									onclick={() => selectTask(task.id)}
								>
									<span class="task-title">{task.title}</span>
									<span class="task-meta" aria-hidden="true">
										Completed {formatCompletedAt(task.completedAt)}
									</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if projects.length > 0}
				<section class="result-section" aria-labelledby="search-projects-heading">
					<div class="section-header">
						<h2 id="search-projects-heading" class="section-heading">Projects</h2>
						<span class="section-count">{projects.length}</span>
					</div>
					<ul class="result-list" aria-label="Matching Projects">
						{#each projects as project (project.id)}
							<li>
								<a
									href={resolve('/projects/[id]', { id: String(project.id) })}
									class="jump-row"
									aria-label={project.name}
									aria-describedby={`search-project-meta-${project.id}`}
								>
									<span class="jump-main">
										<Briefcase aria-hidden="true" size={20} strokeWidth={1.5} />
										<span class="jump-name">{project.name}</span>
									</span>
									<span class="jump-meta" id={`search-project-meta-${project.id}`}>
										{project.areaName}{project.completedAt ? ' · Completed' : ''}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if areas.length > 0}
				<section class="result-section" aria-labelledby="search-areas-heading">
					<div class="section-header">
						<h2 id="search-areas-heading" class="section-heading">Areas</h2>
						<span class="section-count">{areas.length}</span>
					</div>
					<ul class="result-list" aria-label="Matching Areas">
						{#each areas as area (area.id)}
							<li>
								<a
									href={resolve('/areas/[id]', { id: String(area.id) })}
									class="jump-row"
									aria-label={area.name}
								>
									<span class="jump-main">
										<Layers aria-hidden="true" size={20} strokeWidth={1.5} />
										<span class="jump-name">{area.name}</span>
									</span>
									<span class="jump-meta" aria-hidden="true">Area</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
	{/if}
</AppShell>

<style>
	.search-bar {
		position: relative;
		display: flex;
		align-items: center;
		flex-shrink: 0;
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.search-icon {
		position: absolute;
		left: 14px;
		display: inline-flex;
		color: var(--ink-muted);
		pointer-events: none;
	}

	.search-input {
		width: 100%;
		height: 48px;
		padding: 0 48px 0 44px;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-md, 12px);
		background-color: var(--paper-raised);
		color: var(--ink);
		font-size: 0.9375rem;
		line-height: 1.4;
		transition:
			border-color var(--motion-fast) var(--ease-out),
			background-color var(--motion-fast) var(--ease-out);
	}

	.search-input::placeholder {
		color: var(--ink-muted);
	}

	.search-input::-webkit-search-cancel-button,
	.search-input::-webkit-search-decoration {
		display: none;
	}

	.clear-button {
		position: absolute;
		right: 8px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink-soft);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.clear-button:hover {
		background-color: var(--paper-muted);
		color: var(--ink);
	}

	.quick-add-region {
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.quick-add-region[hidden] {
		display: none;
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

	.search-results {
		display: flex;
		flex-direction: column;
		gap: 28px;
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.result-section {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.section-header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		padding: 0 8px;
	}

	.section-heading {
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink);
	}

	.section-count {
		flex-shrink: 0;
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
	}

	.result-list {
		display: flex;
		flex-direction: column;
	}

	.task-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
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
		min-width: 0;
		overflow: hidden;
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.task-meta {
		flex-shrink: 0;
		color: var(--ink-muted);
		font-size: 0.75rem;
		line-height: 1.3;
	}

	.jump-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		min-height: var(--row-height);
		padding: 6px 8px;
		border-bottom: 1px solid var(--rule);
		border-radius: var(--radius-xs, 5px);
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.jump-row:hover {
		background-color: var(--paper-raised);
	}

	.jump-main {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.jump-main :global(svg) {
		flex-shrink: 0;
		color: var(--ink-muted);
	}

	.jump-name {
		min-width: 0;
		overflow: hidden;
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.jump-meta {
		flex-shrink: 0;
		max-width: 50%;
		overflow: hidden;
		color: var(--ink-muted);
		font-size: 0.75rem;
		line-height: 1.3;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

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
		overflow-wrap: anywhere;
	}

	.empty-copy {
		max-width: 46ch;
		margin: 12px auto 0;
		color: var(--ink-soft);
		font-size: 0.9375rem;
		line-height: 1.55;
	}

	.empty-actions {
		display: flex;
		justify-content: center;
		margin-top: 20px;
	}

	.secondary-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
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

	.secondary-button:hover {
		background-color: var(--paper-inset);
		color: var(--ink);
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

	.hint-keys {
		display: inline-flex;
		align-items: center;
		gap: 4px;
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

	@media (max-width: 767px) {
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

	@media (max-width: 480px) {
		.empty-card {
			padding: 24px 20px;
		}

		.empty-title {
			font-size: 1.75rem;
		}

		.hints {
			gap: 10px 14px;
		}

		.task-row,
		.jump-row {
			gap: 10px;
		}

		.task-meta,
		.jump-meta {
			font-size: 0.6875rem;
		}
	}
</style>
