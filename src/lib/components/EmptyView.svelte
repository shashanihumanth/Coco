<script lang="ts">
	import { EMPTY_STATE_SHORTCUT_HINTS } from '#lib/domain/shortcuts';
	import CoconutMark from './CoconutMark.svelte';
	import ShortcutHints from './ShortcutHints.svelte';

	interface Props {
		title: string;
		copy: string;
	}

	let { title, copy }: Props = $props();
</script>

<section class="empty-card" aria-labelledby="empty-view-title">
	<div class="empty-mark">
		<CoconutMark size={46} />
	</div>
	<h2 id="empty-view-title" class="empty-title">{title}</h2>
	<p class="empty-copy">{copy}</p>
	<ShortcutHints hints={EMPTY_STATE_SHORTCUT_HINTS} />
</section>
