/* ============================================
   STORAGE — Imagens no Supabase Storage (bucket note-images)
   Fallback: se o bucket não existir, a policy recusar ou a rede falhar,
   a imagem continua inline em base64 (comportamento antigo) e nada trava.
   Configuração do bucket: docs/STORAGE_MIGRATION.sql
   ============================================ */

import { supabase } from './supabase.js';
import { dataUrlToBlob, findDataImages, replaceDataImages, fitWithin, storagePath } from './lib/images.js';

export const IMAGE_BUCKET = 'note-images';
const MAX_DIMENSION = 1920;
const COMPRESS_ABOVE_BYTES = 400 * 1024;

// Erro de configuração (bucket ausente, policy) não muda durante a sessão: não insiste
let storageDisabled = false;
let cachedUserId = null;

async function currentUserId() {
    if (cachedUserId) return cachedUserId;
    const { data } = await supabase.auth.getSession();
    cachedUserId = data?.session?.user?.id || null;
    return cachedUserId;
}

/** Bucket ausente ou policy recusando: não adianta tentar de novo nesta sessão */
function isConfigError(error) {
    const text = `${error?.statusCode || ''} ${error?.status || ''} ${error?.message || ''}`.toLowerCase();
    return /bucket not found|404|403|row-level security|unauthorized|policy/.test(text);
}

function readAsDataURL(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

/**
 * Reduz imagens grandes para no máximo 1920px (WebP). GIF e SVG ficam como estão
 * para não perder animação nem vetor.
 */
export async function compressImage(blob) {
    if (!blob || /gif|svg/.test(blob.type) || typeof createImageBitmap !== 'function') return blob;
    try {
        const bitmap = await createImageBitmap(blob);
        const target = fitWithin(bitmap.width, bitmap.height, MAX_DIMENSION);
        if (!target.scaled && blob.size <= COMPRESS_ABOVE_BYTES) {
            bitmap.close?.();
            return blob;
        }
        const canvas = document.createElement('canvas');
        canvas.width = target.width;
        canvas.height = target.height;
        canvas.getContext('2d').drawImage(bitmap, 0, 0, target.width, target.height);
        bitmap.close?.();
        const out = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.85));
        return out && out.size < blob.size ? out : blob;
    } catch (err) {
        console.warn('[storage] não foi possível comprimir a imagem, usando o original:', err);
        return blob;
    }
}

/**
 * Envia a imagem para o bucket e devolve a URL pública, ou null se o Storage
 * não estiver disponível (quem chama usa o base64).
 */
export async function uploadImage(blob) {
    if (storageDisabled || !blob) return null;
    // SVG fica inline: o bucket não aceita (pode carregar script quando aberto direto)
    if (/svg/.test(blob.type)) return null;
    const userId = await currentUserId();
    if (!userId) return null;
    try {
        const path = storagePath(userId, blob.type, crypto.randomUUID());
        const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, blob, {
            contentType: blob.type || 'image/png',
            cacheControl: '31536000',
            upsert: false
        });
        if (error) {
            if (isConfigError(error)) {
                storageDisabled = true;
                console.warn(`[storage] Storage indisponível (${error.message}); imagens seguem em base64. Ver docs/STORAGE_MIGRATION.sql`);
            } else {
                console.warn('[storage] upload falhou, usando base64:', error.message);
            }
            return null;
        }
        return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data?.publicUrl || null;
    } catch (err) {
        console.warn('[storage] upload falhou, usando base64:', err);
        return null;
    }
}

/** src para inserir no editor: URL do Storage ou, no fallback, data URL */
export async function imageSrcForFile(file) {
    const blob = await compressImage(file);
    const url = await uploadImage(blob);
    return url || readAsDataURL(blob);
}

/**
 * Migra as imagens base64 de um HTML para o Storage (chamado ao salvar).
 * O que não subir continua em base64.
 * @returns {Promise<{ html: string, replacements: Map<string, string> }>}
 */
export async function externalizeImages(html) {
    const replacements = new Map();
    const dataUrls = findDataImages(html);
    if (!dataUrls.length || storageDisabled) return { html, replacements };
    for (const dataUrl of dataUrls) {
        const blob = dataUrlToBlob(dataUrl);
        if (!blob) continue;
        const url = await uploadImage(await compressImage(blob));
        if (!url) {
            if (storageDisabled) break;
            continue;
        }
        replacements.set(dataUrl, url);
    }
    return { html: replacements.size ? replaceDataImages(html, replacements) : html, replacements };
}

/** Aplica as trocas no DOM do editor aberto (evita subir a mesma imagem de novo) */
export function applyReplacements(root, replacements) {
    if (!replacements?.size) return;
    root.querySelectorAll('img[src^="data:"]').forEach(img => {
        const url = replacements.get(img.getAttribute('src'));
        if (url) img.setAttribute('src', url);
    });
}
