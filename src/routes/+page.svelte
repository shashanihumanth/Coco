<script lang="ts">
	import EmptyInbox from '#lib/components/EmptyInbox.svelte';
	import TaskView from '#lib/components/TaskView.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<TaskView
	current="inbox"
	title="Inbox"
	tasks={data.inbox}
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	listAriaLabel="Inbox Tasks"
>
	{#snippet empty()}
		<EmptyInbox />
	{/snippet}
</TaskView>
