/* ============================================
   RENDER — Renderização de colunas, estatísticas, filtros
   ============================================ */

import state, { saveNotes, upsertNote } from './state.js';
import { showToast } from './utils.js';
import { filterNotes, sortNotes, noteSearchText, SORT_OPTIONS } from './lib/search.js';
import { renderTagList, renderTagFilterBars, clearTagFilter } from './tags-ui.js';
import { recordNoteMoved } from './undo.js';
import { announce } from './a11y.js';

const SORT_STORAGE_KEY = 'notesSort';

/**
 * Gera o HTML das estatísticas usando data-stat para evitar IDs duplicados
 */
function generateStatsHTML() {
    return `
        <div class="stat-card">
            <div class="stat-icon">📋</div>
            <div class="stat-number" data-stat="active">0</div>
            <div class="stat-label">Ativas</div>
        </div>
        <div class="stat-card">
            <div class="stat-icon">📁</div>
            <div class="stat-number" data-stat="groups">0</div>
            <div class="stat-label">Grupos</div>
        </div>
        <div class="stat-card">
            <div class="stat-icon">✅</div>
            <div class="stat-number" data-stat="completed">0</div>
            <div class="stat-label">Concluídas</div>
        </div>
        <div class="stat-card">
            <div class="stat-icon">📄</div>
            <div class="stat-number" data-stat="total">0</div>
            <div class="stat-label">Total de Notas</div>
        </div>
    `;
}

/**
 * Gera o HTML dos filtros (busca + grupo + coluna + ordenação)
 */
function generateFiltersHTML() {
    const savedSort = localStorage.getItem(SORT_STORAGE_KEY) || 'created-asc';
    const sortOptions = SORT_OPTIONS
        .map(o => `<option value="${o.value}"${o.value === savedSort ? ' selected' : ''}>${o.label}</option>`)
        .join('');
    return `
        <input class="keyword-filter" placeholder='🔍 Buscar no título e no conteúdo ("frase exata", -excluir)' type="search" aria-label="Buscar notas"/>
        <select class="group-filter" aria-label="Filtrar por grupo">
            <option value="">Todos os grupos</option>
        </select>
        <select class="status-filter" aria-label="Filtrar por coluna">
            <option value="">Todas as colunas</option>
        </select>
        <select class="sort-filter" aria-label="Ordenar notas">${sortOptions}</select>
        <button type="button" class="secondary clear-filters" hidden>Limpar filtros</button>
        <span class="filter-summary" role="status" aria-live="polite"></span>
        <div class="tag-filter-bar" role="group" aria-label="Filtrar por tags" hidden></div>
    `;
}

/**
 * Setup da UI Desktop
 */
export function setupDesktopUI() {
    const filtersContainer = document.getElementById('filtersGroup');
    filtersContainer.innerHTML = generateFiltersHTML();

    const statsContainer = document.querySelector('.stats-container-desktop .stats-container');
    statsContainer.innerHTML = generateStatsHTML();
}

/**
 * Setup da UI Mobile — gera HTML próprio em vez de copiar do desktop
 * BUG FIX: Não clona mais IDs duplicados do desktop
 */
export function setupMobileUI() {
    const filtersContainer = document.getElementById('filtersGroupMobile');
    filtersContainer.innerHTML = generateFiltersHTML();

    const statsContainer = document.querySelector('#statsContent .stats-container');
    statsContainer.innerHTML = generateStatsHTML();
}

/**
 * Configura listeners de filtros (keyword + grupo)
 */
export function setupFilters() {
    document.querySelectorAll('.keyword-filter').forEach(input => {
        input.addEventListener('input', renderColumns);
    });
    document.querySelectorAll('.group-filter, .status-filter').forEach(select => {
        select.addEventListener('change', renderColumns);
    });
    document.querySelectorAll('.sort-filter').forEach(select => {
        select.addEventListener('change', () => {
            localStorage.setItem(SORT_STORAGE_KEY, select.value);
            document.querySelectorAll('.sort-filter').forEach(other => { other.value = select.value; });
            renderColumns();
        });
    });
    document.querySelectorAll('.clear-filters').forEach(btn => {
        btn.addEventListener('click', () => {
            const container = btn.parentElement;
            container.querySelector('.keyword-filter').value = '';
            container.querySelector('.group-filter').value = '';
            container.querySelector('.status-filter').value = '';
            clearTagFilter();
            renderColumns();
        });
    });
    window.addEventListener('tagFilterChanged', renderColumns);
}

/* Texto pesquisável por nota, recalculado só quando a nota muda */
const searchTextCache = new Map();

function cachedSearchText(note) {
    const key = [note.title, note.group, (note.tags || []).join(','), note.content].join('\u0000');
    const hit = searchTextCache.get(note.id);
    if (hit && hit.key === key) return hit.text;
    const text = noteSearchText(note);
    searchTextCache.set(note.id, { key, text });
    return text;
}

