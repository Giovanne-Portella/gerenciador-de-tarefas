/* ============================================
   MARKDOWN — Conversão Markdown ⇄ HTML para o modo Markdown dos editores
   - markdownToHtml: pura (testada no Node), escapa todo HTML digitado
   - htmlToMarkdown: precisa de DOM (recebe um elemento)
   Suporta: títulos, negrito, itálico, riscado, código (inline e bloco),
   links, imagens, listas (com aninhamento), citação e linha horizontal.
   ============================================ */

const ESCAPABLE = /\\([\\`*_{}[\]()#+\-.!~>|])/g;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s*(```|~~~)\s*([\w-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const QUOTE = /^\s{0,3}>/;
const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,/i;

export function escapeHtml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function safeUrl(url, { image = false } = {}) {
    const value = String(url || '').trim();
    const compact = value.replace(/\s+/g, '');
    if (/^(javascript|vbscript):/i.test(compact)) return null;
    if (/^data:/i.test(compact)) return image && SAFE_DATA_IMAGE.test(compact) ? value : null;
    return value;
}

/* =========================================
   Markdown → HTML
   ========================================= */

function renderInline(text, opts) {
    const slots = [];
    const stash = (html) => `\u0000${slots.push(html) - 1}\u0000`;
    let s = String(text);

    s = s.replace(ESCAPABLE, (_, ch) => stash(escapeHtml(ch)));
    s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, ticks, code) => stash(`<code>${escapeHtml(code.trim())}</code>`));
    s = s.replace(/!\[([^\]]*)\]\(\s*<?((?:[^()\s>]|\([^()\s]*\))+)>?(?:\s+"([^"]*)")?\s*\)/g, (whole, alt, ref, title) => {
        const src = safeUrl(opts.images?.get(ref) || ref, { image: true });
        if (!src) return stash(escapeHtml(whole));
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return stash(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${titleAttr}>`);
    });
    s = s.replace(/\[([^\]]+)\]\(\s*<?((?:[^()\s>]|\([^()\s]*\))+)>?(?:\s+"([^"]*)")?\s*\)/g, (whole, label, url, title) => {
        const href = safeUrl(url);
        if (!href) return label;
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return `${stash(`<a href="${escapeHtml(href)}"${titleAttr}>`)}${label}${stash('</a>')}`;
    });
    s = s.replace(/<(https?:\/\/[^\s>]+)>/g, (_, url) => stash(`<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`));

    s = escapeHtml(s);
    s = s.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<em><strong>$1</strong></em>');
    s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>');
    s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>');
    s = s.replace(/(^|[^*\w])\*(?=[^\s*])([^*]*?[^\s*])\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^_\w])_(?=[^\s_])([^_]*?[^\s_])_(?![_\w])/g, '$1<em>$2</em>');

    for (let guard = 0; /\u0000\d+\u0000/.test(s) && guard < 5; guard++) {
        s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]);
    }
    return s;
}

function inlineWithBreaks(lines, opts) {
    return renderInline(lines.join('\n'), opts).replace(/\n/g, '<br>');
}

function isBlockStart(line) {
    return FENCE.test(line) || HEADING.test(line) || QUOTE.test(line) || LIST_ITEM.test(line) || HR.test(line);
}

function parseList(lines, start, opts) {
    const first = lines[start].match(LIST_ITEM);
    const baseIndent = first[1].length;
    const ordered = /\d/.test(first[2]);
    const startNumber = ordered ? parseInt(first[2], 10) : 1;
    const items = [];
    let i = start;

    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) {
            let j = i + 1;
            while (j < lines.length && !lines[j].trim()) j++;
            const next = j < lines.length && lines[j].match(LIST_ITEM);
            if (next && next[1].length >= baseIndent && /\d/.test(next[2]) === ordered) { i = j; continue; }
            break;
        }
        const m = line.match(LIST_ITEM);
        const indent = line.match(/^\s*/)[0].length;
        if (m && m[1].length === baseIndent) {
            if (/\d/.test(m[2]) !== ordered) break;
            items.push({ text: [m[3]], children: [] });
            i++;
            continue;
        }
        if (items.length && indent > baseIndent) {
            if (m) {
                const sub = parseList(lines, i, opts);
                items[items.length - 1].children.push(sub.html);
                i = sub.next;
            } else {
                items[items.length - 1].text.push(line.trim());
                i++;
            }
            continue;
        }
        if (!m && items.length && !isBlockStart(line)) {
            items[items.length - 1].text.push(line.trim());
            i++;
            continue;
        }
        break;
    }

    const tag = ordered ? 'ol' : 'ul';
    const startAttr = ordered && startNumber !== 1 ? ` start="${startNumber}"` : '';
    const body = items.map(item => `<li>${inlineWithBreaks(item.text, opts)}${item.children.join('')}</li>`).join('');
    return { html: `<${tag}${startAttr}>${body}</${tag}>`, next: i };
}

function parseBlocks(lines, opts) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { i++; continue; }

        let m = line.match(FENCE);
        if (m) {
            const fence = m[1];
            const lang = m[2];
            const code = [];
            i++;
            while (i < lines.length && !lines[i].trim().startsWith(fence)) code.push(lines[i++]);
            i++;
            const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
            out.push(`<pre><code${cls}>${escapeHtml(code.join('\n'))}</code></pre>`);
            continue;
        }
        m = line.match(HEADING);
        if (m) {
            const level = m[1].length;
            out.push(`<h${level}>${renderInline(m[2], opts)}</h${level}>`);
            i++;
            continue;
        }
        if (HR.test(line)) { out.push('<hr>'); i++; continue; }
        if (QUOTE.test(line)) {
            const inner = [];
            while (i < lines.length && QUOTE.test(lines[i])) inner.push(lines[i++].replace(/^\s{0,3}>\s?/, ''));
            out.push(`<blockquote>${parseBlocks(inner, opts).join('')}</blockquote>`);
            continue;
        }
        if (LIST_ITEM.test(line)) {
            const { html, next } = parseList(lines, i, opts);
            out.push(html);
            i = next;
            continue;
        }
        const paragraph = [];
        while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) paragraph.push(lines[i++].trim());
        out.push(`<p>${inlineWithBreaks(paragraph, opts)}</p>`);
    }
    return out;
}

/**
 * Converte Markdown em HTML seguro (o HTML digitado vira texto).
 * @param {string} markdown
 * @param {{ images?: Map<string, string> }} [opts] imagens guardadas por referência (img:N)
 */
export function markdownToHtml(markdown, opts = {}) {
    const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
    return parseBlocks(lines, opts).join('');
}

/* =========================================
   HTML → Markdown (DOM)
   ========================================= */

const BLOCKISH = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'PRE', 'BLOCKQUOTE', 'HR', 'TABLE', 'LI']);

function escapeMarkdown(text) {
    return text.replace(/[\\`*_[\]~]/g, '\\$&');
}

