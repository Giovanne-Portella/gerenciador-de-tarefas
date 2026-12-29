/* ============================================
   TAGS — Regras puras de tags (sem DOM), testadas em tests/unit/tags.test.js
   ============================================ */

export const MAX_TAG_LENGTH = 30;
export const MAX_TAGS_PER_NOTE = 20;

function fold(text) {
    return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Limpa uma tag digitada: sem "#", espaços colapsados, até 30 caracteres */
export function normalizeTag(raw) {
    return String(raw || '')
        .replace(/[,\s]+/g, ' ')
        .trim()
        .replace(/^#+\s*/, '')
        .slice(0, MAX_TAG_LENGTH)
        .trim();
}

/** Mesma tag ignorando caixa e acento */
export function sameTag(a, b) {
    return fold(a) === fold(b);
}

/** Adiciona sem repetir (comparação sem caixa e acento), respeitando o limite */
export function addTag(tags, raw) {
    const tag = normalizeTag(raw);
    if (!tag || tags.length >= MAX_TAGS_PER_NOTE || tags.some(t => sameTag(t, tag))) return tags;
    return [...tags, tag];
}

export function removeTag(tags, tag) {
    return tags.filter(t => !sameTag(t, tag));
}

/** "a, b,#c" → ['a', 'b', 'c'] */
export function parseTags(input) {
    return String(input || '').split(',').reduce((acc, part) => addTag(acc, part), []);
}

/** Tags existentes com contagem, mais usadas primeiro */
export function collectTags(notes) {
    const map = new Map();
    for (const note of notes) {
        for (const tag of note.tags || []) {
            const key = fold(tag);
            const entry = map.get(key) || { name: tag, count: 0 };
            entry.count++;
            map.set(key, entry);
        }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'));
}

/** Sugestões para o autocompletar: começa com o texto, depois contém; sem as já escolhidas */
export function suggestTags(prefix, allTags, exclude = [], limit = 8) {
    const query = fold(normalizeTag(prefix));
    const available = allTags.filter(t => !exclude.some(e => sameTag(e, t)));
    if (!query) return available.slice(0, limit);
    const starts = available.filter(t => fold(t).startsWith(query));
    const contains = available.filter(t => !fold(t).startsWith(query) && fold(t).includes(query));
    return [...starts, ...contains].slice(0, limit);
}

/** Matiz (0–359) estável por tag, para a cor do chip */
export function tagHue(tag) {
    let hash = 0;
    for (const ch of fold(tag)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    return hash % 360;
}
