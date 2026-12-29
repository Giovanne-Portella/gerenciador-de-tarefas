import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    extensionFor, parseDataUrl, dataUrlToBlob, findDataImages, replaceDataImages, fitWithin, storagePath
} from '../../js/lib/images.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('extensionFor', () => {
    assert.equal(extensionFor('image/jpeg'), 'jpg');
    assert.equal(extensionFor('image/webp'), 'webp');
    assert.equal(extensionFor('application/octet-stream'), 'png');
});

test('parseDataUrl lê MIME e bytes', () => {
    const parsed = parseDataUrl(PNG);
    assert.equal(parsed.mime, 'image/png');
    assert.deepEqual([...parsed.bytes.slice(1, 4)], [0x50, 0x4e, 0x47]); // "PNG"
    assert.equal(parseDataUrl('https://x/y.png'), null);
});

test('dataUrlToBlob', async () => {
    const blob = dataUrlToBlob(PNG);
    assert.equal(blob.type, 'image/png');
    assert.equal(blob.size, parseDataUrl(PNG).bytes.length);
    assert.equal(dataUrlToBlob('data:text/plain;base64,AAAA'), null);
});

test('findDataImages acha só <img src="data:image..."> sem repetir', () => {
    const html = `<p>a</p><img src="${PNG}"><img alt="x" src='${PNG}'><img src="https://cdn/x.png"><a href="${PNG}">link</a>`;
    assert.deepEqual(findDataImages(html), [PNG]);
});

test('replaceDataImages troca só o que subiu', () => {
    const other = PNG.replace('iVBOR', 'iVBOX');
    const html = `<img src="${PNG}"><img src="${other}">`;
    const out = replaceDataImages(html, new Map([[PNG, 'https://storage/a.png']]));
    assert.equal(out, `<img src="https://storage/a.png"><img src="${other}">`);
});

test('fitWithin mantém proporção e não amplia', () => {
    assert.deepEqual(fitWithin(800, 600, 1920), { width: 800, height: 600, scaled: false });
    assert.deepEqual(fitWithin(3840, 2160, 1920), { width: 1920, height: 1080, scaled: true });
    assert.deepEqual(fitWithin(1000, 4000, 1920), { width: 480, height: 1920, scaled: true });
});

test('storagePath usa a pasta do usuário', () => {
    assert.equal(storagePath('u1', 'image/jpeg', 'abc', new Date('2026-12-29T12:00:00Z')), 'u1/2026/abc.jpg');
});
