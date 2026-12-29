/* ============================================
   A11Y — Acessibilidade compartilhada (index, mapa mental, documentação)
   - nome acessível nos botões só com emoji/símbolo (vem do title)
   - elementos clicáveis que não são <button> viram botão para o teclado
   - modais: role="dialog", foco preso enquanto abertos, Esc fecha e o foco
     volta para quem abriu
   - região viva para avisos (toasts e anúncios do teclado)
   ============================================ */

const DIALOG_SELECTOR = '.modal, .doc-modal';
const OPEN_DIALOG_SELECTOR = '.modal.show, .doc-modal.show, .ct-overlay';
const CLOSE_SELECTOR = '.close-modal, .doc-modal-close, .ct-close, .mm-prop-close';
const FOCUSABLE = [
    'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
    'textarea:not([disabled])', '[contenteditable="true"]', '[tabindex]:not([tabindex="-1"])'
].join(', ');
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;

/* Itens clicáveis que não são <button>: viram botão para leitor de tela e teclado */
const PSEUDO_BUTTONS = '.color-option, .text-color-option, .collapsible-header, .add-column-btn, .doc-item-info, .doc-toc-item, .mm-map-info';
/* Botões de escolha que marcam a seleção com a classe .active */
const PRESSED_BY_ACTIVE = '.color-option, .theme-option, .mm-tool[data-tool], .theme-mode-btn, #lightModeBtn, #darkModeBtn';

let liveRegion = null;
const dialogStack = [];

/* =========================================
   Nomes acessíveis
   ========================================= */

function visibleText(el) {
    return (el.textContent || '').replace(EMOJI, '').replace(/\s+/g, ' ').trim();
}

/** Nome vindo do title quando o texto visível não diz nada (emoji, "B", "↶", "1. 2.") */
function labelElement(el) {
    if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) return;
    const title = el.getAttribute('title')?.trim();
    const text = visibleText(el);
    const meaningful = /\p{L}{3,}/u.test(text);
    if (title && !meaningful) {
        // Texto visível legível ("1. 2.", "MD") continua no nome, na mesma ordem (WCAG 2.5.3)
        const readable = /[\p{L}\p{N}]{2,}|\p{N}/u.test(text);
        el.setAttribute('aria-label', readable ? `${title}, ${text}` : title);
    }
    else if (!title && !meaningful && !text && el.matches('.text-color-option')) el.setAttribute('aria-label', 'Cor do texto');
    else if (meaningful && text !== (el.textContent || '').replace(/\s+/g, ' ').trim()) el.setAttribute('aria-label', text);
}

function enhancePseudoButton(el) {
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if (el.matches('.collapsible-header')) {
        const content = el.nextElementSibling;
        if (content?.id) el.setAttribute('aria-controls', content.id);
        el.setAttribute('aria-expanded', content?.classList.contains('show') ? 'true' : 'false');
    }
}

function syncPressed(el) {
    if (!el.matches(PRESSED_BY_ACTIVE)) return;
    el.setAttribute('aria-pressed', el.classList.contains('active') ? 'true' : 'false');
}

function enhanceDialog(modal) {
    if (modal.dataset.a11yDialog) return;
    modal.dataset.a11yDialog = '1';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    const title = modal.querySelector('.modal-title, .doc-modal-header h2, h2');
    if (title) {
        if (!title.id) title.id = `${modal.id || 'dialog'}-title`;
        modal.setAttribute('aria-labelledby', title.id);
    }
    modal.querySelectorAll(CLOSE_SELECTOR).forEach(btn => {
        if (!btn.hasAttribute('aria-label')) btn.setAttribute('aria-label', 'Fechar');
    });
}

/** Aplica as melhorias num trecho do DOM (página inteira ou conteúdo novo) */
export function enhance(root = document) {
    const scope = root.querySelectorAll ? root : document;
    const all = (sel) => [...(scope.matches?.(sel) ? [scope] : []), ...scope.querySelectorAll(sel)];
    all('button, [role="button"]').forEach(labelElement);
    all(PSEUDO_BUTTONS).forEach(el => { enhancePseudoButton(el); labelElement(el); });
    all(PRESSED_BY_ACTIVE).forEach(syncPressed);
    all(DIALOG_SELECTOR).forEach(enhanceDialog);
    all('.mm-tool-icon, .stat-icon, .app-loading-emoji, .toggle-icon, .toast-icon').forEach(el => el.setAttribute('aria-hidden', 'true'));
}

/* =========================================
   Região viva
   ========================================= */

/** Lê a mensagem para leitores de tela sem mostrar nada na tela */
export function announce(message) {
    if (!liveRegion) return;
    liveRegion.textContent = '';
    setTimeout(() => { liveRegion.textContent = message; }, 30);
}

