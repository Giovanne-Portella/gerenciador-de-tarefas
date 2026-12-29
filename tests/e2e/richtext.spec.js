import { test, expect, readDb, openApp, defaultColumns } from './fixtures.js';

/* Casos de borda do js/richtext.js numa página isolada (#22) */

async function setup(page, html, start, end) {
    await page.goto('/tests/e2e/harness/richtext.html');
    await page.waitForFunction(() => window.harnessReady);
    await page.evaluate(([html, start, end]) => {
        const ed = document.getElementById('ed');
        ed.innerHTML = html;
        ed.focus();
        if (start != null) window.rt.setSelectionOffsets(ed, start, end ?? start);
    }, [html, start, end]);
}

const run = (page, command, value) => page.evaluate(([c, v]) => window.rt.exec(document.getElementById('ed'), c, v), [command, value]);
const html = (page) => page.evaluate(() => window.rt.getEditorHTML(document.getElementById('ed')));

test.describe('richtext — inline', () => {
    test('negrito em parte do texto', async ({ page }) => {
        await setup(page, 'abcdef', 2, 4);
        await run(page, 'bold');
        expect(await html(page)).toBe('ab<strong>cd</strong>ef');
    });

    test('tirar negrito do meio de um trecho em negrito', async ({ page }) => {
        await setup(page, '<strong>abcdef</strong>', 2, 4);
        await run(page, 'bold');
        expect(await html(page)).toBe('<strong>ab</strong>cd<strong>ef</strong>');
    });

    test('tirar negrito preserva o itálico de dentro', async ({ page }) => {
        await setup(page, '<strong><em>abcdef</em></strong>', 2, 4);
        await run(page, 'bold');
        expect(await html(page)).toBe('<strong><em>ab</em></strong><em>cd</em><strong><em>ef</em></strong>');
    });

    test('reconhece <b> e font-weight como negrito', async ({ page }) => {
        await setup(page, '<b>ab</b><span style="font-weight: bold;">cd</span>', 0, 4);
        await run(page, 'bold');
        expect(await html(page)).toBe('abcd');
    });

    test('negrito atravessando dois blocos', async ({ page }) => {
        await setup(page, '<div>abc</div><div>def</div>', 1, 5);
        await run(page, 'bold');
        expect(await html(page)).toBe('<div>a<strong>bc</strong></div><div><strong>de</strong>f</div>');
    });

    test('aplicar duas vezes volta ao original', async ({ page }) => {
        for (const cmd of ['italic', 'underline', 'strikeThrough']) {
            await setup(page, 'abcdef', 1, 5);
            await run(page, cmd);
            expect(await html(page)).not.toBe('abcdef');
            await run(page, cmd);
            expect(await html(page)).toBe('abcdef');
        }
    });

    test('cor e "cor padrão" (remove só a cor)', async ({ page }) => {
        await setup(page, '<strong>abcdef</strong>', 2, 4);
        await run(page, 'foreColor', '#e60000');
        expect(await html(page)).toBe('<strong>ab<span style="color: rgb(230, 0, 0);">cd</span>ef</strong>');
        await page.evaluate(() => window.rt.setSelectionOffsets(document.getElementById('ed'), 0, 6));
        await run(page, 'foreColor', 'initial');
        expect(await html(page)).toBe('<strong>abcdef</strong>');
    });

    test('tamanho e fonte viram span com style', async ({ page }) => {
        await setup(page, 'abcdef', 0, 3);
        await run(page, 'fontSize', '20px');
        await run(page, 'fontName', 'Georgia');
        expect(await html(page)).toBe('<span style="font-size: 20px; font-family: Georgia;">abc</span>def');
    });

    test('remover formatação tira tags inline e mantém link', async ({ page }) => {
        await setup(page, '<strong><em>ab</em></strong><a href="https://x.dev"><u>cd</u></a>', 0, 4);
        await run(page, 'removeFormat');
        expect(await html(page)).toBe('ab<a href="https://x.dev">cd</a>');
    });

    test('negrito com cursor (sem seleção) vale para o que for digitado', async ({ page }) => {
        await setup(page, 'abc', 3);
        await run(page, 'bold');
        await page.keyboard.type('XY');
        expect(await html(page)).toBe('abc<strong>XY</strong>');
    });
});

test.describe('richtext — links', () => {
    test('cria link na seleção', async ({ page }) => {
        await setup(page, 'veja aqui', 5, 9);
        await run(page, 'createLink', 'exemplo.dev/doc');
        expect(await html(page)).toBe('veja <a href="https://exemplo.dev/doc">aqui</a>');
    });

    test('bloqueia javascript:', async ({ page }) => {
        await setup(page, 'perigo', 0, 6);
        expect(await run(page, 'createLink', 'javascript:alert(1)')).toBe(false);
        expect(await html(page)).toBe('perigo');
    });
});

