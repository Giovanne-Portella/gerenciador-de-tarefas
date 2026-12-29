import { test, expect, readDb, openApp, noteRow, defaultColumns, dragAndDrop, profileRow } from './fixtures.js';

/* #25 — desfazer/refazer global */

test.use({
    db: {
        columns: defaultColumns(),
        profiles: [profileRow('user-1', 'usuario@teste.dev', 'Usuário'), profileRow('user-2', 'amiga@teste.dev', 'Amiga')],
        notes: [
            noteRow({ id: 'n1', title: 'Primeira', status: 'to-do' }),
            noteRow({ id: 'n2', title: 'Segunda', status: 'to-do' })
        ],
        note_shares: [{ note_id: 'n1', user_id: 'user-2', shared_by: 'user-1', created_at: '2026-12-02T10:00:00Z' }],
        analyses: [{ id: 'a1', user_id: 'user-1', title: 'Análise X', blocks: [{ id: 1, content: 'Bloco', sideNote: '' }], created_at: '2026-12-01T10:00:00Z' }]
    }
});

const noteIn = async (page, id) => (await readDb(page)).notes.find(n => n.id === id);

test('excluir nota, Ctrl+Z restaura (com compartilhamento) e Ctrl+Y exclui de novo', async ({ page }) => {
    await openApp(page);
    page.on('dialog', d => d.accept());
    await page.locator('.note-card[data-id="n1"]').getByTitle('Excluir nota').click();
    await expect(page.locator('.note-card[data-id="n1"]')).toHaveCount(0);
    await expect.poll(() => noteIn(page, 'n1')).toBeUndefined();

    await page.locator('body').press('Control+z');
    await expect(page.locator('.note-card[data-id="n1"]')).toBeVisible();
    await expect(page.locator('.toast-info').last()).toContainText('Desfeito: Excluir nota “Primeira”');
    await expect.poll(() => noteIn(page, 'n1')).toMatchObject({ id: 'n1', title: 'Primeira', created_at: '2026-12-01T10:00:00.000Z' });
    expect((await readDb(page)).note_shares).toEqual([expect.objectContaining({ note_id: 'n1', user_id: 'user-2' })]);

    await page.locator('body').press('Control+y');
    await expect(page.locator('.note-card[data-id="n1"]')).toHaveCount(0);
    await expect.poll(() => noteIn(page, 'n1')).toBeUndefined();
});

test('mover nota por arrastar e desfazer', async ({ page }) => {
    await openApp(page);
    await dragAndDrop(page, '.note-card[data-id="n2"]', '#column-agenda');
    await expect(page.locator('#column-agenda .note-card[data-id="n2"]')).toBeVisible();
    await page.locator('#undoBtn').click();
    await expect(page.locator('#column-to-do .note-card[data-id="n2"]')).toBeVisible();
    await expect.poll(async () => (await noteIn(page, 'n2')).status).toBe('to-do');
});

test('editar e criar nota podem ser desfeitos; botões mostram a próxima ação', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#undoBtn')).toBeDisabled();

    await page.locator('.note-card[data-id="n2"]').click();
    await page.locator('#viewModal').getByTitle('Editar').click();
    await page.locator('#modalTitleInput').fill('Segunda editada');
    await page.getByRole('button', { name: 'Salvar Nota' }).click();
    await expect(page.locator('#undoBtn')).toHaveAttribute('title', 'Desfazer: Editar nota “Segunda editada” (Ctrl+Z)');

    await page.getByRole('button', { name: /Criar Nota/ }).click();
    await page.locator('#modalTitleInput').fill('Nova');
    await page.getByRole('button', { name: 'Salvar Nota' }).click();
    await expect(page.locator('.note-card', { hasText: 'Nova' })).toBeVisible();

    await page.locator('#undoBtn').click();
    await expect(page.locator('.note-card', { hasText: 'Nova' })).toHaveCount(0);
    await page.locator('#undoBtn').click();
    await expect(page.locator('.note-card[data-id="n2"]')).toContainText('Segunda');
    await expect(page.locator('.note-card[data-id="n2"]')).not.toContainText('editada');
    await expect.poll(async () => (await noteIn(page, 'n2')).title).toBe('Segunda');
    await expect(page.locator('#redoBtn')).toBeEnabled();
    await expect(page.locator('#redoBtn')).toHaveAttribute('title', 'Refazer: Editar nota “Segunda editada” (Ctrl+Y)');
});

test('concluir nota e desfazer', async ({ page }) => {
    await openApp(page);
    await page.locator('.note-card[data-id="n1"]').getByTitle('Marcar como concluída').click();
    await expect(page.locator('#column-completed .note-card[data-id="n1"]')).toBeVisible();
    await page.locator('body').press('Control+z');
    await expect(page.locator('#column-to-do .note-card[data-id="n1"]')).toBeVisible();
});

test('excluir análise e desfazer', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: /Acessar Análises/ }).click();
    page.once('dialog', d => d.accept());
    await page.locator('.analysis-card', { hasText: 'Análise X' }).getByTitle('Deletar').click();
    await expect(page.locator('.analysis-card')).toHaveCount(0);
    // O painel cobre o cabeçalho: dentro do modal o atalho é o caminho
    await page.keyboard.press('Control+z');
    await expect(page.locator('.analysis-card', { hasText: 'Análise X' })).toBeVisible();
    await expect.poll(async () => (await readDb(page)).analyses.length).toBe(1);
});

test('Ctrl+Z dentro de um campo de texto não desfaz a ação global', async ({ page }) => {
    await openApp(page);
    await page.locator('.note-card[data-id="n1"]').getByTitle('Marcar como concluída').click();
    await page.locator('#filtersGroup .keyword-filter').fill('abc');
    await page.locator('#filtersGroup .keyword-filter').press('Control+z');
    await expect(page.locator('#undoBtn')).toBeEnabled();
    expect((await noteIn(page, 'n1')).status).toBe('completed');
});
