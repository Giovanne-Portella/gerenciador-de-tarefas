import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHex, hexToRgb, rgbToHex, mix, rgba, contrastRatio, buildThemeVariables, themeCss, themeWarnings } from '../../js/lib/colors.js';

test('normalizeHex aceita 3 e 6 dígitos, com ou sem #', () => {
    assert.equal(normalizeHex('#ABC'), '#aabbcc');
    assert.equal(normalizeHex('0f766e'), '#0f766e');
    assert.equal(normalizeHex('#12345'), null);
    assert.equal(normalizeHex('azul'), null);
});

test('conversões e mistura', () => {
    assert.deepEqual(hexToRgb('#ff8000'), { r: 255, g: 128, b: 0 });
    assert.equal(rgbToHex({ r: 255, g: 128, b: 0 }), '#ff8000');
    assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
    assert.equal(mix('#3b82f6', '#3b82f6', 0.3), '#3b82f6');
    assert.equal(rgba('#3b82f6', 0.1), 'rgba(59, 130, 246, 0.1)');
    assert.throws(() => hexToRgb('xyz'), /inválida/);
});

test('contraste WCAG', () => {
    assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
    assert.equal(contrastRatio('#3b82f6', '#3b82f6'), 1);
});

test('variáveis do tema seguem o formato dos temas prontos', () => {
    const vars = buildThemeVariables({ primary: '#0f766e', secondary: '#f59e0b' });
    for (const key of ['--primary', '--button-hover', '--primary-soft', '--primary-glow', '--bg-light', '--bg-dark',
        '--surface-light', '--surface-dark', '--text-light', '--text-dark', '--accent', '--solid-bg-light', '--solid-bg-dark']) {
        assert.ok(vars[key], key);
    }
    assert.equal(vars['--primary'], '#0f766e');
    assert.equal(vars['--accent'], '#f59e0b');
    assert.match(vars['--bg-light'], /^linear-gradient\(135deg, #[0-9a-f]{6}, #ffffff\)$/);
    assert.ok(contrastRatio(vars['--text-light'], vars['--surface-light']) >= 4.5, 'texto claro legível');
    assert.ok(contrastRatio(vars['--text-dark'], vars['--surface-dark']) >= 4.5, 'texto escuro legível');
    assert.throws(() => buildThemeVariables({ primary: 'x', secondary: '#fff' }));
});

test('themeCss gera o bloco .theme-custom', () => {
    const css = themeCss({ primary: '#0f766e', secondary: '#f59e0b' });
    assert.match(css, /^\.theme-custom \{\n/);
    assert.match(css, /--primary: #0f766e;/);
});

test('aviso de contraste para primária clara', () => {
    assert.equal(themeWarnings({ primary: '#0f766e' }).length, 0);
    assert.equal(themeWarnings({ primary: '#ffff00' }).length, 1);
});
