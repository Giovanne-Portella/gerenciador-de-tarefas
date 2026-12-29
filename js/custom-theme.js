/* ============================================
   CUSTOM THEME — Temas personalizados com color picker
   - escolhe a cor primária e a secundária com preview em tempo real
   - salva vários temas no localStorage e aplica em todas as páginas
   - o CSS gerado fica em localStorage.customThemeCSS para o script inline
     de cada página aplicar antes da renderização (sem piscar)
   ============================================ */

import { buildThemeVariables, themeCss, themeWarnings, normalizeHex } from './lib/colors.js';

const THEMES_KEY = 'customThemes';
const ACTIVE_KEY = 'customThemeActive';
const CSS_KEY = 'customThemeCSS';
const STYLE_ID = 'customThemeStyle';
export const CUSTOM_CLASS = 'theme-custom';
const DEFAULT_COLORS = { primary: '#0f766e', secondary: '#f59e0b' };

/* =========================================
   Armazenamento
   ========================================= */

export function loadCustomThemes() {
    try {
        const list = JSON.parse(localStorage.getItem(THEMES_KEY)) || [];
        return list.filter(t => t && normalizeHex(t.primary) && normalizeHex(t.secondary));
    } catch {
        return [];
    }
}

function saveCustomThemes(list) {
    localStorage.setItem(THEMES_KEY, JSON.stringify(list));
}

export function activeCustomTheme() {
    const id = localStorage.getItem(ACTIVE_KEY);
    const list = loadCustomThemes();
    return list.find(t => t.id === id) || list[0] || null;
}

/* =========================================
   Aplicação
   ========================================= */

function writeStyle(css) {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        document.head.appendChild(style);
    }
    style.textContent = css;
}

function setThemeClass(themeName) {
    document.body.className = document.body.className.replace(/theme-\w+/g, '').trim();
    if (themeName) document.body.classList.add(themeName);
    localStorage.setItem('selectedTheme', themeName);
    document.querySelectorAll('#themeSelector').forEach(sel => { sel.value = themeName; });
}

/** Aplica um tema personalizado salvo em toda a página e nas próximas */
export function applyCustomTheme(theme) {
    if (!theme) return;
    const css = themeCss(theme);
    writeStyle(css);
    localStorage.setItem(CSS_KEY, css);
    localStorage.setItem(ACTIVE_KEY, theme.id);
    setThemeClass(CUSTOM_CLASS);
    refreshSelectorLabel();
}

/* Preview: variáveis inline no body valem mais que as da classe do tema */
function previewOn(colors) {
    const vars = buildThemeVariables(colors);
    for (const [k, v] of Object.entries(vars)) document.body.style.setProperty(k, v);
}

function previewOff() {
    const vars = buildThemeVariables(DEFAULT_COLORS);
    for (const k of Object.keys(vars)) document.body.style.removeProperty(k);
}

/* =========================================
   Seletor de tema (desktop)
   ========================================= */

function refreshSelectorLabel() {
    const theme = activeCustomTheme();
    document.querySelectorAll('#themeSelector option[value="theme-custom"]').forEach(opt => {
        opt.textContent = theme ? `🎨 ${theme.name}` : '🎨 Personalizado';
        opt.hidden = !theme;
    });
}

/**
 * Acrescenta ao <select id="themeSelector"> o tema personalizado e a opção
 * de criar/editar. applyBuiltin aplica os temas prontos.
 */
export function enhanceThemeSelector(select, applyBuiltin) {
    if (!select || select.dataset.customReady) return;
    select.dataset.customReady = '1';
    select.append(new Option('🎨 Personalizado', CUSTOM_CLASS), new Option('Criar ou editar tema…', '__custom__'));
    refreshSelectorLabel();

    let previous = localStorage.getItem('selectedTheme') || '';
    select.value = previous;
    select.addEventListener('change', (e) => {
        e.stopImmediatePropagation();
        const value = select.value;
        if (value === '__custom__') {
            select.value = previous;
            openCustomThemeModal();
            return;
        }
        if (value === CUSTOM_CLASS) {
            const theme = activeCustomTheme();
            if (theme) applyCustomTheme(theme);
            else { select.value = previous; openCustomThemeModal(); return; }
        } else {
            applyBuiltin(value);
        }
        previous = select.value;
    });
}

