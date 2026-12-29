/* ============================================
   EDITOR — Rich text, formatação, cores, imagens (drag resize + Ctrl+V)
   A formatação é feita pelo módulo richtext.js (sem document.execCommand).
   ============================================ */

import { exec, insertImage as insertImageAtCursor, initRichText } from './richtext.js';

const EDITOR_SELECTOR = '.rich-editor, .block-content-editor';

function noteEditor() {
    return document.getElementById('modalContentEditor');
}

/**
 * Aplica comando de formatação no editor de notas
 */
export function formatText(command, value) {
    exec(noteEditor(), command, value);
}

/**
 * Aplica cor ao texto selecionado no editor de notas ('initial' volta à cor padrão do tema)
 */
export function applyTextColor(command, color) {
    exec(noteEditor(), command, color);
}

/**
 * Aplica formatação no bloco de análise
 */
export function formatAnalysisBlock(buttonElement, command, value = null) {
    const editor = buttonElement.closest('.block-wrapper').querySelector('.block-content-editor');
    exec(editor, command, value);
}

/**
 * Altera o tamanho do texto selecionado
 */
export function changeTextSize(size) {
    exec(noteEditor(), 'fontSize', size);
}

/**
 * Seleciona a cor do cartão de nota na paleta
 */
export function selectNoteColor(color) {
    document.querySelectorAll('.color-palette .color-option').forEach(o => o.classList.remove('active'));
    const selected = document.querySelector(`.color-palette .color-option[data-color="${color}"]`);
    if (selected) selected.classList.add('active');
}

/**
 * Lê um arquivo de imagem como data URL
 */
function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

async function insertFileInto(editor, file) {
    if (!editor || !file) return;
    const src = await readAsDataURL(file);
    insertImageAtCursor(editor, src);
}

/**
 * Insere imagem no editor de notas
 */
export async function insertImage(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    await insertFileInto(noteEditor(), file);
    input.value = '';
}

/**
 * Insere imagem em bloco de análise
 */
export async function insertAnalysisImage(input, blockId) {
    const file = input.files && input.files[0];
    if (!file) return;
    const targetEditor = document.querySelector(`.block-content-editor[data-id="${blockId}"]`);
    await insertFileInto(targetEditor, file);
    input.value = '';
}

/* =========================================
   IMAGE DRAG RESIZE — Clicar e arrastar para redimensionar
   ========================================= */

let resizingImage = null;
let resizeStartX = 0;
let resizeStartWidth = 0;

function onImageMouseDown(e) {
    if (e.target.tagName !== 'IMG') return;
    if (!e.target.closest(EDITOR_SELECTOR)) return;

    e.preventDefault();
    resizingImage = e.target;
    resizeStartX = e.clientX || (e.touches && e.touches[0].clientX);
    resizeStartWidth = resizingImage.offsetWidth;
    resizingImage.classList.add('img-resizing');
    document.addEventListener('mousemove', onImageMouseMove);
    document.addEventListener('mouseup', onImageMouseUp);
    document.addEventListener('touchmove', onImageMouseMove, { passive: false });
    document.addEventListener('touchend', onImageMouseUp);
}

function onImageMouseMove(e) {
    if (!resizingImage) return;
    e.preventDefault();
    const clientX = e.clientX || (e.touches && e.touches[0].clientX);
    const delta = clientX - resizeStartX;
    const newWidth = Math.max(50, resizeStartWidth + delta);
    const ratio = resizingImage.naturalHeight / resizingImage.naturalWidth;
    resizingImage.style.width = newWidth + 'px';
    resizingImage.style.height = Math.round(newWidth * ratio) + 'px';
}

function onImageMouseUp() {
    if (resizingImage) {
        resizingImage.classList.remove('img-resizing');
        resizingImage = null;
    }
    document.removeEventListener('mousemove', onImageMouseMove);
    document.removeEventListener('mouseup', onImageMouseUp);
    document.removeEventListener('touchmove', onImageMouseMove);
    document.removeEventListener('touchend', onImageMouseUp);
}

/* =========================================
   CTRL+V — Colar imagens da área de transferência
   ========================================= */

function onEditorPaste(e) {
    const editor = e.target.closest?.(EDITOR_SELECTOR);
    if (!editor) return;

    const items = e.clipboardData?.items;
    if (!items) return;

    for (const item of items) {
        if (item.type.startsWith('image/')) {
            e.preventDefault();
            insertFileInto(editor, item.getAsFile());
            return;
        }
    }
}

/**
 * Configura os editores: formatação/atalhos/histórico, resize de imagem e paste
 */
export function setupImageToggling() {
    initRichText(EDITOR_SELECTOR);

    // Drag resize: mousedown on images
    document.body.addEventListener('mousedown', onImageMouseDown);
    document.body.addEventListener('touchstart', onImageMouseDown, { passive: false });

    // Ctrl+V paste images
    document.body.addEventListener('paste', onEditorPaste);
}
