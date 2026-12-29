/* ============================================
   MOCK do @supabase/supabase-js para os testes E2E
   Substitui o import do CDN (ver tests/e2e/fixtures.js).
   Banco em memória persistido no localStorage (chave __mockdb), para
   sobreviver às navegações entre index.html, mindmap.html e docs.html.
   Flags de cenário em localStorage.__mockflags:
     - noAuth: true                    → sem sessão (redireciona para o login)
     - user: { id, email, ... }        → usuário logado (padrão: user-1)
     - missingColumns: { tabela: [..] } → coluna ausente (erro PGRST204)
     - missingTables: [..]             → tabela ausente (erro PGRST205)
     - storageFail: true               → upload no Storage falha
     - realtimeFail: true              → canal Realtime falha ao assinar
   ============================================ */

const DB_KEY = '__mockdb';
const FLAGS_KEY = '__mockflags';

export const DEFAULT_USER = {
    id: 'user-1',
    email: 'usuario@teste.dev',
    user_metadata: { full_name: 'Usuário Teste', avatar_url: '' }
};

const PRIMARY_KEYS = {
    columns: ['id', 'user_id'],
    note_shares: ['note_id', 'user_id'],
    push_subscriptions: ['endpoint'],
    document_shares: ['document_id', 'shared_with_id'],
    profiles: ['id']
};

const TABLES_WITH_UPDATED_AT = new Set(['notes', 'analyses', 'mindmaps', 'documents']);

function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
}

function loadDb() { return readJson(DB_KEY, {}); }
function saveDb(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
function flags() { return readJson(FLAGS_KEY, {}); }
function setFlags(next) { localStorage.setItem(FLAGS_KEY, JSON.stringify(next)); }

function currentUser() {
    const f = flags();
    if (f.noAuth) return null;
    return f.user || DEFAULT_USER;
}

function uuid() {
    return crypto.randomUUID();
}

/* ---------- RLS simplificada (espelha as policies dos .sql em docs/) ---------- */

function isVisible(table, row, uid, db) {
    switch (table) {
        case 'notes':
            return row.user_id === uid || (db.note_shares || []).some(s => s.note_id === row.id && s.user_id === uid);
        case 'analyses':
        case 'columns':
        case 'mindmaps':
        case 'push_subscriptions':
        case 'note_events':
            return row.user_id === uid;
        case 'documents':
            return row.user_id === uid || (db.document_shares || []).some(s => s.document_id === row.id && s.shared_with_id === uid);
        case 'note_shares':
            return row.user_id === uid || row.shared_by === uid;
        case 'friendships':
            return row.requester_id === uid || row.addressee_id === uid;
        case 'document_shares':
            return row.owner_id === uid || row.shared_with_id === uid;
        default:
            return true;
    }
}

/* ---------- Parser do .or() do PostgREST ---------- */

function splitTopLevel(expr) {
    const parts = [];
    let depth = 0;
    let current = '';
    for (const ch of expr) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && depth === 0) {
            parts.push(current);
            current = '';
        } else {
            current += ch;
        }
    }
    if (current) parts.push(current);
    return parts;
}

function parseCondition(raw) {
    const s = raw.trim();
    if (s.startsWith('and(')) {
        const subs = splitTopLevel(s.slice(4, -1)).map(parseCondition);
        return row => subs.every(fn => fn(row));
    }
    if (s.startsWith('or(')) {
        const subs = splitTopLevel(s.slice(3, -1)).map(parseCondition);
        return row => subs.some(fn => fn(row));
    }
    const [col, op, ...rest] = s.split('.');
    const value = rest.join('.');
    switch (op) {
        case 'eq': return row => String(row[col]) === value;
        case 'neq': return row => String(row[col]) !== value;
        case 'in': {
            const values = value.replace(/^\(|\)$/g, '').split(',');
            return row => values.includes(String(row[col]));
        }
        case 'ilike': return row => likeToRegex(value).test(String(row[col] ?? ''));
        default: throw new Error(`[mock] operador .or() não suportado: ${op}`);
    }
}

function likeToRegex(pattern) {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
    return new RegExp(`^${escaped}$`, 'i');
}

/* ---------- Seleção de colunas e recursos embutidos ---------- */

function parseSelect(cols) {
    const embeds = [];
    const plain = [];
    for (const part of splitTopLevel(cols || '*')) {
        const p = part.trim();
        const m = p.match(/^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/);
        if (m) embeds.push({ alias: m[1] || m[2], table: m[2], cols: m[3] });
        else if (p) plain.push(p);
    }
    return { plain, embeds };
}

