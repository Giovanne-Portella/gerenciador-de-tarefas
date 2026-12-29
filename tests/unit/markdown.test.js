import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markdownToHtml } from '../../js/lib/markdown.js';

test('títulos, negrito, itálico, riscado e código inline', () => {
    assert.equal(markdownToHtml('# Título'), '<h1>Título</h1>');
    assert.equal(markdownToHtml('### Seção ###'), '<h3>Seção</h3>');
    assert.equal(markdownToHtml('**forte** e *ênfase* e _outra_ e ~~fora~~'),
        '<p><strong>forte</strong> e <em>ênfase</em> e <em>outra</em> e <s>fora</s></p>');
    assert.equal(markdownToHtml('use `npm test` aqui'), '<p>use <code>npm test</code> aqui</p>');
    assert.equal(markdownToHtml('***ambos***'), '<p><em><strong>ambos</strong></em></p>');
});

test('quebras de linha viram <br> e linha em branco separa parágrafos', () => {
    assert.equal(markdownToHtml('linha 1\nlinha 2\n\nnovo'), '<p>linha 1<br>linha 2</p><p>novo</p>');
});

test('HTML digitado vira texto (sem XSS)', () => {
    assert.equal(markdownToHtml('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
    assert.equal(markdownToHtml('[clique](javascript:alert(1))'), '<p>clique</p>');
    assert.equal(markdownToHtml('![x](data:text/html;base64,PHNjcmlwdD4=)'), '<p>![x](data:text/html;base64,PHNjcmlwdD4=)</p>');
});

test('links, autolinks e imagens', () => {
    assert.equal(markdownToHtml('[site](https://exemplo.dev "Título")'), '<p><a href="https://exemplo.dev" title="Título">site</a></p>');
    assert.equal(markdownToHtml('[**forte**](https://x.dev)'), '<p><a href="https://x.dev"><strong>forte</strong></a></p>');
    assert.equal(markdownToHtml('<https://x.dev/a>'), '<p><a href="https://x.dev/a">https://x.dev/a</a></p>');
    assert.equal(markdownToHtml('![logo](https://x.dev/l.png)'), '<p><img src="https://x.dev/l.png" alt="logo"></p>');
});

test('imagem por referência (img:N) usa o mapa', () => {
    const images = new Map([['img:1', 'data:image/png;base64,AAAA']]);
    assert.equal(markdownToHtml('![](img:1)', { images }), '<p><img src="data:image/png;base64,AAAA" alt=""></p>');
});

test('listas com e sem número, aninhadas e com início', () => {
    assert.equal(markdownToHtml('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
    assert.equal(markdownToHtml('3. c\n4. d'), '<ol start="3"><li>c</li><li>d</li></ol>');
    assert.equal(markdownToHtml('- a\n  - a1\n  - a2\n- b'), '<ul><li>a<ul><li>a1</li><li>a2</li></ul></li><li>b</li></ul>');
    assert.equal(markdownToHtml('1. um\n   continua\n2. dois'), '<ol><li>um<br>continua</li><li>dois</li></ol>');
    assert.equal(markdownToHtml('- a\n\n- b'), '<ul><li>a</li><li>b</li></ul>');
    assert.equal(markdownToHtml('- a\n1. b'), '<ul><li>a</li></ul><ol><li>b</li></ol>');
});

test('bloco de código, citação e linha horizontal', () => {
    assert.equal(markdownToHtml('```js\nconst a = 1 < 2;\n```'), '<pre><code class="language-js">const a = 1 &lt; 2;</code></pre>');
    assert.equal(markdownToHtml('> citado\n> **forte**'), '<blockquote><p>citado<br><strong>forte</strong></p></blockquote>');
    assert.equal(markdownToHtml('a\n\n---\n\nb'), '<p>a</p><hr><p>b</p>');
    assert.equal(markdownToHtml('* * *'), '<hr>');
});

test('escapes com barra invertida', () => {
    assert.equal(markdownToHtml('\\*não itálico\\*'), '<p>*não itálico*</p>');
    assert.equal(markdownToHtml('1\\. não é lista'), '<p>1. não é lista</p>');
    assert.equal(markdownToHtml('\\# não é título'), '<p># não é título</p>');
});

test('texto vazio', () => {
    assert.equal(markdownToHtml(''), '');
    assert.equal(markdownToHtml('\n\n  \n'), '');
});
