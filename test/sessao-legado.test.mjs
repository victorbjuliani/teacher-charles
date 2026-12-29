import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { aplicarLegado, lerLegado } from '../public/legado.js';

const tentativa = { quando: 1_700_000_000_000, rever: 1_700_086_400_000, dias: 1, escuta: false, fala: 1 };
const armazenamento = dados => ({ getItem: chave => dados[chave] ?? null });

test('classificações antigas e índices de cenários e frases migram sem alterar avanço atual', () => {
  const fonte = readFileSync(new URL('../public/conversas.js', import.meta.url), 'utf8');
  const falas = runInNewContext(fonte + '\nfalas', {});
  const dados = { progresso: [{ id: 'cena-atual', versao: 1 }], pendentes: { atual: { versao: 1 } } };
  const antigos = armazenamento({
    'charles.maior': 'true',
    'charles.assunto': 'Reservar um quarto',
    'charles.frases': '[0, 4, 6, 9, 11, 13, 15, 17, 19]',
    'charles.plano': JSON.stringify([[tentativa], [{ ...tentativa, fala: 2 }], [{ ...tentativa, fala: 0 }]])
  });
  const registros = lerLegado(antigos, falas, dados);
  assert.equal(registros.length, 14);
  const novo = aplicarLegado(dados, registros);
  assert.deepEqual(novo.preferencias, { grande: true });
  assert.equal(novo.tema, 'Reservar um quarto');
  assert.deepEqual(novo.frases.map(({ id, origem, en, pt }) => [id, origem, en, pt]),
    [[0, 'cinema'], [4, 'cafe'], [6, 'aeroporto'], [9, 'cinema'], [11, 'cafe'], [13, 'aeroporto'],
      [15, 'cinema'], [17, 'cafe'], [19, 'aeroporto']].map(([i, id]) => ['legado-frase-' + i, id, ...falas[i]]));
  assert.deepEqual(novo.legado, { importado: true, tentativas: [
    { id: 'cinema', ...tentativa }, { id: 'cafe', ...tentativa, fala: 2 }, { id: 'aeroporto', ...tentativa, fala: 0 }
  ] });
  assert.deepEqual(novo.progresso, [{ id: 'cena-atual', versao: 1 }]);
  assert.deepEqual(novo.pendentes, { atual: { versao: 1 } });
  assert.ok(registros.at(-1).rotulo.includes('Quero praticar mais'));
});

test('malformados do legado são descartados antes da prévia', () => {
  const fonte = armazenamento({
    'charles.maior': '"true"',
    'charles.assunto': 'data:audio/example,conteudo-de-teste',
    'charles.frases': '[0, 1, 2, 3, 4, "4", -1, 0.5, 999, 4]',
    'charles.plano': JSON.stringify([[
      null, { ...tentativa, quando: 0.5 }, { ...tentativa, quando: 8.7e15 }, { ...tentativa, quando: -1 },
      { ...tentativa, rever: null }, { ...tentativa, rever: -1 }, { ...tentativa, escuta: false, fala: 3 },
      { ...tentativa, escuta: 'false' }, { ...tentativa, dias: 0 }, { ...tentativa, fala: '1' },
      { ...tentativa, atributoSemContrato: 'Ignorar' }
    ], { ...tentativa }, 'inválido', [tentativa]])
  });
  const falas = [['x'.repeat(401), 'Frase extensa'], ['En', 'blob:sintetico'],
    ['   ', 'Frase sem conteúdo'], ['En', null], ['En válido', 'Pt válido']];
  let registros;
  assert.doesNotThrow(() => { registros = lerLegado(fonte, falas, {}); });
  assert.deepEqual(registros.map(({ valor }) => valor), [
    { id: 'legado-frase-4', en: 'En válido', pt: 'Pt válido', origem: 'cafe' },
    { id: 'cinema', ...tentativa }
  ]);
  assert.doesNotThrow(() => {
    assert.deepEqual(lerLegado(armazenamento({
      'charles.maior': '#', 'charles.frases': '{"0":true}', 'charles.plano': '!'
    }), [], {}), []);
  });
});

