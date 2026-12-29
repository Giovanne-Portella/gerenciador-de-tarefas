import { test, expect, readDb, openApp, noteRow, defaultColumns, profileRow } from './fixtures.js';

/* Destinatário edita nota compartilhada: o dono e a coluna da nota não podem mudar */

const FRIEND = { id: 'user-2', email: 'amiga@teste.dev', user_metadata: { full_name: 'Amiga Teste', avatar_url: '' } };

test.use({
    db: {
        columns: [...defaultColumns('user-1'), ...defaultColumns('user-2')],
        profiles: [profileRow('user-1', 'usuario@teste.dev', 'Usuário Teste'), profileRow('user-2', 'amiga@teste.dev', 'Amiga Teste')],
        notes: [noteRow({ id: 'n1', title: 'Plano', status: 'in-progress' })],
        note_shares: [{ note_id: 'n1', user_id: 'user-2', shared_by: 'user-1', created_at: '2026-12-02T10:00:00Z' }]
    },
    flags: { user: FRIEND }
});

test('editar nota compartilhada preserva dono e coluna original', async ({ page }) => {
    await openApp(page);
    await page.locator('.note-card[data-id="n1"]').click();
    await page.locator('#viewModal').getByTitle('Editar').click();
    await page.locator('#modalTitleInput').fill('Plano revisado pela amiga');
    await page.getByRole('button', { name: 'Salvar Nota' }).click();

    await expect(page.locator('#column-compartilhadas .note-card[data-id="n1"]')).toContainText('Plano revisado pela amiga');
    await expect.poll(async () => (await readDb(page)).notes[0].title).toBe('Plano revisado pela amiga');
    const note = (await readDb(page)).notes[0];
    expect(note.user_id).toBe('user-1');
    expect(note.status).toBe('in-progress');
});