function pick(row, plain) {
    if (plain.length === 0 || plain.includes('*')) return { ...row };
    const out = {};
    for (const c of plain) out[c] = row[c] === undefined ? null : row[c];
    return out;
}

function shapeRow(row, cols, db) {
    const { plain, embeds } = parseSelect(cols);
    const out = pick(row, plain);
    for (const e of embeds) {
        const fk = `${e.table.replace(/s$/, '')}_id`;
        const related = (db[e.table] || []).find(r => r.id === row[fk]);
        out[e.alias] = related ? shapeRow(related, e.cols, db) : null;
    }
    return out;
}

/* ---------- Query builder ---------- */

class MockQuery {
    constructor(table) {
        this.table = table;
        this.op = 'select';
        this.cols = '*';
        this.filters = [];
        this.orders = [];
        this.limitN = null;
        this.singleMode = null;
        this.payload = null;
        this.returning = false;
        this.onConflict = null;
    }

    select(cols = '*') {
        if (this.op !== 'select') this.returning = true;
        this.cols = cols;
        return this;
    }
    insert(rows) { this.op = 'insert'; this.payload = Array.isArray(rows) ? rows : [rows]; return this; }
    upsert(rows, opts = {}) {
        this.op = 'upsert';
        this.payload = Array.isArray(rows) ? rows : [rows];
        this.onConflict = opts.onConflict ? opts.onConflict.split(',').map(s => s.trim()) : null;
        return this;
    }
    update(values) { this.op = 'update'; this.payload = values; return this; }
    delete() { this.op = 'delete'; return this; }

    eq(c, v) { this.filters.push(r => String(r[c]) === String(v)); return this; }
    neq(c, v) { this.filters.push(r => String(r[c]) !== String(v)); return this; }
    in(c, values) { const set = new Set(values.map(String)); this.filters.push(r => set.has(String(r[c]))); return this; }
    ilike(c, pattern) { const re = likeToRegex(pattern); this.filters.push(r => re.test(String(r[c] ?? ''))); return this; }
    lte(c, v) { this.filters.push(r => r[c] != null && r[c] <= v); return this; }
    gte(c, v) { this.filters.push(r => r[c] != null && r[c] >= v); return this; }
    lt(c, v) { this.filters.push(r => r[c] != null && r[c] < v); return this; }
    gt(c, v) { this.filters.push(r => r[c] != null && r[c] > v); return this; }
    is(c, v) { this.filters.push(r => (r[c] ?? null) === v); return this; }
    not(c, op, v) {
        if (op === 'is') this.filters.push(r => (r[c] ?? null) !== v);
        else this.filters.push(r => String(r[c]) !== String(v));
        return this;
    }
    contains(c, values) { this.filters.push(r => values.every(v => (r[c] || []).includes(v))); return this; }
    or(expr) { this.filters.push(parseCondition(`or(${expr})`)); return this; }
    order(c, opts = {}) { this.orders.push({ c, asc: opts.ascending !== false }); return this; }
    limit(n) { this.limitN = n; return this; }
    single() { this.singleMode = 'single'; return this; }
    maybeSingle() { this.singleMode = 'maybe'; return this; }

    then(resolve, reject) {
        return Promise.resolve().then(() => this._exec()).then(resolve, reject);
    }

    _error(code, message, status = 400) {
        return { data: null, error: { code, message, details: null, hint: null }, status };
    }

    _checkSchema(rows) {
        const f = flags();
        if ((f.missingTables || []).includes(this.table)) {
            return this._error('PGRST205', `Could not find the table 'public.${this.table}' in the schema cache`, 404);
        }
        const missing = (f.missingColumns || {})[this.table] || [];
        for (const row of rows || []) {
            for (const col of missing) {
                if (col in row) {
                    return this._error('PGRST204', `Could not find the '${col}' column of '${this.table}' in the schema cache`);
                }
            }
        }
        return null;
    }

    _withDefaults(row) {
        const now = new Date().toISOString();
        const out = { ...row };
        const pk = PRIMARY_KEYS[this.table] || ['id'];
        if (pk.length === 1 && pk[0] === 'id' && !out.id) out.id = uuid();
        if (!out.created_at) out.created_at = now;
        if (TABLES_WITH_UPDATED_AT.has(this.table) && !out.updated_at) out.updated_at = now;
        if (this.table === 'friendships' && !out.status) out.status = 'pending';
        if (this.table === 'document_shares' && out.can_edit === undefined) out.can_edit = false;
        if (this.table === 'documents' && !out.title) out.title = 'Sem título';
        return out;
    }

