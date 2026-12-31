import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';

// Relógio simulado que também conta os temporizadores ainda armados.
export function simularRelogio(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { setTimeout: armar, clearTimeout: desarmar } = globalThis;
  const armados = new Set();
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    const id = armar(() => { armados.delete(id); fn(); }, ms);
    armados.add(id);
    return id;
  });
  // O cancelamento atrasado de um teste anterior não pode desarmar um temporizador deste relógio.
  t.mock.method(globalThis, 'clearTimeout', id => { if (armados.delete(id)) desarmar(id); });
  return {
    get armados() { return armados.size; },
    // O pedido pode sair alguns passos depois da ação. O relógio só anda com ele em curso.
    async avancar(ms) {
      await assentar();
      t.mock.timers.tick(ms);
      await assentar();
    }
  };
}

export async function assentar() {
  for (let i = 0; i < 20; i++) await setImmediate();
}

export async function ate(condicao, mensagem) {
  const fim = Date.now() + 5_000;
  while (!condicao()) {
    assert.ok(Date.now() < fim, mensagem);
    await setImmediate();
  }
}

// Como no fetch sem resposta: só o aborto encerra a chamada.
export function semResposta(signal) {
  return new Promise((_, rejeitar) => {
    signal.addEventListener('abort', () => rejeitar(signal.reason), { once: true });
  });
}

// O cabeçalho chega, o corpo começa e não termina.
export function corpoSemFim(signal) {
  return new Response(new ReadableStream({
    start(corpo) {
      corpo.enqueue(new TextEncoder().encode('{"conta":'));
      signal.addEventListener('abort', () => corpo.error(signal.reason), { once: true });
    }
  }));
}
