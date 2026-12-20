<script lang="ts">
	let { size = 32 }: { size?: number } = $props();
</script>

<svg
	class="coconut-mark"
	width={size}
	height={size}
	viewBox="0 0 32 32"
	fill="none"
	aria-hidden="true"
	focusable="false"
>
	<path d="M16.6 9.2c.2-3.6 2.5-6 6.7-6.7-.5 3.7-2.8 6.3-6.7 6.7Z" fill="var(--terracotta)" />
	<path
		d="M15.3 9.3C8.9 9.6 4.6 13.7 4.6 19c0 5.5 4.9 9.4 11.4 9.4S27.4 24.5 27.4 19c0-5.3-4.3-9.4-10.7-9.7l-1.4 0Z"
		fill="var(--terracotta)"
	/>
	<path
		d="M16 11.6c5.3 0 9 3.2 9 7.2 0 3.7-3.8 6.7-9 6.7s-9-3-9-6.7c0-4 3.7-7.2 9-7.2Z"
		fill="var(--paper-raised)"
	/>
	<circle cx="12.7" cy="16.8" r="1.1" fill="var(--ink-soft)" />
	<circle cx="16" cy="15.3" r="1.1" fill="var(--ink-soft)" />
	<circle cx="19.3" cy="16.8" r="1.1" fill="var(--ink-soft)" />
	<path
		d="M13.6 21.2c1.4 1.5 3.4 1.5 4.8 0"
		stroke="var(--ink-soft)"
		stroke-width="1.2"
		stroke-linecap="round"
		opacity="0.55"
	/>
</svg>

<style>
	.coconut-mark {
		flex-shrink: 0;
	}
</style>