/** Container de filtros visível (desktop ou mobile) */
function visibleFiltersContainer() {
    const desktopFilters = document.getElementById('filtersGroup');
    const mobileFilters = document.getElementById('filtersGroupMobile');
    return desktopFilters.offsetParent ? desktopFilters : mobileFilters;
}

/** Critérios atuais dos filtros visíveis */
export function getFilterCriteria() {
    const container = visibleFiltersContainer();
    return {
        query: container.querySelector('.keyword-filter')?.value || '',
        group: container.querySelector('.group-filter')?.value || '',
        status: container.querySelector('.status-filter')?.value || '',
        sort: container.querySelector('.sort-filter')?.value || 'created-asc',
        ...(state.tagFilter || { tags: [], tagMode: 'all' })
    };
}

function refreshSelectOptions(selector, placeholder, options) {
    document.querySelectorAll(selector).forEach(selectEl => {
        const currentValue = selectEl.value;
        selectEl.innerHTML = `<option value="">${placeholder}</option>`;
        options.forEach(({ value, label }) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = label;
            selectEl.appendChild(option);
        });
        selectEl.value = options.some(o => o.value === currentValue) ? currentValue : '';
    });
}

/**
 * Cria o DOM de um card de nota
 */
export function createNoteCard(note) {
    const doneColumnIds = new Set(state.columns.filter(c => c.isDone).map(c => c.id));
    const isDone = doneColumnIds.has(note.status) || note.isSharedCompleted;
    const card = document.createElement('div');
    card.className = `note-card ${isDone ? 'completed' : ''}`;
    card.dataset.id = note.id;
    card.dataset.color = note.color;

    // Teclado e leitor de tela: card focável, Enter abre, setas navegam (setupCardKeyboard)
    card.tabIndex = 0;
    card.setAttribute('role', 'article');
    card.setAttribute('aria-label', [note.title, isDone ? 'concluída' : '', note.isShared ? 'compartilhada' : ''].filter(Boolean).join(', '));
    card.setAttribute('aria-describedby', 'cardKeyboardHelp');

    // Notas compartilhadas não podem ser arrastadas pelo destinatário
    if (note.isShared) {
        card.draggable = false;
    } else {
        card.draggable = true;
        card.ondragstart = (event) => {
            event.dataTransfer.setData('text', event.target.dataset.id);
            setTimeout(() => event.target.classList.add('dragging'), 0);
        };
        card.ondragend = (event) => {
            event.target.classList.remove('dragging');
            document.querySelectorAll('.column').forEach(col => col.classList.remove('drop-zone'));
        };
    }
    card.onclick = (event) => {
        if (event.target.closest('button') || event.target.tagName === 'IMG') return;
        window.viewNote(note.id);
    };

    // Header
    const noteHeader = document.createElement('div');
    noteHeader.className = 'note-header';

    const noteTitle = document.createElement('h3');
    noteTitle.className = 'note-title';
    noteTitle.textContent = note.title;

    const noteActions = document.createElement('div');
    noteActions.className = 'note-actions';

    // Notas compartilhadas: só mostra botão de excluir (desvincular)
    if (!note.isShared) {
        const completeBtn = document.createElement('button');
        completeBtn.className = `note-action-btn ${isDone ? 'completed' : ''}`;
        completeBtn.innerHTML = isDone ? '✅' : '✔️';
        completeBtn.title = isDone ? 'Marcar como não concluída' : 'Marcar como concluída';
        completeBtn.onclick = (e) => { e.stopPropagation(); window.toggleComplete(note.id); };
        noteActions.appendChild(completeBtn);
    }

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'note-action-btn danger';
    deleteBtn.innerHTML = '🗑️';
    deleteBtn.title = note.isShared ? 'Remover da minha lista' : 'Excluir nota';
    deleteBtn.onclick = (e) => { e.stopPropagation(); window.deleteNote(note.id); };
    noteActions.appendChild(deleteBtn);
    noteHeader.appendChild(noteTitle);
    noteHeader.appendChild(noteActions);
    card.appendChild(noteHeader);

    // Content
    const noteContent = document.createElement('div');
    noteContent.className = 'note-content';
    noteContent.innerHTML = note.content;
    card.appendChild(noteContent);

    // Tags (clicar filtra por elas)
    if (note.tags && note.tags.length) {
        const tagRow = document.createElement('div');
        tagRow.className = 'note-tags';
        renderTagList(tagRow, note.tags, { clickable: true });
        card.appendChild(tagRow);
    }

    // Meta
    const noteMeta = document.createElement('div');
    noteMeta.className = 'note-meta';
    const groupSpan = note.group ? `<span class="note-group">${note.group}</span>` : '';
    const reminderSpan = note.reminderAt ? `<span class="note-reminder-badge" title="Lembrete: ${new Date(note.reminderAt).toLocaleString()}">🔔</span>` : '';
    const sharedSpan = note.isShared ? `<span class="shared-indicator" title="Compartilhada">🤝</span>` : '';
    noteMeta.innerHTML = `${groupSpan}${reminderSpan}${sharedSpan}<span>${new Date(note.createdAt).toLocaleDateString()}</span>`;
    card.appendChild(noteMeta);

    return card;
}

