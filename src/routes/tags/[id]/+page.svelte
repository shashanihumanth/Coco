<script lang="ts">
	import TaskView from '#lib/components/TaskView.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<TaskView
	current="tag"
	currentTagId={data.tag.id}
	title={`#${data.tag.name}`}
	tasks={data.tasks}
	completedTasks={data.completed}
	tags={data.tags}
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	contextTagName={data.tag.name}
	listAriaLabel={`${data.tag.name} Tasks`}
	emptyTitle={`No open Tasks tagged #${data.tag.name}.`}
	emptyCopy="Capture a Task here with n and it will carry this Tag automatically."
	quickAddDefaultLabel={`Adds #${data.tag.name} by default`}
/>
