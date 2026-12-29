/* ============================================
   SEARCH — Busca full-text, filtros combinados e ordenação de notas
   Funções puras (sem DOM), testadas em tests/unit/search.test.js
   ============================================ */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const BLOCK_BREAK = /<\/?(p|div|br|li|ul|ol|h[1-6]|pre|blockquote|tr|td|th|hr)\b[^>]*>/gi;

/** Minúsculas e sem acento, para comparar "relatório" com "relatorio" */
export function normalizeText(text) {
    return String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

/** Texto visível de um HTML (tags fora, entidades decodificadas, blocos viram espaço) */
export function htmlToText(html) {
    return String(html || '')
        .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(BLOCK_BREAK, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
            if (code[0] === '#') {
                const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
                return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
            }
            return ENTITIES[code.toLowerCase()] ?? whole;
        })
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Interpreta a busca: palavras (todas obrigatórias), "frase exata" e -exclusão.
 * @returns {{ terms: string[], phrases: string[], excludes: string[] }}
 */
export function parseQuery(query) {
    const result = { terms: [], phrases: [], excludes: [] };
    const re = /(-)?"([^"]*)"|(-)?(\S+)/g;
    let m;
    while ((m = re.exec(String(query || '')))) {
        if (m[2] !== undefined) {
            const phrase = normalizeText(m[2]).trim();
            if (!phrase) continue;
            (m[1] ? result.excludes : result.phrases).push(phrase);
        } else {
            const word = normalizeText(m[4]);
            if (m[3] && word) result.excludes.push(word);
            else if (word && word !== '-') result.terms.push(word);
        }
    }
    return result;
}

export function isEmptyQuery(parsed) {
    return !parsed.terms.length && !parsed.phrases.length && !parsed.excludes.length;
}

/** O texto (já normalizado) atende à busca? */
export function matchesQuery(normalizedText, parsed) {
    return parsed.terms.every(t => normalizedText.includes(t))
        && parsed.phrases.every(p => normalizedText.includes(p))
        && !parsed.excludes.some(e => normalizedText.includes(e));
}

/** Texto pesquisável de uma nota: título, grupo, tags e conteúdo */
export function noteSearchText(note) {
    return normalizeText([note.title, note.group, ...(note.tags || []), htmlToText(note.content)].join(' '));
}

/**
 * Filtra notas combinando busca, grupo, coluna e tags.
 * @param {object[]} notes
 * @param {{ query?: string, group?: string, status?: string, tags?: string[], tagMode?: 'all'|'any' }} criteria
 * @param {(note: object) => string} [getText] texto normalizado (permite cache)
 */
export function filterNotes(notes, criteria = {}, getText = noteSearchText) {
    const parsed = parseQuery(criteria.query);
    const hasQuery = !isEmptyQuery(parsed);
    const tags = (criteria.tags || []).map(t => t.toLowerCase());
    return notes.filter(note => {
        if (criteria.group && note.group !== criteria.group) return false;
        if (criteria.status && note.status !== criteria.status) return false;
        if (tags.length) {
            const noteTags = (note.tags || []).map(t => t.toLowerCase());
            const ok = criteria.tagMode === 'any'
                ? tags.some(t => noteTags.includes(t))
                : tags.every(t => noteTags.includes(t));
            if (!ok) return false;
        }
        return !hasQuery || matchesQuery(getText(note), parsed);
    });
}

export const SORT_OPTIONS = [
    { value: 'created-asc', label: 'Mais antigas primeiro' },
    { value: 'created-desc', label: 'Mais recentes primeiro' },
    { value: 'title-asc', label: 'Título (A–Z)' },
    { value: 'title-desc', label: 'Título (Z–A)' },
    { value: 'group-asc', label: 'Grupo (A–Z)' }
];

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

/** Ordena sem mudar o array original */
export function sortNotes(notes, sortKey = 'created-asc') {
    const list = [...notes];
    const byCreated = (a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    switch (sortKey) {
        case 'created-desc':
            return list.sort((a, b) => byCreated(b, a));
        case 'title-asc':
            return list.sort((a, b) => collator.compare(a.title || '', b.title || '') || byCreated(a, b));
        case 'title-desc':
            return list.sort((a, b) => collator.compare(b.title || '', a.title || '') || byCreated(a, b));
        case 'group-asc':
            // Sem grupo vai para o fim
            return list.sort((a, b) => {
                if (!a.group !== !b.group) return a.group ? -1 : 1;
                return collator.compare(a.group || '', b.group || '') || collator.compare(a.title || '', b.title || '');
            });
        case 'created-asc':
        default:
            return list.sort(byCreated);
    }
}
