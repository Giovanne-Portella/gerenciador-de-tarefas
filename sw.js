/* ============================================
   SERVICE WORKER — Push Notifications + Cache offline (PWA)
   - assets estáticos do app: cache-first (precache na instalação)
   - bibliotecas dos CDNs e imagens públicas do Storage: cache-first em runtime
   - páginas: network-first, com a cópia em cache e offline.html de reserva
   - API do Supabase (dados e auth): sempre pela rede, nunca em cache
   VERSION e PRECACHE são gerados por scripts/build-sw.mjs (roda no deploy do
   Netlify): mudou um arquivo, muda a versão e o cache antigo é descartado.
   ============================================ */

// <precache>
const VERSION = '06b83f01bc';
const PRECACHE = [
    '/',
    '/index.html',
    '/login.html',
    '/mindmap.html',
    '/docs.html',
    '/offline.html',
    '/manifest.webmanifest',
    '/favicon.png',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/icon-maskable-512.png',
    '/icons/apple-touch-icon.png',
    '/css/a11y.css',
    '/css/base.css',
    '/css/components.css',
    '/css/custom-theme.css',
    '/css/dashboard.css',
    '/css/docs.css',
    '/css/editor.css',
    '/css/layout.css',
    '/css/login.css',
    '/css/mindmap.css',
    '/css/modal.css',
    '/css/pwa.css',
    '/css/responsive.css',
    '/css/variables.css',
    '/js/a11y.js',
    '/js/analysis.js',
    '/js/app.js',
    '/js/auth.js',
    '/js/cache.js',
    '/js/custom-theme.js',
    '/js/dashboard.js',
    '/js/docs.js',
    '/js/editor.js',
    '/js/events.js',
    '/js/export.js',
    '/js/friends.js',
    '/js/lib/colors.js',
    '/js/lib/history.js',
    '/js/lib/images.js',
    '/js/lib/markdown.js',
    '/js/lib/search.js',
    '/js/lib/stats.js',
    '/js/lib/tags.js',
    '/js/markdown-mode.js',
    '/js/mindmap.js',
    '/js/notes.js',
    '/js/push.js',
    '/js/pwa.js',
    '/js/realtime.js',
    '/js/render.js',
    '/js/richtext.js',
    '/js/state.js',
    '/js/storage.js',
    '/js/supabase.js',
    '/js/tags-ui.js',
    '/js/theme.js',
    '/js/undo.js',
    '/js/utils.js'
];
// </precache>

const STATIC_CACHE = `notas-static-${VERSION}`;
const RUNTIME_CACHE = `notas-runtime-${VERSION}`;
const OFFLINE_URL = '/offline.html';

const RUNTIME_HOSTS = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net'];

// Instalação: guarda os assets; um arquivo que falhar não impede o resto
self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(STATIC_CACHE);
        await Promise.all(PRECACHE.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
        await self.skipWaiting();
    })());
});

// Ativação: apaga os caches de versões anteriores
self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keep = new Set([STATIC_CACHE, RUNTIME_CACHE]);
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key.startsWith('notas-') && !keep.has(key)).map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});

async function cacheFirst(request, cacheName) {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
        const cache = await caches.open(cacheName);
        cache.put(request, response.clone());
    }
    return response;
}

async function networkFirstPage(request) {
    try {
        const response = await fetch(request);
        if (response && response.ok) {
            const cache = await caches.open(RUNTIME_CACHE);
            cache.put(request, response.clone());
        }
        return response;
    } catch {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        const url = new URL(request.url);
        if (url.pathname === '/') {
            const index = await caches.match('/index.html');
            if (index) return index;
        }
        return (await caches.match(OFFLINE_URL)) || Response.error();
    }
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);

    // Supabase: dados e autenticação sempre pela rede; imagens públicas do Storage (UUID, imutáveis) em cache
    if (url.hostname.endsWith('.supabase.co')) {
        if (url.pathname.includes('/storage/v1/object/public/')) event.respondWith(cacheFirst(request, RUNTIME_CACHE));
        return;
    }

    if (url.origin !== self.location.origin) {
        if (RUNTIME_HOSTS.includes(url.hostname)) event.respondWith(cacheFirst(request, RUNTIME_CACHE));
        return;
    }

    if (request.mode === 'navigate') {
        event.respondWith(networkFirstPage(request));
        return;
    }

    // Netlify Functions e outras rotas dinâmicas ficam fora do cache
    if (url.pathname.startsWith('/.netlify/')) return;

    event.respondWith(cacheFirst(request, STATIC_CACHE));
});

// Recebe push do servidor e exibe notificação nativa
self.addEventListener('push', (event) => {
    let data = { title: '🔔 Lembrete', body: 'Você tem um lembrete!' };

    if (event.data) {
        try {
            data = event.data.json();
        } catch (e) {
            data.body = event.data.text();
        }
    }

    event.waitUntil(
        self.registration.showNotification(data.title || '🔔 Lembrete', {
            body: data.body || '',
            icon: '/favicon.png',
            badge: '/favicon.png',
            tag: data.tag || 'reminder-' + Date.now(),
            data: { url: data.url || '/', noteId: data.noteId },
            vibrate: [200, 100, 200],
            requireInteraction: true
        })
    );
});

// Clique na notificação → abre o app
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = event.notification.data?.url || '/';

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
            for (const client of windowClients) {
                if (client.url.includes(self.location.origin) && 'focus' in client) {
                    return client.focus();
                }
            }
            return clients.openWindow(url);
        })
    );
});
