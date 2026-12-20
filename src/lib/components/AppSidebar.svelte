<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		CalendarDays,
		CalendarRange,
		CircleCheck,
		Inbox,
		ListTodo,
		Lock,
		Search,
		Tag as TagIcon,
		X
	} from '@lucide/svelte';
	import CoconutMark from './CoconutMark.svelte';
	import type { ViewId } from '#lib/domain/last-view';
	import type { TagRecord } from '#lib/server/repositories/tags';

	let {
		open = false,
		onClose,
		current = 'inbox',
		currentTagId = null,
		tags = []
	}: {
		open?: boolean;
		onClose?: () => void;
		current?: ViewId | 'tag';
		currentTagId?: number | null;
		tags?: TagRecord[];
	} = $props();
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
			<X size={18} aria-hidden="true" />
		</button>
	</div>

	<nav class="nav-section" aria-label="Views">
		<ul class="nav-list">
			<li>
				<span class="nav-item is-disabled" aria-disabled="true">
					<Search size={18} aria-hidden="true" />
					<span>Search</span>
					<kbd class="keycap nav-key">/</kbd>
				</span>
			</li>
			<li>
				<a
					href={resolve('/')}
					class="nav-item"
					class:is-active={current === 'inbox'}
					aria-current={current === 'inbox' ? 'page' : undefined}
					onclick={() => onClose?.()}
				>
					<Inbox size={18} aria-hidden="true" />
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
					<CalendarDays size={18} aria-hidden="true" />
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
					<CalendarRange size={18} aria-hidden="true" />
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
					<ListTodo size={18} aria-hidden="true" />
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
					<CircleCheck size={18} aria-hidden="true" />
					<span>Completed</span>
				</a>
			</li>
		</ul>
	</nav>

	<section class="nav-section" aria-labelledby="areas-heading">
		<h2 id="areas-heading" class="section-label">Areas</h2>
		<p class="section-empty">No Areas yet</p>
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
							<TagIcon size={18} aria-hidden="true" />
							<span>{tag.name}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<div class="sidebar-footer">
		<Lock size={14} aria-hidden="true" />
		<span>Local only</span>
		<span class="footer-sep" aria-hidden="true">·</span>
		<span>127.0.0.1</span>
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

	.nav-item.is-disabled {
		color: var(--ink-muted);
		cursor: default;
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

	.section-label {
		padding: 0 12px 8px;
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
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
		margin-top: auto;
		padding: 16px 12px 2px;
		border-top: 1px solid var(--rule);
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1.3;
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
	}
</style>
