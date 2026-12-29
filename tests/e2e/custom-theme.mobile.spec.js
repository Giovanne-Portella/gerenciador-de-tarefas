import { test, expect, openApp, defaultColumns } from './fixtures.js';

test.use({ db: { columns: defaultColumns() } });

test('mobile: modal de aparência abre o editor e aplica o personalizado', async ({ page }) => {
    await openApp(page);
    await page.locator('#darkModeToggle').click();
    await page.locator('#themeMobileModal').getByRole('button', { name: /Criar ou editar/ }).click();
    await expect(page.locator('#themeMobileModal')).not.toHaveClass(/show/);
    await page.locator('#ctPrimaryHex').fill('#9333ea');
    await page.getByRole('button', { name: 'Salvar e aplicar' }).click();
    await expect(page.locator('body')).toHaveClass(/theme-custom/);

    await page.locator('#darkModeToggle').click();
    await expect(page.locator('#themeMobileModal .theme-option[data-theme="theme-custom"]')).toHaveClass(/active/);
});
