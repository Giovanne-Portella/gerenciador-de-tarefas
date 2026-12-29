/* ============================================
   EVENTS — Histórico de movimentação das notas (tabela note_events)
   Alimenta o dashboard de produtividade: conclusões por período e tempo
   médio em cada coluna. Registra criação, troca de coluna e exclusão das
   notas do próprio usuário.
   Fallback: sem a tabela (docs/NOTE_EVENTS_MIGRATION.sql) ou sem rede, os
   eventos ficam no localStorage e sobem quando a tabela estiver disponível.
   ============================================ */

import { supabase } from './supabase.js';

const LOCAL_LIMIT = 2000;
let eventsTable = null; // null = ainda não sabemos
const knownStatus = new Map();

function localKey(userId) {
    return `noteEvents:${userId}`;
}

function readLocal(userId) {
    try { return JSON.parse(localStorage.getItem(localKey(userId))) || []; } catch { return []; }
}

function writeLocal(userId, rows) {
    try { localStorage.setItem(localKey(userId), JSON.stringify(rows.slice(-LOCAL_LIMIT))); } catch { /* storage cheio */ }
}

function isMissingTable(error) {
    return ['PGRST205', '42P01'].includes(error?.code) || /could not find the table|does not exist/i.test(error?.message || '');
}

function warnFallback() {
    console.warn('[events] Tabela note_events indisponível: o histórico do dashboard fica neste navegador. Rode docs/NOTE_EVENTS_MIGRATION.sql no Supabase.');
}

async function record(userId, noteId, fromStatus, toStatus) {
    const row = { user_id: userId, note_id: noteId, from_status: fromStatus, to_status: toStatus, created_at: new Date().toISOString() };
    if (eventsTable !== false) {
        const { error } = await supabase.from('note_events').insert(row);
        if (!error) {
            eventsTable = true;
            return;
        }
        if (isMissingTable(error)) {
            eventsTable = false;
            warnFallback();
        } else {
            console.warn('[events] não foi possível registrar no banco; guardando local:', error.message);
        }
    }
    writeLocal(userId, [...readLocal(userId), row]);
}

/** Status conhecido das notas carregadas (base para detectar troca de coluna) */
export function seedKnownStatuses(notes) {
    for (const note of notes) {
        if (!note.isShared) knownStatus.set(note.id, note.status);
    }
}

/** Atualiza o status conhecido sem registrar evento (mudança que veio de fora) */
export function rememberStatus(note) {
    if (!note.isShared) knownStatus.set(note.id, note.status);
}

/** Chamado depois de salvar a nota: registra criação ou troca de coluna */
export function trackNoteSaved(userId, note) {
    if (!userId || note.isShared) return;
    const known = knownStatus.has(note.id);
    const previous = known ? knownStatus.get(note.id) : null;
    if (known && previous === note.status) return;
    knownStatus.set(note.id, note.status);
    record(userId, note.id, previous, note.status);
}

/** Chamado depois de excluir a nota */
export function trackNoteDeleted(userId, noteId) {
    if (!userId || !knownStatus.has(noteId)) return;
    const previous = knownStatus.get(noteId);
    knownStatus.delete(noteId);
    record(userId, noteId, previous, null);
}

function mapRow(row) {
    return { noteId: row.note_id, fromStatus: row.from_status, toStatus: row.to_status, at: row.created_at };
}

/**
 * Eventos desde a data (banco + os guardados no navegador).
 * Se a tabela existir, os eventos locais sobem e saem do navegador.
 */
export async function loadNoteEvents(userId, since) {
    let local = readLocal(userId);
    let remote = [];
    if (eventsTable !== false) {
        const { data, error } = await supabase
            .from('note_events')
            .select('note_id, from_status, to_status, created_at')
            .eq('user_id', userId)
            .gte('created_at', since.toISOString())
            .order('created_at', { ascending: true });
        if (!error) {
            eventsTable = true;
            remote = data || [];
            if (local.length) {
                const { error: insertError } = await supabase.from('note_events').insert(local);
                if (!insertError) {
                    remote = [...remote, ...local.filter(r => r.created_at >= since.toISOString())];
                    localStorage.removeItem(localKey(userId));
                    local = [];
                }
            }
        } else if (isMissingTable(error)) {
            eventsTable = false;
            warnFallback();
        }
    }
    const localInRange = local.filter(r => r.created_at >= since.toISOString());
    return [...remote, ...localInRange].map(mapRow).sort((a, b) => a.at.localeCompare(b.at));
}

/** 'banco' | 'local' | 'desconhecido' — o dashboard avisa quando o histórico é só local */
export function eventsSource() {
    if (eventsTable === true) return 'banco';
    if (eventsTable === false) return 'local';
    return 'desconhecido';
}
