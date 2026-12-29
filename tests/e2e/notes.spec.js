import { test, expect, readDb, openApp, noteRow, defaultColumns, dragAndDrop } from './fixtures.js';

test.describe('Notas — CRUD', () => {
    test('sem sessão redireciona para o login', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('__mockflags', JSON.stringify({ noAuth: true })));
        await page.goto('/index.html');
        await expect(page).toHaveURL(/login\.html$/);
        await expect(page.locator('#googleLoginBtn')).toBeVisible();
    });

    test('primeiro acesso cria as colunas padrão', async ({ page }) => {
        await openApp(page);
        await expect(page.locator('#columnsContainer .column-title')).toHaveText([
            'Anotações', 'A fazer', 'Em progresso', 'Aguardando', 'Agendas', 'Concluídas'
        ]);
        const db = await readDb(page);
        expect(db.columns).toHaveLength(6);
    });

    test('cria, visualiza, edita e exclui uma nota', async ({ page }) => {
        await openApp(page);

        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalTitleInput').fill('Comprar café');
        await page.locator('#modalContentEditor').click();
        await page.keyboard.type('Grãos especiais');
        await page.locator('#modalGroupInput').fill('Casa');
        await page.locator('#modalStatusSelect').selectOption('in-progress');
        await page.locator('.color-option[data-color="green"]').click();
        await page.getByRole('button', { name: 'Salvar Nota' }).click();

        const card = page.locator('#column-in-progress .note-card', { hasText: 'Comprar café' });
        await expect(card).toBeVisible();
        await expect(card).toHaveAttribute('data-color', 'green');

        let db = await readDb(page);
        const saved = db.notes.find(n => n.title === 'Comprar café');
        expect(saved).toMatchObject({ group_name: 'Casa', status: 'in-progress', color: 'green', user_id: 'user-1' });
        expect(saved.content).toContain('Grãos especiais');

        // Visualizar
        await card.click();
        await expect(page.locator('#viewModal')).toHaveClass(/show/);
        await expect(page.locator('#viewModalTitle')).toHaveText('Comprar café');
        await expect(page.locator('#viewModalGroup')).toHaveText('Casa');

        // Editar
        await page.locator('#viewModal').getByTitle('Editar').click();
        await expect(page.locator('#noteModal')).toHaveClass(/show/);
        await page.locator('#modalTitleInput').fill('Comprar café e açúcar');
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect(page.locator('.note-card', { hasText: 'Comprar café e açúcar' })).toBeVisible();
        db = await readDb(page);
        expect(db.notes.find(n => n.id === saved.id).title).toBe('Comprar café e açúcar');

        // Excluir
        page.once('dialog', d => d.accept());
        await page.locator('.note-card', { hasText: 'Comprar café e açúcar' }).getByTitle('Excluir nota').click();
        await expect(page.locator('.note-card', { hasText: 'Comprar café' })).toHaveCount(0);
        db = await readDb(page);
        expect(db.notes.find(n => n.id === saved.id)).toBeUndefined();
    });

    test('título obrigatório', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect(page.locator('.toast-warning')).toContainText('título da nota é obrigatório');
        await expect(page.locator('#noteModal')).toHaveClass(/show/);
    });

    test.describe('com notas existentes', () => {
        test.use({
            db: {
                columns: defaultColumns(),
                notes: [
                    noteRow({ id: 'n1', title: 'Relatório mensal', status: 'to-do', group_name: 'Trabalho' }),
                    noteRow({ id: 'n2', title: 'Pagar contas', status: 'to-do', group_name: 'Casa' })
                ]
            }
        });

        test('marcar como concluída move para a coluna de conclusão e volta', async ({ page }) => {
            await openApp(page);
            const card = page.locator('.note-card[data-id="n1"]');
            await card.getByTitle('Marcar como concluída').click();
            await expect(page.locator('#column-completed .note-card[data-id="n1"]')).toBeVisible();
            expect((await readDb(page)).notes.find(n => n.id === 'n1').status).toBe('completed');

            await page.locator('.note-card[data-id="n1"]').getByTitle('Marcar como não concluída').click();
            await expect(page.locator('#column-notes .note-card[data-id="n1"]')).toBeVisible();
        });

        test('estatísticas refletem as notas', async ({ page }) => {
            await openApp(page);
            const stats = page.locator('.stats-container-desktop');
            await expect(stats.locator('[data-stat="total"]')).toHaveText('2');
            await expect(stats.locator('[data-stat="groups"]')).toHaveText('2');
            await expect(stats.locator('[data-stat="completed"]')).toHaveText('0');
        });

        test('filtro por palavra-chave e por grupo', async ({ page }) => {
            await openApp(page);
            await page.locator('#filtersGroup .keyword-filter').fill('relatório');
            await expect(page.locator('.note-card')).toHaveCount(1);
            await expect(page.locator('.note-card')).toHaveText(/Relatório mensal/);

            await page.locator('#filtersGroup .keyword-filter').fill('');
            await page.locator('#filtersGroup .group-filter').selectOption('Casa');
            await expect(page.locator('.note-card')).toHaveCount(1);
            await expect(page.locator('.note-card')).toHaveText(/Pagar contas/);
        });

        test('arrastar e soltar entre colunas muda o status', async ({ page }) => {
            await openApp(page);
            await dragAndDrop(page, '.note-card[data-id="n2"]', '#column-agenda');
            await expect(page.locator('#column-agenda .note-card[data-id="n2"]')).toBeVisible();
            await expect.poll(async () => (await readDb(page)).notes.find(n => n.id === 'n2').status).toBe('agenda');
        });
    });
});

test.describe('Colunas', () => {
    test.use({ db: { columns: defaultColumns() } });

    test('cria, renomeia e exclui coluna', async ({ page }) => {
        await openApp(page);
        await page.locator('.add-column-btn').click();
        await page.locator('#columnTitleInput').fill('Revisão');
        await page.locator('#columnModal').getByRole('button', { name: 'Salvar' }).click();
        await expect(page.locator('#column-revisao .column-title')).toHaveText('Revisão');

        await page.locator('#column-revisao').getByTitle('Editar coluna').click();
        await page.locator('#columnTitleInput').fill('Revisão final');
        await page.locator('#columnModal').getByRole('button', { name: 'Salvar' }).click();
        await expect(page.locator('#column-revisao .column-title')).toHaveText('Revisão final');

        await page.locator('#column-revisao').getByTitle('Editar coluna').click();
        await page.locator('#deleteColumnBtn').click();
        await expect(page.locator('#column-revisao')).toHaveCount(0);
        const db = await readDb(page);
        expect(db.columns.find(c => c.id === 'revisao')).toBeUndefined();
    });
});
