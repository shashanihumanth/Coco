<script lang="ts">
	import { resolve } from '$app/paths';
	import { ArrowRight } from '@lucide/svelte';
	import { EMPTY_STATE_SHORTCUT_HINTS } from '#lib/domain/shortcuts';
	import CoconutMark from './CoconutMark.svelte';
	import ShortcutHints from './ShortcutHints.svelte';
</script>

<section class="empty-card" aria-labelledby="empty-completed-title">
	<div class="empty-mark">
		<CoconutMark size={46} />
	</div>
	<h2 id="empty-completed-title" class="empty-title">Nothing completed yet.</h2>
	<p class="empty-copy">
		Finished Tasks and Projects collect here. Complete a Task or Project and it will land on this
		list, ready to review or reopen.
	</p>
	<a class="empty-action" href={resolve('/')}>
		<span>Open Inbox</span>
		<ArrowRight aria-hidden="true" size={20} strokeWidth={1.5} />
	</a>
	<ShortcutHints hints={EMPTY_STATE_SHORTCUT_HINTS} />
</section>
