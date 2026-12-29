import { test, expect, readDb, openApp, noteRow, defaultColumns } from './fixtures.js';

test.describe('Responsividade mobile', () => {
    test.use({ db: { columns: defaultColumns(), notes: [noteRow({ id: 'n1', title: 'Nota mobile', status: 'to-do' })] } });

    test('mostra a UI mobile e esconde a desktop', async ({ page }) => {
        await openApp(page);
        await expect(page.locator('.mobile-actions')).toBeVisible();
        await expect(page.locator('.mobile-fab')).toBeVisible();
        await expect(page.locator('.controls-section')).toBeHidden();
        await expect(page.locator('.stats-container-desktop')).toBeHidden();
    });

    test('FAB abre o modal de criação e salva nota', async ({ page }) => {
        await openApp(page);
        await page.locator('.mobile-fab').click();
        await expect(page.locator('#noteModal')).toHaveClass(/show/);
        await page.locator('#modalTitleInput').fill('Criada no celular');
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect(page.locator('.note-card', { hasText: 'Criada no celular' })).toBeAttached();
        expect((await readDb(page)).notes.some(n => n.title === 'Criada no celular')).toBe(true);
    });

    test('seções colapsáveis de estatísticas e filtros', async ({ page }) => {
        await openApp(page);
        const stats = page.locator('#statsContent');
        await expect(stats).toBeHidden();
        await page.locator('.collapsible-header', { hasText: 'Estatísticas' }).click();
        await expect(stats).toBeVisible();
        await expect(stats.locator('[data-stat="total"]')).toHaveText('1');

        await page.locator('.collapsible-header', { hasText: 'Filtros' }).click();
        await page.locator('#filtersGroupMobile .keyword-filter').fill('inexistente');
        await expect(page.locator('.note-card')).toHaveCount(0);
    });

    test('botão de tema abre o modal de aparência', async ({ page }) => {
        await openApp(page);
        await page.locator('#darkModeToggle').click();
        await expect(page.locator('#themeMobileModal')).toHaveClass(/show/);
        await page.locator('#darkModeBtn').click();
        await expect(page.locator('body')).toHaveClass(/dark-mode/);
        await page.locator('#themeMobileModal .theme-option[data-theme="theme-purple"]').click();
        await expect(page.locator('body')).toHaveClass(/theme-purple/);
    });
});