test.describe('richtext — blocos', () => {
    test('título em linha solta', async ({ page }) => {
        await setup(page, 'Título', 2);
        await run(page, 'formatBlock', 'h2');
        expect(await html(page)).toBe('<h2>Título</h2>');
        await run(page, 'formatBlock', '<p>');
        expect(await html(page)).toBe('<p>Título</p>');
    });

    test('alinhamento no bloco', async ({ page }) => {
        await setup(page, '<div>a</div><div>b</div>', 0, 2);
        await run(page, 'justifyCenter');
        expect(await html(page)).toBe('<div style="text-align: center;">a</div><div style="text-align: center;">b</div>');
        await run(page, 'justifyLeft');
        expect(await html(page)).toBe('<div>a</div><div>b</div>');
    });

    test('lista com marcadores liga e desliga', async ({ page }) => {
        await setup(page, '<div>um</div><div>dois</div>', 0, 6);
        await run(page, 'insertUnorderedList');
        expect(await html(page)).toBe('<ul><li>um</li><li>dois</li></ul>');
        await run(page, 'insertOrderedList');
        expect(await html(page)).toBe('<ol><li>um</li><li>dois</li></ol>');
        await run(page, 'insertOrderedList');
        expect(await html(page)).toBe('<div>um</div><div>dois</div>');
    });

    test('recuo e recuo inverso', async ({ page }) => {
        await setup(page, '<div>a</div>', 0);
        await run(page, 'indent');
        await run(page, 'indent');
        expect(await html(page)).toBe('<div style="margin-left: 80px;">a</div>');
        await run(page, 'outdent');
        await run(page, 'outdent');
        expect(await html(page)).toBe('<div>a</div>');
    });

    test('insertHTML remove script e handlers', async ({ page }) => {
        await setup(page, 'x', 1);
        await run(page, 'insertHTML', '<img src="a.png" onerror="alert(1)"><script>alert(2)</script>');
        expect(await html(page)).toBe('x<img src="a.png">');
    });
});

test.describe('richtext — histórico e eventos', () => {
    test('desfazer e refazer comando', async ({ page }) => {
        await setup(page, 'abcdef', 0, 3);
        await run(page, 'bold');
        await page.keyboard.press('Control+z');
        expect(await html(page)).toBe('abcdef');
        await page.keyboard.press('Control+y');
        expect(await html(page)).toBe('<strong>abc</strong>def');
    });

    test('desfazer digitação agrupada', async ({ page }) => {
        await setup(page, 'base', 4);
        await page.keyboard.type(' um');
        await page.waitForTimeout(500);
        await page.keyboard.type(' dois');
        await page.keyboard.press('Control+z');
        expect(await html(page)).toBe('base um');
        await page.keyboard.press('Control+z');
        expect(await html(page)).toBe('base');
    });

    test('Ctrl+B pelo teclado', async ({ page }) => {
        await setup(page, 'abcdef', 3, 6);
        await page.keyboard.press('Control+b');
        expect(await html(page)).toBe('abc<strong>def</strong>');
    });

    test('comando dispara input no editor', async ({ page }) => {
        await setup(page, 'abc', 0, 3);
        const fired = await page.evaluate(() => new Promise(resolve => {
            const ed = document.getElementById('ed');
            ed.addEventListener('input', () => resolve(true), { once: true });
            window.rt.exec(ed, 'italic');
            setTimeout(() => resolve(false), 200);
        }));
        expect(fired).toBe(true);
    });

    test('editor somente leitura não muda', async ({ page }) => {
        await setup(page, '');
        const applied = await page.evaluate(() => window.rt.exec(document.getElementById('ro'), 'bold'));
        expect(applied).toBe(false);
        await expect(page.locator('#ro')).toHaveText('somente leitura');
    });
});

test.describe('Editores do app sem execCommand', () => {
    test.use({ db: { columns: defaultColumns() } });

    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => {
            window.__execCommandCalls = [];
            document.execCommand = (...args) => { window.__execCommandCalls.push(args); return false; };
        });
    });

    test('nota: toolbar aplica negrito, lista e cor e salva o HTML', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalTitleInput').fill('Formatada');
        await page.locator('#modalContentEditor').click();
        await page.keyboard.type('texto importante');
        await page.keyboard.press('Control+a');
        await page.locator('#noteModal').getByTitle('Negrito').click();
        await page.locator('#noteModal').getByTitle('Lista', { exact: true }).click();
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect(page.locator('.note-card', { hasText: 'Formatada' })).toBeVisible();

        const note = (await readDb(page)).notes.find(n => n.title === 'Formatada');
        expect(note.content).toBe('<ul><li><strong>texto importante</strong></li></ul>');
        expect(await page.evaluate(() => window.__execCommandCalls)).toEqual([]);
    });

    test('nota: seletor de tamanho usa a seleção salva', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalContentEditor').click();
        await page.keyboard.type('grande');
        await page.keyboard.press('Control+a');
        await page.locator('#noteModal .toolbar-select').first().selectOption('24px');
        await expect(page.locator('#modalContentEditor span')).toHaveAttribute('style', 'font-size: 24px;');
    });

    test('documentação: código, linha e link', async ({ page }) => {
        await openApp(page, '/docs.html');
        await page.locator('.doc-sidebar-toggle').click();
        await page.getByRole('button', { name: '+ Novo' }).click();
        await page.locator('#docEditor').click();
        await page.keyboard.type('link');
        await page.keyboard.press('Control+a');
        page.once('dialog', d => d.accept('https://exemplo.dev'));
        await page.getByTitle('Inserir link').click();
        await expect(page.locator('#docEditor a')).toHaveAttribute('href', 'https://exemplo.dev');
        await page.keyboard.press('End');
        await page.getByTitle('Linha horizontal').click();
        await page.getByTitle('Bloco de código').click();
        await expect(page.locator('#docEditor hr')).toHaveCount(1);
        await expect(page.locator('#docEditor pre code')).toHaveCount(1);
        await expect(page.locator('#saveStatus')).toHaveText('Não salvo');
        expect(await page.evaluate(() => window.__execCommandCalls)).toEqual([]);
    });
});
