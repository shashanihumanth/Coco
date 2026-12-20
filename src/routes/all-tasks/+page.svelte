<script lang="ts">
	import TaskView from '#lib/components/TaskView.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<TaskView
	current="all-tasks"
	title="All Tasks"
	tasks={data.tasks}
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	listAriaLabel="All Tasks"
	emptyTitle="No open Tasks."
	emptyCopy="Every open Task lives here, whatever its due date or Priority. Capture one with n."
/>
