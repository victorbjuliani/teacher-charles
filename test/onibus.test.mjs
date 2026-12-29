import assert from 'node:assert/strict';
import test from 'node:test';
import { avaliar } from '../public/avaliar.js';
import { cenas } from '../public/cenas.js';
import { registrar, resumir } from '../public/evolucao.js';
import { iniciarGuiada, registrarGuiada, transitarGuiada } from '../public/guiada-evidencia.js';

const cena = cenas.find(item => item.id === 'onibus-centro');

test('virada aceita a linha oito nas duas ordens, com ou sem artigo', () => {
  for (const frase of [
    "I'll take the 8 bus.",
    "I’ll catch the number eight bus.",
    'I need the eight bus.',
    'Number 8 bus.',
    'The eight bus.',
    '8 bus.',
    'The bus 8.',
    'The bus number eight.',
    'Bus eight, please.',
    "I'll catch the number eight.",
    'Eight.'
  ]) {
    assert.equal(avaliar(cena, 'virada', frase).estado, 'avancar', frase);
  }
});

test('confirmação aceita a linha oito seguida do destino', () => {
  for (const frase of [
    'I’ll take the number 8 bus downtown.',
    "I'll take the 8 bus to the city centre.",
    "I'll catch bus 8 to the city centre.",
    'The number eight bus to the city center.',
    'Number 8 bus downtown.',
    'Eight bus downtown.',
    'The bus number eight downtown.',
    'Bus eight to city centre.',
    "I'll catch number 8 to the city center.",
    'Number eight downtown.'
  ]) {
    assert.deepEqual(avaliar(cena, 'confirmacao', frase), {
      estado: 'avancar', feedback: cena.desfecho, estrategia: false, copia: false
    }, frase);
  }
});

test('virada pede esclarecimento se a linha não foi identificada sem ambiguidade', () => {
  for (const frase of [
    'The six bus.',
    'Bus number 6.',
    'The 18 bus.',
    'The bus.',
    'The number bus.',
    'Downtown.',
    'Vou pegar o ônibus oito.',
    "I won't take the 8 bus.",
    'The eight bus?',
    'Should I take the 8 bus?',
    'The 8 bus or the 6 bus.',
    'The number eight bus. The number six bus.'
  ]) {
    assert.equal(avaliar(cena, 'virada', frase).estado, 'esclarecer', frase);
  }
});

test('confirmação pede esclarecimento se falta a linha ou o destino, ou se há conflito', () => {
  for (const frase of [
    'The 6 bus downtown.',
    'Bus number six to the city centre.',
    'Number six downtown.',
    'The 80 bus downtown.',
    'The number eight bus.',
    "I'll take the 8 bus to the airport.",
    'The bus downtown.',
    'The number bus downtown.',
    'Eight downtown.',
    'Vou pegar o ônibus oito para o centro.',
    "I’ll take the eight bus to the city centre or the airport.",
    'The 8 bus downtown. The 6 bus downtown.',
    "I won't take the eight bus downtown.",
    'The number 8 bus downtown?',
    'Can I take bus 8 downtown?'
  ]) {
    assert.equal(avaliar(cena, 'confirmacao', frase).estado, 'esclarecer', frase);
  }
});

test('usa a correção explícita sem reaproveitar a linha ou o destino anterior', () => {
  assert.equal(avaliar(cena, 'virada', "The 6 bus. Actually, I'll take the eight bus.").estado, 'avancar');
  assert.equal(avaliar(cena, 'virada', 'The 8 bus. Actually, the 6 bus.').estado, 'esclarecer');
  assert.equal(avaliar(cena, 'confirmacao', 'The 6 bus downtown. Actually, the eight bus downtown.').estado, 'avancar');
  assert.equal(avaliar(cena, 'confirmacao', 'The 8 bus downtown. Actually, the eight bus.').estado, 'esclarecer');
  assert.equal(avaliar(cena, 'confirmacao', 'The 8 bus downtown. Actually, the 6 bus downtown.').estado, 'esclarecer');
});

test('as três etapas exigem dados próprios e a cópia da abertura não resolve a tarefa', () => {
  const abertura = avaliar(cena, 'abertura', 'I’d like to go downtown.');
  const virada = avaliar(cena, 'virada', "I'll take the 8 bus.");
  const confirmacao = avaliar(cena, 'confirmacao', 'The number eight bus downtown.');
  assert.deepEqual([abertura.estado, virada.estado, confirmacao.estado], ['avancar', 'avancar', 'avancar']);
  assert.deepEqual([abertura.copia, virada.copia, confirmacao.copia], [false, false, false]);
  assert.equal(confirmacao.feedback, cena.desfecho);
  assert.equal(avaliar(cena, 'abertura', 'The number eight bus downtown.').estado, 'esclarecer');
  assert.equal(avaliar(cena, 'confirmacao', "I'll take the 8 bus.").estado, 'esclarecer');

  const modelo = cena.exemplo.en;
  const copia = avaliar(cena, 'abertura', modelo);
  assert.equal(copia.estado, 'avancar');
  assert.equal(copia.copia, true);
  assert.equal(avaliar(cena, 'abertura', cena.abertura.en).estado, 'esclarecer');
  for (const etapa of ['virada', 'confirmacao']) {
    const resultado = avaliar(cena, etapa, modelo);
    assert.equal(resultado.estado, 'esclarecer');
    assert.equal(resultado.copia, true);
  }
});

test('na revisão guiada, repetir o modelo marca cópia mesmo quando a tarefa é resolvida', () => {
  const trem = cenas.find(item => item.id === 'trem-oxford');
  const primeiraFala = new Date(2026, 11, 28, 12).getTime();
  const revisao = new Date(2026, 11, 31, 12).getTime();
  const dados = registrar({}, trem, {
    id: trem.id, versao: trem.versao, quando: primeiraFala, escuta: 'primeira', modo: 'fala',
    resolveu: true, apoio: false, estrategia: false, copia: false, inedita: true
  }, cenas);
  const inicio = iniciarGuiada(dados, cena, { cenas });
  const falar = (estado, texto) => transitarGuiada(estado, {
    tipo: 'responder', etapa: estado.etapa, modo: 'fala', texto, quando: revisao
  }, { avaliar });

  for (const [abertura, copia] of [['I’d like to go downtown.', false], [cena.exemplo.en, true]]) {
    const virada = falar(inicio, abertura);
    assert.equal(falar(virada, cena.exemplo.en).etapa, 'virada');
    const confirmacao = falar(virada, 'The eight bus.');
    assert.equal(falar(confirmacao, cena.exemplo.en).etapa, 'confirmacao');
    const desfecho = falar(confirmacao, 'The eight bus downtown.');
    assert.deepEqual(desfecho.feedback, { estado: 'avancar', feedback: cena.desfecho });
    assert.equal(desfecho.resultado.resolveu, true);
    assert.equal(desfecho.resultado.copia, copia);
    const progresso = registrarGuiada(dados, desfecho, { cenas });
    assert.equal(resumir(progresso, cenas, cena.habilidade, revisao).autonomia, !copia);
  }
});
