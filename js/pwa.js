/* ============================================
   PWA — Registro do service worker, botão "Instalar app" e aviso offline
   ============================================ */

import { showToast } from './utils.js';

let deferredPrompt = null;

function isStandalone() {
    return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
}

function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').then((registration) => {
        registration.addEventListener('updatefound', () => {
            const worker = registration.installing;
            worker?.addEventListener('statechange', () => {
                // Já havia um SW: é atualização (a próxima abertura usa a versão nova)
                if (worker.state === 'activated' && navigator.serviceWorker.controller) {
                    showToast('Nova versão do app instalada. Recarregue para usar.', 'info', 6000);
                }
            });
        });
    }).catch((err) => {
        console.warn('[pwa] service worker não registrado:', err?.message || err);
    });
}

function setupInstallButton() {
    const button = document.getElementById('installAppBtn');
    if (!button || isStandalone()) return;

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event;
        button.hidden = false;
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        button.hidden = true;
        showToast('App instalado!', 'success');
    });

    // Safari no iOS não tem o prompt: o botão explica o caminho
    if (isIOS()) button.hidden = false;

    button.addEventListener('click', async () => {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            deferredPrompt = null;
            if (outcome === 'accepted') button.hidden = true;
            return;
        }
        if (isIOS()) {
            showToast('No Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".', 'info', 7000);
        }
    });
}

function setupOfflineBanner() {
    const banner = document.createElement('div');
    banner.className = 'offline-banner';
    banner.setAttribute('role', 'status');
    banner.textContent = 'Você está offline: o que já foi aberto continua disponível, mas as alterações só são salvas quando a conexão voltar.';
    banner.hidden = navigator.onLine;
    document.body.appendChild(banner);
    window.addEventListener('online', () => { banner.hidden = true; });
    window.addEventListener('offline', () => { banner.hidden = false; });
}

let initialized = false;

export function initPWA() {
    if (initialized) return;
    initialized = true;
    registerServiceWorker();
    setupInstallButton();
    setupOfflineBanner();
}
