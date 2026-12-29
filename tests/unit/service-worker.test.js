import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { precacheFiles, currentBlock } from '../../scripts/build-sw.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');

test('todo arquivo do precache existe', () => {
    for (const file of precacheFiles()) assert.ok(fs.existsSync(path.join(ROOT, file)), file);
});

test('a lista do sw.js está em dia com os arquivos (rode npm run build:sw)', () => {
    const listed = [...currentBlock().matchAll(/'(\/[^']*)'/g)].map(m => m[1]);
    assert.deepEqual(listed, ['/', ...precacheFiles().map(f => `/${f}`)]);
});

test('a API do Supabase nunca vai para o cache', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.match(sw, /hostname\.endsWith\('\.supabase\.co'\)/);
    assert.match(sw, /storage\/v1\/object\/public/);
});
