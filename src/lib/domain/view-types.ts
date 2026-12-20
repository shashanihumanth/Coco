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
	areaId: number;
	areaName: string;
	completedAt: string | null;
}
