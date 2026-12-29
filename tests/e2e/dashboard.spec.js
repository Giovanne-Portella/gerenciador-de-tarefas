import { test, expect, readDb, openApp, noteRow, defaultColumns, dragAndDrop } from './fixtures.js';

/* #30 — dashboard de produtividade e histórico de movimentações */

const NOW = new Date('2026-12-29T15:00:00-03:00');
const iso = (s) => new Date(s).toISOString();

const seed = {
    columns: defaultColumns(),
    notes: [
        noteRow({ id: 'a', title: 'A', status: 'completed', created_at: iso('2026-12-20T10:00:00-03:00'), updated_at: iso('2026-12-22T10:00:00-03:00') }),
        noteRow({ id: 'b', title: 'B', status: 'completed', created_at: iso('2026-12-26T10:00:00-03:00'), updated_at: iso('2026-12-28T10:00:00-03:00') }),
        noteRow({ id: 'c', title: 'C', status: 'in-progress', created_at: iso('2026-12-28T09:00:00-03:00') }),
        noteRow({ id: 'd', title: 'D', status: 'to-do', created_at: iso('2026-12-29T09:00:00-03:00') }),
        noteRow({ id: 'old', title: 'Antiga', status: 'to-do', created_at: iso('2026-06-01T10:00:00-03:00') })
    ],
    note_events: [
        { id: 'e1', user_id: 'user-1', note_id: 'b', from_status: null, to_status: 'to-do', created_at: iso('2026-12-26T10:00:00-03:00') },
        { id: 'e2', user_id: 'user-1', note_id: 'b', from_status: 'to-do', to_status: 'in-progress', created_at: iso('2026-12-27T10:00:00-03:00') },
        { id: 'e3', user_id: 'user-1', note_id: 'b', from_status: 'in-progress', to_status: 'completed', created_at: iso('2026-12-28T10:00:00-03:00') },
        { id: 'e4', user_id: 'user-1', note_id: 'c', from_status: 'to-do', to_status: 'in-progress', created_at: iso('2026-12-28T15:00:00-03:00') }
    ]
};

test.describe('Dashboard', () => {
    test.use({ db: seed });

    test.beforeEach(async ({ page }) => {
        await page.clock.install({ time: NOW });
    });

    test('KPIs, gráfico, tempo por coluna, heatmap e tabelas (30 dias)', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('dashboardPeriod', '30d'));
        await openApp(page);
        await page.getByRole('button', { name: /Produtividade/ }).click();
        await expect(page.locator('#dashboardModal')).toHaveClass(/show/);

        const kpis = page.locator('.dash-kpi-value');
        await expect(kpis).toHaveText(['4', '2', '50%', '3']);

        // 30 baldes diários; a coluna de criadas do dia 29/12 existe
        const chart = page.locator('.dash-card').first();
        await expect(chart.locator('.dash-hit')).toHaveCount(30);
        await expect(chart.locator('.dash-legend-item')).toHaveText(['Criadas', 'Concluídas']);
        await expect(chart.locator('.dash-hit[aria-label="29 dez: 1 criadas, 0 concluídas"]')).toHaveCount(1);
        await expect(chart.locator('.dash-hit[aria-label="28 dez: 1 criadas, 1 concluídas"]')).toHaveCount(1);

        // Tooltip ao focar
        await chart.locator('.dash-hit[aria-label^="28 dez"]').focus();
        await expect(chart.locator('.dash-tooltip')).toContainText('28 dez');
        await expect(chart.locator('.dash-tooltip')).toContainText('criadas');

        // Tabela equivalente
        await chart.getByRole('button', { name: 'Ver tabela' }).click();
        await expect(chart.locator('.dash-table tbody tr')).toHaveCount(30);
        await expect(chart.locator('.dash-table tbody tr').last()).toContainText('29 dez');

        // Tempo médio: A fazer 1 dia (b), Em progresso 1 dia (b)
        const bars = page.locator('.dash-bar-row');
        await expect(bars.filter({ hasText: 'A fazer' })).toContainText('1 dia');
        await expect(bars.filter({ hasText: 'Em progresso' })).toContainText('1 dia');
        await expect(bars.filter({ hasText: 'Anotações' })).toContainText('sem dados');
        await expect(bars.filter({ hasText: 'Concluídas' })).toHaveCount(0);

        // Heatmap: 28/12 tem criação de C + 2 movimentações
        await expect(page.locator('.dash-heat[data-date="2026-12-28"]')).toHaveAttribute('data-count', '3');

        // Conclusão de A sem evento é aproximada
        await expect(page.locator('.dash-footnote')).toContainText('1 conclusão(ões) sem registro de movimentação');
    });

    test('trocar o período recalcula tudo', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('dashboardPeriod', '30d'));
        await openApp(page);
        await page.getByRole('button', { name: /Produtividade/ }).click();
        await expect(page.locator('.dash-kpi-value').first()).toHaveText('4');
        await page.locator('#dashboardPeriod').selectOption('7d');
        await expect(page.locator('.dash-kpi-value')).toHaveText(['3', '1', '33%', '3']);
        await expect(page.locator('.dash-card').first().locator('.dash-hit')).toHaveCount(7);
        await page.locator('#dashboardPeriod').selectOption('12m');
        await expect(page.locator('.dash-card').first().locator('.dash-hit')).toHaveCount(12);
        await expect(page.locator('.dash-kpi-value').first()).toHaveText('5');
    });

    test('modo escuro usa as cores escolhidas para o escuro', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('darkMode', 'true'));
        await openApp(page);
        await page.getByRole('button', { name: /Produtividade/ }).click();
        const fill = await page.locator('.dash-col').first().evaluate(el => getComputedStyle(el).fill);
        expect(fill).toBe('rgb(51, 140, 237)'); // #338ced
        const surface = await page.locator('.dash-card').first().evaluate(el => getComputedStyle(el).backgroundColor);
        expect(surface).toBe('rgb(25, 25, 25)');
    });
});