function setupLiveRegions() {
    liveRegion = document.getElementById('a11yLive');
    if (!liveRegion) {
        liveRegion = document.createElement('div');
        liveRegion.id = 'a11yLive';
        liveRegion.className = 'sr-only';
        liveRegion.setAttribute('aria-live', 'polite');
        liveRegion.setAttribute('aria-atomic', 'true');
        document.body.appendChild(liveRegion);
    }
    const toasts = document.getElementById('toastContainer');
    if (toasts) {
        toasts.setAttribute('role', 'status');
        toasts.setAttribute('aria-live', 'polite');
    }
}

/* =========================================
   Modais: foco inicial, armadilha de foco, Esc e retorno do foco
   ========================================= */

function focusablesIn(container) {
    return [...container.querySelectorAll(FOCUSABLE)].filter(el => !el.closest('[hidden]') && el.getClientRects().length > 0);
}

function onDialogOpened(dialog) {
    if (dialogStack.some(entry => entry.dialog === dialog)) return;
    dialogStack.push({ dialog, returnTo: document.activeElement });
    requestAnimationFrame(() => {
        if (dialog.contains(document.activeElement)) return;
        // Preferência: autofocus, campo de texto, área de texto/editor e só então <select>
        const groups = ['[autofocus]', 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])',
            'textarea, [contenteditable="true"]', 'select'];
        const visible = f => f.getClientRects().length && !f.disabled;
        let preferred = null;
        for (const sel of groups) {
            preferred = [...dialog.querySelectorAll(sel)].find(visible);
            if (preferred) break;
        }
        const target = preferred || focusablesIn(dialog)[0];
        target?.focus({ preventScroll: true });
    });
}

function onDialogClosed(dialog) {
    const index = dialogStack.findIndex(entry => entry.dialog === dialog);
    if (index === -1) return;
    const [{ returnTo }] = dialogStack.splice(index, 1);
    const fallback = document.querySelector('#columnsContainer, main, body');
    requestAnimationFrame(() => {
        if (document.querySelector(OPEN_DIALOG_SELECTOR) && document.activeElement && document.activeElement !== document.body) return;
        if (returnTo && returnTo.isConnected && returnTo.getClientRects().length) returnTo.focus({ preventScroll: true });
        else fallback?.focus?.({ preventScroll: true });
    });
}

function topDialog() {
    for (let i = dialogStack.length - 1; i >= 0; i--) {
        const { dialog } = dialogStack[i];
        if (dialog.isConnected && dialog.matches(OPEN_DIALOG_SELECTOR)) return dialog;
    }
    return null;
}

function onKeydown(e) {
    const dialog = topDialog();
    if (!dialog) return;

    if (e.key === 'Escape' && !e.defaultPrevented) {
        // Nos editores de nota e análise, Esc dentro de um campo não descarta o que foi digitado
        const typing = e.target.closest?.('input, textarea, [contenteditable="true"]');
        if (typing && dialog.matches('#noteModal, #analysisEditModal, #sideNoteModal')) return;
        const close = dialog.querySelector(CLOSE_SELECTOR);
        if (close) {
            e.preventDefault();
            close.click();
        }
        return;
    }

    if (e.key !== 'Tab') return;
    const items = focusablesIn(dialog);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!dialog.contains(active)) {
        e.preventDefault();
        first.focus();
    } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
    } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
    }
}

/* Botões que agem no mousedown (para não roubar a seleção do editor) e
   itens clicáveis que não são <button> respondem a Enter e Espaço */
function onActivateKey(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target;
    if (!(el instanceof Element)) return;
    const mousedownOnly = el.matches('button[onmousedown]:not([onclick])');
    const pseudo = el.matches(PSEUDO_BUTTONS) && el.getAttribute('role') === 'button';
    if (!mousedownOnly && !pseudo) return;
    e.preventDefault();
    if (el.hasAttribute('onmousedown') || el.matches('.text-color-option')) {
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    } else {
        el.click();
    }
}

/* =========================================
   Observação do DOM
   ========================================= */

function observe() {
    const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
            if (m.type === 'childList') {
                m.addedNodes.forEach(node => {
                    if (node.nodeType !== Node.ELEMENT_NODE) return;
                    enhance(node);
                    if (node.matches('.ct-overlay')) onDialogOpened(node);
                });
                m.removedNodes.forEach(node => {
                    if (node.nodeType === Node.ELEMENT_NODE && node.matches('.ct-overlay')) onDialogClosed(node);
                });
            } else if (m.type === 'attributes') {
                const el = m.target;
                if (el.matches(DIALOG_SELECTOR)) {
                    if (el.classList.contains('show')) onDialogOpened(el);
                    else onDialogClosed(el);
                }
                if (el.matches(PRESSED_BY_ACTIVE)) syncPressed(el);
                if (el.matches('.collapsible-content')) {
                    el.previousElementSibling?.setAttribute('aria-expanded', el.classList.contains('show') ? 'true' : 'false');
                }
            }
        }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}

let initialized = false;

/** Liga tudo (uma vez por página) */
export function initA11y() {
    if (initialized) return;
    initialized = true;
    setupLiveRegions();
    enhance(document);
    observe();
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('keydown', onActivateKey, true);
}
