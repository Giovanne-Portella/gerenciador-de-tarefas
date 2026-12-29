/* ============================================
   RICHTEXT — Formatação dos editores contenteditable sem document.execCommand
   Usa Selection/Range e Input Events (beforeinput) e mantém um histórico
   próprio por editor (Ctrl+Z / Ctrl+Y), já que a edição direta do DOM não
   entra na pilha de desfazer nativa do navegador.
   ============================================ */

const ZWSP = '\u200B';

const INLINE_FORMATS = {
    bold: { tag: 'STRONG', tags: ['STRONG', 'B'], style: el => /^(bold|[6-9]00)$/.test(el.style.fontWeight), clearStyle: el => { el.style.fontWeight = ''; } },
    italic: { tag: 'EM', tags: ['EM', 'I'], style: el => el.style.fontStyle === 'italic', clearStyle: el => { el.style.fontStyle = ''; } },
    underline: { tag: 'U', tags: ['U'], style: el => el.style.textDecoration.includes('underline'), clearStyle: el => { el.style.textDecoration = el.style.textDecoration.replace('underline', '').trim(); } },
    strikeThrough: { tag: 'S', tags: ['S', 'STRIKE', 'DEL'], style: el => el.style.textDecoration.includes('line-through'), clearStyle: el => { el.style.textDecoration = el.style.textDecoration.replace('line-through', '').trim(); } }
};

const INLINE_TAGS = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'SPAN', 'FONT', 'MARK', 'SUB', 'SUP', 'SMALL', 'BIG', 'CODE', 'INS']);
const REMOVABLE_TAGS = new Set([...INLINE_TAGS].filter(t => t !== 'A'));
const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'PRE', 'BLOCKQUOTE']);
const LIST_TAGS = new Set(['UL', 'OL']);
const STRUCTURE_TAGS = new Set(['UL', 'OL', 'TABLE', 'TBODY', 'THEAD', 'TR']);

const ALIGN = { justifyLeft: '', justifyCenter: 'center', justifyRight: 'right', justifyFull: 'justify' };
const INDENT_STEP = 40;

/* =========================================
   Utilidades de DOM
   ========================================= */

const isText = n => n && n.nodeType === Node.TEXT_NODE;
const isElement = n => n && n.nodeType === Node.ELEMENT_NODE;
const isInlineNode = n => isText(n) || (isElement(n) && (INLINE_TAGS.has(n.tagName) || n.tagName === 'BR' || n.tagName === 'IMG'));

function findAncestor(node, editor, predicate) {
    let n = isText(node) ? node.parentNode : node;
    while (n && n !== editor) {
        if (isElement(n) && predicate(n)) return n;
        n = n.parentNode;
    }
    return null;
}

function wrap(node, wrapper) {
    node.parentNode.insertBefore(wrapper, node);
    wrapper.appendChild(node);
    return wrapper;
}

function unwrap(el) {
    const parent = el.parentNode;
    while (el.firstChild) parent.insertBefore(el.firstChild, el);
    el.remove();
}

function unwrapIfBare(el) {
    if (el.tagName === 'SPAN' || el.tagName === 'FONT') {
        if (!el.getAttribute('style')) el.removeAttribute('style');
        if (el.attributes.length === 0) unwrap(el);
    }
}

/** Move os irmãos de child para clones rasos de el, antes e depois: el fica só com child */
function splitAround(el, child) {
    if (child.nextSibling) {
        const after = el.cloneNode(false);
        after.removeAttribute('id');
        while (child.nextSibling) after.appendChild(child.nextSibling);
        el.after(after);
    }
    if (child.previousSibling) {
        const before = el.cloneNode(false);
        before.removeAttribute('id');
        while (el.firstChild !== child) before.appendChild(el.firstChild);
        el.before(before);
    }
}

/** Separa o caminho de node até ancestor, para que ancestor contenha só node */
function isolate(node, ancestor) {
    let child = node;
    let parent = node.parentNode;
    for (;;) {
        splitAround(parent, child);
        if (parent === ancestor) return parent;
        child = parent;
        parent = parent.parentNode;
    }
}

