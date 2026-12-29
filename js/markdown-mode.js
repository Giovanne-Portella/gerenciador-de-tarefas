/* ============================================
   MARKDOWN MODE — Alterna o editor rich text para Markdown com preview ao vivo
   O conteúdo salvo continua sendo HTML: ao voltar para rich text (ou salvar),
   o Markdown é convertido. Se o texto não foi editado, o HTML original fica
   intacto (nada de formatação perdida só por abrir o modo).
   ============================================ */

import { markdownToHtml, htmlToMarkdown, hasUnsupportedFormatting } from './lib/markdown.js';

const sessions = new WeakMap();
const activeEditors = new Set();

function toolbarOf(button) {
    return button?.closest('.formatting-toolbar, .block-toolbar') || null;
}

function enter(editor, button) {
    const images = new Map();
    const markdown = htmlToMarkdown(editor, { images });
    const lossy = hasUnsupportedFormatting(editor);

    const pane = document.createElement('div');
    pane.className = 'md-pane';

    if (lossy) {
        const notice = document.createElement('p');
        notice.className = 'md-notice';
        notice.textContent = 'Cor, tamanho, fonte, alinhamento, sublinhado e tamanho de imagem não existem em Markdown: '
            + 'se você editar aqui, essa formatação sai. Sem edição, o conteúdo original fica como está.';
        pane.appendChild(notice);
    }

    const source = document.createElement('textarea');
    source.className = 'md-source';
    source.value = markdown;
    source.spellcheck = true;
    source.setAttribute('aria-label', 'Conteúdo em Markdown');
    source.placeholder = '# Título\n\n**negrito**, *itálico*, ~~riscado~~, `código`\n\n- item\n1. item numerado\n\n[link](https://...)';

    const preview = document.createElement('div');
    preview.className = 'md-preview view-content';
    preview.setAttribute('role', 'region');
    preview.setAttribute('aria-label', 'Pré-visualização do Markdown');
    preview.setAttribute('aria-live', 'polite');

    const render = () => { preview.innerHTML = markdownToHtml(source.value, { images }); };
    source.addEventListener('input', render);
    render();

    const columns = document.createElement('div');
    columns.className = 'md-columns';
    columns.append(source, preview);
    pane.appendChild(columns);

    editor.after(pane);
    editor.hidden = true;
    button?.setAttribute('aria-pressed', 'true');
    toolbarOf(button)?.classList.add('md-active');

    sessions.set(editor, { pane, source, images, initial: markdown, button });
    activeEditors.add(editor);
    source.focus();
}

function leave(editor, { apply }) {
    const session = sessions.get(editor);
    if (!session) return;
    if (apply && session.source.value !== session.initial) {
        editor.innerHTML = markdownToHtml(session.source.value, { images: session.images });
        editor.dispatchEvent(new Event('input', { bubbles: true }));
    }
    session.pane.remove();
    editor.hidden = false;
    session.button?.setAttribute('aria-pressed', 'false');
    toolbarOf(session.button)?.classList.remove('md-active');
    sessions.delete(editor);
    activeEditors.delete(editor);
}

export function isMarkdownMode(editor) {
    return sessions.has(editor);
}

/** Liga/desliga o modo Markdown do editor */
export function toggleMarkdown(editor, button) {
    if (!editor) return;
    if (sessions.has(editor)) {
        leave(editor, { apply: true });
        editor.focus();
    } else {
        enter(editor, button);
    }
}

/** Aplica o Markdown pendente de todos os editores dentro de root (antes de salvar) */
export function flushMarkdown(root = document) {
    for (const editor of [...activeEditors]) {
        if (!editor.isConnected) {
            activeEditors.delete(editor);
            continue;
        }
        if (root.contains(editor)) leave(editor, { apply: true });
    }
}

/** Sai do modo sem aplicar (ao abrir outra nota no mesmo editor) */
export function discardMarkdown(editor) {
    leave(editor, { apply: false });
}

/* Handlers para os botões "MD" do HTML */
export function registerMarkdownGlobals() {
    window.toggleNoteMarkdown = (button) => toggleMarkdown(document.getElementById('modalContentEditor'), button);
    window.toggleBlockMarkdown = (button) => {
        const editor = button.closest('.block-wrapper')?.querySelector('.block-content-editor');
        toggleMarkdown(editor, button);
    };
}
