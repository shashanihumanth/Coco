import { expect, type Page } from '@playwright/test';

export interface ContrastReading {
	selector: string;
	foreground: string;
	background: string;
	ratio: number;
}

export async function readContrast(page: Page, selectors: string[]): Promise<ContrastReading[]> {
	return page.evaluate((list) => {
		type Rgba = [number, number, number, number];

		function parseColor(value: string): Rgba | null {
			const rgb = value.match(/^rgba?\(([^)]+)\)$/);
			if (rgb) {
				const parts = rgb[1]
					.split(/[,\s/]+/)
					.filter(Boolean)
					.map((part) => (part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part)));
				return [parts[0], parts[1], parts[2], parts[3] ?? 1];
			}
			const srgb = value.match(/^color\(srgb\s+([^)]+)\)$/);
			if (srgb) {
				const parts = srgb[1]
					.split(/[\s/]+/)
					.filter(Boolean)
					.map(parseFloat);
				return [parts[0] * 255, parts[1] * 255, parts[2] * 255, parts[3] ?? 1];
			}
			return null;
		}

		function composite(top: Rgba, bottom: Rgba): Rgba {
			const alpha = top[3] + bottom[3] * (1 - top[3]);
			if (alpha === 0) return [0, 0, 0, 0];
			return [
				(top[0] * top[3] + bottom[0] * bottom[3] * (1 - top[3])) / alpha,
				(top[1] * top[3] + bottom[1] * bottom[3] * (1 - top[3])) / alpha,
				(top[2] * top[3] + bottom[2] * bottom[3] * (1 - top[3])) / alpha,
				alpha
			];
		}

		function backgroundFor(element: Element): Rgba {
			const layers: Rgba[] = [];
			let node: Element | null = element;
			while (node) {
				const parsed = parseColor(getComputedStyle(node).backgroundColor);
				if (parsed && parsed[3] > 0) layers.push(parsed);
				node = node.parentElement;
			}
			let result: Rgba = [255, 255, 255, 1];
			for (let index = layers.length - 1; index >= 0; index -= 1) {
				result = composite(layers[index], result);
			}
			return result;
		}

		function luminance(color: Rgba): number {
			const channels = color.slice(0, 3).map((channel) => {
				const value = channel / 255;
				return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
			});
			return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
		}

		function contrast(foreground: Rgba, background: Rgba): number {
			const first = luminance(foreground);
			const second = luminance(background);
			return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
		}

		return list.flatMap((selector) => {
			const element = document.querySelector(selector);
			if (!element) return [];
			const style = getComputedStyle(element);
			const foreground = parseColor(style.color);
			if (!foreground) return [];
			const background = backgroundFor(element);
			const opaqueForeground = composite(foreground, background);
			return [
				{
					selector,
					foreground: style.color,
					background: `rgb(${background[0].toFixed(0)}, ${background[1].toFixed(0)}, ${background[2].toFixed(0)})`,
					ratio: contrast(opaqueForeground, background)
				}
			];
		});
	}, selectors);
}

export async function expectAccessibleContrast(
	page: Page,
	selectors: string[],
	minimum = 4.5,
	minimumCount = 1
): Promise<ContrastReading[]> {
	const readings = await readContrast(page, selectors);
	expect(
		readings.length,
		`expected at least ${minimumCount} readable elements`
	).toBeGreaterThanOrEqual(minimumCount);
	for (const reading of readings) {
		expect(
			reading.ratio,
			`${reading.selector}: ${reading.foreground} on ${reading.background} is ${reading.ratio.toFixed(2)}:1`
		).toBeGreaterThanOrEqual(minimum);
	}
	return readings;
}
