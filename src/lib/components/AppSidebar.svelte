<script lang="ts">
	import { tick } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		CalendarDays,
		CalendarRange,
		CircleCheck,
		Inbox,
		Keyboard,
		Layers,
		ListChecks,
		Lock,
		Plus,
		Search,
		Settings,
		Tag as TagIcon,
		X
	} from '@lucide/svelte';
	import { AREA_NAME_REQUIRED_MESSAGE, validateName } from '#lib/domain/names';
	import type { SidebarAreaView } from '#lib/domain/view-types';
	import CoconutMark from './CoconutMark.svelte';
	import type { ViewId } from '#lib/domain/last-view';
	import type { TagRecord } from '#lib/server/repositories/tags';

	let {
		open = false,
		onClose,
		onOpenShortcuts,
		current = 'inbox',
		currentId,
		areas = [],
		currentTagId = null,
		tags = []
	}: {
		open?: boolean;
		onClose?: () => void;
		onOpenShortcuts?: () => void;
		current?: ViewId | 'area' | 'project' | 'tag' | 'search' | 'settings';
		currentId?: number;
		areas?: SidebarAreaView[];
		currentTagId?: number | null;
		tags?: TagRecord[];
	} = $props();

	let areaFormOpen = $state(false);
	let areaNameDraft = $state('');
	let areaError = $state<string | null>(null);
	let areaSaving = $state(false);
	let addAreaButton: HTMLButtonElement | undefined = $state();
	let areaInput: HTMLInputElement | undefined = $state();

	interface AreaResponse {
		area?: { id: number; name: string };
		error?: { message?: string; fields?: Record<string, string> };
	}

	function openAreaForm() {
		areaFormOpen = true;
		areaError = null;
		void tick().then(() => areaInput?.focus());
	}

	function closeAreaForm() {
		areaFormOpen = false;
		areaNameDraft = '';
		areaError = null;
		void tick().then(() => addAreaButton?.focus());
	}

	async function createArea() {
		if (areaSaving) return;
		const validation = validateName(areaNameDraft, AREA_NAME_REQUIRED_MESSAGE);
		if (!validation.ok) {
			areaError = validation.message;
			return;
		}

		areaSaving = true;
		areaError = null;
		try {
			const response = await fetch('/api/areas', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: validation.name })
			});
			let payload: AreaResponse | null = null;
			try {
				payload = (await response.json()) as AreaResponse;
			} catch {
				payload = null;
			}
			if (!response.ok) {
				areaError =
					payload?.error?.fields?.name ??
					payload?.error?.message ??
					'Coco could not create that Area.';
				return;
			}

			const created = payload?.area;
			areaNameDraft = '';
			areaFormOpen = false;
			await invalidateAll();
			if (created) {
				await goto(resolve('/areas/[id]', { id: String(created.id) }));
			}
			onClose?.();
		} catch {
			areaError = 'Coco could not reach the server. Try again.';
		} finally {
			areaSaving = false;
		}
	}
</script>

