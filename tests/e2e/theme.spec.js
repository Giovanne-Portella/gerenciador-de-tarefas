import { test, expect, openApp, defaultColumns } from './fixtures.js';

test.describe('Dark mode e temas', () => {
    test.use({ db: { columns: defaultColumns() } });

    test('alterna dark mode e mantém após recarregar', async ({ page }) => {
        await openApp(page);
        await expect(page.locator('body')).not.toHaveClass(/dark-mode/);
        await page.locator('#darkModeToggle').click();
        await expect(page.locator('body')).toHaveClass(/dark-mode/);
        expect(await page.evaluate(() => localStorage.getItem('darkMode'))).toBe('true');

        await page.reload();
        await expect(page.locator('#appContent')).toBeVisible();
        await expect(page.locator('body')).toHaveClass(/dark-mode/);
    });

    for (const theme of ['theme-blue', 'theme-green', 'theme-red', 'theme-orange', 'theme-purple']) {
        test(`aplica ${theme} e mantém após recarregar`, async ({ page }) => {
            await openApp(page);
            await page.locator('#themeSelector').selectOption(theme);
            await expect(page.locator('body')).toHaveClass(new RegExp(theme));
            await page.reload();
            await expect(page.locator('#appContent')).toBeVisible();
            await expect(page.locator('body')).toHaveClass(new RegExp(theme));
            await expect(page.locator('#themeSelector')).toHaveValue(theme);
        });
    }

    test('trocar de tema remove o anterior', async ({ page }) => {
        await openApp(page);
        await page.locator('#themeSelector').selectOption('theme-blue');
        await page.locator('#themeSelector').selectOption('theme-red');
        await expect(page.locator('body')).toHaveClass(/theme-red/);
        await expect(page.locator('body')).not.toHaveClass(/theme-blue/);
    });

    test('tema vale também no mapa mental e na documentação', async ({ page }) => {
        await openApp(page);
        await page.locator('#themeSelector').selectOption('theme-green');
        await page.locator('#darkModeToggle').click();
        for (const url of ['/mindmap.html', '/docs.html']) {
            await page.goto(url);
            await expect(page.locator('body')).toHaveClass(/theme-green/);
            await expect(page.locator('body')).toHaveClass(/dark-mode/);
        }
    });
});
