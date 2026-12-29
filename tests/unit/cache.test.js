import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

// sessionStorage mínimo para rodar o cache.js no Node
class MemoryStorage {
    constructor() { this.map = new Map(); }
    getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
    setItem(k, v) { this.map.set(k, String(v)); }
    removeItem(k) { this.map.delete(k); }
    clear() { this.map.clear(); }
    key(i) { return [...this.map.keys()][i] ?? null; }
    get length() { return this.map.size; }
}

const storage = new MemoryStorage();
// Object.keys(sessionStorage) precisa listar as chaves, como no navegador
globalThis.sessionStorage = new Proxy(storage, {
    ownKeys: (t) => [...t.map.keys()],
    getOwnPropertyDescriptor: (t, k) => (t.map.has(k) ? { enumerable: true, configurable: true, value: t.map.get(k) } : undefined)
});

const { cacheGet, cacheSet, cacheInvalidate, cacheInvalidateAll } = await import('../../js/cache.js');

beforeEach(() => storage.clear());

test('cacheGet devolve null sem entrada', () => {
    assert.equal(cacheGet('notes', 'u1'), null);
});

test('cacheSet grava na chave swr:{userId}:{entity} e cacheGet lê fresco', () => {
    cacheSet('notes', 'u1', [{ id: 1 }]);
    assert.ok(storage.getItem('swr:u1:notes'));
    assert.deepEqual(cacheGet('notes', 'u1'), { data: [{ id: 1 }], stale: false });
});

test('entrada com mais de 2 minutos fica stale', () => {
    const now = Date.now();
    mock.method(Date, 'now', () => now);
    cacheSet('notes', 'u1', []);
    Date.now.mock.mockImplementation(() => now + 2 * 60 * 1000 + 1);
    assert.equal(cacheGet('notes', 'u1').stale, true);
    mock.restoreAll();
});

test('cacheInvalidate remove só a entidade pedida', () => {
    cacheSet('notes', 'u1', []);
    cacheSet('columns', 'u1', []);
    cacheInvalidate('notes', 'u1');
    assert.equal(cacheGet('notes', 'u1'), null);
    assert.ok(cacheGet('columns', 'u1'));
});

test('cacheInvalidateAll remove só as chaves do usuário', () => {
    cacheSet('notes', 'u1', []);
    cacheSet('analyses', 'u1', []);
    cacheSet('notes', 'u2', []);
    cacheInvalidateAll('u1');
    assert.equal(cacheGet('notes', 'u1'), null);
    assert.equal(cacheGet('analyses', 'u1'), null);
    assert.ok(cacheGet('notes', 'u2'));
});

test('JSON corrompido não quebra a leitura', () => {
    storage.setItem('swr:u1:notes', '{quebrado');
    assert.equal(cacheGet('notes', 'u1'), null);
});
