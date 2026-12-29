import { test, expect, readDb, openApp, noteRow, defaultColumns } from './fixtures.js';

/* #29 — tags com autocompletar, chips coloridos e filtro por múltiplas tags */

const notes = [
    noteRow({ id: 'n1', title: 'Proposta', tags: ['cliente', 'urgente'], status: 'to-do' }),
    noteRow({ id: 'n2', title: 'Fatura', tags: ['cliente'], status: 'to-do' }),
    noteRow({ id: 'n3', title: 'Lista', tags: ['casa'], status: 'notes' })
];

test.describe('Tags (coluna notes.tags existe)', () => {
    test.use({ db: { columns: defaultColumns(), notes } });

    test('cards mostram chips e a barra lista as tags com contagem', async ({ page }) => {
        await openApp(page);
        await expect(page.locator('.note-card[data-id="n1"] .note-tags .tag-chip')).toHaveText(['#cliente', '#urgente']);
        await expect(page.locator('#filtersGroup .tag-filter-bar .tag-chip')).toHaveText(['#cliente (2)', '#casa (1)', '#urgente (1)']);
    });

    test('filtra por múltiplas tags (todas ou qualquer)', async ({ page }) => {
        await openApp(page);
        const bar = page.locator('#filtersGroup .tag-filter-bar');
        await bar.getByRole('button', { name: '#cliente (2)' }).click();
        await expect(page.locator('.note-card')).toHaveCount(2);
        await bar.getByRole('button', { name: '#urgente (1)' }).click();
        await expect(page.locator('.note-card')).toHaveCount(1);
        await expect(bar.getByRole('button', { name: '#urgente (1)' })).toHaveAttribute('aria-pressed', 'true');

        await bar.locator('.tag-mode-filter').selectOption('any');
        await expect(page.locator('.note-card')).toHaveCount(2);

        await page.locator('#filtersGroup .clear-filters').click();
        await expect(page.locator('.note-card')).toHaveCount(3);
    });

    test('clicar no chip do card filtra pela tag', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="n3"] .tag-chip').click();
        await expect(page.locator('.note-card')).toHaveCount(1);
        await expect(page.locator('#viewModal')).not.toHaveClass(/show/);
    });

    test('adiciona tag com autocompletar e remove com o ×', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="n2"]').click();
        await page.locator('#viewModal').getByTitle('Editar').click();
        await expect(page.locator('#noteTagChips .tag-chip')).toHaveText(['#cliente×']);

        const input = page.locator('#noteTagInput');
        await input.fill('urg');
        await expect(page.locator('#noteTagSuggestions .tag-suggestion')).toHaveText(['#urgente']);
        await input.press('ArrowDown');
        await input.press('Enter');
        await input.fill('nova, outra');
        await input.press('Enter');
        await expect(page.locator('#noteTagChips .tag-chip')).toHaveText(['#cliente×', '#urgente×', '#nova×', '#outra×']);
        await page.getByRole('button', { name: 'Remover tag outra' }).click();
        await page.getByRole('button', { name: 'Salvar Nota' }).click();

        await expect.poll(async () => (await readDb(page)).notes.find(n => n.id === 'n2').tags).toEqual(['cliente', 'urgente', 'nova']);
        await expect(page.locator('.note-card[data-id="n2"] .tag-chip')).toHaveText(['#cliente', '#urgente', '#nova']);
    });

    test('busca por palavra-chave encontra a tag', async ({ page }) => {
        await openApp(page);
        await page.locator('#filtersGroup .keyword-filter').fill('urgente');
        await expect(page.locator('.note-card')).toHaveCount(1);
    });
});

test.describe('Tags sem a migração (fallback local)', () => {
    test.use({
        db: { columns: defaultColumns(), notes: [noteRow({ id: 'n1', title: 'Sem coluna' })] },
        flags: { missingColumns: { notes: ['tags'] } }
    });

    test('salva as tags no navegador e a nota continua salvando', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="n1"]').click();
        await page.locator('#viewModal').getByTitle('Editar').click();
        await page.locator('#noteTagInput').fill('local');
        await page.locator('#noteTagInput').press('Enter');
        await page.locator('#modalTitleInput').fill('Sem coluna (editada)');
        await page.getByRole('button', { name: 'Salvar Nota' }).click();

        await expect(page.locator('.note-card[data-id="n1"] .tag-chip')).toHaveText(['#local']);
        const db = await readDb(page);
        expect(db.notes[0].title).toBe('Sem coluna (editada)');
        expect(db.notes[0].tags).toBeUndefined();
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('noteTags:user-1')))).toEqual({ n1: ['local'] });

        await page.reload();
        await expect(page.locator('.note-card[data-id="n1"] .tag-chip')).toHaveText(['#local']);
    });
});
