/* ============================================
   COLORS — Conversões e derivação das variáveis de um tema personalizado
   Funções puras, testadas em tests/unit/colors.test.js
   ============================================ */

/** '#abc' | 'abc' | '#AABBCC' → '#aabbcc' (null se inválido) */
export function normalizeHex(value) {
    const raw = String(value || '').trim().replace(/^#/, '').toLowerCase();
    if (/^[0-9a-f]{3}$/.test(raw)) return `#${raw.split('').map(c => c + c).join('')}`;
    if (/^[0-9a-f]{6}$/.test(raw)) return `#${raw}`;
    return null;
}

export function hexToRgb(hex) {
    const n = normalizeHex(hex);
    if (!n) throw new Error(`Cor inválida: ${hex}`);
    return { r: parseInt(n.slice(1, 3), 16), g: parseInt(n.slice(3, 5), 16), b: parseInt(n.slice(5, 7), 16) };
}

export function rgbToHex({ r, g, b }) {
    const h = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
}

/** Mistura linear: t = 0 → a, t = 1 → b */
export function mix(a, b, t) {
    const x = hexToRgb(a);
    const y = hexToRgb(b);
    return rgbToHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}

export function rgba(hex, alpha) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function channel(v) {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Luminância relativa (WCAG) */
export function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Razão de contraste WCAG entre duas cores (1 a 21) */
export function contrastRatio(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/**
 * Variáveis CSS de um tema a partir de duas cores, no mesmo formato dos
 * temas prontos de css/variables.css (claro e escuro).
 * @param {{ primary: string, secondary: string }} colors
 */
export function buildThemeVariables({ primary, secondary }) {
    const p = normalizeHex(primary);
    const s = normalizeHex(secondary);
    if (!p || !s) throw new Error('Cores do tema inválidas');
    const lightBg = mix(s, '#ffffff', 0.85);
    const darkBg = mix(s, '#000000', 0.72);
    return {
        '--primary': p,
        '--button-hover': mix(p, '#000000', 0.18),
        '--primary-soft': rgba(p, 0.1),
        '--primary-glow': rgba(p, 0.25),
        '--accent': s,
        '--bg-light': `linear-gradient(135deg, ${lightBg}, #ffffff)`,
        '--bg-dark': `linear-gradient(135deg, ${darkBg}, #000000)`,
        '--surface-light': mix(s, '#ffffff', 0.9),
        '--surface-dark': mix(s, '#0b1020', 0.8),
        '--text-light': mix(p, '#0b1020', 0.8),
        '--text-dark': mix(s, '#ffffff', 0.9),
        // Fundo sólido das páginas de mapa mental e documentação
        '--solid-bg-light': lightBg,
        '--solid-bg-dark': mix(s, '#000000', 0.8)
    };
}

/** Bloco CSS do tema personalizado (.theme-custom) */
export function themeCss(colors) {
    const vars = buildThemeVariables(colors);
    const body = Object.entries(vars).map(([k, v]) => `    ${k}: ${v};`).join('\n');
    return `.theme-custom {\n${body}\n}\n`;
}

/** Avisos de legibilidade do tema (texto branco nos botões da cor primária) */
export function themeWarnings({ primary }) {
    const p = normalizeHex(primary);
    if (!p) return ['Cor primária inválida.'];
    const warnings = [];
    if (contrastRatio('#ffffff', p) < 3) {
        warnings.push('O texto branco dos botões fica com pouco contraste nesta cor primária (abaixo de 3:1). Escolha um tom mais escuro.');
    }
    return warnings;
}
