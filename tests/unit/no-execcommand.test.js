import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// #22: document.execCommand() está deprecated; a formatação vem de js/richtext.js
const ROOT = path.resolve(import.meta.dirname, '../..');

function sourceFiles() {
    const js = fs.readdirSync(path.join(ROOT, 'js'), { recursive: true })
        .filter(f => f.endsWith('.js'))
        .map(f => path.join(ROOT, 'js', f));
    const html = fs.readdirSync(ROOT).filter(f => f.endsWith('.html')).map(f => path.join(ROOT, f));
    return [...js, ...html];
}

test('nenhum arquivo do app chama document.execCommand', () => {
    const offenders = sourceFiles().filter(file => /execCommand\s*\(/.test(fs.readFileSync(file, 'utf8')));
    assert.deepEqual(offenders.map(f => path.relative(ROOT, f)), []);
});
