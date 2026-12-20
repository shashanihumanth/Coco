import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '#lib/domain/markdown';

describe('Markdown note rendering', () => {
	it('renders headings, paragraphs, emphasis, lists, code and blockquotes', () => {
		const html = renderMarkdown(
			[
				'# Plan',
				'',
				'Some **bold** and *italic* text with `code`.',
				'',
				'- First',
				'- Second',
				'',
				'1. One',
				'2. Two',
				'',
				'> A quiet aside',
				'',
				'```ts',
				'const answer = 42;',
				'```'
			].join('\n')
		);

		expect(html).toContain('<h1>Plan</h1>');
		expect(html).toContain('<strong>bold</strong>');
		expect(html).toContain('<em>italic</em>');
		expect(html).toContain('<code>code</code>');
		expect(html).toContain('<ul><li>First</li><li>Second</li></ul>');
		expect(html).toContain('<ol><li>One</li><li>Two</li></ol>');
		expect(html).toContain('<blockquote><p>A quiet aside</p></blockquote>');
		expect(html).toContain('<pre><code class="language-ts">const answer = 42;</code></pre>');
	});

	it('keeps safe links but drops unsafe HTML and scripts', () => {
		const html = renderMarkdown(
			[
				'[Coco](https://example.com)',
				'',
				'<script>window.__xss = true</script>',
				'<img src=x onerror="window.__xss = true">',
				'<div style="color:red">unsafe</div>'
			].join('\n')
		);

		expect(html).toContain('<a href="https://example.com"');
		expect(html).toContain('>Coco</a>');
		expect(html).not.toContain('<script');
		expect(html).not.toContain('window.__xss');
		expect(html).not.toContain('<img');
		expect(html).not.toContain('onerror');
		expect(html).not.toContain('<div');
		expect(html).toContain('unsafe');
	});

	it('rejects unsafe link and image schemes', () => {
		const html = renderMarkdown(
			'[click](javascript:window.__xss=true) ![pixel](data:image/png;base64,abc)'
		);

		expect(html).not.toContain('javascript:');
		expect(html).not.toContain('data:');
		expect(html).not.toContain('<a');
		expect(html).not.toContain('<img');
		expect(html).toContain('click');
		expect(html).toContain('pixel');
	});

	it('renders Markdown image syntax as escaped alt text and never as an img tag', () => {
		const html = renderMarkdown(
			'![Café photo](https://example.com/photo.png) and ![unsafe](javascript:alert(1))'
		);

		expect(html).not.toContain('<img');
		expect(html).not.toContain('src=');
		expect(html).not.toContain('javascript:');
		expect(html).toContain('Café photo');
		expect(html).toContain('unsafe');
	});

	it('escapes HTML-looking text inside code and paragraphs', () => {
		const html = renderMarkdown('A < B & C\n\n`<script>`');

		expect(html).toContain('A &lt; B &amp; C');
		expect(html).toContain('<code>&lt;script&gt;</code>');
		expect(html).not.toContain('<script>');
	});

	it('returns an empty string for an empty note', () => {
		expect(renderMarkdown('')).toBe('');
		expect(renderMarkdown('   \n  ')).toBe('');
	});
});
