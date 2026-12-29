import { test, expect, openApp, noteRow, defaultColumns, routeExternal } from './fixtures.js';

/* #21 — PWA: manifest, ícones, service worker com cache offline e instalação */

const db = { columns: defaultColumns(), notes: [noteRow({ id: 'n1', title: 'Disponível offline', status: 'to-do' })] };

function pngSize(buffer) {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test.describe('Manifest e ícones', () => {
    test.use({ db });

    test('manifest válido, com ícones que existem no tamanho declarado', async ({ page, request }) => {
        await openApp(page);
        await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#3b82f6');

        const res = await request.get('/manifest.webmanifest');
        expect(res.ok()).toBe(true);
        const manifest = await res.json();
        expect(manifest).toMatchObject({ short_name: 'Tarefas', start_url: '/index.html', display: 'standalone', lang: 'pt-BR' });
        expect(manifest.icons.some(i => i.purpose === 'maskable')).toBe(true);

        for (const icon of manifest.icons) {
            const img = await request.get(icon.src);
            expect(img.ok(), icon.src).toBe(true);
            const { width, height } = pngSize(await img.body());
            expect(`${width}x${height}`).toBe(icon.sizes);
        }
        const touch = await request.get('/icons/apple-touch-icon.png');
        expect(pngSize(await touch.body())).toEqual({ width: 180, height: 180 });
        for (const href of await page.locator('link[rel="apple-touch-startup-image"]').evaluateAll(ls => ls.map(l => l.getAttribute('href')))) {
            expect((await request.get(href)).ok(), href).toBe(true);
        }
    });

    test('botão Instalar aparece com o beforeinstallprompt e chama o prompt', async ({ page }) => {
        await openApp(page);
        await expect(page.locator('#installAppBtn')).toBeHidden();
        await page.evaluate(() => {
            const event = new Event('beforeinstallprompt', { cancelable: true });
            event.prompt = () => { window.__installPrompted = true; };
            event.userChoice = Promise.resolve({ outcome: 'accepted' });
            window.dispatchEvent(event);
        });
        const button = page.getByRole('button', { name: 'Instalar o app neste aparelho' });
        await expect(button).toBeVisible();
        await button.click();
        expect(await page.evaluate(() => window.__installPrompted)).toBe(true);
        await expect(button).toBeHidden();
    });
});

test.describe('Service worker e offline', () => {
    test.use({ db, serviceWorkers: 'allow' });

    test.beforeEach(async ({ context }) => {
        await routeExternal(context);
    });

    async function waitControlled(page) {
        await page.evaluate(async () => { await navigator.serviceWorker.ready; });
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    }

    test('instala e guarda os assets estáticos no cache', async ({ page }) => {
        await openApp(page);
        await waitControlled(page);
        const cached = await page.evaluate(async () => {
            const name = (await caches.keys()).find(k => k.startsWith('notas-static-'));
            const cache = await caches.open(name);
            return (await cache.keys()).map(r => new URL(r.url).pathname);
        });
        for (const path of ['/index.html', '/offline.html', '/js/app.js', '/js/richtext.js', '/css/base.css', '/manifest.webmanifest', '/icons/icon-192.png']) {
            expect(cached, path).toContain(path);
        }
    });

    test('abre o app sem conexão (assets do cache) e mostra o aviso offline', async ({ page, context }) => {
        await openApp(page);
        await waitControlled(page);
        await page.reload(); // agora as bibliotecas dos CDNs passam pelo service worker e ficam em cache
        await expect(page.locator('#appContent')).toBeVisible();

        await context.setOffline(true);
        await page.reload();
        await expect(page.locator('#appContent')).toBeVisible();
        await expect(page.locator('.note-card[data-id="n1"]')).toBeVisible();
        await expect(page.locator('.offline-banner')).toBeVisible();

        await context.setOffline(false);
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        await expect(page.locator('.offline-banner')).toBeHidden();
    });

    test('página nunca aberta, sem conexão, cai na página offline', async ({ page, context }) => {
        await openApp(page);
        await waitControlled(page);
        await context.setOffline(true);
        await page.goto('/pagina-que-nao-foi-aberta.html');
        await expect(page.getByRole('heading', { name: 'Você está sem conexão' })).toBeVisible();
        await context.setOffline(false);
    });
});
