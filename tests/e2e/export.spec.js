import { test, expect, openApp, noteRow, defaultColumns } from './fixtures.js';

// Import/export JSON não existe mais no app (removido nos commits 269568e e f355bd1);
// a cobertura de exportação fica no PDF de notas, de análises e do mapa mental.

const db = {
    columns: defaultColumns(),
    notes: [
        noteRow({ id: 'n1', title: 'Nota A', status: 'to-do', group_name: 'Trabalho' }),
        noteRow({ id: 'n2', title: 'Nota B', status: 'completed', group_name: 'Casa' })
    ],
    analyses: [
        { id: 'a1', user_id: 'user-1', title: 'Análise X', blocks: [{ id: 1, content: '<p>Bloco</p>', sideNote: '' }], created_at: '2026-12-01T10:00:00Z' }
    ]
};

test.describe('Exportação PDF', () => {
    test.use({ db });

    test('exporta todas as notas em PDF', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Exportar Notas \(PDF\)/ }).click();
        await expect(page.locator('#pdfExportModal')).toHaveClass(/show/);
        const downloadPromise = page.waitForEvent('download');
        await page.locator('#pdfExportModal').getByRole('button', { name: 'Exportar PDF' }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('notas.pdf');
        await expect(page.locator('.toast-success')).toContainText('PDF exportado');
    });

    test('exportação por grupo sem notas avisa', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Exportar Notas \(PDF\)/ }).click();
        await page.locator('#pdfExportModal input[value="column"]').check();
        await page.locator('#pdfColumnSelect').selectOption('agenda');
        await page.locator('#pdfExportModal').getByRole('button', { name: 'Exportar PDF' }).click();
        await expect(page.locator('.toast-warning')).toContainText('Nenhuma nota para exportar');
    });

    test('exporta análises selecionadas em PDF', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Acessar Análises/ }).click();
        await page.locator('#analysisModal').getByRole('button', { name: /Exportar PDF/ }).click();
        await page.locator('.analysis-export-item[value="a1"]').check();
        const downloadPromise = page.waitForEvent('download');
        await page.locator('#confirmAnalysisExportBtn').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('analises.pdf');
    });
});
