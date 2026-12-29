import { test, expect, readDb, openApp } from './fixtures.js';

test.describe('Mapa mental', () => {
    test('cria o primeiro mapa, adiciona nó e salva com Ctrl+S', async ({ page }) => {
        await openApp(page, '/mindmap.html');
        await expect.poll(async () => (await readDb(page)).mindmaps?.length).toBe(1);

        await page.locator('#mmCanvas').dblclick({ position: { x: 400, y: 300 } });
        await expect(page.locator('#nodeTextEditor')).toBeVisible();
        await page.locator('#nodeTextEditor').fill('Ideia central');
        await page.keyboard.press('Enter');
        await expect(page.locator('.mm-node-text')).toHaveText('Ideia central');
        await expect(page.locator('#saveStatus')).toHaveText('Alterações não salvas');

        await page.locator('#mmCanvas').click({ position: { x: 50, y: 50 } });
        await page.keyboard.press('Control+s');
        await expect(page.locator('#saveStatus')).toHaveText('✓ Salvo');
        const map = (await readDb(page)).mindmaps[0];
        expect(map.nodes).toEqual([expect.objectContaining({ text: 'Ideia central' })]);
    });
});

test.describe('Documentação', () => {
    test('cria documento, escreve, gera sumário e salva', async ({ page }) => {
        await openApp(page, '/docs.html');
        await page.locator('.doc-sidebar-toggle').click();
        await page.getByRole('button', { name: '+ Novo' }).click();
        await expect.poll(async () => (await readDb(page)).documents?.length).toBe(1);

        await page.locator('#currentDocTitle').fill('Guia do projeto');
        await page.locator('#docEditor').click();
        await page.keyboard.type('Introdução');
        await page.locator('#headingSelect').selectOption('h1');
        await expect(page.locator('#docEditor h1')).toHaveText('Introdução');
        await expect(page.locator('#tocList .doc-toc-item')).toHaveText(['Introdução']);

        await page.keyboard.press('Control+s');
        await expect(page.locator('#saveStatus')).toHaveText('Salvo');
        const doc = (await readDb(page)).documents[0];
        expect(doc.title).toBe('Guia do projeto');
        expect(doc.content).toContain('<h1');
    });
});

test.describe('Mapa mental — renomear', () => {
    test.use({
        db: {
            mindmaps: [
                { id: 'm1', user_id: 'user-1', title: 'Mapa atual', nodes: [], connections: [], viewport: { x: 0, y: 0, zoom: 1 }, created_at: '2026-12-02T10:00:00Z', updated_at: '2026-12-02T10:00:00Z' },
                { id: 'm2', user_id: 'user-1', title: 'Outro mapa', nodes: [], connections: [], viewport: { x: 0, y: 0, zoom: 1 }, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' }
            ]
        }
    });

    test('o novo nome fica salvo no banco', async ({ page }) => {
        await openApp(page, '/mindmap.html');
        await page.locator('.mm-sidebar-toggle').click();
        page.once('dialog', d => d.accept('Mapa renomeado'));
        await page.locator('.mm-map-item', { hasText: 'Outro mapa' }).getByTitle('Renomear').click();
        await expect(page.locator('.mm-map-item', { hasText: 'Mapa renomeado' })).toBeVisible();
        await expect.poll(async () => (await readDb(page)).mindmaps.find(m => m.id === 'm2').title).toBe('Mapa renomeado');
    });
});
