<script lang="ts">
	import TaskView from '#lib/components/TaskView.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<TaskView
	current="today"
	title="Today"
	tasks={data.tasks}
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	listAriaLabel="Today Tasks"
	emptyTitle="Nothing due today."
	emptyCopy="Tasks due today or overdue land here. Capture one with n, or set a due date in any Task's details."
	quickAddDueDate={data.todayDate}
	quickAddDefaultLabel="Due Today by default"
/>
