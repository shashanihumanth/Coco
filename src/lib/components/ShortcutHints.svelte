<script lang="ts">
	import type { ShortcutEntry } from '#lib/domain/shortcuts';

	interface Props {
		hints: ShortcutEntry[];
		label?: string;
	}

	let { hints, label = 'Shortcut hints' }: Props = $props();
</script>

<ul class="hints" aria-label={label}>
	{#each hints as hint (`${hint.keys.join('+')}:${hint.label}`)}
		<li>
			{#if hint.keys.length === 1}
				<kbd class="keycap">{hint.keys[0]}</kbd>
			{:else}
				<span class="hint-keys">
					{#each hint.keys as key, index (`${hint.label}-${index}-${key}`)}
						<kbd class="keycap">{key}</kbd>
					{/each}
				</span>
			{/if}
			<span>{hint.label}</span>
		</li>
	{/each}
</ul>