/** Tira de node toda formatação vinda de ancestrais que casam com predicate */
function stripAncestors(node, editor, predicate, strip) {
    let ancestor = findAncestor(node, editor, el => INLINE_TAGS.has(el.tagName) && predicate(el));
    let guard = 0;
    while (ancestor && guard++ < 50) {
        strip(isolate(node, ancestor));
        ancestor = findAncestor(node, editor, el => INLINE_TAGS.has(el.tagName) && predicate(el));
    }
}

function sameShallow(a, b) {
    if (!isElement(a) || !isElement(b) || a.tagName !== b.tagName) return false;
    if (a.attributes.length !== b.attributes.length) return false;
    for (const attr of a.attributes) {
        if (b.getAttribute(attr.name) !== attr.value) return false;
    }
    return true;
}

/** Junta irmãos iguais, remove inline vazio e junta textos adjacentes */
function cleanup(editor) {
    const inlineEls = [...editor.querySelectorAll('*')].filter(el => INLINE_TAGS.has(el.tagName));
    for (const el of inlineEls) {
        if (!el.isConnected) continue;
        const hasContent = el.textContent.length > 0 || el.querySelector('img, br');
        if (!hasContent) { el.remove(); continue; }
        while (el.nextSibling && sameShallow(el, el.nextSibling)) {
            const next = el.nextSibling;
            while (next.firstChild) el.appendChild(next.firstChild);
            next.remove();
        }
    }
    for (const list of editor.querySelectorAll('ul, ol')) {
        if (list.isConnected && list.nextElementSibling && list.nextSibling === list.nextElementSibling && sameShallow(list, list.nextElementSibling)) {
            const next = list.nextElementSibling;
            while (next.firstChild) list.appendChild(next.firstChild);
            next.remove();
        }
    }
    editor.normalize();
}

/* =========================================
   Seleção — offsets de texto (sobrevivem às mudanças de estrutura)
   ========================================= */

const savedRanges = new WeakMap();

export function getSelectionOffsets(editor, range) {
    const pre = document.createRange();
    pre.selectNodeContents(editor);
    pre.setEnd(range.startContainer, range.startOffset);
    const start = pre.toString().length;
    pre.setEnd(range.endContainer, range.endOffset);
    return { start, end: pre.toString().length };
}

export function setSelectionOffsets(editor, start, end) {
    const range = document.createRange();
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let pos = 0;
    let startSet = false;
    let endSet = false;
    let node;
    while ((node = walker.nextNode())) {
        const len = node.length;
        if (!startSet && start <= pos + len) {
            range.setStart(node, start - pos);
            startSet = true;
        }
        if (startSet && end <= pos + len) {
            range.setEnd(node, end - pos);
            endSet = true;
            break;
        }
        pos += len;
    }
    if (!startSet) {
        range.selectNodeContents(editor);
        range.collapse(false);
    } else if (!endSet) {
        range.collapse(true);
    }
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return range;
}

/**
 * Seleção alvo do comando: a atual se estiver no editor; senão a última salva
 * (o foco foi para um <select> da toolbar); senão o fim do editor.
 * Lê antes de focar, porque o focus() pode mover o cursor para o início.
 */
function focusRange(editor) {
    const sel = window.getSelection();
    let range;
    if (sel.rangeCount && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0).cloneRange();
    } else {
        const saved = savedRanges.get(editor);
        range = document.createRange();
        if (saved && editor.contains(saved.startContainer) && editor.contains(saved.endContainer)) {
            range.setStart(saved.startContainer, saved.startOffset);
            range.setEnd(saved.endContainer, saved.endOffset);
        } else {
            range.selectNodeContents(editor);
            range.collapse(false);
        }
    }
    editor.focus({ preventScroll: true });
    sel.removeAllRanges();
    sel.addRange(range);
    return range;
}

function splitBoundaries(range) {
    let sc = range.startContainer;
    let so = range.startOffset;
    let ec = range.endContainer;
    let eo = range.endOffset;
    if (isText(ec) && eo > 0 && eo < ec.length) ec.splitText(eo);
    if (isText(sc) && so > 0 && so < sc.length) {
        const tail = sc.splitText(so);
        if (ec === sc) { ec = tail; eo -= so; }
        sc = tail;
        so = 0;
    }
    range.setStart(sc, so);
    range.setEnd(ec, eo);
}

