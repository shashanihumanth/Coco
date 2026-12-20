export interface SidebarProjectView {
	id: number;
	name: string;
}

export interface SidebarAreaView {
	id: number;
	name: string;
	projects: SidebarProjectView[];
}

export interface PaletteProjectView {
	id: number;
	name: string;
	completedAt: string | null;
}
