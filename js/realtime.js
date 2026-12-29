/* ============================================
   REALTIME — Atualização instantânea de notas (Supabase Realtime)
   - Notas compartilhadas comigo: o destinatário vê a edição do dono na hora
   - Minhas notas: o dono vê a edição feita pelo amigo (e por outro dispositivo)
   - Compartilhamento criado/desfeito: a nota aparece/some sem recarregar
   Fallback: se o canal não conectar, relê as compartilhadas a cada 60 s; com o
   canal ativo, ainda relê a cada 5 min e ao voltar para a aba (cobre o caso de
   a publicação supabase_realtime não incluir as tabelas).
   Configuração: docs/REALTIME_MIGRATION.sql
   ============================================ */

import { supabase } from './supabase.js';
import state, { applyRemoteNote, removeNoteLocal, refreshSharedNotes, ensureSharedColumnIfNeeded } from './state.js';

const FALLBACK_POLL_MS = 60 * 1000;
const SAFETY_POLL_MS = 5 * 60 * 1000;
const MAX_FILTER_IDS = 100; // limite do filtro "in" do Realtime

let channel = null;
let channelKey = null;
let channelSeq = 0;
let pollTimer = null;
let onChange = () => {};
let started = false;

/** 'connecting' | 'live' | 'polling' — exposto para depuração e testes */
export let realtimeStatus = 'idle';

function sharedIds() {
    return state.notes.filter(n => n.isShared).map(n => n.id).sort().slice(0, MAX_FILTER_IDS);
}

function schedulePoll(ms) {
    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible') refreshAndNotify();
    }, ms);
}

async function refreshAndNotify() {
    const changed = await refreshSharedNotes();
    if (changed) {
        await ensureSharedColumnIfNeeded();
        resubscribe();
        onChange(null);
    }
}

async function handleNoteChange(payload) {
    if (payload.eventType === 'DELETE') {
        const id = payload.old?.id;
        if (id && removeNoteLocal(id)) {
            resubscribe();
            onChange(id);
        }
        return;
    }
    const row = payload.new;
    if (row && applyRemoteNote(row)) {
        await ensureSharedColumnIfNeeded();
        onChange(row.id);
    }
}

async function handleShareChange() {
    await refreshAndNotify();
}

/** (Re)assina o canal quando muda o conjunto de notas compartilhadas */
export function resubscribe() {
    if (!started || !state.user) return;
    const ids = sharedIds();
    const key = ids.join(',');
    if (channel && key === channelKey) return;
    if (channel) supabase.removeChannel(channel);
    channelKey = key;

    const uid = state.user.id;
    let ch = supabase
        .channel(`notes-sync-${uid}-${++channelSeq}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notes', filter: `user_id=eq.${uid}` }, handleNoteChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'note_shares', filter: `user_id=eq.${uid}` }, handleShareChange);
    if (ids.length) {
        ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'notes', filter: `id=in.(${ids.join(',')})` }, handleNoteChange);
    }

    realtimeStatus = 'connecting';
    channel = ch;
    ch.subscribe((status, err) => {
        if (ch !== channel) return; // canal antigo sendo fechado
        if (status === 'SUBSCRIBED') {
            realtimeStatus = 'live';
            schedulePoll(SAFETY_POLL_MS);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (realtimeStatus !== 'polling') {
                console.warn(`[realtime] canal indisponível (${status}${err ? `: ${err.message}` : ''}); atualizando por polling a cada 60 s.`);
            }
            realtimeStatus = 'polling';
            schedulePoll(FALLBACK_POLL_MS);
        }
    });
}

/**
 * Liga a sincronização.
 * @param {(noteId: string|null) => void} callback chamado quando o estado muda (re-render)
 */
export function startRealtime(callback) {
    if (started) return;
    started = true;
    onChange = callback;
    resubscribe();
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') refreshAndNotify();
    });
}
