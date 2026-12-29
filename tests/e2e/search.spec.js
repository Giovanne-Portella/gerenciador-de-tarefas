import { test, expect, openApp, noteRow, defaultColumns } from './fixtures.js';

/* #24 — pesquisa avançada: full-text no HTML, filtros combinados e ordenação */

test.use({
    db: {
        columns: defaultColumns(),
        notes: [
            noteRow({ id: 'a', title: 'Banana', status: 'to-do', group_name: 'Feira', content: '<ul><li>água de coco</li></ul>', created_at: '2026-12-03T10:00:00Z' }),
            noteRow({ id: 'b', title: 'Abacate', status: 'to-do', group_name: 'Feira', content: '<p>maduro</p>', created_at: '2026-12-01T10:00:00Z' }),
            noteRow({ id: 'c', title: 'Cenoura', status: 'in-progress', group_name: 'Horta', content: '<p>regar com <b>água</b></p>', created_at: '2026-12-02T10:00:00Z' }),
            noteRow({ id: 'd', title: 'Relatório', status: 'to-do', group_name: '', content: '<p>vendas &amp; metas</p>', created_at: '2026-12-04T10:00:00Z' })
        ]
    }
});

const filters = (page) => page.locator('#filtersGroup');
const cardIds = (page, column) => page.locator(`#column-${column} .note-card`).evaluateAll(els => els.map(e => e.dataset.id));

test('busca no conteúdo HTML sem acento e mostra o resumo', async ({ page }) => {
    await openApp(page);
    await filters(page).locator('.keyword-filter').fill('agua');
    await expect(page.locator('.note-card')).toHaveCount(2);
    await expect(filters(page).locator('.filter-summary')).toHaveText('2 de 4 nota(s)');
    await expect(filters(page).locator('.clear-filters')).toBeVisible();
});

test('frase exata e exclusão', async ({ page }) => {
    await openApp(page);
    await filters(page).locator('.keyword-filter').fill('"agua de coco"');
    await expect(page.locator('.note-card')).toHaveCount(1);
    await filters(page).locator('.keyword-filter').fill('agua -regar');
    await expect(page.locator('.note-card')).toHaveCount(1);
    await expect(page.locator('.note-card')).toHaveAttribute('data-id', 'a');
});

test('filtros combinados: palavra-chave + grupo + coluna', async ({ page }) => {
    await openApp(page);
    await filters(page).locator('.keyword-filter').fill('agua');
    await filters(page).locator('.status-filter').selectOption('in-progress');
    await expect(page.locator('.note-card')).toHaveCount(1);
    await expect(page.locator('.note-card')).toHaveAttribute('data-id', 'c');

    await filters(page).locator('.status-filter').selectOption('');
    await filters(page).locator('.group-filter').selectOption('Feira');
    await expect(page.locator('.note-card')).toHaveCount(1);
    await expect(page.locator('.note-card')).toHaveAttribute('data-id', 'a');

    await filters(page).locator('.clear-filters').click();
    await expect(page.locator('.note-card')).toHaveCount(4);
    await expect(filters(page).locator('.keyword-filter')).toHaveValue('');
    await expect(filters(page).locator('.clear-filters')).toBeHidden();
});

test('ordenação por data, título e grupo, e a escolha fica salva', async ({ page }) => {
    await openApp(page);
    expect(await cardIds(page, 'to-do')).toEqual(['b', 'a', 'd']); // padrão: mais antigas primeiro

    await filters(page).locator('.sort-filter').selectOption('created-desc');
    expect(await cardIds(page, 'to-do')).toEqual(['d', 'a', 'b']);

    await filters(page).locator('.sort-filter').selectOption('title-asc');
    expect(await cardIds(page, 'to-do')).toEqual(['b', 'a', 'd']);

    await filters(page).locator('.sort-filter').selectOption('group-asc');
    expect(await cardIds(page, 'to-do')).toEqual(['b', 'a', 'd']); // Feira (Abacate, Banana) e sem grupo por último

    await filters(page).locator('.sort-filter').selectOption('title-desc');
    await page.reload();
    await expect(page.locator('#appContent')).toBeVisible();
    await expect(filters(page).locator('.sort-filter')).toHaveValue('title-desc');
    expect(await cardIds(page, 'to-do')).toEqual(['d', 'a', 'b']);
});