    _keyOf(row, keys) {
        return keys.map(k => String(row[k])).join('|');
    }

    _finish(rows, db) {
        let data = rows.map(r => shapeRow(r, this.cols, db));
        if (this.singleMode === 'single') {
            if (data.length !== 1) return this._error('PGRST116', 'JSON object requested, multiple (or no) rows returned', 406);
            return { data: data[0], error: null, status: 200 };
        }
        if (this.singleMode === 'maybe') return { data: data[0] || null, error: null, status: 200 };
        return { data, error: null, status: 200 };
    }

    _exec() {
        const user = currentUser();
        const uid = user?.id;
        const db = loadDb();
        const table = db[this.table] || (db[this.table] = []);

        const schemaError = this._checkSchema(this.op === 'update' ? [this.payload] : this.payload);
        if (schemaError) return schemaError;

        const visibleRows = () => table.filter(r => isVisible(this.table, r, uid, db) && this.filters.every(fn => fn(r)));

        if (this.op === 'select') {
            let rows = visibleRows();
            for (const { c, asc } of [...this.orders].reverse()) {
                rows = [...rows].sort((a, b) => {
                    if (a[c] === b[c]) return 0;
                    return (a[c] > b[c] ? 1 : -1) * (asc ? 1 : -1);
                });
            }
            if (this.limitN != null) rows = rows.slice(0, this.limitN);
            return this._finish(rows, db);
        }

        if (this.op === 'insert') {
            const pk = PRIMARY_KEYS[this.table] || ['id'];
            const inserted = [];
            for (const raw of this.payload) {
                const row = this._withDefaults(raw);
                if (table.some(r => this._keyOf(r, pk) === this._keyOf(row, pk))) {
                    return this._error('23505', 'duplicate key value violates unique constraint', 409);
                }
                table.push(row);
                inserted.push(row);
            }
            saveDb(db);
            emitAll(this.table, 'INSERT', inserted);
            return this.returning ? this._finish(inserted, db) : { data: null, error: null, status: 201 };
        }

        if (this.op === 'upsert') {
            const keys = this.onConflict || PRIMARY_KEYS[this.table] || ['id'];
            const touched = [];
            for (const raw of this.payload) {
                const idx = table.findIndex(r => this._keyOf(r, keys) === this._keyOf(raw, keys));
                if (idx >= 0) {
                    table[idx] = { ...table[idx], ...raw };
                    if (TABLES_WITH_UPDATED_AT.has(this.table)) table[idx].updated_at = new Date().toISOString();
                    touched.push(table[idx]);
                } else {
                    const row = this._withDefaults(raw);
                    table.push(row);
                    touched.push(row);
                }
            }
            saveDb(db);
            emitAll(this.table, 'UPDATE', touched);
            return this.returning ? this._finish(touched, db) : { data: null, error: null, status: 201 };
        }

        if (this.op === 'update') {
            const rows = visibleRows();
            for (const row of rows) {
                Object.assign(row, this.payload);
                if (TABLES_WITH_UPDATED_AT.has(this.table)) row.updated_at = new Date().toISOString();
            }
            saveDb(db);
            emitAll(this.table, 'UPDATE', rows);
            return this.returning ? this._finish(rows, db) : { data: null, error: null, status: 204 };
        }

        if (this.op === 'delete') {
            const rows = visibleRows();
            db[this.table] = table.filter(r => !rows.includes(r));
            saveDb(db);
            emitAll(this.table, 'DELETE', rows);
            return this.returning ? this._finish(rows, db) : { data: null, error: null, status: 204 };
        }

        throw new Error(`[mock] operação desconhecida: ${this.op}`);
    }
}

/* ---------- Realtime ---------- */

const channels = new Set();

function matchesRealtimeFilter(filter, row) {
    if (!filter) return true;
    const m = filter.match(/^(\w+)=(\w+)\.(.*)$/);
    if (!m) return true;
    const [, col, op, value] = m;
    if (op === 'eq') return String(row[col]) === value;
    if (op === 'in') return value.replace(/^\(|\)$/g, '').split(',').includes(String(row[col]));
    return true;
}

