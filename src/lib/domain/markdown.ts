/**
 * Safe Markdown rendering for Task and Project notes.
 *
 * Notes are stored as plain Markdown text. Rendering escapes all text, strips
 * raw HTML (including scripts and event handlers), and allows only http(s),
 * mailto and same-site relative links.
 */

const UNSAFE_SCHEME = /^(?:javascript|vbscript|data|file):/i;

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function stripRawHtml(value: string): string {
	return value
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(
			/<(script|style|iframe|object|embed|svg|math|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
			''
		)
		.replace(/<\/?[a-zA-Z][^>]*>/g, '');
}

function safeUrl(raw: string): string | null {
	const url = raw.trim().replace(/^<|>$/g, '');
	if (!url) return null;
	for (let index = 0; index < url.length; index += 1) {
		const code = url.charCodeAt(index);
		if (code <= 0x1f || code === 0x7f) return null;
	}
	if (UNSAFE_SCHEME.test(url)) return null;

	const lower = url.toLowerCase();
	if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:')) {
		return url;
	}
	if (url.startsWith('/') && !url.startsWith('//')) return url;
	if (url.startsWith('#')) return url;
	return null;
}

function renderEmphasis(escaped: string): string {
	return escaped
		.replace(/~~([^~]+)~~/g, '<del>$1</del>')
		.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		.replace(/__([^_]+)__/g, '<strong>$1</strong>')
		.replace(/\*([^*]+)\*/g, '<em>$1</em>')
		.replace(/(^|[^A-Za-z0-9])_([^_]+)_(?=[^A-Za-z0-9]|$)/g, '$1<em>$2</em>');
}

function renderInline(raw: string, allowLinks = true): string {
	let output = '';
	let index = 0;

	while (index < raw.length) {
		const char = raw[index];

		if (char === '\\' && index + 1 < raw.length) {
			output += escapeHtml(raw[index + 1]);
			index += 2;
			continue;
		}

		if (char === '`') {
			const code = raw.slice(index).match(/^(`+)([\s\S]*?)\1/);
			if (code) {
				output += `<code>${escapeHtml(code[2].trim())}</code>`;
				index += code[0].length;
				continue;
			}
		}

		if (allowLinks && (char === '[' || (char === '!' && raw[index + 1] === '['))) {
			const isImage = char === '!';
			const rest = raw.slice(index + (isImage ? 1 : 0));
			const link = rest.match(/^\[([^\]]*)\]\(([^)]*)\)/);
			if (link) {
				const label = link[1];
				const rawUrl = link[2].trim().split(/\s+/)[0] ?? '';
				const url = safeUrl(rawUrl);
				const labelHtml = renderEmphasis(escapeHtml(stripRawHtml(label)));
				if (url) {
					if (isImage) {
						output += `<img src="${escapeHtml(url)}" alt="${escapeHtml(stripRawHtml(label))}" loading="lazy">`;
					} else {
						output += `<a href="${escapeHtml(url)}" rel="noopener noreferrer">${labelHtml}</a>`;
					}
				} else {
					output += labelHtml;
				}
				index += link[0].length + (isImage ? 1 : 0);
				continue;
			}
		}

		let next = index + 1;
		while (next < raw.length) {
			const candidate = raw[next];
			if (candidate === '\\' || candidate === '`') break;
			if (allowLinks && (candidate === '[' || (candidate === '!' && raw[next + 1] === '['))) {
				break;
			}
			next += 1;
		}

		const chunk = stripRawHtml(raw.slice(index, next));
		output += renderEmphasis(escapeHtml(chunk).replace(/\n/g, '<br>'));
		index = next;
	}

	return output;
}

/**
 * Render a Markdown note to sanitized HTML for the detail panel preview.
 */
export function renderMarkdown(markdown: string): string {
	const source = markdown.replace(/\r\n?/g, '\n');
	if (source.trim().length === 0) return '';

	const lines = source.split('\n');
	const blocks: string[] = [];
	let index = 0;

	while (index < lines.length) {
		const line = lines[index];

		if (line.trim() === '') {
			index += 1;
			continue;
		}

		const fence = line.match(/^\s*```\s*([A-Za-z0-9-]*)\s*$/);
		if (fence) {
			const language = fence[1];
			const codeLines: string[] = [];
			index += 1;
			while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
				codeLines.push(lines[index]);
				index += 1;
			}
			if (index < lines.length) index += 1;
			const languageClass = language ? ` class="language-${escapeHtml(language)}"` : '';
			blocks.push(`<pre><code${languageClass}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
			continue;
		}

		if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
			blocks.push('<hr>');
			index += 1;
			continue;
		}

		const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
		if (heading) {
			const level = heading[1].length;
			blocks.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
			index += 1;
			continue;
		}

		if (/^\s*>\s?/.test(line)) {
			const quoted: string[] = [];
			while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
				quoted.push(lines[index].replace(/^\s*>\s?/, ''));
				index += 1;
			}
			blocks.push(`<blockquote>${renderMarkdown(quoted.join('\n'))}</blockquote>`);
			continue;
		}

		if (/^\s*[-*+]\s+/.test(line)) {
			const items: string[] = [];
			while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
				items.push(lines[index].replace(/^\s*[-*+]\s+/, ''));
				index += 1;
			}
			blocks.push(`<ul>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ul>`);
			continue;
		}

		if (/^\s*\d+[.)]\s+/.test(line)) {
			const items: string[] = [];
			while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
				items.push(lines[index].replace(/^\s*\d+[.)]\s+/, ''));
				index += 1;
			}
			blocks.push(`<ol>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ol>`);
			continue;
		}

		const paragraph: string[] = [];
		while (
			index < lines.length &&
			lines[index].trim() !== '' &&
			!/^\s*```/.test(lines[index]) &&
			!/^\s{0,3}(#{1,6})\s+/.test(lines[index]) &&
			!/^\s*>\s?/.test(lines[index]) &&
			!/^\s*[-*+]\s+/.test(lines[index]) &&
			!/^\s*\d+[.)]\s+/.test(lines[index]) &&
			!/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(lines[index])
		) {
			paragraph.push(lines[index]);
			index += 1;
		}
		blocks.push(`<p>${renderInline(paragraph.join('\n'))}</p>`);
	}

	return blocks.join('\n');
}
