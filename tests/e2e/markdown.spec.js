import { test, expect, readDb, openApp, defaultColumns, noteRow, PIXEL_DATA_URL } from './fixtures.js';

/* #28 — toggle rich text ⇄ Markdown com preview, em notas e blocos de análise */

test.describe('htmlToMarkdown', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/tests/e2e/harness/markdown.html');
        await page.waitForFunction(() => window.harnessReady);
    });

    const cases = [
        ['<strong>a</strong> <em>b</em> <s>c</s> <code>d</code>', '**a** *b* ~~c~~ `d`'],
        ['linha 1<div>linha 2</div><div><br></div><div>novo parágrafo</div>', 'linha 1\nlinha 2\n\nnovo parágrafo'],
        ['<h2>Título</h2><p>texto</p>', '## Título\n\ntexto'],
        ['<ul><li>a<ul><li>a1</li></ul></li><li>b</li></ul>', '- a\n  - a1\n- b'],
        ['<ol start="3"><li>c</li><li>d</li></ol>', '3. c\n4. d'],
        ['<a href="https://x.dev/a b">link</a>', '[link](https://x.dev/a%20b)'],
        ['<pre><code>x = 1\ny = 2</code></pre>', '```\nx = 1\ny = 2\n```'],
        ['<blockquote>citado</blockquote><hr>', '> citado\n\n---'],
        ['2 * 3 = 6_ok [x]', '2 \\* 3 = 6\\_ok \\[x\\]'],
        ['<div># não é título</div>', '\\# não é título']
    ];

    for (const [html, expected] of cases) {
        test(`converte ${html.slice(0, 40)}`, async ({ page }) => {
            expect(await page.evaluate((h) => window.toMd(h), html)).toBe(expected);
        });
    }

    test('ida e volta mantém a formatação suportada', async ({ page }) => {
        const html = '<h1>Plano</h1><p><strong>Meta</strong>: <em>crescer</em></p><ul><li>um</li><li>dois</li></ul>';
        const back = await page.evaluate((h) => window.md.markdownToHtml(window.toMd(h)), html);
        expect(back).toBe(html);
    });

    test('imagem base64 vira referência curta', async ({ page }) => {
        const result = await page.evaluate((src) => {
            const images = new Map();
            const markdown = window.toMd(`<img src="${src}">`, images);
            return { markdown, stored: images.get('img:1') === src, html: window.md.markdownToHtml(markdown, { images }) };
        }, PIXEL_DATA_URL);
        expect(result.markdown).toBe('![](img:1)');
        expect(result.stored).toBe(true);
        expect(result.html).toBe(`<p><img src="${PIXEL_DATA_URL}" alt=""></p>`);
    });
});

test.describe('Modo Markdown no app', () => {
    test.use({
        db: {
            columns: defaultColumns(),
            notes: [
                noteRow({ id: 'cor', title: 'Colorida', content: '<span style="color: rgb(230, 0, 0);">vermelho</span> e <strong>forte</strong>' }),
                noteRow({ id: 'img', title: 'Com imagem', content: `<p>foto</p><img src="${PIXEL_DATA_URL}">` })
            ]
        }
    });

    test('nota: rich text → Markdown → rich text e salvar', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalTitleInput').fill('Em markdown');
        await page.locator('#modalContentEditor').click();
        await page.keyboard.type('texto');
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Control+b');

        const toggle = page.locator('#noteModal .md-toggle');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#modalContentEditor')).toBeHidden();
        const source = page.locator('#noteModal .md-source');
        await expect(source).toHaveValue('**texto**');

        await source.fill('# Lista\n\n**texto**\n\n- um\n- dois');
        await expect(page.locator('#noteModal .md-preview h1')).toHaveText('Lista');
        await expect(page.locator('#noteModal .md-preview li')).toHaveCount(2);

        await toggle.click();
        await expect(page.locator('#modalContentEditor')).toBeVisible();
        await expect(page.locator('#modalContentEditor ul li')).toHaveCount(2);

        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect.poll(async () => (await readDb(page)).notes.find(n => n.title === 'Em markdown')?.content)
            .toBe('<h1>Lista</h1><p><strong>texto</strong></p><ul><li>um</li><li>dois</li></ul>');
    });

    test('salvar com o Markdown aberto aplica o texto', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalTitleInput').fill('Direto');
        await page.locator('#noteModal .md-toggle').click();
        await page.locator('#noteModal .md-source').fill('~~feito~~');
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect.poll(async () => (await readDb(page)).notes.find(n => n.title === 'Direto')?.content).toBe('<p><s>feito</s></p>');
    });

    test('formatação sem Markdown: aviso e original preservado se não editar', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="cor"]').click();
        await page.locator('#viewModal').getByTitle('Editar').click();
        await page.locator('#noteModal .md-toggle').click();
        await expect(page.locator('#noteModal .md-notice')).toBeVisible();
        await expect(page.locator('#noteModal .md-source')).toHaveValue('vermelho e **forte**');
        await page.locator('#noteModal .md-toggle').click();
        await expect(page.locator('#modalContentEditor span')).toHaveAttribute('style', 'color: rgb(230, 0, 0);');
    });

    test('imagem base64 aparece como referência e volta intacta', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="img"]').click();
        await page.locator('#viewModal').getByTitle('Editar').click();
        await page.locator('#noteModal .md-toggle').click();
        await expect(page.locator('#noteModal .md-source')).toHaveValue('foto\n\n![](img:1)');
        await expect(page.locator('#noteModal .md-preview img')).toHaveAttribute('src', PIXEL_DATA_URL);
        await page.locator('#noteModal .md-source').fill('foto editada\n\n![](img:1)');
        await page.locator('#noteModal .md-toggle').click();
        await expect(page.locator('#modalContentEditor img')).toHaveAttribute('src', PIXEL_DATA_URL);
    });

    test('abrir outra nota descarta o modo Markdown anterior', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#noteModal .md-toggle').click();
        await page.locator('#noteModal .close-modal').click();
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await expect(page.locator('#noteModal .md-pane')).toHaveCount(0);
        await expect(page.locator('#modalContentEditor')).toBeVisible();
        await expect(page.locator('#noteModal .md-toggle')).toHaveAttribute('aria-pressed', 'false');
    });

    test('bloco de análise em Markdown', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Acessar Análises/ }).click();
        await page.getByRole('button', { name: /Adicionar Análise/ }).click();
        await page.locator('#analysisTitleInput').fill('Análise MD');
        await page.locator('.block-wrapper .md-toggle').first().click();
        await page.locator('.block-wrapper .md-source').fill('## Causa\n\n1. passo um\n2. passo dois');
        await expect(page.locator('.block-wrapper .md-preview ol li')).toHaveCount(2);
        await page.getByRole('button', { name: 'Salvar Análise' }).click();
        await expect.poll(async () => (await readDb(page)).analyses?.[0]?.blocks[0].content)
            .toBe('<h2>Causa</h2><ol><li>passo um</li><li>passo dois</li></ol>');
    });
});