function emit(table, eventType, newRow, oldRow) {
    const row = eventType === 'DELETE' ? oldRow : newRow;
    for (const ch of channels) {
        if (ch.state !== 'joined') continue;
        for (const h of ch.handlers) {
            if (h.type !== 'postgres_changes') continue;
            if (h.filter.table !== table) continue;
            if (h.filter.event !== '*' && h.filter.event !== eventType) continue;
            if (!matchesRealtimeFilter(h.filter.filter, row || {})) continue;
            h.callback({ schema: 'public', table, eventType, new: newRow || {}, old: oldRow || {} });
        }
    }
}

// Mudanças feitas pela própria aba não geram evento (o app já atualizou o estado).
// Os testes simulam outro usuário com window.__mockRealtime.serverChange().
function emitAll() {}

class MockChannel {
    constructor(name) {
        this.name = name;
        this.handlers = [];
        this.state = 'closed';
    }
    on(type, filter, callback) {
        this.handlers.push({ type, filter, callback });
        return this;
    }
    subscribe(callback) {
        channels.add(this);
        setTimeout(() => {
            if (flags().realtimeFail) {
                this.state = 'errored';
                callback?.('CHANNEL_ERROR', new Error('Realtime indisponível (mock)'));
            } else {
                this.state = 'joined';
                callback?.('SUBSCRIBED');
            }
        }, 0);
        return this;
    }
    unsubscribe() {
        this.state = 'closed';
        channels.delete(this);
        return Promise.resolve('ok');
    }
}

window.__mockRealtime = {
    channels,
    /** Simula a mudança feita por outro usuário: grava no banco (sem RLS) e emite o evento */
    serverChange(table, eventType, row) {
        const db = loadDb();
        const rows = db[table] || (db[table] = []);
        const pk = PRIMARY_KEYS[table] || ['id'];
        const key = r => pk.map(k => String(r[k])).join('|');
        const idx = rows.findIndex(r => key(r) === key(row));
        let oldRow = null;
        if (eventType === 'DELETE') {
            if (idx >= 0) { oldRow = rows[idx]; rows.splice(idx, 1); }
        } else if (idx >= 0) {
            oldRow = { ...rows[idx] };
            rows[idx] = { ...rows[idx], ...row };
            row = rows[idx];
        } else {
            rows.push(row);
        }
        saveDb(db);
        emit(table, eventType, eventType === 'DELETE' ? null : row, oldRow || (eventType === 'DELETE' ? row : null));
    }
};

/* ---------- Storage ---------- */

function makeStorage() {
    return {
        from(bucket) {
            return {
                async upload(path, file) {
                    if (flags().storageFail) {
                        return { data: null, error: { message: 'Bucket not found', statusCode: '404' } };
                    }
                    const uploads = readJson('__mockuploads', []);
                    uploads.push({ bucket, path, type: file?.type || '', size: file?.size || 0 });
                    localStorage.setItem('__mockuploads', JSON.stringify(uploads));
                    return { data: { path }, error: null };
                },
                getPublicUrl(path) {
                    return { data: { publicUrl: `https://mock-storage.local/${bucket}/${path}` } };
                },
                async remove(paths) {
                    return { data: paths.map(p => ({ name: p })), error: null };
                }
            };
        }
    };
}

/* ---------- Auth ---------- */

function makeAuth() {
    const listeners = new Set();
    const session = () => {
        const user = currentUser();
        return user ? { user, access_token: 'mock-access-token', token_type: 'bearer' } : null;
    };
    return {
        async getSession() { return { data: { session: session() }, error: null }; },
        async getUser() { return { data: { user: currentUser() }, error: null }; },
        onAuthStateChange(callback) {
            listeners.add(callback);
            return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
        },
        async signOut() {
            setFlags({ ...flags(), noAuth: true });
            listeners.forEach(cb => cb('SIGNED_OUT', null));
            return { error: null };
        },
        async signInWithOAuth() {
            const f = flags();
            delete f.noAuth;
            setFlags(f);
            listeners.forEach(cb => cb('SIGNED_IN', session()));
            return { data: {}, error: null };
        },
        async signInWithIdToken() { return this.signInWithOAuth(); }
    };
}

/* ---------- createClient ---------- */

export function createClient() {
    return {
        auth: makeAuth(),
        storage: makeStorage(),
        from: (table) => new MockQuery(table),
        channel: (name) => new MockChannel(name),
        removeChannel: (ch) => ch.unsubscribe(),
        removeAllChannels: () => Promise.all([...channels].map(ch => ch.unsubscribe()))
    };
}

export default { createClient };