/* =========================================
   Modal de criação/edição
   ========================================= */

function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'text') node.textContent = v;
        else if (k === 'className') node.className = v;
        else node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
}

function colorField(id, label, value) {
    const picker = el('input', { type: 'color', id, value, className: 'ct-color' });
    const hex = el('input', { type: 'text', id: `${id}Hex`, value, maxlength: '7', className: 'ct-hex', 'aria-label': `${label} (hexadecimal)`, spellcheck: 'false' });
    picker.addEventListener('input', () => { hex.value = picker.value; hex.dispatchEvent(new Event('change-color', { bubbles: true })); });
    hex.addEventListener('input', () => {
        const n = normalizeHex(hex.value);
        hex.setAttribute('aria-invalid', n ? 'false' : 'true');
        if (n) { picker.value = n; hex.dispatchEvent(new Event('change-color', { bubbles: true })); }
    });
    return el('div', { className: 'ct-field' }, [el('label', { for: id, text: label }), el('div', { className: 'ct-color-row' }, [picker, hex])]);
}

let modalState = null;

/** Fecha o editor; sem salvar, tirar o preview já devolve o tema anterior */
function closeModal() {
    if (!modalState) return;
    previewOff();
    modalState.overlay.remove();
    modalState.trigger?.focus?.();
    modalState = null;
}

function renderSavedList(container, onPick) {
    const list = loadCustomThemes();
    const activeId = localStorage.getItem('selectedTheme') === CUSTOM_CLASS ? localStorage.getItem(ACTIVE_KEY) : null;
    container.replaceChildren();
    if (!list.length) {
        container.append(el('p', { className: 'ct-empty', text: 'Nenhum tema salvo ainda.' }));
        return;
    }
    for (const theme of list) {
        const swatches = el('span', { className: 'ct-swatches', 'aria-hidden': 'true' });
        [theme.primary, theme.secondary].forEach(c => {
            const s = el('span', { className: 'ct-swatch' });
            s.style.background = c;
            swatches.append(s);
        });
        const edit = el('button', { type: 'button', className: 'ct-small', text: 'Editar' });
        edit.addEventListener('click', () => onPick(theme));
        const apply = el('button', { type: 'button', className: 'ct-small', text: theme.id === activeId ? 'Em uso' : 'Aplicar' });
        if (theme.id === activeId) apply.disabled = true;
        apply.addEventListener('click', () => {
            applyCustomTheme(theme);
            onPick(theme); // o formulário (e o preview) passam a mostrar o tema aplicado
            renderSavedList(container, onPick);
        });
        const remove = el('button', { type: 'button', className: 'ct-small ct-danger', text: 'Excluir', 'aria-label': `Excluir tema ${theme.name}` });
        remove.addEventListener('click', () => {
            saveCustomThemes(loadCustomThemes().filter(t => t.id !== theme.id));
            if (theme.id === activeId) {
                localStorage.removeItem(ACTIVE_KEY);
                localStorage.removeItem(CSS_KEY);
                setThemeClass('');
            }
            refreshSelectorLabel();
            renderSavedList(container, onPick);
        });
        container.append(el('div', { className: 'ct-saved-item' }, [swatches, el('span', { className: 'ct-saved-name', text: theme.name }), edit, apply, remove]));
    }
}

