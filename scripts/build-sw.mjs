/* ============================================
   Atualiza VERSION e PRECACHE do sw.js a partir dos arquivos do app.
   Roda no deploy (netlify.toml → [build] command) e pode rodar local:
     node scripts/build-sw.mjs          → reescreve o bloco <precache> do sw.js
     node scripts/build-sw.mjs --check  → só confere (sai com 1 se desatualizado)
   ============================================ */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const SW_PATH = path.join(ROOT, 'sw.js');

const PAGES = ['index.html', 'login.html', 'mindmap.html', 'docs.html', 'offline.html'];
const EXTRA = ['manifest.webmanifest', 'favicon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];

function listDir(dir, ext) {
    const abs = path.join(ROOT, dir);
    return fs.readdirSync(abs, { recursive: true })
        .filter(f => f.endsWith(ext))
        .map(f => `${dir}/${f.split(path.sep).join('/')}`)
        .sort();
}

/** Arquivos que o service worker guarda na instalação */
export function precacheFiles() {
    return [...PAGES, ...EXTRA, ...listDir('css', '.css'), ...listDir('js', '.js')];
}

/** Hash do conteúdo de todos os arquivos (muda a cada alteração) */
export function computeVersion(files = precacheFiles()) {
    const hash = crypto.createHash('sha256');
    for (const file of files) {
        hash.update(file);
        hash.update(fs.readFileSync(path.join(ROOT, file)));
    }
    return hash.digest('hex').slice(0, 10);
}

export function renderBlock(files = precacheFiles()) {
    const urls = ['/', ...files.map(f => `/${f}`)];
    return [
        '// <precache>',
        `const VERSION = '${computeVersion(files)}';`,
        'const PRECACHE = [',
        urls.map(u => `    '${u}'`).join(',\n'),
        '];',
        '// </precache>'
    ].join('\n');
}

const BLOCK = /\/\/ <precache>[\s\S]*?\/\/ <\/precache>/;

export function currentBlock() {
    const match = fs.readFileSync(SW_PATH, 'utf8').match(BLOCK);
    return match ? match[0].replace(/\r\n/g, '\n') : null;
}

function main() {
    const source = fs.readFileSync(SW_PATH, 'utf8');
    if (!BLOCK.test(source)) throw new Error('sw.js sem o bloco // <precache> ... // </precache>');
    const block = renderBlock();
    if (process.argv.includes('--check')) {
        if (currentBlock() !== block) {
            console.error('sw.js desatualizado: rode "node scripts/build-sw.mjs"');
            process.exit(1);
        }
        console.log('sw.js em dia');
        return;
    }
    fs.writeFileSync(SW_PATH, source.replace(BLOCK, block));
    console.log(`sw.js: versão ${computeVersion()} com ${precacheFiles().length + 1} URLs`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) main();
