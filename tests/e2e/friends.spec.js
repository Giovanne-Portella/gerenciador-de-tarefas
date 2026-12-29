import { test, expect, readDb, openApp, noteRow, defaultColumns, profileRow } from './fixtures.js';

const FRIEND = { id: 'user-2', email: 'amiga@teste.dev', user_metadata: { full_name: 'Amiga Teste', avatar_url: '' } };

const baseDb = () => ({
    columns: [...defaultColumns('user-1'), ...defaultColumns('user-2')],
    profiles: [
        profileRow('user-1', 'usuario@teste.dev', 'Usuário Teste'),
        profileRow('user-2', 'amiga@teste.dev', 'Amiga Teste'),
        profileRow('user-3', 'outro@teste.dev', 'Outro')
    ]
});

test.describe('Amigos', () => {
    test.use({ db: baseDb() });

    test('busca por email e envia solicitação', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Amigos/ }).click();
        await page.locator('#friendSearchInput').fill('outro@teste.dev');
        await page.locator('#friendsModal').getByRole('button', { name: 'Buscar' }).click();
        await expect(page.locator('#friendSearchResults .friend-item')).toHaveCount(1);
        await page.locator('#friendSearchResults').getByRole('button', { name: 'Enviar' }).click();
        await expect(page.locator('.toast-success')).toContainText('Solicitação enviada');
        const db = await readDb(page);
        expect(db.friendships).toEqual([expect.objectContaining({ requester_id: 'user-1', addressee_id: 'user-3', status: 'pending' })]);
    });
});

test.describe('Solicitação recebida', () => {
    test.use({
        db: { ...baseDb(), friendships: [{ id: 'f1', requester_id: 'user-2', addressee_id: 'user-1', status: 'pending', created_at: '2026-12-01T10:00:00Z' }] }
    });

    test('aceita a solicitação pendente', async ({ page }) => {
        await openApp(page);
        await page.getByRole('button', { name: /Amigos/ }).click();
        await expect(page.locator('#pendingRequestsList .friend-item')).toContainText('Amiga Teste');
        await page.locator('#pendingRequestsList').getByRole('button', { name: 'Aceitar' }).click();
        await expect(page.locator('#friendsList .friend-item')).toContainText('Amiga Teste');
        expect((await readDb(page)).friendships[0].status).toBe('accepted');
    });
});

test.describe('Compartilhamento de notas', () => {
    test.use({
        db: {
            ...baseDb(),
            friendships: [{ id: 'f1', requester_id: 'user-2', addressee_id: 'user-1', status: 'accepted', created_at: '2026-12-01T10:00:00Z' }],
            notes: [noteRow({ id: 'n1', title: 'Plano da viagem', status: 'to-do' })]
        }
    });

    test('compartilha nota com amigo', async ({ page }) => {
        await openApp(page);
        await page.locator('.note-card[data-id="n1"]').click();
        await page.locator('#viewModal').getByTitle('Compartilhar com amigo').click();
        await page.locator('#shareFriendsList').getByRole('button', { name: 'Compartilhar' }).click();
        await expect(page.locator('.toast-success')).toContainText('Nota compartilhada');
        expect((await readDb(page)).note_shares).toEqual([
            expect.objectContaining({ note_id: 'n1', user_id: 'user-2', shared_by: 'user-1' })
        ]);
    });

    test('destinatário vê a nota na coluna Compartilhadas e não consegue movê-la', async ({ page }) => {
        await page.addInitScript((friend) => {
            const db = JSON.parse(localStorage.getItem('__mockdb') || '{}');
            if (!db.note_shares) {
                db.note_shares = [{ note_id: 'n1', user_id: 'user-2', shared_by: 'user-1', created_at: '2026-12-02T10:00:00Z' }];
                localStorage.setItem('__mockdb', JSON.stringify(db));
                localStorage.setItem('__mockflags', JSON.stringify({ user: friend }));
            }
        }, FRIEND);
        await openApp(page);
        const card = page.locator('#column-compartilhadas .note-card[data-id="n1"]');
        await expect(card).toBeVisible();
        await expect(card.locator('.shared-indicator')).toBeVisible();
        await expect(card).toHaveAttribute('draggable', 'false');
        await expect(card.getByTitle('Marcar como concluída')).toHaveCount(0);
    });
});