/** Abre o editor de tema personalizado (cria o modal sob demanda) */
export function openCustomThemeModal() {
    if (modalState) return;
    const editingTheme = activeCustomTheme();
    let editingId = editingTheme && localStorage.getItem('selectedTheme') === CUSTOM_CLASS ? editingTheme.id : null;
    const start = editingId ? editingTheme : { name: 'Meu tema', ...DEFAULT_COLORS };

    const nameInput = el('input', { type: 'text', id: 'ctName', value: start.name, maxlength: '40', className: 'ct-name' });
    const primaryField = colorField('ctPrimary', 'Cor primária (botões, destaques)', normalizeHex(start.primary));
    const secondaryField = colorField('ctSecondary', 'Cor secundária (fundo e detalhes)', normalizeHex(start.secondary));
    const warnings = el('div', { className: 'ct-warnings', role: 'status', 'aria-live': 'polite' });
    const sample = el('div', { className: 'ct-sample', 'aria-hidden': 'true' }, [
        el('div', { className: 'ct-sample-card' }, [
            el('strong', { text: 'Nota de exemplo' }),
            el('span', { className: 'ct-sample-chip', text: 'Grupo' }),
            el('span', { className: 'ct-sample-btn', text: 'Salvar' })
        ])
    ]);
    const saved = el('div', { className: 'ct-saved' });

    const readColors = () => ({
        primary: normalizeHex(primaryField.querySelector('.ct-hex').value) || DEFAULT_COLORS.primary,
        secondary: normalizeHex(secondaryField.querySelector('.ct-hex').value) || DEFAULT_COLORS.secondary
    });
    const update = () => {
        const colors = readColors();
        previewOn(colors);
        warnings.replaceChildren(...themeWarnings(colors).map(text => el('p', { className: 'ct-warning', text: `⚠️ ${text}` })));
    };
    const fillForm = (theme) => {
        editingId = theme.id;
        nameInput.value = theme.name;
        primaryField.querySelector('.ct-color').value = theme.primary;
        primaryField.querySelector('.ct-hex').value = theme.primary;
        secondaryField.querySelector('.ct-color').value = theme.secondary;
        secondaryField.querySelector('.ct-hex').value = theme.secondary;
        update();
    };

    const cancel = el('button', { type: 'button', className: 'ct-secondary', text: 'Cancelar' });
    const saveNew = el('button', { type: 'button', className: 'ct-secondary', text: 'Salvar como novo' });
    const save = el('button', { type: 'button', className: 'ct-primary', text: 'Salvar e aplicar' });
    const close = el('button', { type: 'button', className: 'ct-close', 'aria-label': 'Fechar', text: '×' });

    const persist = (asNew) => {
        const colors = readColors();
        const name = nameInput.value.trim() || 'Meu tema';
        const list = loadCustomThemes();
        let theme;
        if (!asNew && editingId && list.some(t => t.id === editingId)) {
            theme = { ...list.find(t => t.id === editingId), name, ...colors };
            saveCustomThemes(list.map(t => (t.id === editingId ? theme : t)));
        } else {
            theme = { id: crypto.randomUUID(), name, ...colors };
            saveCustomThemes([...list, theme]);
        }
        closeModal();
        applyCustomTheme(theme);
    };
    save.addEventListener('click', () => persist(false));
    saveNew.addEventListener('click', () => persist(true));
    cancel.addEventListener('click', closeModal);
    close.addEventListener('click', closeModal);

    const dialog = el('div', { className: 'ct-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ctTitle' }, [
        el('div', { className: 'ct-header' }, [el('h2', { id: 'ctTitle', text: '🎨 Tema personalizado' }), close]),
        el('div', { className: 'ct-body' }, [
            el('div', { className: 'ct-field' }, [el('label', { for: 'ctName', text: 'Nome do tema' }), nameInput]),
            primaryField,
            secondaryField,
            sample,
            warnings,
            el('p', { className: 'ct-hint', text: 'A página inteira mostra o tema enquanto você escolhe. Cancelar volta ao tema anterior.' }),
            el('h3', { className: 'ct-subtitle', text: 'Temas salvos' }),
            saved
        ]),
        el('div', { className: 'ct-actions' }, [cancel, saveNew, save])
    ]);
    const overlay = el('div', { className: 'ct-overlay' }, dialog);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeModal(); });
    overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeModal(); } });
    dialog.addEventListener('change-color', update);

    modalState = { overlay, trigger: document.activeElement };
    document.body.append(overlay);
    renderSavedList(saved, fillForm);
    update();
    nameInput.focus();
}

/** Registra handlers globais usados pelos botões do HTML */
export function registerCustomThemeGlobals() {
    window.openCustomThemeModal = openCustomThemeModal;
}
