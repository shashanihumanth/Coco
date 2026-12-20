<script lang="ts">
	import type { ShortcutEntry } from '#lib/domain/shortcuts';
	import CoconutMark from './CoconutMark.svelte';
	import ShortcutHints from './ShortcutHints.svelte';

	interface Props {
		projectName: string;
		hasCompleted?: boolean;
	}

	let { projectName, hasCompleted = false }: Props = $props();

	const hints: ShortcutEntry[] = [
		{ keys: ['n'], label: 'New Task' },
		{ keys: ['Esc'], label: 'Close quick-add' }
	];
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
	<ShortcutHints {hints} />
</section>
