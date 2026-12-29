import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeText, htmlToText, parseQuery, matchesQuery, noteSearchText, filterNotes, sortNotes
} from '../../js/lib/search.js';

const notes = [
    { id: '1', title: 'Relatório mensal', group: 'Trabalho', status: 'to-do', tags: ['urgente'], content: '<p>Fechar <strong>números</strong> de vendas</p>', createdAt: '2026-12-03T10:00:00Z' },
    { id: '2', title: 'Pagar contas', group: 'Casa', status: 'to-do', tags: ['casa', 'urgente'], content: '<ul><li>luz</li><li>água</li></ul>', createdAt: '2026-12-01T10:00:00Z' },
    { id: '3', title: 'Ideias do blog', group: '', status: 'notes', tags: [], content: 'Escrever sobre vendas &amp; marketing', createdAt: '2026-12-02T10:00:00Z' }
];

test('normalizeText tira acento e caixa', () => {
    assert.equal(normalizeText('RELATÓRIO Ágil'), 'relatorio agil');
});

test('htmlToText separa blocos e decodifica entidades', () => {
    assert.equal(htmlToText('<p>um</p><p>dois&nbsp;&amp;&#33;</p>'), 'um dois &!');
    assert.equal(htmlToText('<li>a</li><li>b</li>'), 'a b');
    assert.equal(htmlToText('<script>x()</script>texto'), 'texto');
});

test('parseQuery: palavras, frase entre aspas e exclusão', () => {
    assert.deepEqual(parseQuery('vendas "números de" -blog -"sem uso"'), {
        terms: ['vendas'], phrases: ['numeros de'], excludes: ['blog', 'sem uso']
    });
    assert.deepEqual(parseQuery('   '), { terms: [], phrases: [], excludes: [] });
});

test('matchesQuery exige todas as palavras e respeita exclusão', () => {
    const text = noteSearchText(notes[0]);
    assert.equal(matchesQuery(text, parseQuery('vendas relatorio')), true);
    assert.equal(matchesQuery(text, parseQuery('vendas -mensal')), false);
    assert.equal(matchesQuery(text, parseQuery('"numeros de vendas"')), true);
});

test('busca encontra conteúdo HTML, grupo e tag', () => {
    assert.deepEqual(filterNotes(notes, { query: 'agua' }).map(n => n.id), ['2']);
    assert.deepEqual(filterNotes(notes, { query: 'trabalho' }).map(n => n.id), ['1']);
    assert.deepEqual(filterNotes(notes, { query: 'urgente' }).map(n => n.id), ['1', '2']);
    assert.deepEqual(filterNotes(notes, { query: 'vendas' }).map(n => n.id), ['1', '3']);
});

test('filtros combinados: busca + grupo + coluna', () => {
    assert.deepEqual(filterNotes(notes, { query: 'vendas', status: 'notes' }).map(n => n.id), ['3']);
    assert.deepEqual(filterNotes(notes, { status: 'to-do', group: 'Casa' }).map(n => n.id), ['2']);
    assert.deepEqual(filterNotes(notes, { query: 'vendas', group: 'Casa' }), []);
});

test('filtro por tags: todas ou qualquer', () => {
    assert.deepEqual(filterNotes(notes, { tags: ['urgente', 'casa'] }).map(n => n.id), ['2']);
    assert.deepEqual(filterNotes(notes, { tags: ['URGENTE', 'casa'], tagMode: 'any' }).map(n => n.id), ['1', '2']);
});

test('ordenação por data, título e grupo', () => {
    assert.deepEqual(sortNotes(notes, 'created-asc').map(n => n.id), ['2', '3', '1']);
    assert.deepEqual(sortNotes(notes, 'created-desc').map(n => n.id), ['1', '3', '2']);
    assert.deepEqual(sortNotes(notes, 'title-asc').map(n => n.title), ['Ideias do blog', 'Pagar contas', 'Relatório mensal']);
    assert.deepEqual(sortNotes(notes, 'title-desc').map(n => n.id), ['1', '2', '3']);
    assert.deepEqual(sortNotes(notes, 'group-asc').map(n => n.id), ['2', '1', '3']);
    assert.deepEqual(notes.map(n => n.id), ['1', '2', '3'], 'não altera o array original');
});
