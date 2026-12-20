<script lang="ts">
	import { EMPTY_STATE_SHORTCUT_HINTS } from '#lib/domain/shortcuts';
	import CoconutMark from './CoconutMark.svelte';
	import ShortcutHints from './ShortcutHints.svelte';
</script>

<section class="empty-card" aria-labelledby="empty-inbox-title">
	<div class="empty-mark">
		<CoconutMark size={46} />
	</div>
	<h2 id="empty-inbox-title" class="empty-title">Your Inbox is clear.</h2>
	<p class="empty-copy">
		Press <kbd class="keycap">n</kbd> to capture a Task. Anything without a Project lands here, ready
		to triage.
	</p>
	<ShortcutHints hints={EMPTY_STATE_SHORTCUT_HINTS} />
</section>