/**
 * Renderiza todas as colunas com notas filtradas
 */
export function renderColumns() {
    const columnIds = state.columns.map(c => c.id);

    // Limpar conteúdo das colunas (preservando header)
    columnIds.forEach(columnId => {
        const columnEl = document.getElementById(`column-${columnId}`);
        if (columnEl) {
            while (columnEl.children.length > 1) {
                columnEl.removeChild(columnEl.lastChild);
            }
        }
    });

    // Opções de grupo e coluna antes de ler os critérios (mantém a seleção atual)
    const groups = new Set(state.notes.map(n => n.group).filter(Boolean));
    refreshSelectOptions('.group-filter', 'Todos os grupos',
        Array.from(groups).sort().map(g => ({ value: g, label: g })));
    refreshSelectOptions('.status-filter', 'Todas as colunas',
        [...state.columns].sort((a, b) => a.position - b.position).map(c => ({ value: c.id, label: c.title })));

    renderTagFilterBars();
    const criteria = getFilterCriteria();

    // Contar por coluna
    const counts = {};
    columnIds.forEach(id => counts[id] = 0);

    // Filtrar (busca + grupo + coluna + tags) e ordenar
    const filteredNotes = sortNotes(filterNotes(state.notes, criteria, cachedSearchText), criteria.sort);

    filteredNotes.forEach(note => {
        const column = document.getElementById(`column-${note.status}`);
        if (column) {
            column.appendChild(createNoteCard(note));
            counts[note.status] = (counts[note.status] || 0) + 1;
        }
    });

    // Atualizar contadores
    columnIds.forEach(id => {
        const countEl = document.getElementById(`count-${id}`);
        if (countEl) {
            countEl.textContent = counts[id] || 0;
            countEl.setAttribute('aria-label', `${counts[id] || 0} nota(s)`);
        }
    });

    // Resumo do filtro (lido por leitores de tela) e botão de limpar
    const active = criteria.query.trim() || criteria.group || criteria.status || criteria.tags.length;
    const summary = active ? `${filteredNotes.length} de ${state.notes.length} nota(s)` : '';
    document.querySelectorAll('.filter-summary').forEach(el => { el.textContent = summary; });
    document.querySelectorAll('.clear-filters').forEach(btn => { btn.hidden = !active; });

    updateStats();
}

/**
 * Atualiza todas as estatísticas (usa data-stat para queries sem IDs duplicados)
 */
export function updateStats() {
    const doneColumnIds = new Set(state.columns.filter(c => c.isDone).map(c => c.id));
    const totalCompleted = state.notes.filter(n => doneColumnIds.has(n.status)).length;
    const totalActive = state.notes.length - totalCompleted;
    const groups = new Set(state.notes.map(n => n.group).filter(Boolean));

    document.querySelectorAll('[data-stat="active"]').forEach(el => el.textContent = totalActive);
    document.querySelectorAll('[data-stat="groups"]').forEach(el => el.textContent = groups.size);
    document.querySelectorAll('[data-stat="completed"]').forEach(el => el.textContent = totalCompleted);
    document.querySelectorAll('[data-stat="total"]').forEach(el => el.textContent = state.notes.length);
}

/**
 * Configura as colunas Kanban e seus event handlers de drag & drop
 */
