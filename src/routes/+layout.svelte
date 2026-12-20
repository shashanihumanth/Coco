<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		LAST_VIEW_STORAGE_KEY,
		lastViewLaunchPath,
		rememberablePath
	} from '#lib/domain/last-view';

	let { children, data } = $props();
	let ready = $state(false);

	onMount(() => {
		let stored: string | null;
		try {
			stored = window.localStorage.getItem(LAST_VIEW_STORAGE_KEY);
		} catch {
			stored = null;
		}

		const launchPath = lastViewLaunchPath(stored, data.routeIds);
		if (page.url.pathname === '/' && launchPath) {
			// launchPath is validated as a safe same-site app path by the domain rule.
			// eslint-disable-next-line svelte/no-navigation-without-resolve
			void goto(launchPath, { replaceState: true }).finally(() => {
				ready = true;
			});
			return;
		}
		ready = true;
	});

	$effect(() => {
		if (!ready) return;
		const remembered = rememberablePath(page.url.pathname);
		if (!remembered) return;
		try {
			window.localStorage.setItem(LAST_VIEW_STORAGE_KEY, remembered);
		} catch {
			// Storage may be unavailable; the Inbox remains the fallback.
		}
	});
</script>

{@render children()}
