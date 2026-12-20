<script lang="ts">
	import TaskView from '#lib/components/TaskView.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<TaskView
	current="upcoming"
	title="Upcoming"
	groups={data.groups}
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	listAriaLabel="Upcoming Tasks"
	emptyTitle="Nothing coming up."
	emptyCopy="Tasks with a future due date appear here, grouped by day. Set a due date in any Task's details to plan ahead."
/>
