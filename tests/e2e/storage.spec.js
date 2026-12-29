import { test, expect, readDb, openApp, defaultColumns, noteRow, readUploads, PIXEL_PNG, PIXEL_DATA_URL } from './fixtures.js';

/* #27 — imagens no Supabase Storage com fallback para base64 */

const STORAGE_URL = /^https:\/\/mock-storage\.local\/note-images\/user-1\/\d{4}\/[0-9a-f-]{36}\.png$/;
const pngFile = { name: 'foto.png', mimeType: 'image/png', buffer: PIXEL_PNG };

test.describe('Storage disponível', () => {
    test.use({ db: { columns: defaultColumns() } });

    test('imagem inserida na nota vai para o bucket e a nota salva a URL', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalTitleInput').fill('Com imagem');
        await page.locator('#modalContentEditor').click();
        await page.locator('#imageUpload').setInputFiles(pngFile);
        const img = page.locator('#modalContentEditor img');
        await expect(img).toHaveAttribute('src', STORAGE_URL);
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect(page.locator('.note-card', { hasText: 'Com imagem' })).toBeVisible();

        const note = (await readDb(page)).notes.find(n => n.title === 'Com imagem');
        expect(note.content).toMatch(/src="https:\/\/mock-storage\.local\/note-images\/user-1\//);
        expect(note.content).not.toContain('data:image');
        const uploads = await readUploads(page);
        expect(uploads).toHaveLength(1);
        expect(uploads[0]).toMatchObject({ bucket: 'note-images', type: 'image/png' });
    });

    test('imagem na documentação também vai para o bucket', async ({ page }) => {
        await openApp(page, '/docs.html');
        await page.locator('.doc-sidebar-toggle').click();
        await page.getByRole('button', { name: '+ Novo' }).click();
        await page.locator('#docEditor').click();
        await page.locator('#docImageUpload').setInputFiles(pngFile);
        await expect(page.locator('#docEditor img')).toHaveAttribute('src', STORAGE_URL);
    });
});

test.describe('Imagem antiga em base64', () => {
    test.use({
        db: {
            columns: defaultColumns(),
            notes: [noteRow({ id: 'n1', title: 'Antiga', content: `<p>foto</p><img src="${PIXEL_DATA_URL}">` })]
        }
    });

    test('é migrada para o Storage quando a nota é salva de novo', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="n1"]').click();
        await page.locator('#viewModal').getByTitle('Editar').click();
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect.poll(async () => (await readDb(page)).notes[0].content).toMatch(/mock-storage\.local/);
        expect((await readDb(page)).notes[0].content).not.toContain('data:image');
        expect(await readUploads(page)).toHaveLength(1);
    });
});

test.describe('Storage indisponível (bucket não criado)', () => {
    test.use({ db: { columns: defaultColumns() }, flags: { storageFail: true } });

    test('a imagem fica em base64 e a nota salva normalmente', async ({ page }) => {
        const warnings = [];
        page.on('console', msg => { if (msg.type() === 'warning') warnings.push(msg.text()); });
        await openApp(page);
        await page.getByRole('button', { name: /Criar Nota/ }).click();
        await page.locator('#modalTitleInput').fill('Sem bucket');
        await page.locator('#modalContentEditor').click();
        await page.locator('#imageUpload').setInputFiles(pngFile);
        await expect(page.locator('#modalContentEditor img')).toHaveAttribute('src', /^data:image\/png;base64,/);
        await page.getByRole('button', { name: 'Salvar Nota' }).click();
        await expect(page.locator('.note-card', { hasText: 'Sem bucket' })).toBeVisible();
        expect((await readDb(page)).notes[0].content).toContain('data:image/png;base64,');
        expect(warnings.some(w => w.includes('STORAGE_MIGRATION.sql'))).toBe(true);
    });
});