/** Textos (inteiros, já divididos nas bordas) dentro da seleção */
function selectedTextNodes(range) {
    if (range.collapsed) return [];
    splitBoundaries(range);
    const common = range.commonAncestorContainer;
    const root = isText(common) ? common.parentNode : common;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) {
        if (!n.length || !range.intersectsNode(n)) continue;
        if (n === range.startContainer && range.startOffset >= n.length) continue;
        if (n === range.endContainer && range.endOffset === 0) continue;
        if (!n.data.trim() && STRUCTURE_TAGS.has(n.parentNode.tagName)) continue;
        nodes.push(n);
    }
    return nodes;
}

/** Folhas (texto, BR, IMG) tocadas pela seleção, ou o nó do cursor */
function selectedLeaves(editor, range) {
    if (range.collapsed) {
        let node = range.startContainer;
        if (isElement(node) && node.childNodes.length) {
            node = node.childNodes[Math.min(range.startOffset, node.childNodes.length - 1)];
        }
        return [node];
    }
    const common = range.commonAncestorContainer;
    const root = isText(common) ? common.parentNode : common;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
        acceptNode: n => (isText(n) || n.tagName === 'BR' || n.tagName === 'IMG') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
    });
    const leaves = [];
    let n;
    while ((n = walker.nextNode())) {
        if (!range.intersectsNode(n)) continue;
        if (isText(n) && n === range.endContainer && range.endOffset === 0 && range.startContainer !== n) continue;
        if (isText(n) && !n.data.trim() && STRUCTURE_TAGS.has(n.parentNode.tagName)) continue;
        leaves.push(n);
    }
    return leaves.length ? leaves : [range.startContainer];
}

/* =========================================
   Inserção no cursor
   ========================================= */

function insertAtCursor(editor, range, nodes, caretInside = null) {
    range.deleteContents();
    const frag = document.createDocumentFragment();
    nodes.forEach(n => frag.appendChild(n));
    const last = frag.lastChild;
    range.insertNode(frag);
    const sel = window.getSelection();
    const caret = document.createRange();
    if (caretInside) {
        caret.setStart(caretInside, caretInside.length);
    } else if (last) {
        caret.setStartAfter(last);
    }
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
}

/* =========================================
   Comandos inline
   ========================================= */

/** Elemento inline que aplica o formato (pela tag ou pelo style) */
function matchesFormat(el, format) {
    return INLINE_TAGS.has(el.tagName) && (format.tags.includes(el.tagName) || format.style(el));
}

function stripFormat(format) {
    return el => {
        if (format.tags.includes(el.tagName)) {
            unwrap(el);
        } else {
            format.clearStyle(el);
            unwrapIfBare(el);
        }
    };
}

function toggleInline(editor, range, format) {
    if (range.collapsed) {
        const marker = document.createTextNode(ZWSP);
        const active = findAncestor(range.startContainer, editor, el => matchesFormat(el, format));
        if (active) {
            insertAtCursor(editor, range, [marker], marker);
            stripAncestors(marker, editor, el => matchesFormat(el, format), stripFormat(format));
            placeCaretAfter(marker);
        } else {
            const el = document.createElement(format.tag);
            el.appendChild(marker);
            insertAtCursor(editor, range, [el], marker);
        }
        return false;
    }
    const nodes = selectedTextNodes(range);
    if (!nodes.length) return true;
    const allFormatted = nodes.every(n => findAncestor(n, editor, el => matchesFormat(el, format)));
    for (const n of nodes) {
        if (allFormatted) {
            stripAncestors(n, editor, el => matchesFormat(el, format), stripFormat(format));
        } else if (!findAncestor(n, editor, el => matchesFormat(el, format))) {
            wrap(n, document.createElement(format.tag));
        }
    }
    return true;
}

function placeCaretAfter(textNode) {
    const sel = window.getSelection();
    const caret = document.createRange();
    caret.setStart(textNode, textNode.length);
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
}

function applyStyle(editor, range, prop, value) {
    if (range.collapsed) {
        const marker = document.createTextNode(ZWSP);
        const span = document.createElement('span');
        span.style[prop] = value;
        span.appendChild(marker);
        insertAtCursor(editor, range, [span], marker);
        return false;
    }
    // O span mais interno vence no CSS, então basta envolver cada texto selecionado
    for (const n of selectedTextNodes(range)) {
        const parent = n.parentNode;
        if (parent.tagName === 'SPAN' && parent !== editor && parent.childNodes.length === 1) {
            parent.style[prop] = value;
        } else {
            const span = document.createElement('span');
            span.style[prop] = value;
            wrap(n, span);
        }
    }
    return true;
}

