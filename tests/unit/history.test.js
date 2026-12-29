import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UndoStack } from '../../js/lib/history.js';

function counter() {
    const log = [];
    const action = (name) => ({ label: name, undo: () => log.push(`undo ${name}`), redo: () => log.push(`redo ${name}`) });
    return { log, action };
}

test('desfaz e refaz na ordem certa', async () => {
    const stack = new UndoStack();
    const { log, action } = counter();
    stack.push(action('a'));
    stack.push(action('b'));
    assert.equal((await stack.undo()).label, 'b');
    assert.equal((await stack.undo()).label, 'a');
    assert.equal(await stack.undo(), null);
    assert.equal((await stack.redo()).label, 'a');
    assert.deepEqual(log, ['undo b', 'undo a', 'redo a']);
    assert.equal(stack.peekRedo().label, 'b');
});

test('ação nova descarta o que estava para refazer', async () => {
    const stack = new UndoStack();
    const { action } = counter();
    stack.push(action('a'));
    await stack.undo();
    assert.equal(stack.canRedo(), true);
    stack.push(action('b'));
    assert.equal(stack.canRedo(), false);
});

test('respeita o limite descartando as mais antigas', async () => {
    const stack = new UndoStack({ limit: 2 });
    const { action } = counter();
    ['a', 'b', 'c'].forEach(n => stack.push(action(n)));
    assert.deepEqual(stack.done.map(a => a.label), ['b', 'c']);
});

test('falha ao desfazer devolve a ação para a pilha', async () => {
    const stack = new UndoStack();
    stack.push({ label: 'x', undo: async () => { throw new Error('rede'); }, redo: () => {} });
    await assert.rejects(stack.undo(), /rede/);
    assert.equal(stack.canUndo(), true);
    assert.equal(stack.canRedo(), false);
});

test('não executa duas ao mesmo tempo e avisa mudanças', async () => {
    const stack = new UndoStack();
    let release;
    const changes = [];
    stack.onChange(s => changes.push(s.busy));
    stack.push({ label: 'outra', undo: () => {}, redo: () => {} });
    stack.push({ label: 'lenta', undo: () => new Promise(r => { release = r; }), redo: () => {} });
    const first = stack.undo();
    assert.equal(await stack.undo(), null, 'ocupada');
    release();
    await first;
    assert.ok(changes.includes(true) && changes.at(-1) === false);
});