export function setupColumns() {
    const container = document.getElementById('columnsContainer');
    container.innerHTML = '';

    const sortedColumns = [...state.columns].sort((a, b) => a.position - b.position);

    sortedColumns.forEach(col => {
        const columnEl = document.createElement('div');
        columnEl.className = 'column';
        columnEl.id = `column-${col.id}`;
        columnEl.setAttribute('role', 'region');
        columnEl.setAttribute('aria-labelledby', `column-title-${col.id}`);
        columnEl.ondragover = (e) => {
            e.preventDefault();
            const target = e.target.closest('.column');
            if (target) target.classList.add('drop-zone');
        };
        columnEl.ondrop = (e) => {
            e.preventDefault();
            const id = e.dataTransfer.getData('text');
            const noteEl = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
            if (noteEl) noteEl.classList.remove('dragging');
            const noteIndex = state.notes.findIndex(n => n.id == id);
            if (noteIndex !== -1) {
                if (state.notes[noteIndex].isShared) {
                    showToast('Notas compartilhadas não podem ser movidas.', 'warning');
                    document.querySelectorAll('.column').forEach(c => c.classList.remove('drop-zone'));
                    return;
                }
                const fromStatus = state.notes[noteIndex].status;
                state.notes[noteIndex].status = col.id;
                saveNotes();
                upsertNote(state.notes[noteIndex]);
                recordNoteMoved(state.notes[noteIndex], fromStatus, col.id);
                renderColumns();
            }
            document.querySelectorAll('.column').forEach(c => c.classList.remove('drop-zone'));
        };
        columnEl.ondragleave = (e) => {
            const target = e.target.closest('.column');
            if (target) target.classList.remove('drop-zone');
        };

        columnEl.innerHTML = `
            <div class="column-header">
                <span class="column-title" id="column-title-${col.id}">${col.title}</span>
                <div class="column-header-actions">
                    <button class="column-edit-btn" onclick="openColumnModal('${col.id}')" title="Editar coluna">⚙️</button>
                    <span class="column-count" id="count-${col.id}" aria-label="0 notas">0</span>
                </div>
            </div>
        `;
        container.appendChild(columnEl);
    });

    // Botão de adicionar coluna
    const addColBtn = document.createElement('div');
    addColBtn.className = 'column add-column-btn';
    addColBtn.innerHTML = '<span class="add-column-label">＋ Nova Coluna</span>';
    addColBtn.onclick = () => window.openColumnModal();
    container.appendChild(addColBtn);
}

/* =========================================
   Teclado nos cards (alternativa ao arrastar e soltar)
   Enter/Espaço abre · ↑/↓ navega na coluna · ←/→ vai para a coluna vizinha ·
   Alt+←/→ move a nota de coluna · Delete exclui
   ========================================= */

function columnElements() {
    return [...document.querySelectorAll('#columnsContainer .column:not(.add-column-btn)')];
}

function focusCard(noteId) {
    const card = document.querySelector(`.note-card[data-id="${CSS.escape(noteId)}"]`);
    if (card) card.focus();
    return !!card;
}

function focusSiblingCard(card, step) {
    const cards = [...card.parentElement.querySelectorAll(':scope > .note-card')];
    const next = cards[cards.indexOf(card) + step];
    if (next) next.focus();
}

function focusAdjacentColumn(card, step) {
    const columns = columnElements();
    const column = card.closest('.column');
    const position = [...column.querySelectorAll(':scope > .note-card')].indexOf(card);
    for (let i = columns.indexOf(column) + step; i >= 0 && i < columns.length; i += step) {
        const cards = columns[i].querySelectorAll(':scope > .note-card');
        if (cards.length) {
            cards[Math.min(position, cards.length - 1)].focus();
            return;
        }
    }
}

function moveNoteByKeyboard(noteId, step) {
    const note = state.notes.find(n => n.id === noteId);
    if (!note) return;
    if (note.isShared) {
        showToast('Notas compartilhadas não podem ser movidas.', 'warning');
        return;
    }
    const columns = [...state.columns].filter(c => c.id !== 'compartilhadas').sort((a, b) => a.position - b.position);
    const target = columns[columns.findIndex(c => c.id === note.status) + step];
    if (!target) {
        announce(step > 0 ? 'A nota já está na última coluna.' : 'A nota já está na primeira coluna.');
        return;
    }
    const fromStatus = note.status;
    note.status = target.id;
    saveNotes();
    upsertNote(note);
    recordNoteMoved(note, fromStatus, target.id);
    renderColumns();
    focusCard(noteId);
    announce(`Nota "${note.title}" movida para ${target.title}.`);
}

export function setupCardKeyboard() {
    const container = document.getElementById('columnsContainer');
    container.addEventListener('keydown', async (e) => {
        const card = e.target;
        if (!(card instanceof Element) || !card.matches('.note-card')) return;
        const id = card.dataset.id;
        switch (e.key) {
            case 'Enter':
            case ' ':
                e.preventDefault();
                window.viewNote(id);
                break;
            case 'ArrowDown':
            case 'ArrowUp':
                e.preventDefault();
                focusSiblingCard(card, e.key === 'ArrowDown' ? 1 : -1);
                break;
            case 'ArrowLeft':
            case 'ArrowRight': {
                e.preventDefault();
                const step = e.key === 'ArrowRight' ? 1 : -1;
                if (e.altKey) moveNoteByKeyboard(id, step);
                else focusAdjacentColumn(card, step);
                break;
            }
            case 'Delete': {
                e.preventDefault();
                const neighbor = card.nextElementSibling?.matches('.note-card') ? card.nextElementSibling : card.previousElementSibling;
                const neighborId = neighbor?.matches('.note-card') ? neighbor.dataset.id : null;
                await window.deleteNote(id);
                if (!document.contains(card) && neighborId) focusCard(neighborId);
                break;
            }
        }
    });
}
