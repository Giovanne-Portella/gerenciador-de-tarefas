import { test, expect, readDb, openApp, noteRow, defaultColumns } from './fixtures.js';
import AxeBuilder from '@axe-core/playwright';

/* #26 — acessibilidade: nomes, modais, teclado, leitores de tela e axe-core */

const db = {
    columns: defaultColumns(),
    notes: [
        noteRow({ id: 'a1', title: 'Primeira', status: 'to-do', tags: ['x'] }),
        noteRow({ id: 'a2', title: 'Segunda', status: 'to-do' }),
        noteRow({ id: 'b1', title: 'Em andamento', status: 'in-progress' })
    ]
};

// Contraste do design atual e zoom bloqueado no mapa mental ficam para decisão
// visual (ver PR); o resto das regras WCAG 2.1 A/AA precisa passar
const AXE_DISABLED = ['color-contrast', 'meta-viewport'];

function axe(page) {
    return new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).disableRules(AXE_DISABLED).analyze();
}

const summarize = (result) => result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`);

test.describe('axe-core (WCAG 2.1 A/AA)', () => {
    test.use({ db });

    test('quadro principal', async ({ page }) => {
        await openApp(page);
        expect(summarize(await axe(page))).toEqual([]);
    });

    test('modais abertos: nota, análises e produtividade', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        expect(summarize(await axe(page))).toEqual([]);
        await page.locator('#noteModal .close-modal').click();

        await page.getByRole('button', { name: /Acessar Análises/ }).click();
        await page.getByRole('button', { name: /Adicionar Análise/ }).click();
        expect(summarize(await axe(page))).toEqual([]);
        await page.locator('#analysisEditModal .close-modal').click();
        await page.locator('#analysisModal .close-modal').click();

        await page.getByRole('button', { name: /Produtividade/ }).click();
        await expect(page.locator('.dash-kpi')).toHaveCount(4);
        expect(summarize(await axe(page))).toEqual([]);
    });

    for (const url of ['/mindmap.html', '/docs.html']) {
        test(`página ${url}`, async ({ page }) => {
            await openApp(page, url);
            expect(summarize(await axe(page))).toEqual([]);
        });
    }

    test('login', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('__mockflags', JSON.stringify({ noAuth: true })));
        await page.goto('/login.html');
        await expect(page.locator('#googleLoginBtn')).toBeVisible();
        expect(summarize(await axe(page))).toEqual([]);
    });
});

test.describe('Nomes acessíveis', () => {
    test.use({ db });

    test('todo botão visível tem nome com palavras (não só emoji ou símbolo)', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="a1"]').hover();
        const bad = await page.evaluate(() => [...document.querySelectorAll('button, [role="button"]')]
            .filter(el => el.getClientRects().length)
            .map(el => ({ html: el.outerHTML.slice(0, 80), name: (el.getAttribute('aria-label') || el.textContent || '').trim() }))
            .filter(({ name }) => !/\p{L}{3,}/u.test(name)));
        expect(bad).toEqual([]);
    });

    test('botões de emoji usam o title como nome', async ({ page }) => {
        await openApp(page);
        await expect(page.getByRole('button', { name: 'Alternar modo escuro' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await expect(page.getByRole('button', { name: 'Negrito' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Lista numerada, 1. 2.' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Cor do texto: Vermelho' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Verde Lima' })).toHaveAttribute('aria-pressed', 'false');
        await page.getByRole('button', { name: 'Verde Lima' }).click();
        await expect(page.getByRole('button', { name: 'Verde Lima' })).toHaveAttribute('aria-pressed', 'true');
    });
});

test.describe('Modais', () => {
    test.use({ db });

    test('role dialog, foco inicial, foco preso, Esc fecha e devolve o foco', async ({ page }) => {
        await openApp(page);
        const trigger = page.getByRole('button', { name: /Acessar Análises/ });
        await trigger.focus();
        await page.keyboard.press('Enter');
        const modal = page.locator('#analysisModal');
        await expect(modal).toHaveAttribute('role', 'dialog');
        await expect(modal).toHaveAttribute('aria-modal', 'true');
        await expect(page.getByRole('dialog', { name: 'Painel de Análises' })).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.getElementById('analysisModal').contains(document.activeElement))).toBe(true);

        for (let i = 0; i < 8; i++) {
            await page.keyboard.press('Tab');
            expect(await page.evaluate(() => document.getElementById('analysisModal').contains(document.activeElement))).toBe(true);
        }
        await page.keyboard.press('Shift+Tab');
        expect(await page.evaluate(() => document.getElementById('analysisModal').contains(document.activeElement))).toBe(true);

        await page.keyboard.press('Escape');
        await expect(modal).not.toHaveClass(/show/);
        await expect(trigger).toBeFocused();
    });

    test('Esc dentro do campo de texto da nota não descarta a edição', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await expect(page.locator('#modalTitleInput')).toBeFocused();
        await page.keyboard.type('Rascunho');
        await page.keyboard.press('Escape');
        await expect(page.locator('#noteModal')).toHaveClass(/show/);
        await expect(page.locator('#modalTitleInput')).toHaveValue('Rascunho');
    });
});

test.describe('Teclado nos cards', () => {
    test.use({ db });

    test('setas navegam, Enter abre e Alt+seta move de coluna', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="a1"]').focus();
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('.note-card[data-id="a2"]')).toBeFocused();
        await page.keyboard.press('ArrowRight');
        await expect(page.locator('.note-card[data-id="b1"]')).toBeFocused();
        await page.keyboard.press('ArrowLeft');
        await expect(page.locator('.note-card[data-id="a1"]')).toBeFocused();

        await page.keyboard.press('Alt+ArrowRight');
        await expect(page.locator('#column-in-progress .note-card[data-id="a1"]')).toBeFocused();
        await expect(page.locator('#a11yLive')).toHaveText('Nota "Primeira" movida para Em progresso.');
        await expect.poll(async () => (await readDb(page)).notes.find(n => n.id === 'a1').status).toBe('in-progress');

        // A movimentação pelo teclado entra no desfazer
        await page.locator('body').press('Control+z');
        await expect(page.locator('#column-to-do .note-card[data-id="a1"]')).toBeVisible();

        await page.locator('.note-card[data-id="a2"]').focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#viewModal')).toHaveClass(/show/);
        await expect(page.locator('#viewModalTitle')).toHaveText('Segunda');
    });

    test('ações do card aparecem com o foco e colunas são regiões nomeadas', async ({ page }) => {
        await openApp(page);
        await expect(page.getByRole('region', { name: 'A fazer' })).toBeVisible();
        await page.locator('.note-card[data-id="a1"]').focus();
        await expect(page.locator('.note-card[data-id="a1"] .note-actions')).toHaveCSS('opacity', '1');
        await expect(page.locator('.note-card[data-id="a1"]')).toHaveAttribute('aria-describedby', 'cardKeyboardHelp');
    });

    test('botão de toolbar funciona pelo teclado (Enter)', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalContentEditor').click();
        await page.keyboard.type('negrito');
        await page.keyboard.press('Control+a');
        await page.getByRole('button', { name: 'Negrito' }).focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#modalContentEditor strong')).toHaveText('negrito');
    });

    test('link de pular e avisos em região viva', async ({ page }) => {
        await openApp(page);
        await page.keyboard.press('Tab');
        await expect(page.locator('.skip-link')).toBeFocused();
        await expect(page.locator('#toastContainer')).toHaveAttribute('aria-live', 'polite');
    });
});
