import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	initialQuery: url.searchParams.get('q') ?? ''
});
