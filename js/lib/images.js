/* ============================================
   IMAGES — Funções puras de imagem (sem DOM nem Supabase)
   Usadas por js/storage.js e testadas em tests/unit/images.test.js
   ============================================ */

const DATA_IMAGE_SRC = /(<img\b[^>]*?\bsrc\s*=\s*)(["'])(data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+)\2/gi;

const EXTENSIONS = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'image/bmp': 'bmp',
    'image/avif': 'avif'
};

/** Extensão de arquivo para um MIME de imagem */
export function extensionFor(mime) {
    return EXTENSIONS[String(mime || '').toLowerCase()] || 'png';
}

/** MIME e bytes de um data URL base64 */
export function parseDataUrl(dataUrl) {
    const match = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/is.exec(String(dataUrl || '').trim());
    if (!match) return null;
    const base64 = match[2].replace(/\s+/g, '');
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return { mime: match[1].toLowerCase(), bytes };
}

/** Converte data URL base64 em Blob (null se não for imagem base64) */
export function dataUrlToBlob(dataUrl) {
    const parsed = parseDataUrl(dataUrl);
    return parsed ? new Blob([parsed.bytes], { type: parsed.mime }) : null;
}

/** Lista os data URLs de imagem (sem repetição) encontrados em <img src="data:..."> */
export function findDataImages(html) {
    const found = new Set();
    for (const match of String(html || '').matchAll(DATA_IMAGE_SRC)) found.add(match[3]);
    return [...found];
}

/** Troca cada data URL pelo valor de replacements (Map dataUrl → url); os ausentes ficam como estão */
export function replaceDataImages(html, replacements) {
    return String(html || '').replace(DATA_IMAGE_SRC, (whole, prefix, quote, dataUrl) => {
        const url = replacements.get(dataUrl);
        return url ? `${prefix}${quote}${url}${quote}` : whole;
    });
}

/** Dimensões que cabem em max x max mantendo a proporção (não amplia) */
export function fitWithin(width, height, max) {
    if (width <= max && height <= max) return { width, height, scaled: false };
    const ratio = Math.min(max / width, max / height);
    return { width: Math.round(width * ratio), height: Math.round(height * ratio), scaled: true };
}

/** Caminho do objeto no bucket: {userId}/{ano}/{uuid}.{ext} */
export function storagePath(userId, mime, id, date = new Date()) {
    return `${userId}/${date.getUTCFullYear()}/${id}.${extensionFor(mime)}`;
}