function escapeLineStart(line) {
    return line
        .replace(/^(\s*)([#>+-])(?=\s|$)/, '$1\\$2')
        .replace(/^(\s*\d+)([.)])(?=\s)/, '$1\\$2');
}

function wrapMark(mark, inner) {
    if (!inner.trim()) return inner;
    const lead = inner.match(/^\s*/)[0];
    const trail = inner.match(/\s*$/)[0];
    return `${lead}${mark}${inner.trim()}${mark}${trail}`;
}

/**
 * Converte o conteúdo de um elemento em Markdown.
 * Imagens em data URL viram referências curtas (img:N) guardadas em images,
 * para o texto não ficar com o base64 inteiro.
 * @param {Element} root
 * @param {{ images?: Map<string, string> }} [opts]
 */
export function htmlToMarkdown(root, opts = {}) {
    const images = opts.images || new Map();
    let imageCount = images.size;

    const imageRef = (src) => {
        if (!/^data:/i.test(src)) return src;
        for (const [key, value] of images) if (value === src) return key;
        const key = `img:${++imageCount}`;
        images.set(key, src);
        return key;
    };

    function inlineChildren(node) {
        let out = '';
        for (const child of node.childNodes) out += inlineNode(child);
        return out;
    }

    function inlineNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return escapeMarkdown(node.data.replace(/\u200B/g, ''));
        if (node.nodeType !== Node.ELEMENT_NODE) return '';
        switch (node.tagName) {
            case 'BR': return '\n';
            case 'STRONG':
            case 'B': return wrapMark('**', inlineChildren(node));
            case 'EM':
            case 'I': return wrapMark('*', inlineChildren(node));
            case 'S':
            case 'STRIKE':
            case 'DEL': return wrapMark('~~', inlineChildren(node));
            case 'CODE': return `\`${node.textContent}\``;
            case 'A': {
                const href = node.getAttribute('href') || '';
                const label = inlineChildren(node) || escapeMarkdown(href);
                return href ? `[${label}](${href.replace(/\s/g, '%20').replace(/\)/g, '%29')})` : label;
            }
            case 'IMG': {
                const src = node.getAttribute('src') || '';
                const alt = (node.getAttribute('alt') || '').replace(/[[\]]/g, '');
                return src ? `![${alt}](${imageRef(src)})` : '';
            }
            default: {
                let inner = inlineChildren(node);
                if (/^(bold|[6-9]00)$/.test(node.style?.fontWeight || '')) inner = wrapMark('**', inner);
                if (node.style?.fontStyle === 'italic') inner = wrapMark('*', inner);
                if (BLOCKISH.has(node.tagName)) return `\n${inner}\n`;
                return inner;
            }
        }
    }

    function list(el, depth) {
        const ordered = el.tagName === 'OL';
        let n = parseInt(el.getAttribute('start') || '1', 10);
        const indent = '  '.repeat(depth);
        const lines = [];
        for (const li of el.children) {
            if (li.tagName !== 'LI') continue;
            const marker = ordered ? `${n++}.` : '-';
            let text = '';
            const nested = [];
            for (const c of li.childNodes) {
                if (c.nodeType === Node.ELEMENT_NODE && (c.tagName === 'UL' || c.tagName === 'OL')) nested.push(list(c, depth + 1));
                else if (c.nodeType === Node.ELEMENT_NODE && BLOCKISH.has(c.tagName)) text += (text ? '\n' : '') + inlineChildren(c);
                else text += inlineNode(c);
            }
            const textLines = text.trim().split('\n');
            lines.push(`${indent}${marker} ${textLines[0]}`);
            textLines.slice(1).forEach(l => lines.push(`${indent}  ${l}`));
            nested.forEach(s => lines.push(s));
        }
        return lines.join('\n');
    }

    function blocks(container) {
        const parts = [];
        let lines = null;
        let inlineBuffer = '';
        const addLine = (text) => { (lines ||= []).push(escapeLineStart(text)); };
        const flushInline = () => {
            if (inlineBuffer) inlineBuffer.split('\n').forEach(addLine);
            inlineBuffer = '';
        };
        const flushParagraph = () => {
            flushInline();
            if (lines && lines.some(l => l.trim())) parts.push(lines.join('\n').replace(/\n+$/, ''));
            lines = null;
        };

        for (const child of container.childNodes) {
            const tag = child.nodeType === Node.ELEMENT_NODE ? child.tagName : null;
            if (!tag || !BLOCKISH.has(tag)) {
                inlineBuffer += inlineNode(child);
                continue;
            }
            flushInline();
            switch (tag) {
                case 'DIV': {
                    // contenteditable usa <div> por linha; <div><br></div> é linha em branco
                    if ([...child.children].some(c => BLOCKISH.has(c.tagName))) {
                        flushParagraph();
                        const inner = blocks(child);
                        if (inner) parts.push(inner);
                    } else {
                        const text = inlineChildren(child).replace(/\n$/, '');
                        if (!text.trim()) flushParagraph();
                        else text.split('\n').forEach(addLine);
                    }
                    break;
                }
                case 'P': {
                    flushParagraph();
                    const text = inlineChildren(child).trim();
                    if (text) parts.push(text.split('\n').map(escapeLineStart).join('\n'));
                    break;
                }
                case 'UL':
                case 'OL':
                    flushParagraph();
                    parts.push(list(child, 0));
                    break;
                case 'PRE':
                    flushParagraph();
                    parts.push(`\`\`\`\n${child.textContent.replace(/\n$/, '')}\n\`\`\``);
                    break;
                case 'BLOCKQUOTE':
                    flushParagraph();
                    parts.push(blocks(child).split('\n').map(l => (l ? `> ${l}` : '>')).join('\n'));
                    break;
                case 'HR':
                    flushParagraph();
                    parts.push('---');
                    break;
                default: {
                    flushParagraph();
                    const heading = /^H([1-6])$/.exec(tag);
                    const text = inlineChildren(child).replace(/\n/g, ' ').trim();
                    if (heading) parts.push(`${'#'.repeat(Number(heading[1]))} ${text}`);
                    else if (text) parts.push(text);
                }
            }
        }
        flushParagraph();
        return parts.filter(Boolean).join('\n\n');
    }

    return blocks(root).trim();
}

/** Formatação que não existe em Markdown (some se o texto for editado no modo Markdown) */
export function hasUnsupportedFormatting(root) {
    return !!root.querySelector(
        'u, font, mark, sub, sup, table, [style*="color"], [style*="font-size"], [style*="font-family"], ' +
        '[style*="text-align"], [style*="margin-left"], img[style*="width"]'
    );
}