test.describe('Histórico de movimentações (note_events)', () => {
    test.use({ db: { columns: defaultColumns(), notes: [noteRow({ id: 'n1', title: 'Mover', status: 'to-do' })] } });

    test('registra criação, troca de coluna e exclusão', async ({ page }) => {
        await openApp(page);
        await dragAndDrop(page, '.note-card[data-id="n1"]', '#column-agenda');
        await expect.poll(async () => (await readDb(page)).note_events?.length).toBe(1);
        expect((await readDb(page)).note_events[0]).toMatchObject({ note_id: 'n1', from_status: 'to-do', to_status: 'agenda', user_id: 'user-1' });

        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalTitleInput').fill('Nova');
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect.poll(async () => (await readDb(page)).note_events.length).toBe(2);
        expect((await readDb(page)).note_events[1]).toMatchObject({ from_status: null, to_status: 'notes' });

        page.once('dialog', d => d.accept());
        await page.locator('.note-card[data-id="n1"]').getByTitle('Excluir nota').click();
        await expect.poll(async () => (await readDb(page)).note_events.length).toBe(3);
        expect((await readDb(page)).note_events[2]).toMatchObject({ note_id: 'n1', from_status: 'agenda', to_status: null });

        // Editar sem trocar de coluna não gera evento
        await page.locator('.note-card', { hasText: 'Nova' }).click();
        await page.locator('#viewModal').getByTitle('Editar').click();
        await page.locator('#modalTitleInput').fill('Nova editada');
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect(page.locator('.note-card', { hasText: 'Nova editada' })).toBeVisible();
        expect((await readDb(page)).note_events).toHaveLength(3);
    });
});

test.describe('Sem a tabela note_events', () => {
    test.use({
        db: { columns: defaultColumns(), notes: [noteRow({ id: 'n1', title: 'Mover', status: 'to-do' })] },
        flags: { missingTables: ['note_events'] }
    });

    test('guarda no navegador e o dashboard avisa', async ({ page }) => {
        await openApp(page);
        await dragAndDrop(page, '.note-card[data-id="n1"]', '#column-agenda');
        await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('noteEvents:user-1') || '[]').length)).toBe(1);
        await page.getByRole('button', { name: /Produtividade/ }).click();
        await expect(page.locator('.dash-footnote')).toContainText('só neste navegador');
        await expect(page.locator('.dash-kpi')).toHaveCount(4);
    });
});
