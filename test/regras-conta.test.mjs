import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { empacotarParaAceite } from './support/artefato-aceite.mjs';

const textos = [
  'Confirmo sexta às dez.', 'data:sexta,10h.', 'Anote data:sexta,10h.', 'metadata:a,', 'x-data:a,', 'data:,', 'data: ,',
  'data:a b,', 'data:sexta sem vírgula', 'DATA:x,', 'blob:', 'Termina em blob:', 'blob: x', 'BLOB:x', 'xblob:a',
  'blob:https://x'
];
const lista = total => Array.from({ length: total }, (_, i) =>
  ({ id: 'f' + i, en: 'Phrase ' + i + '.', pt: 'Frase ' + i + '.', origem: 'livre' }));

test('a regra da tela dá o mesmo veredito que o Worker do pacote', async t => {
  const pacote = await empacotarParaAceite(t);
  const { textoRecusado, cadernoCheio, recusaDaFrase } = await pacote.modulo('regras-conta');
  const base = pacote.abrir(t);
  const { conta } = await (await base.requisitar('/api/conta', { papel: 'dona' })).json();
  let revisao = 0;
  async function gravar(dados) {
    const resposta = await base.requisitar('/api/conta', {
      papel: 'dona', method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conta, revisao, operacao: randomUUID(), dados })
    });
    assert.ok([200, 400].includes(resposta.status), 'Status inesperado: ' + resposta.status);
    if (resposta.status === 200) revisao++;
    return resposta.status;
  }

  await t.test('no tema e nos dois idiomas da frase', async () => {
    const vereditos = new Set();
    for (const texto of textos) {
      const frase = { id: 'f', en: 'Phrase.', pt: 'Frase.', origem: 'livre' };
      for (const [campo, dados, recusado] of [
        ['tema', { tema: texto }, textoRecusado(texto)],
        ['en', { frases: [{ ...frase, en: texto }] }, Boolean(recusaDaFrase({}, { ...frase, en: texto }))],
        ['pt', { frases: [{ ...frase, pt: texto }] }, Boolean(recusaDaFrase({}, { ...frase, pt: texto }))]
      ]) {
        const status = await gravar(dados);
        assert.equal(recusado, status === 400, `${campo}: ${texto} recebeu ${status}`);
        vereditos.add(status);
      }
    }
    assert.deepEqual([...vereditos].sort(), [200, 400], 'A lista precisa de textos aceitos e recusados');
  });

  await t.test('no limite de 128 frases', async () => {
    assert.equal(await gravar({ frases: lista(128) }), 200);
    assert.equal(await gravar({ frases: lista(129) }), 400);
    // A tela só deixa acrescentar quando a lista maior ainda é aceita.
    assert.equal(cadernoCheio({ frases: lista(127) }), false);
    assert.equal(cadernoCheio({ frases: lista(128) }), true);
  });

  await t.test('o recado diz o motivo, e o trecho recusado vem antes do limite', () => {
    const nova = { en: 'Friday works.', pt: 'Sexta serve.' };
    const trecho = 'A conta não guarda texto com “data:” colado a uma vírgula nem com “blob:”. ' +
      'Por isso esta frase não foi guardada.';
    assert.equal(recusaDaFrase({ frases: lista(127) }, nova), undefined);
    assert.equal(recusaDaFrase({ frases: lista(128) }, nova),
      'Você já guardou 128 frases, o limite da conta. Retire uma em Frases para guardar outra.');
    assert.equal(recusaDaFrase({ frases: lista(128) }, { ...nova, en: 'blob:x' }), trecho);
  });
});
