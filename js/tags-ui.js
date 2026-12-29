/* ============================================
   TAGS UI — Editor de tags com autocompletar, chips e filtro por tags
   ============================================ */

import state from './state.js';
import { addTag, removeTag, collectTags, suggestTags, tagHue, sameTag } from './lib/tags.js';

let editingTags = [];
let activeSuggestion = -1;

/* =========================================
   Chips
   ========================================= */

/**
 * Cria um chip de tag.
 * @param {string} tag
 * @param {{ onRemove?: Function, onClick?: Function, pressed?: boolean }} options
 */
export function createTagChip(tag, { onRemove, onClick, pressed } = {}) {
    const chip = document.createElement(onClick ? 'button' : 'span');
    chip.className = 'tag-chip';
    chip.style.setProperty('--tag-hue', tagHue(tag));
    if (onClick) {
        chip.type = 'button';
        chip.setAttribute('aria-pressed', pressed ? 'true' : 'false');
        chip.title = pressed ? `Remover o filtro #${tag}` : `Filtrar por #${tag}`;
        chip.addEventListener('click', (e) => { e.stopPropagation(); onClick(tag); });
    }
    const label = document.createElement('span');
    label.textContent = `#${tag}`;
    chip.appendChild(label);
    if (onRemove) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'tag-chip-remove';
        remove.setAttribute('aria-label', `Remover tag ${tag}`);
        remove.textContent = '×';
        remove.addEventListener('click', (e) => { e.stopPropagation(); onRemove(tag); });
        chip.appendChild(remove);
    }
    return chip;
}

/** Linha de chips somente leitura (cards e modal de visualização) */
export function renderTagList(container, tags, { clickable = false } = {}) {
    container.innerHTML = '';
    for (const tag of tags || []) {
        container.appendChild(createTagChip(tag, clickable ? { onClick: toggleTagFilter } : {}));
    }
}

/* =========================================
   Editor de tags do modal de nota
   ========================================= */

function els() {
    return {
        chips: document.getElementById('noteTagChips'),
        input: document.getElementById('noteTagInput'),
        list: document.getElementById('noteTagSuggestions')
    };
}

function renderEditorChips() {
    const { chips } = els();
    if (!chips) return;
    chips.innerHTML = '';
    editingTags.forEach(tag => chips.appendChild(createTagChip(tag, {
        onRemove: (t) => { editingTags = removeTag(editingTags, t); renderEditorChips(); }
    })));
}

function allTagNames() {
    return collectTags(state.notes).map(t => t.name);
}

function closeSuggestions() {
    const { input, list } = els();
    if (!list) return;
    list.hidden = true;
    list.innerHTML = '';
    activeSuggestion = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
}

function renderSuggestions() {
    const { input, list } = els();
    const suggestions = suggestTags(input.value, allTagNames(), editingTags);
    if (!suggestions.length || document.activeElement !== input) {
        closeSuggestions();
        return;
    }
    list.innerHTML = '';
    suggestions.forEach((tag, i) => {
        const li = document.createElement('li');
        li.id = `noteTagSuggestion-${i}`;
        li.setAttribute('role', 'option');
        li.className = 'tag-suggestion';
        li.setAttribute('aria-selected', i === activeSuggestion ? 'true' : 'false');
        li.appendChild(createTagChip(tag));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); commitTag(tag); });
        list.appendChild(li);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (activeSuggestion >= 0) input.setAttribute('aria-activedescendant', `noteTagSuggestion-${activeSuggestion}`);
    else input.removeAttribute('aria-activedescendant');
}

function commitTag(raw) {
    const { input } = els();
    editingTags = addTag(editingTags, raw);
    input.value = '';
    activeSuggestion = -1;
    renderEditorChips();
    renderSuggestions();
}

