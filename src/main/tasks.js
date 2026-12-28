'use strict';
// Operações longas em andamento: progresso, cancelamento e registro no histórico.
const { EventEmitter } = require('node:events');

class Tasks extends EventEmitter {
  constructor(db) {
    super();
    this.db = db;
    this.active = new Map();
    this.nextId = 1;
  }

  list() {
    return [...this.active.values()].map(({ id, name, module, cancellable, critical, cancelNote, progress }) => ({ id, name, module, cancellable, critical, cancelNote, progress }));
  }

  async run({ name, module, cancellable = true, exclusive = name, detail = null, critical = false, cancelNote = null }, fn) {
    const busy = [...this.active.values()].find((t) => t.exclusive === exclusive);
    if (busy) throw new Error(busy.name === name ? 'Esta operação já está em andamento.' : `Aguarde o fim de "${busy.name}" antes de iniciar esta operação.`);
    const controller = new AbortController();
    const task = { id: this.nextId++, name, module, cancellable, critical, cancelNote, exclusive, progress: null, controller };
    this.active.set(task.id, task);
    this.emit('change', this.list());
    const report = (progress) => { task.progress = progress; this.emit('change', this.list()); };
    try {
      const result = await fn({ signal: controller.signal, report });
      this.db.addOperation(module, name, 'concluída', detail);
      return result;
    } catch (e) {
      this.db.addOperation(module, name, e.name === 'AbortError' ? 'cancelada' : 'falhou', { message: e.message });
      throw e;
    } finally {
      this.active.delete(task.id);
      this.emit('change', this.list());
    }
  }

  cancel(id) {
    const t = this.active.get(id);
    if (!t) return false;
    if (!t.cancellable) throw new Error('Esta operação não pode ser interrompida depois de iniciada.');
    t.controller.abort();
    return true;
  }

  cancelAll() { for (const t of this.active.values()) if (t.cancellable) t.controller.abort(); }
}

module.exports = { Tasks };
