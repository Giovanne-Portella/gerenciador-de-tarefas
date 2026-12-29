import { test, expect, readDb, openApp, defaultColumns } from './fixtures.js';

test.describe('Análises — CRUD', () => {
    test.use({ db: { columns: defaultColumns() } });

    test('cria análise com dois blocos, visualiza, edita e exclui', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Acessar Análises/ }).click();
        await expect(page.locator('#analysisModal')).toHaveClass(/show/);

        await page.getByRole('button', { name: /Adicionar Análise/ }).click();
        await page.locator('#analysisTitleInput').fill('Incidente de login');
        await page.locator('#analysisBlocksContainer .block-content-editor').first().click();
        await page.keyboard.type('Primeiro bloco');
        await page.getByRole('button', { name: /Adicionar Novo Bloco/ }).click();
        await page.locator('#analysisBlocksContainer .block-content-editor').nth(1).click();
        await page.keyboard.type('Segundo bloco');
        await page.getByRole('button', { name: 'Salvar Análise' }).click();

        const card = page.locator('.analysis-card', { hasText: 'Incidente de login' });
        await expect(card).toBeVisible();
        await expect.poll(async () => (await readDb(page)).analyses?.length).toBe(1);
        const saved = (await readDb(page)).analyses[0];
        expect(saved.blocks.map(b => b.content)).toEqual(['Primeiro bloco', 'Segundo bloco']);

        // Visualizar
        await card.getByTitle('Visualizar').click();
        await expect(page.locator('#analysisViewModalContent .view-analysis-block')).toHaveCount(2);
        await page.locator('#analysisViewModal .close-modal').click();

        // Editar
        await card.getByTitle('Editar').click();
        await page.locator('#analysisTitleInput').fill('Incidente de login (resolvido)');
        await page.getByRole('button', { name: 'Salvar Análise' }).click();
        await expect(page.locator('.analysis-card', { hasText: '(resolvido)' })).toBeVisible();

        // Excluir
        page.once('dialog', d => d.accept());
        await page.locator('.analysis-card', { hasText: '(resolvido)' }).getByTitle('Deletar').click();
        await expect(page.locator('.analysis-card')).toHaveCount(0);
        await expect.poll(async () => (await readDb(page)).analyses.length).toBe(0);
    });

    test('anotação lateral do bloco fica salva', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Acessar Análises/ }).click();
        await page.getByRole('button', { name: /Adicionar Análise/ }).click();
        await page.locator('#analysisTitleInput').fill('Com anotação');
        await page.locator('.block-content-editor').first().click();
        await page.keyboard.type('Texto');
        await page.locator('.side-note-btn').first().click();
        await page.locator('#sideNoteTextarea').fill('Lembrar de revisar');
        await page.getByRole('button', { name: 'Salvar Anotação' }).click();
        await expect(page.locator('.side-note-btn').first()).toHaveClass(/has-note/);
        await page.getByRole('button', { name: 'Salvar Análise' }).click();
        await expect.poll(async () => (await readDb(page)).analyses?.[0]?.blocks[0].sideNote).toBe('Lembrar de revisar');
    });
});
