export interface SidebarProjectView {
	id: number;
	name: string;
}

export interface SidebarAreaView {
	id: number;
	name: string;
	projects: SidebarProjectView[];
}
