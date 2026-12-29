import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preferirRetornoOral, validarRetornoOral } from '../public/retorno-oral.js';

const frase = 'I need an aisle seat.';
const sugestao = { tipo: 'dica', trecho: 'aisle seat', dica: 'Em aisle, o s é mudo.' };
const clara = { tipo: 'clara' };

test('retorno oral valida uma confirmação sem edição e reduz os dados ao necessário', () => {
  assert.deepEqual(validarRetornoOral(frase, 'fala', { ...sugestao, alternativa: 'window seat' }), sugestao);
  assert.deepEqual(validarRetornoOral(frase, 'fala', { ...clara, dica: 'Texto irrelevante' }), clara);
  assert.equal(validarRetornoOral(frase, 'editada', sugestao), null);
  assert.equal(validarRetornoOral(frase, 'escrita', sugestao), null);
  assert.equal(validarRetornoOral({ texto: frase }, 'fala', clara), null);
  assert.equal(validarRetornoOral('   ', 'fala', clara), null);
  assert.equal(validarRetornoOral(frase, 'fala'), null);
  assert.equal(validarRetornoOral(frase, 'fala', { ...sugestao, tipo: 'duvida' }), null);
  assert.equal(validarRetornoOral(frase, 'fala', { ...sugestao, trecho: 'window seat' }), null);
  assert.equal(validarRetornoOral(frase, 'fala', { ...sugestao, trecho: 'Aisle seat' }), null);
});

test('retorno oral exige conteúdo nos dois campos e respeita os limites do serviço', () => {
  const tamanhoMaximo = { tipo: 'dica', trecho: 'x'.repeat(120), dica: 'a'.repeat(240) };
  assert.deepEqual(validarRetornoOral(tamanhoMaximo.trecho, 'fala', tamanhoMaximo), tamanhoMaximo);
  for (const trecho of [7, null, [], '', '...', 'x'.repeat(121)]) {
    assert.equal(validarRetornoOral(`I said ${trecho}.`, 'fala', { ...sugestao, trecho }), null);
  }
  for (const dica of [7, null, [], '', '...', 'x'.repeat(241)]) {
    assert.equal(validarRetornoOral(frase, 'fala', { ...sugestao, dica }), null);
  }
});

test('retorno oral conserva a primeira dica concreta e preserva a observação se a próxima faltar', () => {
  assert.deepEqual(preferirRetornoOral(undefined, clara), clara);
  assert.deepEqual(preferirRetornoOral(clara, null), clara);
  assert.deepEqual(preferirRetornoOral(clara, sugestao), sugestao);
  assert.deepEqual(preferirRetornoOral(sugestao, { ...sugestao, dica: 'Outra dica' }), sugestao);
  assert.deepEqual(preferirRetornoOral(sugestao, clara), sugestao);
});
