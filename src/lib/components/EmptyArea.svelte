<script lang="ts">
	import { Plus } from '@lucide/svelte';
	import { EMPTY_STATE_SHORTCUT_HINTS } from '#lib/domain/shortcuts';
	import CoconutMark from './CoconutMark.svelte';
	import ShortcutHints from './ShortcutHints.svelte';

	interface Props {
		areaName: string;
		onCreate?: () => void;
	}

	let { areaName, onCreate = () => {} }: Props = $props();
</script>

<section class="empty-card" aria-labelledby="empty-area-title">
	<div class="empty-mark">
		<CoconutMark size={46} />
	</div>
	<h2 id="empty-area-title" class="empty-title">No Projects yet.</h2>
	<p class="empty-copy">
		Projects hold the Tasks for {areaName}. Create one to give this Area's work a home.
	</p>
	<button type="button" class="empty-action" onclick={() => onCreate()}>
		<Plus aria-hidden="true" size={20} strokeWidth={1.5} />
		<span>Create a Project</span>
	</button>
	<ShortcutHints hints={EMPTY_STATE_SHORTCUT_HINTS} />
</section>