test('legado de preferência e tema não substitui valores da conta obtidos antes ou depois da revisão', () => {
  const fonte = armazenamento({
    'charles.maior': 'false', 'charles.assunto': 'Reservar antes',
    'charles.frases': '[0, 1, 2]'
  });
  const falas = [['First', 'Primeira'], ['Second', 'Segunda'], ['Third', 'Terceira']];
  const atual = {
    preferencias: { grande: true, boasVindas: true },
    tema: 'Tema novo',
    frases: [
      { id: 'legado-frase-0', en: 'Preferida', pt: 'Favorita', origem: 'outra' },
      { id: 'outra-frase', en: 'Second', pt: 'Segunda', origem: 'outra' }
    ]
  };
  assert.equal(lerLegado(fonte, falas, atual).length, 3);
  const previa = lerLegado(fonte, falas, {});
  const salvo = aplicarLegado(atual, previa);
  assert.deepEqual(salvo.preferencias, { grande: true, boasVindas: true });
  assert.equal(salvo.tema, 'Tema novo');
  assert.deepEqual(salvo.frases.map(f => f.id), ['legado-frase-0', 'outra-frase', 'legado-frase-2']);
});

test('limites exatos de frases e classificação legada preservam seleções aceitas', () => {
  const frase = n => ({ id: 'frase-' + n, en: 'Example ' + n, pt: 'Exemplo ' + n, origem: 'cinema' });
  const dados = { frases: Array.from({ length: 127 }, (_, n) => frase(n)) };
  const registros = [
    { tipo: 'frase', valor: frase(128) },
    ...Array.from({ length: 512 }, () => ({ tipo: 'tentativa', valor: { id: 'cinema', ...tentativa } }))
  ];
  const salvo = aplicarLegado(structuredClone(dados), registros);
  assert.equal(salvo.frases.length, 128);
  assert.equal(salvo.legado.tentativas.length, 512);
  assert.throws(() => aplicarLegado(structuredClone(dados), [...registros, { tipo: 'frase', valor: frase(129) }]), RangeError);
  assert.throws(() => aplicarLegado(structuredClone(dados), [...registros, registros.at(-1)]), RangeError);
});

test('adapta apenas o formato antigo gravado pelo app e mantém rótulos e valores originais', () => {
  const dataLimite = { ...tentativa, quando: 8.64e15, rever: 8.64e15, escuta: true, dias: 14 };
  const fonte = armazenamento({
    'charles.maior': 'false', 'charles.assunto': 'a'.repeat(400),
    'charles.plano': JSON.stringify([[dataLimite, tentativa], [], []])
  });
  const registros = lerLegado(fonte, [], {});
  assert.equal(registros[0].rotulo, 'Tamanho de letra padrão');
  assert.ok(registros[2].rotulo.includes('Entendi de primeira'));
  assert.ok(registros[3].rotulo.includes('Revisei a fala'));
  const salvo = aplicarLegado({}, registros);
  assert.equal(salvo.tema.length, 400);
  assert.equal(salvo.preferencias.grande, false);
  assert.equal(Object.hasOwn(salvo, 'frases'), false);
  assert.equal(salvo.legado.tentativas[0].dias, 14);
  assert.deepEqual(lerLegado(armazenamento({ 'charles.plano': JSON.stringify({ 0: [tentativa] }) }), [], {}), []);
});

test('dois textos com a mesma frase em só um dos idiomas podem ficar no caderno', () => {
  const primeira = { id: 'existente', en: 'Hello', pt: 'Olá', origem: 'cinema' };
  const novos = [
    { tipo: 'frase', valor: { id: 'nova1', en: 'Hello', pt: 'Oi', origem: 'cinema' } },
    { tipo: 'frase', valor: { id: 'nova2', en: 'Hi', pt: 'Olá', origem: 'cinema' } }
  ];
  const salvo = aplicarLegado({ frases: [primeira] }, novos);
  assert.deepEqual(salvo.frases.map(f => f.id), ['existente', 'nova1', 'nova2']);
  const soTema = aplicarLegado({}, [{ tipo: 'tema', valor: 'Tema escolhido' }]);
  assert.equal(soTema.tema, 'Tema escolhido');
  assert.equal(Object.hasOwn(soTema, 'preferencias'), false);
});
