import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simularRelogio } from './support/relogio.mjs';

test('relógio simulado só desarma o temporizador que ele mesmo armou', async t => {
  let anterior;
  await t.test('um teste termina com o temporizador armado', t => {
    const relogio = simularRelogio(t);
    anterior = setTimeout(() => {}, 20_000);
    assert.equal(relogio.armados, 1);
  });
  await t.test('o cancelamento atrasado chega ao relógio do teste seguinte', async t => {
    const relogio = simularRelogio(t);
    const vencidos = [];
    setTimeout(() => vencidos.push('mantido'), 20_000);
    const cancelado = setTimeout(() => vencidos.push('cancelado'), 20_000);
    clearTimeout(anterior);
    assert.equal(relogio.armados, 2);
    clearTimeout(cancelado);
    assert.equal(relogio.armados, 1);
    await relogio.avancar(20_000);
    assert.deepEqual(vencidos, ['mantido']);
    assert.equal(relogio.armados, 0);
  });
});
