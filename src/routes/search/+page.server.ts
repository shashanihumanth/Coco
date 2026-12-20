import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const openParam = url.searchParams.get('open') ?? '';
	const initialOpenId = /^\d+$/.test(openParam) ? Number(openParam) : null;
	return {
		initialQuery: url.searchParams.get('q') ?? '',
		initialOpenId
	};
};
