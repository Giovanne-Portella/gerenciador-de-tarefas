import { test, expect, openApp, defaultColumns } from './fixtures.js';

/* #31 — temas personalizados com color picker */

test.use({ db: { columns: defaultColumns() } });

const primaryVar = (page) => page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--primary').trim());

async function openEditor(page) {
    await page.locator('#themeSelector').selectOption('__custom__');
    await expect(page.locator('.ct-dialog')).toBeVisible();
}

test('preview em tempo real e cancelar volta ao tema anterior', async ({ page }) => {
    await openApp(page);
    await page.locator('#themeSelector').selectOption('theme-red');
    expect(await primaryVar(page)).toBe('#dc3545');

    await openEditor(page);
    await expect(page.locator('#themeSelector')).toHaveValue('theme-red');
    await page.locator('#ctPrimaryHex').fill('#7c3aed');
    expect(await primaryVar(page)).toBe('#7c3aed');

    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('.ct-dialog')).toHaveCount(0);
    expect(await primaryVar(page)).toBe('#dc3545');
    await expect(page.locator('body')).toHaveClass(/theme-red/);
});

test('salva, aplica e mantém após recarregar e em outras páginas', async ({ page }) => {
    await openApp(page);
    await openEditor(page);
    await page.locator('#ctName').fill('Oceano');
    await page.locator('#ctPrimaryHex').fill('#0e7490');
    await page.locator('#ctSecondary').fill('#22c55e');
    await page.getByRole('button', { name: 'Salvar e aplicar' }).click();

    await expect(page.locator('body')).toHaveClass(/theme-custom/);
    expect(await primaryVar(page)).toBe('#0e7490');
    await expect(page.locator('#themeSelector')).toHaveValue('theme-custom');
    await expect(page.locator('#themeSelector option[value="theme-custom"]')).toHaveText('🎨 Oceano');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('customThemes')));
    expect(stored).toEqual([expect.objectContaining({ name: 'Oceano', primary: '#0e7490', secondary: '#22c55e' })]);

    await page.reload();
    await expect(page.locator('#appContent')).toBeVisible();
    await expect(page.locator('head #customThemeStyle')).toHaveCount(1);
    expect(await primaryVar(page)).toBe('#0e7490');

    for (const url of ['/mindmap.html', '/docs.html']) {
        await page.goto(url);
        await expect(page.locator('#appContent')).toBeVisible();
        expect(await primaryVar(page)).toBe('#0e7490');
        await expect(page.locator('#themeSelector')).toHaveValue('theme-custom');
    }
    // Fundo sólido do mapa mental segue o tema
    await page.goto('/mindmap.html');
    const bg = await page.locator('.mm-canvas-wrapper').evaluate(el => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe('rgb(245, 247, 250)');
});

test('aviso de contraste com primária muito clara', async ({ page }) => {
    await openApp(page);
    await openEditor(page);
    await expect(page.locator('.ct-warning')).toHaveCount(0);
    await page.locator('#ctPrimaryHex').fill('#fde047');
    await expect(page.locator('.ct-warning')).toContainText('pouco contraste');
});

test('vários temas salvos: aplicar, salvar como novo e excluir', async ({ page }) => {
    await page.addInitScript(() => {
        if (!localStorage.getItem('customThemes')) {
            localStorage.setItem('customThemes', JSON.stringify([
                { id: 't1', name: 'Floresta', primary: '#166534', secondary: '#a3e635' },
                { id: 't2', name: 'Vinho', primary: '#7f1d1d', secondary: '#fda4af' }
            ]));
        }
    });
    await openApp(page);
    await openEditor(page);
    const items = page.locator('.ct-saved-item');
    await expect(items).toHaveCount(2);
    await items.filter({ hasText: 'Vinho' }).getByRole('button', { name: 'Aplicar' }).click();
    expect(await primaryVar(page)).toBe('#7f1d1d');
    await expect(items.filter({ hasText: 'Vinho' }).getByRole('button', { name: 'Em uso' })).toBeDisabled();

    await items.filter({ hasText: 'Floresta' }).getByRole('button', { name: 'Editar' }).click();
    await expect(page.locator('#ctName')).toHaveValue('Floresta');
    await page.locator('#ctName').fill('Floresta clara');
    await page.getByRole('button', { name: 'Salvar como novo' }).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('customThemes')).map(t => t.name))).toEqual(['Floresta', 'Vinho', 'Floresta clara']);

    await openEditor(page);
    await page.getByRole('button', { name: 'Excluir tema Vinho' }).click();
    await expect(page.locator('.ct-saved-item')).toHaveCount(2);
});
