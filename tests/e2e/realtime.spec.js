import { test, expect, openApp, noteRow, defaultColumns, profileRow } from './fixtures.js';

/* #23 — Realtime para notas compartilhadas (com polling de fallback) */

const FRIEND = { id: 'user-2', email: 'amiga@teste.dev', user_metadata: { full_name: 'Amiga Teste', avatar_url: '' } };

const db = () => ({
    columns: [...defaultColumns('user-1'), ...defaultColumns('user-2')],
    profiles: [profileRow('user-1', 'usuario@teste.dev', 'Usuário Teste'), profileRow('user-2', 'amiga@teste.dev', 'Amiga Teste')],
    notes: [
        noteRow({ id: 'n1', title: 'Plano da viagem', status: 'to-do' }),
        noteRow({ id: 'n2', title: 'Outra nota do dono', status: 'to-do' })
    ],
    note_shares: [{ note_id: 'n1', user_id: 'user-2', shared_by: 'user-1', created_at: '2026-12-02T10:00:00Z' }]
});

const serverChange = (page, table, event, row) =>
    page.evaluate(([t, e, r]) => window.__mockRealtime.serverChange(t, e, r), [table, event, row]);

async function waitLive(page) {
    await page.waitForFunction(() => [...window.__mockRealtime.channels].some(c => c.state === 'joined'));
}

test.describe('Destinatário com Realtime', () => {
    test.use({ db: db(), flags: { user: FRIEND } });

    test('vê a edição do dono sem recarregar', async ({ page }) => {
        await openApp(page);
        await waitLive(page);
        const card = page.locator('#column-compartilhadas .note-card[data-id="n1"]');
        await expect(card).toContainText('Plano da viagem');

        await serverChange(page, 'notes', 'UPDATE', { id: 'n1', title: 'Plano da viagem (atualizado)', content: '<p>Novo roteiro</p>' });
        await expect(card).toContainText('Plano da viagem (atualizado)');
        await expect(card).toContainText('Novo roteiro');
    });

    test('nota concluída pelo dono fica concluída e somente leitura', async ({ page }) => {
        await openApp(page);
        await waitLive(page);
        await serverChange(page, 'notes', 'UPDATE', { id: 'n1', status: 'completed' });
        await expect(page.locator('.note-card[data-id="n1"]')).toHaveClass(/completed/);
    });

    test('compartilhamento novo aparece e desfeito some', async ({ page }) => {
        await openApp(page);
        await waitLive(page);
        await serverChange(page, 'note_shares', 'INSERT', { note_id: 'n2', user_id: 'user-2', shared_by: 'user-1', created_at: '2026-12-03T10:00:00Z' });
        await expect(page.locator('#column-compartilhadas .note-card[data-id="n2"]')).toBeVisible();

        await serverChange(page, 'note_shares', 'DELETE', { note_id: 'n1', user_id: 'user-2' });
        await expect(page.locator('.note-card[data-id="n1"]')).toHaveCount(0);
    });

    test('modal aberto da nota é atualizado', async ({ page }) => {
        await openApp(page);
        await waitLive(page);
        await page.locator('.note-card[data-id="n1"]').click();
        await serverChange(page, 'notes', 'UPDATE', { id: 'n1', title: 'Título novo' });
        await expect(page.locator('#viewModalTitle')).toHaveText('Título novo');
    });
});

test.describe('Dono com Realtime', () => {
    test.use({ db: db() });

    test('vê a edição feita pela amiga', async ({ page }) => {
        await openApp(page);
        await waitLive(page);
        await serverChange(page, 'notes', 'UPDATE', { id: 'n1', title: 'Editado pela amiga' });
        await expect(page.locator('.note-card[data-id="n1"]')).toContainText('Editado pela amiga');
    });

    test('nota apagada em outro dispositivo some', async ({ page }) => {
        await openApp(page);
        await waitLive(page);
        await serverChange(page, 'notes', 'DELETE', { id: 'n2' });
        await expect(page.locator('.note-card[data-id="n2"]')).toHaveCount(0);
    });
});

test.describe('Realtime indisponível', () => {
    test.use({ db: db(), flags: { user: FRIEND, realtimeFail: true } });

    test('cai para polling de 60 s', async ({ page }) => {
        await page.clock.install();
        const warnings = [];
        page.on('console', msg => { if (msg.type() === 'warning') warnings.push(msg.text()); });
        await openApp(page);
        await expect.poll(() => warnings.some(w => w.includes('polling'))).toBe(true);

        // Dono edita sem evento (canal fora do ar)
        await page.evaluate(() => {
            const dbx = JSON.parse(localStorage.getItem('__mockdb'));
            dbx.notes.find(n => n.id === 'n1').title = 'Atualizado por polling';
            localStorage.setItem('__mockdb', JSON.stringify(dbx));
        });
        await expect(page.locator('.note-card[data-id="n1"]')).toContainText('Plano da viagem');
        await page.clock.fastForward(61_000);
        await expect(page.locator('.note-card[data-id="n1"]')).toContainText('Atualizado por polling');
    });
});
