import { test, expect, openApp, defaultColumns } from './fixtures.js';

test.use({ db: { columns: defaultColumns() } });

test('mobile: ações rápidas com nome e colapsáveis com aria-expanded pelo teclado', async ({ page }) => {
    await openApp(page);
    for (const name of ['Amigos', 'Acessar Análises', 'Produtividade', 'Mapa Mental', 'Documentação', 'Exportar PDF']) {
        await expect(page.locator('.mobile-actions').getByRole('button', { name })).toBeVisible();
    }
    const header = page.getByRole('button', { name: /Estatísticas/ });
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await header.focus();
    await page.keyboard.press('Enter');
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#statsContent')).toBeVisible();
});