/** Liga os eventos do campo de tags (uma vez) */
export function setupTagEditor() {
    const { input } = els();
    if (!input || input.dataset.ready) return;
    input.dataset.ready = '1';

    input.addEventListener('input', () => {
        if (input.value.includes(',')) {
            const parts = input.value.split(',');
            const rest = parts.pop();
            parts.forEach(p => { editingTags = addTag(editingTags, p); });
            input.value = rest;
            renderEditorChips();
        }
        activeSuggestion = -1;
        renderSuggestions();
    });

    input.addEventListener('keydown', (e) => {
        const { list } = els();
        const options = list && !list.hidden ? list.querySelectorAll('.tag-suggestion') : [];
        if (e.key === 'ArrowDown' && options.length) {
            e.preventDefault();
            activeSuggestion = (activeSuggestion + 1) % options.length;
            renderSuggestions();
        } else if (e.key === 'ArrowUp' && options.length) {
            e.preventDefault();
            activeSuggestion = (activeSuggestion - 1 + options.length) % options.length;
            renderSuggestions();
        } else if (e.key === 'Enter' || (e.key === 'Tab' && input.value.trim())) {
            const chosen = activeSuggestion >= 0 ? options[activeSuggestion]?.textContent.replace(/^#/, '') : input.value;
            if (chosen && chosen.trim()) {
                e.preventDefault();
                commitTag(chosen);
            }
        } else if (e.key === 'Escape' && list && !list.hidden) {
            e.preventDefault();
            e.stopPropagation();
            closeSuggestions();
        } else if (e.key === 'Backspace' && !input.value && editingTags.length) {
            editingTags = editingTags.slice(0, -1);
            renderEditorChips();
        }
    });

    input.addEventListener('focus', renderSuggestions);
    input.addEventListener('blur', () => setTimeout(closeSuggestions, 100));
}

/** Carrega as tags da nota no editor */
export function setEditorTags(tags) {
    editingTags = [...(tags || [])];
    const { input } = els();
    if (input) input.value = '';
    closeSuggestions();
    renderEditorChips();
}

/** Tags do editor, incluindo o que ficou digitado no campo */
export function getEditorTags() {
    const { input } = els();
    if (input?.value.trim()) {
        editingTags = addTag(editingTags, input.value);
        input.value = '';
    }
    return [...editingTags];
}

/* =========================================
   Filtro por tags
   ========================================= */

function tagFilter() {
    if (!state.tagFilter) state.tagFilter = { tags: [], tagMode: 'all' };
    return state.tagFilter;
}

function notifyFilterChange() {
    window.dispatchEvent(new CustomEvent('tagFilterChanged'));
}

/** Liga/desliga uma tag no filtro (chips dos cards e da barra) */
export function toggleTagFilter(tag) {
    const filter = tagFilter();
    filter.tags = filter.tags.some(t => sameTag(t, tag))
        ? filter.tags.filter(t => !sameTag(t, tag))
        : [...filter.tags, tag];
    notifyFilterChange();
}

export function clearTagFilter() {
    tagFilter().tags = [];
}

/** Desenha a barra de filtro por tags em cada container de filtros */
export function renderTagFilterBars() {
    const filter = tagFilter();
    const all = collectTags(state.notes);
    // Tag filtrada que sumiu de todas as notas sai do filtro
    filter.tags = filter.tags.filter(t => all.some(a => sameTag(a.name, t)));

    document.querySelectorAll('.tag-filter-bar').forEach(bar => {
        bar.innerHTML = '';
        bar.hidden = all.length === 0;
        if (!all.length) return;

        const label = document.createElement('span');
        label.className = 'tag-filter-label';
        label.textContent = 'Tags:';
        bar.appendChild(label);

        for (const { name, count } of all) {
            const pressed = filter.tags.some(t => sameTag(t, name));
            const chip = createTagChip(name, { onClick: toggleTagFilter, pressed });
            chip.querySelector('span').textContent = `#${name} (${count})`;
            bar.appendChild(chip);
        }

        const mode = document.createElement('select');
        mode.className = 'tag-mode-filter';
        mode.setAttribute('aria-label', 'Combinar tags');
        mode.innerHTML = '<option value="all">todas as tags</option><option value="any">qualquer tag</option>';
        mode.value = filter.tagMode;
        mode.hidden = filter.tags.length < 2;
        mode.addEventListener('change', () => { filter.tagMode = mode.value; notifyFilterChange(); });
        bar.appendChild(mode);
    });
}
