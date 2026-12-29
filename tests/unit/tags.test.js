import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeTag, sameTag, addTag, removeTag, parseTags, collectTags, suggestTags, tagHue, MAX_TAG_LENGTH, MAX_TAGS_PER_NOTE
} from '../../js/lib/tags.js';

test('normalizeTag tira #, colapsa espaços e corta no limite', () => {
    assert.equal(normalizeTag('  #urgente  '), 'urgente');
    assert.equal(normalizeTag('##cliente   vip'), 'cliente vip');
    assert.equal(normalizeTag('x'.repeat(50)).length, MAX_TAG_LENGTH);
    assert.equal(normalizeTag('   '), '');
});

test('sameTag ignora caixa e acento', () => {
    assert.equal(sameTag('Reunião', 'reuniao'), true);
    assert.equal(sameTag('a', 'b'), false);
});

test('addTag não repete e respeita o limite', () => {
    assert.deepEqual(addTag(['Casa'], 'casa'), ['Casa']);
    assert.deepEqual(addTag(['Casa'], ' #Trabalho '), ['Casa', 'Trabalho']);
    assert.deepEqual(addTag([], ''), []);
    const full = Array.from({ length: MAX_TAGS_PER_NOTE }, (_, i) => `t${i}`);
    assert.equal(addTag(full, 'nova').length, MAX_TAGS_PER_NOTE);
});

test('removeTag e parseTags', () => {
    assert.deepEqual(removeTag(['Casa', 'Trabalho'], 'casa'), ['Trabalho']);
    assert.deepEqual(parseTags('a, b,#c, A'), ['a', 'b', 'c']);
});

test('collectTags conta e ordena pelas mais usadas', () => {
    const notes = [{ tags: ['Casa', 'urgente'] }, { tags: ['casa'] }, { tags: [] }, {}];
    assert.deepEqual(collectTags(notes), [{ name: 'Casa', count: 2 }, { name: 'urgente', count: 1 }]);
});

test('suggestTags: começa com, depois contém, sem as escolhidas', () => {
    const all = ['reunião', 'relatório', 'cliente', 'área'];
    assert.deepEqual(suggestTags('re', all), ['reunião', 'relatório', 'área']);
    assert.deepEqual(suggestTags('RE', all, ['reuniao']), ['relatório', 'área']);
    assert.deepEqual(suggestTags('', all, [], 2), ['reunião', 'relatório']);
});

test('tagHue é estável e não depende da caixa', () => {
    assert.equal(tagHue('Casa'), tagHue('casa'));
    assert.ok(tagHue('casa') >= 0 && tagHue('casa') < 360);
});