function clearColor(editor, range) {
    for (const n of selectedTextNodes(range)) {
        stripAncestors(
            n, editor,
            el => !!el.style?.color || (el.tagName === 'FONT' && el.hasAttribute('color')),
            el => {
                el.style.color = '';
                el.removeAttribute('color');
                unwrapIfBare(el);
            }
        );
    }
    return true;
}

function removeFormat(editor, range) {
    for (const n of selectedTextNodes(range)) {
        stripAncestors(n, editor, el => REMOVABLE_TAGS.has(el.tagName), unwrap);
    }
    return true;
}

/* =========================================
   Links
   ========================================= */

export function sanitizeUrl(url) {
    const value = String(url || '').trim();
    if (!value) return null;
    if (/^(javascript|data|vbscript):/i.test(value.replace(/\s+/g, ''))) return null;
    if (/^(https?:|mailto:|tel:|\/|#|\.)/i.test(value)) return value;
    return `https://${value}`;
}

function createLink(editor, range, rawUrl) {
    const url = sanitizeUrl(rawUrl);
    if (!url) return false;
    const existing = findAncestor(range.startContainer, editor, el => el.tagName === 'A');
    if (existing && (range.collapsed || existing.contains(range.endContainer))) {
        existing.setAttribute('href', url);
        return true;
    }
    if (range.collapsed) {
        const a = document.createElement('a');
        a.href = url;
        a.textContent = url;
        insertAtCursor(editor, range, [a]);
        return false;
    }
    for (const n of selectedTextNodes(range)) {
        const link = findAncestor(n, editor, el => el.tagName === 'A');
        if (link) {
            link.setAttribute('href', url);
        } else {
            const a = document.createElement('a');
            a.setAttribute('href', url);
            wrap(n, a);
        }
    }
    return true;
}

/* =========================================
   Comandos de bloco
   ========================================= */

function topLevelChild(node, editor) {
    let n = node;
    while (n.parentNode && n.parentNode !== editor) n = n.parentNode;
    return n.parentNode === editor ? n : null;
}

/** Envolve a linha solta (texto direto no editor) em um <div> */
function wrapRootRun(editor, node) {
    let start = node;
    let end = node;
    if (node.nodeName !== 'BR') {
        while (start.previousSibling && isInlineNode(start.previousSibling) && start.previousSibling.nodeName !== 'BR') start = start.previousSibling;
        while (end.nextSibling && isInlineNode(end.nextSibling) && end.nextSibling.nodeName !== 'BR') end = end.nextSibling;
    }
    const div = document.createElement('div');
    editor.insertBefore(div, start);
    let n = start;
    while (n) {
        const next = n.nextSibling;
        div.appendChild(n);
        if (n === end) break;
        n = next;
    }
    if (div.lastChild?.nodeName !== 'BR' && div.nextSibling?.nodeName === 'BR') div.nextSibling.remove();
    return div;
}

function blockOf(node, editor) {
    return findAncestor(node, editor, el => BLOCK_TAGS.has(el.tagName));
}

function selectedBlocks(editor, range) {
    if (!editor.firstChild) {
        const div = document.createElement('div');
        div.appendChild(document.createElement('br'));
        editor.appendChild(div);
        range.setStart(div, 0);
        range.collapse(true);
    }
    const blocks = [];
    for (const leaf of selectedLeaves(editor, range)) {
        let block = leaf === editor ? null : blockOf(leaf, editor);
        if (!block) {
            const rootChild = leaf === editor ? editor.lastChild : topLevelChild(leaf, editor);
            if (!rootChild) continue;
            block = isElement(rootChild) && BLOCK_TAGS.has(rootChild.tagName) ? rootChild : wrapRootRun(editor, rootChild);
        }
        if (!blocks.includes(block)) blocks.push(block);
    }
    return blocks;
}

function formatBlock(editor, range, rawTag) {
    const tag = String(rawTag || '').replace(/[<>]/g, '').toUpperCase();
    if (!/^(P|DIV|H[1-6]|PRE|BLOCKQUOTE)$/.test(tag)) return false;
    for (const block of selectedBlocks(editor, range)) {
        if (block.tagName === tag) continue;
        if (block.tagName === 'LI') {
            const inner = block.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6, :scope > p, :scope > pre, :scope > blockquote');
            if (inner) unwrap(inner);
            if (tag !== 'P' && tag !== 'DIV') {
                const el = document.createElement(tag);
                while (block.firstChild) el.appendChild(block.firstChild);
                block.appendChild(el);
            }
            continue;
        }
        const el = document.createElement(tag);
        const style = block.getAttribute('style');
        if (style) el.setAttribute('style', style);
        while (block.firstChild) el.appendChild(block.firstChild);
        block.replaceWith(el);
    }
    return true;
}

function setAlign(editor, range, value) {
    for (const block of selectedBlocks(editor, range)) {
        block.style.textAlign = value;
        if (!block.getAttribute('style')) block.removeAttribute('style');
    }
    return true;
}

function indent(editor, range, direction) {
    for (const block of selectedBlocks(editor, range)) {
        const current = parseInt(block.style.marginLeft, 10) || 0;
        const next = Math.max(0, current + direction * INDENT_STEP);
        block.style.marginLeft = next ? `${next}px` : '';
        if (!block.getAttribute('style')) block.removeAttribute('style');
    }
    return true;
}

function toggleList(editor, range, listTag) {
    const blocks = selectedBlocks(editor, range);
    if (!blocks.length) return false;
    const allInList = blocks.every(b => b.tagName === 'LI' && b.parentNode.tagName === listTag);

    if (allInList) {
        for (const li of blocks) {
            const list = li.parentNode;
            splitAround(list, li);
            const div = document.createElement('div');
            const style = li.getAttribute('style');
            if (style) div.setAttribute('style', style);
            while (li.firstChild) div.appendChild(li.firstChild);
            list.replaceWith(div);
        }
        return true;
    }

    let newList = null;
    for (const block of blocks) {
        if (block.tagName === 'LI') {
            const list = block.parentNode;
            if (LIST_TAGS.has(list.tagName) && list.tagName !== listTag) {
                const replacement = document.createElement(listTag);
                while (list.firstChild) replacement.appendChild(list.firstChild);
                list.replaceWith(replacement);
            }
            continue;
        }
        if (!newList) {
            newList = document.createElement(listTag);
            block.before(newList);
        }
        const li = document.createElement('li');
        const style = block.getAttribute('style');
        if (style) li.setAttribute('style', style);
        if (/^H[1-6]$|^PRE$|^BLOCKQUOTE$/.test(block.tagName)) {
            li.appendChild(block);
        } else {
            while (block.firstChild) li.appendChild(block.firstChild);
            block.remove();
        }
        newList.appendChild(li);
    }
    return true;
}

/* =========================================
   Inserção de HTML (imagens, HR, bloco de código)
   ========================================= */

function sanitizeFragment(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    template.content.querySelectorAll('script, style, iframe, object, embed').forEach(el => el.remove());
    template.content.querySelectorAll('*').forEach(el => {
        for (const attr of [...el.attributes]) {
            if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
            if ((attr.name === 'href' || attr.name === 'src') && /^\s*(javascript|vbscript):/i.test(attr.value)) el.removeAttribute(attr.name);
        }
    });
    return template.content;
}

function insertHTML(editor, range, html) {
    const frag = sanitizeFragment(html);
    insertAtCursor(editor, range, [...frag.childNodes]);
    return false;
}

export function escapeAttr(value) {
    return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* =========================================
   API pública
   ========================================= */

/**
 * Executa um comando de formatação no editor (mesmos nomes do antigo execCommand).
 * @returns {boolean} se o comando foi aplicado
 */
export function exec(editor, command, value = null) {
    if (!editor || !editor.isContentEditable) return false;
    const history = getHistory(editor);
    const range = focusRange(editor);
    history.beforeChange();
    const offsets = getSelectionOffsets(editor, range);

    let applied;
    let keepOffsets = true;
    switch (command) {
        case 'bold':
        case 'italic':
        case 'underline':
        case 'strikeThrough':
            keepOffsets = toggleInline(editor, range, INLINE_FORMATS[command]);
            applied = true;
            break;
        case 'foreColor':
            keepOffsets = (value === 'initial' || !value) ? clearColor(editor, range) : applyStyle(editor, range, 'color', value);
            applied = true;
            break;
        case 'fontSize':
            if (!value) return false;
            keepOffsets = applyStyle(editor, range, 'fontSize', value);
            applied = true;
            break;
        case 'fontName':
            if (!value) return false;
            keepOffsets = applyStyle(editor, range, 'fontFamily', value);
            applied = true;
            break;
        case 'justifyLeft':
        case 'justifyCenter':
        case 'justifyRight':
        case 'justifyFull':
            applied = setAlign(editor, range, ALIGN[command]);
            break;
        case 'insertUnorderedList':
            applied = toggleList(editor, range, 'UL');
            break;
        case 'insertOrderedList':
            applied = toggleList(editor, range, 'OL');
            break;
        case 'indent':
            applied = indent(editor, range, 1);
            break;
        case 'outdent':
            applied = indent(editor, range, -1);
            break;
        case 'formatBlock':
            applied = formatBlock(editor, range, value);
            break;
        case 'createLink':
            keepOffsets = createLink(editor, range, value);
            applied = keepOffsets || !!sanitizeUrl(value);
            break;
        case 'removeFormat':
            applied = removeFormat(editor, range);
            break;
        case 'insertHTML':
            keepOffsets = insertHTML(editor, range, value || '');
            applied = true;
            break;
        case 'insertImage':
            if (!value) return false;
            keepOffsets = insertHTML(editor, range, `<img src="${escapeAttr(value)}" style="max-width:100%;" />`);
            applied = true;
            break;
        case 'insertHorizontalRule':
            keepOffsets = insertHTML(editor, range, '<hr />');
            applied = true;
            break;
        default:
            console.warn(`[richtext] comando não suportado: ${command}`);
            return false;
    }

    if (!applied) return false;
    const sel = window.getSelection();
    const caret = !keepOffsets && sel.rangeCount ? getSelectionOffsets(editor, sel.getRangeAt(0)) : null;
    cleanup(editor);
    if (keepOffsets) setSelectionOffsets(editor, offsets.start, offsets.end);
    else if (caret) setSelectionOffsets(editor, caret.start, caret.end);
    history.afterChange();
    notifyInput(editor);
    return true;
}

/** HTML do editor sem os marcadores de cursor (ZWSP) */
export function getEditorHTML(editor) {
    return cleanHTML(editor.innerHTML);
}

export function cleanHTML(html) {
    return String(html || '').replace(/\u200B/g, '');
}

/** Insere uma imagem (URL ou data URL) no cursor do editor */
export function insertImage(editor, src) {
    return exec(editor, 'insertImage', src);
}

/** Zera o histórico do editor (ao carregar outro conteúdo) */
export function resetHistory(editor) {
    getHistory(editor).reset();
}

/* =========================================
   Histórico por editor
   ========================================= */

const TYPING_GROUP_MS = 400;
const HISTORY_LIMIT = 100;
const histories = new WeakMap();
let notifying = false;

class EditorHistory {
    constructor(editor) {
        this.editor = editor;
        this.typingTimer = null;
        this.reset();
    }

    snapshot() {
        const sel = window.getSelection();
        let offsets = null;
        if (sel.rangeCount && this.editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
            offsets = getSelectionOffsets(this.editor, sel.getRangeAt(0));
        }
        return { html: this.editor.innerHTML, offsets };
    }

    reset() {
        clearTimeout(this.typingTimer);
        this.typingTimer = null;
        this.stack = [this.snapshot()];
        this.index = 0;
    }

    /** Conteúdo trocado por código (abrir outra nota) vira a nova base do histórico */
    syncExternal() {
        if (!this.typingTimer && this.editor.innerHTML !== this.stack[this.index].html) this.reset();
    }

    record() {
        clearTimeout(this.typingTimer);
        this.typingTimer = null;
        const snap = this.snapshot();
        if (snap.html === this.stack[this.index].html) {
            this.stack[this.index].offsets = snap.offsets;
            return;
        }
        this.stack = this.stack.slice(0, this.index + 1);
        this.stack.push(snap);
        if (this.stack.length > HISTORY_LIMIT) this.stack.shift();
        this.index = this.stack.length - 1;
    }

    beforeChange() {
        if (this.typingTimer) this.record();
        else this.syncExternal();
        this.stack[this.index].offsets = this.snapshot().offsets;
    }

    afterChange() {
        this.record();
    }

    onTyping() {
        clearTimeout(this.typingTimer);
        this.typingTimer = setTimeout(() => this.record(), TYPING_GROUP_MS);
    }

    undo() {
        if (this.typingTimer) this.record();
        else this.syncExternal();
        if (this.index <= 0) return false;
        this.index--;
        this.restore(this.stack[this.index]);
        return true;
    }

    redo() {
        if (this.typingTimer) this.record();
        if (this.index >= this.stack.length - 1) return false;
        this.index++;
        this.restore(this.stack[this.index]);
        return true;
    }

    restore(snap) {
        this.editor.innerHTML = snap.html;
        if (snap.offsets) setSelectionOffsets(this.editor, snap.offsets.start, snap.offsets.end);
        notifyInput(this.editor);
    }
}

function getHistory(editor) {
    let h = histories.get(editor);
    if (!h) {
        h = new EditorHistory(editor);
        histories.set(editor, h);
    }
    return h;
}

export function undo(editor) { return getHistory(editor).undo(); }
export function redo(editor) { return getHistory(editor).redo(); }

/** Dispara 'input' para quem escuta o editor (TOC, "não salvo") sem contar como digitação */
function notifyInput(editor) {
    notifying = true;
    try {
        editor.dispatchEvent(new Event('input', { bubbles: true }));
    } finally {
        notifying = false;
    }
}

/* =========================================
   Eventos (delegados) — beforeinput, atalhos, histórico
   ========================================= */

const BEFOREINPUT_COMMANDS = {
    formatBold: 'bold',
    formatItalic: 'italic',
    formatUnderline: 'underline',
    formatStrikeThrough: 'strikeThrough',
    formatJustifyLeft: 'justifyLeft',
    formatJustifyCenter: 'justifyCenter',
    formatJustifyRight: 'justifyRight',
    formatJustifyFull: 'justifyFull',
    formatIndent: 'indent',
    formatOutdent: 'outdent',
    formatRemove: 'removeFormat',
    insertOrderedList: 'insertOrderedList',
    insertUnorderedList: 'insertUnorderedList',
    insertHorizontalRule: 'insertHorizontalRule'
};

const SHORTCUTS = { b: 'bold', i: 'italic', u: 'underline' };

let initializedSelector = null;

/**
 * Liga os editores que casam com selector: atalhos, beforeinput e histórico.
 * Chamar uma vez por página.
 */
export function initRichText(selector) {
    if (initializedSelector) {
        initializedSelector = `${initializedSelector}, ${selector}`;
        return;
    }
    initializedSelector = selector;
    const editorOf = target => {
        const el = (isElement(target) ? target : target?.parentElement)?.closest?.(initializedSelector);
        return el && el.isContentEditable ? el : null;
    };

    document.addEventListener('beforeinput', (e) => {
        const editor = editorOf(e.target);
        if (!editor) return;
        if (e.inputType === 'historyUndo') { e.preventDefault(); undo(editor); return; }
        if (e.inputType === 'historyRedo') { e.preventDefault(); redo(editor); return; }
        const command = BEFOREINPUT_COMMANDS[e.inputType];
        if (command) {
            e.preventDefault();
            exec(editor, command);
            return;
        }
        getHistory(editor).syncExternal();
    });

    document.addEventListener('input', (e) => {
        if (notifying) return;
        const editor = editorOf(e.target);
        if (editor) getHistory(editor).onTyping();
    });

    document.addEventListener('keydown', (e) => {
        const editor = editorOf(e.target);
        if (!editor || !(e.ctrlKey || e.metaKey) || e.altKey) return;
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); undo(editor); return; }
        if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); e.stopPropagation(); redo(editor); return; }
        if (SHORTCUTS[key] && !e.shiftKey) { e.preventDefault(); exec(editor, SHORTCUTS[key]); }
    }, true);

    document.addEventListener('selectionchange', () => {
        const sel = window.getSelection();
        if (!sel.rangeCount) return;
        const range = sel.getRangeAt(0);
        const editor = editorOf(range.commonAncestorContainer);
        if (editor) savedRanges.set(editor, range.cloneRange());
    });
}
