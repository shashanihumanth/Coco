<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { LAST_VIEW_STORAGE_KEY, lastViewLaunchPath, viewIdForPath } from '#lib/domain/last-view';

	let { children } = $props();
	let ready = $state(false);

	onMount(() => {
		let stored: string | null;
		try {
			stored = window.localStorage.getItem(LAST_VIEW_STORAGE_KEY);
		} catch {
			stored = null;
		}

		const launchPath = lastViewLaunchPath(stored);
		if (page.url.pathname === '/' && launchPath) {
			void goto(resolve(launchPath), { replaceState: true }).finally(() => {
				ready = true;
			});
			return;
		}
		ready = true;
	});

	$effect(() => {
		if (!ready) return;
		const view = viewIdForPath(page.url.pathname);
		if (!view) return;
		try {
			window.localStorage.setItem(LAST_VIEW_STORAGE_KEY, view);
		} catch {
			// Storage may be unavailable; the Inbox remains the fallback.
		}
	});
</script>

{@render children()}
