/* ============================================
   Fixtures dos testes E2E
   - Troca o supabase-js do CDN pelo mock (banco em localStorage)
   - Serve jsPDF e html2canvas do node_modules (mesmas versões do CDN)
   - Bloqueia qualquer outra requisição externa (testes herméticos)
   - Semeia banco e flags uma vez por teste (test.use({ db, flags }))
   ============================================ */

import { test as base, expect } from '@playwright/test';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');

const CDN_FILES = {
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm': 'tests/e2e/mocks/supabase-mock.js',
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js': 'node_modules/jspdf/dist/jspdf.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js': 'node_modules/html2canvas/dist/html2canvas.min.js'
};

// PNG 1x1 transparente, servido para as URLs públicas do Storage mockado
export const PIXEL_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64'
);

function isLocal(url) {
    return url.hostname === '127.0.0.1' || url.hostname === 'localhost';
}

/**
 * Rotas para fora do localhost: CDNs viram arquivos locais, o Storage mockado
 * devolve um PNG e o resto é bloqueado. Em page.route vale para a página; em
 * context.route vale também para o que o service worker busca (Chromium).
 */
export async function routeExternal(target) {
    await target.route(url => !isLocal(url), route => {
        const url = route.request().url();
        const local = CDN_FILES[url];
        if (local) {
            return route.fulfill({
                path: path.join(ROOT, local),
                contentType: 'text/javascript; charset=utf-8',
                headers: { 'Access-Control-Allow-Origin': '*' }
            });
        }
        if (new URL(url).hostname === 'mock-storage.local') {
            return route.fulfill({ body: PIXEL_PNG, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } });
        }
        return route.abort();
    });
}

export const test = base.extend({
    db: [{}, { option: true }],
    flags: [{}, { option: true }],

    page: async ({ page, db, flags }, use) => {
        await routeExternal(page);

        await page.addInitScript(({ db, flags }) => {
            try {
                if (!sessionStorage.getItem('__seeded')) {
                    localStorage.setItem('__mockdb', JSON.stringify(db));
                    localStorage.setItem('__mockflags', JSON.stringify(flags));
                    sessionStorage.setItem('__seeded', '1');
                }
            } catch {
                // about:blank não tem storage
            }
            // Sem PushManager o push.js sai em silêncio (o Web Push real não roda em teste)
            try { delete window.PushManager; } catch { /* ignore */ }
        }, { db, flags });

        await use(page);
    }
});

export { expect };

/** Lê o banco mockado */
export function readDb(page) {
    return page.evaluate(() => JSON.parse(localStorage.getItem('__mockdb') || '{}'));
}

/** Espera o app sair da tela de carregamento */
export async function openApp(page, url = '/index.html') {
    await page.goto(url);
    await expect(page.locator('#appContent')).toBeVisible();
}

const ISO = (d) => new Date(d).toISOString();

/** Monta uma linha da tabela notes */
export function noteRow(overrides = {}) {
    return {
        id: overrides.id || `note-${Math.random().toString(36).slice(2, 10)}`,
        user_id: 'user-1',
        title: 'Nota de teste',
        content: '<p>Conteúdo</p>',
        group_name: '',
        color: 'blue',
        status: 'to-do',
        reminder_at: null,
        created_at: ISO('2026-12-01T10:00:00Z'),
        updated_at: ISO('2026-12-01T10:00:00Z'),
        ...overrides
    };
}

/** Colunas padrão de um usuário */
export function defaultColumns(userId = 'user-1') {
    return [
        { id: 'notes', title: 'Anotações', position: 0, is_done: false },
        { id: 'to-do', title: 'A fazer', position: 1, is_done: false },
        { id: 'in-progress', title: 'Em progresso', position: 2, is_done: false },
        { id: 'impediment', title: 'Aguardando', position: 3, is_done: false },
        { id: 'agenda', title: 'Agendas', position: 4, is_done: false },
        { id: 'completed', title: 'Concluídas', position: 5, is_done: true }
    ].map(c => ({ ...c, user_id: userId }));
}

export function profileRow(id, email, name) {
    return { id, email, display_name: name, avatar_url: '' };
}

/**
 * Arrasta com eventos HTML5 (dragstart → dragover → drop → dragend) e um DataTransfer real.
 * O Chromium headless não gera drag & drop nativo a partir do mouse.
 */
export async function dragAndDrop(page, sourceSelector, targetSelector) {
    await page.evaluate(([s, t]) => {
        const source = document.querySelector(s);
        const target = document.querySelector(t);
        if (!source || !target) throw new Error(`dragAndDrop: elemento não encontrado (${s} → ${t})`);
        const dataTransfer = new DataTransfer();
        const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
        fire(source, 'dragstart');
        fire(target, 'dragenter');
        fire(target, 'dragover');
        fire(target, 'drop');
        fire(source, 'dragend');
    }, [sourceSelector, targetSelector]);
}

/** Uploads registrados pelo Storage mockado */
export function readUploads(page) {
    return page.evaluate(() => JSON.parse(localStorage.getItem('__mockuploads') || '[]'));
}

/** Data URL do PNG 1x1 (imagem "antiga" em base64) */
export const PIXEL_DATA_URL = `data:image/png;base64,${PIXEL_PNG.toString('base64')}`;