<aside id="app-sidebar" class="sidebar" class:is-open={open} aria-label="Sidebar">
	<div class="brand">
		<a href={resolve('/')} class="brand-link" aria-label="Coco home" onclick={() => onClose?.()}>
			<CoconutMark size={32} />
			<span class="wordmark">Coco</span>
		</a>
		<button
			type="button"
			class="close-button"
			aria-label="Close navigation"
			onclick={() => onClose?.()}
		>
			<X aria-hidden="true" size={20} strokeWidth={1.5} />
		</button>
	</div>

	<nav class="nav-section" aria-label="Views">
		<ul class="nav-list">
			<li>
				<a
					href={resolve('/search')}
					class="nav-item"
					class:is-active={current === 'search'}
					aria-current={current === 'search' ? 'page' : undefined}
					onclick={() => onClose?.()}
				>
					<Search aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Search</span>
					<kbd class="keycap nav-key" aria-hidden="true">/</kbd>
				</a>
			</li>
			<li>
				<a
					href={resolve('/')}
					class="nav-item"
					class:is-active={current === 'inbox'}
					aria-current={current === 'inbox' ? 'page' : undefined}
					onclick={() => onClose?.()}
				>
					<Inbox aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Inbox</span>
				</a>
			</li>
			<li>
				<a
					href={resolve('/today')}
					class="nav-item"
					class:is-active={current === 'today'}
					aria-current={current === 'today' ? 'page' : undefined}
					onclick={() => onClose?.()}
				>
					<CalendarDays aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Today</span>
				</a>
			</li>
			<li>
				<a
					href={resolve('/upcoming')}
					class="nav-item"
					class:is-active={current === 'upcoming'}
					aria-current={current === 'upcoming' ? 'page' : undefined}
					onclick={() => onClose?.()}
				>
					<CalendarRange aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Upcoming</span>
				</a>
			</li>
			<li>
				<a
					href={resolve('/all-tasks')}
					class="nav-item"
					class:is-active={current === 'all-tasks'}
					aria-current={current === 'all-tasks' ? 'page' : undefined}
					onclick={() => onClose?.()}
				>
					<ListChecks aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>All Tasks</span>
				</a>
			</li>
			<li>
				<a
					href={resolve('/completed')}
					class="nav-item"
					class:is-active={current === 'completed'}
					aria-current={current === 'completed' ? 'page' : undefined}
					onclick={() => onClose?.()}
				>
					<CircleCheck aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Completed</span>
				</a>
			</li>
		</ul>
	</nav>

	<section class="nav-section" aria-labelledby="areas-heading">
		<div class="section-header">
			<h2 id="areas-heading" class="section-label">Areas</h2>
			<button
				bind:this={addAreaButton}
				type="button"
				class="section-add"
				aria-label="New Area"
				aria-expanded={areaFormOpen}
				aria-controls="new-area-form"
				onclick={openAreaForm}
			>
				<Plus aria-hidden="true" size={20} strokeWidth={1.5} />
			</button>
		</div>

		{#if areaFormOpen}
			<form
				id="new-area-form"
				class="inline-create"
				novalidate
				onsubmit={(event) => {
					event.preventDefault();
					void createArea();
				}}
			>
				<label class="sr-only" for="new-area-name">Area name</label>
				<input
					bind:this={areaInput}
					id="new-area-name"
					class="inline-input"
					type="text"
					placeholder="Area name"
					autocomplete="off"
					bind:value={areaNameDraft}
					aria-invalid={areaError ? 'true' : undefined}
					aria-describedby={areaError ? 'new-area-error' : undefined}
					oninput={() => {
						if (areaError) areaError = null;
					}}
				/>
				{#if areaError}
					<p id="new-area-error" class="inline-error" role="alert">{areaError}</p>
				{/if}
				<div class="inline-actions">
					<button type="button" class="mini-button" onclick={closeAreaForm}>Cancel</button>
					<button type="submit" class="mini-primary" disabled={areaSaving}>
						{areaSaving ? 'Adding…' : 'Add Area'}
					</button>
				</div>
			</form>
		{/if}

		{#if areas.length === 0}
			<p class="section-empty">No Areas yet</p>
		{:else}
			<ul class="area-list">
				{#each areas as area (area.id)}
					<li>
						<a
							href={resolve('/areas/[id]', { id: String(area.id) })}
							class="area-item"
							class:is-active={current === 'area' && currentId === area.id}
							aria-current={current === 'area' && currentId === area.id ? 'page' : undefined}
							onclick={() => onClose?.()}
						>
							<Layers aria-hidden="true" size={20} strokeWidth={1.5} />
							<span class="item-name">{area.name}</span>
						</a>
						{#if area.projects.length > 0}
							<ul class="project-list" aria-label={`${area.name} Projects`}>
								{#each area.projects as project (project.id)}
									<li>
										<a
											href={resolve('/projects/[id]', { id: String(project.id) })}
											class="project-item"
											class:is-active={current === 'project' && currentId === project.id}
											aria-current={current === 'project' && currentId === project.id
												? 'page'
												: undefined}
											onclick={() => onClose?.()}
										>
											<span class="item-name">{project.name}</span>
										</a>
									</li>
								{/each}
							</ul>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="nav-section" aria-labelledby="tags-heading">
		<h2 id="tags-heading" class="section-label">Tags</h2>
		{#if tags.length === 0}
			<p class="section-empty">No Tags yet. Type #tag in quick-add to create one.</p>
		{:else}
			<ul class="nav-list">
				{#each tags as tag (tag.id)}
					<li>
						<a
							href={resolve('/tags/[id]', { id: String(tag.id) })}
							class="nav-item"
							class:is-active={current === 'tag' && currentTagId === tag.id}
							aria-current={current === 'tag' && currentTagId === tag.id ? 'page' : undefined}
							onclick={() => onClose?.()}
						>
							<TagIcon aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{tag.name}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<div class="sidebar-bottom">
		<a
			href={resolve('/settings')}
			class="settings-link"
			class:is-active={current === 'settings'}
			aria-current={current === 'settings' ? 'page' : undefined}
			onclick={() => onClose?.()}
		>
			<Settings aria-hidden="true" size={20} strokeWidth={1.5} />
			<span>Settings</span>
		</a>
		<button type="button" class="shortcuts-button" onclick={() => onOpenShortcuts?.()}>
			<Keyboard aria-hidden="true" size={20} strokeWidth={1.5} />
			<span>Keyboard shortcuts</span>
			<kbd class="keycap nav-key" aria-hidden="true">?</kbd>
		</button>
		<div class="sidebar-footer">
			<Lock aria-hidden="true" size={20} strokeWidth={1.5} />
			<span>Local only</span>
			<span class="footer-sep" aria-hidden="true">·</span>
			<span>127.0.0.1</span>
		</div>
	</div>
</aside>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		width: var(--sidebar-width);
		height: 100dvh;
		padding: 20px 12px 16px;
		overflow-y: auto;
		background-color: var(--paper-muted);
		border-right: 1px solid var(--rule);
	}

	.brand {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 2px 6px 22px;
	}

	.brand-link {
		display: flex;
		align-items: center;
		gap: 9px;
		margin-left: -4px;
		padding: 4px;
		border-radius: var(--radius-sm, 8px);
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.brand-link:hover {
		background-color: color-mix(in srgb, var(--paper) 70%, transparent);
	}

	.wordmark {
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.75rem;
		font-weight: 400;
		line-height: 1;
		letter-spacing: -0.015em;
		color: var(--ink);
	}

	.close-button {
		display: none;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink-soft);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.close-button:hover {
		background-color: var(--paper);
		color: var(--ink);
	}

	.nav-section {
		margin-bottom: 24px;
	}

	.nav-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.nav-item {
		display: flex;
		align-items: center;
		gap: 12px;
		height: 40px;
		padding: 0 12px;
		border-radius: 8px;
		color: var(--ink-soft);
		font-size: 0.9375rem;
		font-weight: 500;
		line-height: 1.2;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.nav-item :global(svg) {
		flex-shrink: 0;
	}

	a.nav-item:hover {
		background-color: var(--paper);
		color: var(--ink);
	}

	.nav-item.is-active {
		background-color: var(--terracotta-soft);
		color: var(--terracotta-deep);
		font-weight: 600;
	}

	.nav-key {
		margin-left: auto;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		border-color: transparent;
		background-color: transparent;
		box-shadow: none;
		font-size: 0.6875rem;
	}

	.section-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 12px 8px;
	}

	.section-header .section-label {
		padding: 0;
	}

	.section-label {
		padding: 0 12px 8px;
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.section-add {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink-muted);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.section-add:hover {
		background-color: var(--paper);
		color: var(--ink);
	}

	.inline-create {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 2px 6px 10px;
		padding: 8px;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background-color: var(--paper-raised);
	}

	.inline-input {
		width: 100%;
		height: 32px;
		padding: 0 8px;
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		background-color: var(--paper);
		color: var(--ink);
		font-size: 0.875rem;
	}

	.inline-input::placeholder {
		color: var(--ink-muted);
	}

	.inline-input[aria-invalid='true'] {
		border-color: var(--red);
	}

	.inline-error {
		color: var(--red);
		font-size: 0.75rem;
		line-height: 1.35;
	}

	.inline-actions {
		display: flex;
		justify-content: flex-end;
		gap: 6px;
	}

	.mini-button,
	.mini-primary {
		height: 30px;
		padding: 0 10px;
		border-radius: 8px;
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.mini-button {
		border: 1px solid var(--rule-strong);
		background-color: transparent;
		color: var(--ink-soft);
	}

	.mini-button:hover {
		background-color: var(--paper);
		color: var(--ink);
	}

	.mini-primary {
		border: 1px solid var(--terracotta);
		background-color: var(--terracotta);
		color: var(--terracotta-ink);
	}

	.mini-primary:hover:not(:disabled) {
		border-color: var(--terracotta-deep);
		background-color: var(--terracotta-deep);
	}

	.mini-primary:disabled {
		cursor: not-allowed;
		opacity: 0.6;
	}

	.area-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.area-item,
	.project-item {
		display: flex;
		align-items: center;
		border-radius: 8px;
		color: var(--ink-soft);
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.area-item {
		gap: 8px;
		height: 38px;
		padding: 0 12px;
		font-size: 0.875rem;
		font-weight: 500;
		line-height: 1.2;
	}

	.area-item :global(svg) {
		flex-shrink: 0;
	}

	.project-list {
		display: flex;
		flex-direction: column;
		gap: 1px;
		margin: 1px 0 4px;
	}

	.project-item {
		height: 36px;
		padding: 0 12px 0 35px;
		font-size: 0.875rem;
		font-weight: 400;
		line-height: 1.2;
	}

	.area-item:hover,
	.project-item:hover {
		background-color: var(--paper);
		color: var(--ink);
	}

	.area-item.is-active,
	.project-item.is-active {
		background-color: var(--terracotta-soft);
		color: var(--terracotta-deep);
		font-weight: 600;
	}

	.item-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.section-empty {
		padding: 2px 12px;
		color: var(--ink-muted);
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	.sidebar-footer {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 16px 12px 2px;
		border-top: 1px solid var(--rule);
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1.3;
	}

	.sidebar-bottom {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: auto;
		padding-top: 12px;
	}

	.settings-link,
	.shortcuts-button {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		height: 40px;
		padding: 0 12px;
		border: 0;
		border-radius: 8px;
		background-color: transparent;
		color: var(--ink-soft);
		font-size: 0.8125rem;
		font-weight: 500;
		line-height: 1.2;
		text-align: left;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.settings-link.is-active {
		background-color: var(--terracotta-soft);
		color: var(--terracotta-deep);
		font-weight: 600;
	}

	.settings-link:hover,
	.shortcuts-button:hover {
		background-color: var(--paper);
		color: var(--ink);
	}

	.settings-link :global(svg),
	.shortcuts-button :global(svg) {
		flex-shrink: 0;
	}

	.footer-sep {
		opacity: 0.7;
	}

	@media (max-width: 767px) {
		.sidebar {
			position: fixed;
			inset-block: 0;
			left: 0;
			z-index: 40;
			width: min(var(--sidebar-width), 86vw);
			box-shadow: var(--shadow-drawer);
			transform: translateX(-100%);
			visibility: hidden;
			transition:
				transform var(--motion-base) var(--ease-out),
				visibility 0s linear var(--motion-base);
		}

		.sidebar.is-open {
			transform: translateX(0);
			visibility: visible;
			transition: transform var(--motion-base) var(--ease-out);
		}

		.close-button {
			display: inline-flex;
		}

		.section-add {
			width: 36px;
			height: 36px;
		}
	}
</style>
