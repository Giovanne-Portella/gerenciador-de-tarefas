/* ============================================
   HISTORY — Pilha de desfazer/refazer (pura, sem DOM)
   Cada ação: { label, undo: () => Promise|void, redo: () => Promise|void }
   Testada em tests/unit/history.test.js
   ============================================ */

export class UndoStack {
    constructor({ limit = 50 } = {}) {
        this.limit = limit;
        this.done = [];
        this.undone = [];
        this.busy = false;
        this.listeners = new Set();
    }

    onChange(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    emit() {
        this.listeners.forEach(fn => fn(this));
    }

    /** Registra uma ação já executada; descarta o que estava para refazer */
    push(action) {
        this.done.push(action);
        if (this.done.length > this.limit) this.done.shift();
        this.undone = [];
        this.emit();
    }

    canUndo() { return !this.busy && this.done.length > 0; }
    canRedo() { return !this.busy && this.undone.length > 0; }
    peekUndo() { return this.done[this.done.length - 1] || null; }
    peekRedo() { return this.undone[this.undone.length - 1] || null; }

    async undo() {
        if (!this.canUndo()) return null;
        const action = this.done.pop();
        return this.run(action, 'undo', this.done, this.undone);
    }

    async redo() {
        if (!this.canRedo()) return null;
        const action = this.undone.pop();
        return this.run(action, 'redo', this.undone, this.done);
    }

    /** Executa; se falhar, a ação volta para a pilha de origem */
    async run(action, method, from, to) {
        this.busy = true;
        this.emit();
        try {
            await action[method]();
            to.push(action);
            return action;
        } catch (err) {
            from.push(action);
            throw err;
        } finally {
            this.busy = false;
            this.emit();
        }
    }

    clear() {
        this.done = [];
        this.undone = [];
        this.emit();
    }
}
