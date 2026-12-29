/* ============================================
   UNDO — Desfazer/refazer global (Ctrl+Z / Ctrl+Y e botões do cabeçalho)
   Cobre notas (criar, editar, mover, excluir) e análises (criar, editar, excluir).
   Dentro de campos de texto e editores, Ctrl+Z continua sendo o do campo.
   ============================================ */

import state, { upsertNote, removeNote, upsertAnalysis, removeAnalysis } from './state.js';
import { supabase } from './supabase.js';
import { UndoStack } from './lib/history.js';
import { showToast } from './utils.js';

export const undoStack = new UndoStack({ limit: 50 });

const clone = (value) => structuredClone(value);

function notifyApplied() {
    window.dispatchEvent(new CustomEvent('undoApplied'));
}

/* =========================================
   Helpers de estado
   ========================================= */

function putNote(snapshot) {
    const copy = clone(snapshot);
    const idx = state.notes.findIndex(n => n.id === copy.id);
    if (idx >= 0) state.notes[idx] = copy;
    else state.notes.push(copy);
    return copy;
}

function dropNote(id) {
    state.notes = state.notes.filter(n => n.id !== id);
}

function putAnalysis(snapshot) {
    const copy = clone(snapshot);
    const idx = state.analyses.findIndex(a => a.id === copy.id);
    if (idx >= 0) state.analyses[idx] = copy;
    else state.analyses.push(copy);
    return copy;
}

function dropAnalysis(id) {
    state.analyses = state.analyses.filter(a => a.id !== id);
}

/* =========================================
   Registro das ações (chamado depois da operação feita)
   ========================================= */

export function recordNoteCreated(note) {
    const snap = clone(note);
    undoStack.push({
        label: `Criar nota “${snap.title}”`,
        undo: async () => { dropNote(snap.id); await removeNote(snap.id); },
        redo: async () => { await upsertNote(putNote(snap)); }
    });
}

export function recordNoteEdited(before, after) {
    const prev = clone(before);
    const next = clone(after);
    undoStack.push({
        label: `Editar nota “${next.title}”`,
        undo: async () => { await upsertNote(putNote(prev)); },
        redo: async () => { await upsertNote(putNote(next)); }
    });
}

export function recordNoteMoved(note, fromStatus, toStatus) {
    if (fromStatus === toStatus) return;
    const id = note.id;
    const title = note.title;
    const move = async (status) => {
        const target = state.notes.find(n => n.id === id);
        if (!target) return;
        target.status = status;
        await upsertNote(target);
    };
    undoStack.push({
        label: `Mover nota “${title}”`,
        undo: () => move(fromStatus),
        redo: () => move(toStatus)
    });
}

/**
 * Lê os compartilhamentos antes de excluir: o ON DELETE CASCADE apaga a
 * note_shares junto com a nota e o desfazer precisa recriá-los.
 */
export async function fetchSharesForUndo(noteId) {
    const { data, error } = await supabase
        .from('note_shares')
        .select('note_id, user_id, shared_by, created_at')
        .eq('note_id', noteId)
        .eq('shared_by', state.user.id);
    return error ? [] : (data || []);
}

export function recordNoteDeleted(note, shares = []) {
    const snap = clone(note);
    const sharesSnap = clone(shares);
    undoStack.push({
        label: `Excluir nota “${snap.title}”`,
        undo: async () => {
            await upsertNote(putNote(snap));
            if (sharesSnap.length) {
                const { error } = await supabase.from('note_shares').insert(sharesSnap);
                if (error) console.error('Erro ao restaurar compartilhamentos:', error);
            }
        },
        redo: async () => { dropNote(snap.id); await removeNote(snap.id); }
    });
}

export function recordAnalysisCreated(analysis) {
    const snap = clone(analysis);
    undoStack.push({
        label: `Criar análise “${snap.title}”`,
        undo: async () => { dropAnalysis(snap.id); await removeAnalysis(snap.id); },
        redo: async () => { await upsertAnalysis(putAnalysis(snap)); }
    });
}

export function recordAnalysisEdited(before, after) {
    const prev = clone(before);
    const next = clone(after);
    undoStack.push({
        label: `Editar análise “${next.title}”`,
        undo: async () => { await upsertAnalysis(putAnalysis(prev)); },
        redo: async () => { await upsertAnalysis(putAnalysis(next)); }
    });
}

export function recordAnalysisDeleted(analysis) {
    const snap = clone(analysis);
    undoStack.push({
        label: `Excluir análise “${snap.title}”`,
        undo: async () => { await upsertAnalysis(putAnalysis(snap)); },
        redo: async () => { dropAnalysis(snap.id); await removeAnalysis(snap.id); }
    });
}

/* =========================================
   Execução, atalhos e botões
   ========================================= */

export async function performUndo() {
    try {
        const action = await undoStack.undo();
        if (!action) return;
        notifyApplied();
        showToast(`Desfeito: ${action.label}`, 'info');
    } catch (err) {
        console.error('Erro ao desfazer:', err);
        showToast('Não foi possível desfazer.', 'error');
    }
}

export async function performRedo() {
    try {
        const action = await undoStack.redo();
        if (!action) return;
        notifyApplied();
        showToast(`Refeito: ${action.label}`, 'info');
    } catch (err) {
        console.error('Erro ao refazer:', err);
        showToast('Não foi possível refazer.', 'error');
    }
}

function isEditableTarget(target) {
    return !!target?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]');
}

function updateButtons() {
    const undoBtn = document.getElementById('undoBtn');
    const redoBtn = document.getElementById('redoBtn');
    const nextUndo = undoStack.peekUndo();
    const nextRedo = undoStack.peekRedo();
    if (undoBtn) {
        undoBtn.disabled = !undoStack.canUndo();
        const text = nextUndo ? `Desfazer: ${nextUndo.label} (Ctrl+Z)` : 'Desfazer (Ctrl+Z)';
        undoBtn.title = text;
        undoBtn.setAttribute('aria-label', text);
    }
    if (redoBtn) {
        redoBtn.disabled = !undoStack.canRedo();
        const text = nextRedo ? `Refazer: ${nextRedo.label} (Ctrl+Y)` : 'Refazer (Ctrl+Y)';
        redoBtn.title = text;
        redoBtn.setAttribute('aria-label', text);
    }
}

export function setupUndoRedo() {
    document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || isEditableTarget(e.target)) return;
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
            e.preventDefault();
            performUndo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
            e.preventDefault();
            performRedo();
        }
    });
    document.getElementById('undoBtn')?.addEventListener('click', performUndo);
    document.getElementById('redoBtn')?.addEventListener('click', performRedo);
    undoStack.onChange(updateButtons);
    updateButtons();
}
