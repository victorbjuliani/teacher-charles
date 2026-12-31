import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setImmediate, setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { abrirSessao, montarConta } from '../public/sessao.js';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { assentar, ate, corpoSemFim, semResposta, simularRelogio } from './support/relogio.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';

const fonte = Buffer.from(fonteWorker({})).toString('base64');
const { default: worker } = await import('data:text/javascript;base64,' + fonte);

const origem = 'https://charles.example';
const dona = 'conta-dona-sintetica';
const aluna = 'conta-aluna-sintetica';
const migracoes = fileURLToPath(new URL('../drizzle/', import.meta.url));

function fixture(t) {
  const { DB, sqlite } = abrirBancoLocal(migracoes);
  const env = { DB, CHARLES_OWNER_ID: dona };
  t.after(() => sqlite.close());
  let pessoa = dona;
  const chamadas = [], respostas = [], eventos = [], sessoes = [];
  t.after(() => sessoes.forEach(sessao => sessao.fechar()));
  t.mock.method(globalThis, 'fetch', async (url, opcoes) => {
    const { method = 'GET', body, signal, cache } = opcoes;
    assert.equal(url, '/api/conta');
    assert.equal(cache, 'no-store');
    const headers = new Headers(opcoes.headers);
    headers.set('origin', origem);
    if (pessoa) headers.set('oai-authenticated-user-id', pessoa);
    const pedido = new Request(origem + url, { method, body, headers, signal });
    chamadas.push({ method, body, signal });
    const efetuar = () => worker.fetch(pedido, env);
    return respostas.length ? respostas.shift()(efetuar) : efetuar();
  });
  return {
    sqlite, chamadas, respostas, eventos,
    trocar: id => { pessoa = id; },
    async abrir() {
      const sessao = await abrirSessao({
        aoMudar: motivo => eventos.push(['mudou', motivo]),
        aoInvalidar: () => eventos.push(['invalidou']),
        aoErro: (mensagem, repetivel) => eventos.push(['erro', mensagem, repetivel]),
        aoExpirar: () => eventos.push(['expirou'])
      });
      sessoes.push(sessao);
      return sessao;
    }
  };
}

async function esperar(predicado) {
  for (let i = 0; i < 100 && !predicado(); i++) await setTimeout(2);
  assert.ok(predicado(), 'Evento da sessão não chegou');
}

async function concluiu(promessa) {
  const lento = Symbol('sem resposta');
  const resultado = await Promise.race([promessa, setTimeout(150, lento)]);
  assert.notEqual(resultado, lento, 'A ação deveria ter retornado uma decisão');
  return resultado;
}

function suspender(respostas, executar = false) {
  const { promise: terminou, resolve: soltar } = Promise.withResolvers();
  const { promise: pronto, resolve: iniciar } = Promise.withResolvers();
  respostas.push(async efetuar => {
    const resposta = executar ? await efetuar() : undefined;
    iniciar(resposta);
    const substituta = await terminou;
    return substituta ?? resposta ?? efetuar();
  });
  return { pronto, soltar };
}

test('fila congela snapshots, compõe ações rápidas e confirma só a revisão persistida', async t => {
  const { abrir, chamadas, respostas, eventos } = fixture(t);
  const sessao = await abrir();
  assert.equal(sessao.dona, true);
  assert.equal(sessao.podeReverLegado, true);
  const primeira = suspender(respostas, true);
  const rascunho = { tema: 'Tema escolhido' };
  const salvarTema = sessao.salvar(rascunho);
  rascunho.tema = 'Alteração externa';
  await primeira.pronto;
  const copia = sessao.dados;
  const salvarLetra = sessao.salvar({ ...copia, preferencias: { grande: true } });
  copia.tema = 'Outra alteração externa';
  let confirmado = false;
  salvarLetra.then(() => { confirmado = true; });
  await setImmediate();
  assert.equal(confirmado, false);
  assert.equal(chamadas.length, 2);
  assert.deepEqual(sessao.dados, { tema: 'Tema escolhido', preferencias: { grande: true } });
  assert.deepEqual(JSON.parse(sessao.exportar()), {});
  assert.deepEqual(eventos, [['mudou', undefined]]);
  primeira.soltar();
  assert.deepEqual(await concluiu(Promise.all([salvarTema, salvarLetra])), [true, true]);
  const [, put1, put2] = chamadas;
  const um = JSON.parse(put1.body), dois = JSON.parse(put2.body);
  assert.equal(um.conta, sessao.conta);
  assert.equal(um.revisao, 0);
  assert.equal(dois.revisao, 1);
  assert.notEqual(um.operacao, dois.operacao);
  assert.deepEqual(dois.dados, { tema: 'Tema escolhido', preferencias: { grande: true } });
  assert.deepEqual(JSON.parse(sessao.exportar()), dois.dados);
  assert.equal(await sessao.salvar({ ...sessao.dados, tema: 'Depois do ACK' }), true);
});

test('ACK perdido pausa a fila e repete o mesmo UUID, revisão e corpo', async t => {
  const { abrir, chamadas, respostas, sqlite, eventos } = fixture(t);
  const sessao = await abrir();
  respostas.push(async executar => {
    assert.equal((await executar()).status, 200);
    throw new Error('Resposta perdida');
  });
  const primeira = sessao.salvar({ tema: 'Tema confirmado no servidor' });
  const segunda = sessao.salvar({ ...sessao.dados, preferencias: { boasVindas: true } });
  assert.deepEqual(await Promise.all([primeira, segunda]), [false, false]);
  assert.deepEqual(eventos.at(-1), ['erro', 'Ainda não foi salvo.', true]);
  assert.equal(chamadas.length, 2);
  assert.equal(await sessao.salvar({ tema: 'Durante a pausa' }), false);
  assert.deepEqual(JSON.parse(sessao.exportar()), {});
  assert.equal(await sessao.conferir(), true);
  assert.deepEqual(chamadas.map(({ method }) => method), ['GET', 'PUT', 'GET', 'PUT', 'PUT', 'GET']);
  assert.equal(chamadas[1].body, chamadas[3].body);
  assert.equal(JSON.parse(chamadas[4].body).revisao, 1);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 2);
  assert.deepEqual(sessao.dados, { tema: 'Tema confirmado no servidor', preferencias: { boasVindas: true } });
});

test('consulta mais antiga perde validade durante a confirmação do PUT', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir();
  respostas.push(async efetuar => {
    assert.equal((await efetuar()).status, 200);
    throw new Error('ACK perdido');
  });
  assert.equal(await sessao.salvar({ tema: 'Gravado' }), false);
  respostas.push(efetuar => efetuar());
  const retry = suspender(respostas, true);
  const anterior = sessao.conferir();
  await esperar(() => chamadas.length === 4);
  await retry.pronto;
  const recente = sessao.conferir();
  await esperar(() => chamadas.length === 5);
  retry.soltar();
  assert.deepEqual(await Promise.all([anterior, recente]), [false, true]);
  assert.deepEqual(JSON.parse(sessao.exportar()), { tema: 'Gravado' });
});

test('consulta adota a revisão seguinte de outra aba na ausência de gravação local', async t => {
  const { abrir, chamadas } = fixture(t);
  const sessao = await abrir(), vizinha = await abrir();
  assert.equal(await vizinha.salvar({ tema: 'Alterado na outra aba' }), true);
  assert.equal(await sessao.conferir(), true);
  assert.deepEqual(sessao.dados, { tema: 'Alterado na outra aba' });
  assert.deepEqual(chamadas.map(({ method }) => method), ['GET', 'GET', 'PUT', 'GET']);
});

test('erro antes de persistir preserva corpo idêntico no retry', async t => {
  const { abrir, chamadas, respostas } = fixture(t);
  const sessao = await abrir();
  respostas.push(() => { throw new Error('Rede caiu'); });
  assert.equal(await sessao.salvar({ tema: 'Tema' }), false);
  assert.equal(await sessao.repetir(), true);
  assert.equal(chamadas[1].body, chamadas[2].body);
});

test('duas abas e 409 descartam a fila inteira e invalidam ações capturadas', async t => {
  const { abrir, chamadas, eventos } = fixture(t);
  const primeira = await abrir(), segunda = await abrir();
  const geracao = segunda.geracao;
  assert.equal(await primeira.salvar({ tema: 'Primeira aba' }), true);
  const um = segunda.salvar({ tema: 'Segunda aba' });
  const dois = segunda.salvar({ ...segunda.dados, preferencias: { grande: true } });
  assert.deepEqual(await Promise.all([um, dois]), [false, false]);
  await esperar(() => eventos.at(-1)?.[1] === 'recarregada');
  assert.equal(await segunda.salvar({ tema: 'Ação antiga' }, geracao), false);
  assert.deepEqual(segunda.dados, { tema: 'Primeira aba' });
  assert.deepEqual(chamadas.map(({ method }) => method), ['GET', 'GET', 'PUT', 'PUT', 'GET']);
  assert.ok(eventos.some(([nome]) => nome === 'invalidou'));
  assert.deepEqual(eventos.at(-1), ['mudou', 'recarregada']);
});

test('409 com GET indisponível expõe dados vazios até repetir a consulta', async t => {
  const { abrir, chamadas, respostas, eventos } = fixture(t);
  const sessao = await abrir(), vizinha = await abrir();
  assert.equal(await sessao.salvar({ tema: 'Antigo' }), true);
  await vizinha.conferir();
  assert.equal(await vizinha.apagar(), true);
  const invalidadas = eventos.filter(([nome]) => nome === 'invalidou').length;
  respostas.push(executar => executar(), () => new Response(null, { status: 503 }));
  assert.equal(await sessao.salvar({ tema: 'Não deve restaurar' }), false);
  await setImmediate();
  assert.deepEqual(sessao.dados, {});
  assert.deepEqual(JSON.parse(sessao.exportar()), {});
  assert.equal(sessao.dona, false);
  assert.equal(sessao.podeReverLegado, false);
  const antes = chamadas.length;
  assert.equal(await concluiu(sessao.salvar({ tema: 'Durante a recuperação' })), false);
  assert.equal(await concluiu(sessao.apagar()), false);
  assert.equal(chamadas.length, antes);
  assert.equal(await sessao.repetir(), true);
  assert.equal(chamadas.at(-1).method, 'GET');
  assert.deepEqual(sessao.dados, {});
  assert.equal(eventos.filter(([nome]) => nome === 'invalidou').length, invalidadas + 1);
  assert.deepEqual(eventos.at(-1), ['mudou', 'recarregada']);
});

test('retorno à aba adota revisão nova e descarta GET e PUT antigos', async t => {
  const { abrir, respostas, eventos, chamadas } = fixture(t);
  const sessao = await abrir(), vizinha = await abrir();
  const getAntigo = suspender(respostas, true);
  const conferirAntigo = sessao.conferir();
  await getAntigo.pronto;
  const putAntigo = suspender(respostas, true);
  const escrever = sessao.salvar({ tema: 'A apagar' });
  await putAntigo.pronto;
  await vizinha.conferir();
  assert.equal(await vizinha.apagar(), true);
  assert.equal(await concluiu(sessao.conferir()), true);
  assert.equal(await escrever, false);
  putAntigo.soltar();
  getAntigo.soltar();
  assert.equal(await conferirAntigo, false);
  await setImmediate();
  assert.equal(chamadas[3].signal.aborted, true);
  assert.deepEqual(sessao.dados, {});
  assert.deepEqual(JSON.parse(sessao.exportar()), {});
  assert.deepEqual(eventos.at(-2), ['mudou', 'recarregada']);
});

test('GET anterior a um ACK não rebaixa a revisão e a consulta mais recente prevalece', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir();
  const antiga = suspender(respostas, true);
  const primeira = sessao.conferir();
  await antiga.pronto;
  assert.equal(await sessao.salvar({ tema: 'Mais novo' }), true);
  antiga.soltar();
  assert.equal(await primeira, true);
  assert.deepEqual(sessao.dados, { tema: 'Mais novo' });

  const atrasada = suspender(respostas, true);
  const segunda = sessao.conferir();
  await atrasada.pronto;
  assert.equal(await sessao.conferir(), true);
  atrasada.soltar(new Response(null, { status: 401 }));
  assert.equal(await segunda, false);
  assert.ok(sessao.conta);
  assert.equal(await sessao.salvar({ tema: 'Outra gravação' }), true);
  assert.equal(JSON.parse(chamadas.at(-1).body).revisao, 1);
});

test('troca de conta durante PUT cancela a fila, ignora a resposta e reabre vazia', async t => {
  const { abrir, respostas, trocar, eventos, chamadas } = fixture(t);
  const sessao = await abrir();
  const donaAnterior = sessao.conta;
  const antiga = suspender(respostas, true);
  const primeira = sessao.salvar({ tema: 'Tema da dona' });
  const segunda = sessao.salvar({ ...sessao.dados, preferencias: { grande: true } });
  await antiga.pronto;
  trocar(aluna);
  assert.equal(await sessao.conferir(), false);
  assert.deepEqual(await Promise.all([primeira, segunda]), [false, false]);
  antiga.soltar(new Response(null, { status: 401 }));
  await setImmediate();
  assert.equal(eventos.filter(([nome]) => nome === 'expirou').length, 1);
  assert.equal(chamadas[1].signal.aborted, true);
  assert.deepEqual(eventos.at(-1), ['expirou']);
  assert.equal(sessao.conta, undefined);
  assert.equal(sessao.dona, false);
  assert.deepEqual(sessao.dados, {});
  const antes = eventos.length;
  assert.equal(await sessao.salvar({ tema: 'Ação velha' }), false);
  assert.equal(await sessao.repetir(), false);
  assert.equal(eventos.length, antes);
  const nova = await abrir();
  assert.notEqual(nova.conta, donaAnterior);
  assert.equal(nova.dona, false);
  assert.deepEqual(nova.dados, {});
});

test('resposta de mutação de outra conta ou com permissão diferente expira', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  respostas.push(() => Response.json({ conta: 'outra', dona: true, revisao: 1, dados: { tema: 'Outro tema' } }));
  assert.equal(await sessao.salvar({ tema: 'Tema' }), false);
  assert.equal(sessao.conta, undefined);
  const segunda = await abrir();
  respostas.push(() => Response.json({ conta: segunda.conta, dona: false, revisao: 0, dados: {} }));
  assert.equal(await segunda.conferir(), false);
  assert.equal(segunda.dona, false);
});

for (const status of [401, 403]) {
  test(`${status} limpa o estado tanto no GET quanto no PUT`, async t => {
    const { abrir, respostas, eventos } = fixture(t);
    respostas.push(() => new Response(null, { status }));
    const semConta = await abrir();
    assert.equal(semConta.conta, undefined);
    assert.deepEqual(eventos, [['expirou']]);
    const sessao = await abrir();
    assert.equal(await sessao.salvar({ tema: 'Salvo' }), true);
    respostas.push(() => new Response(null, { status }));
    assert.equal(await sessao.salvar({ tema: 'Pendente' }), false);
    assert.deepEqual(sessao.dados, {});
    assert.deepEqual(JSON.parse(sessao.exportar()), {});
    assert.deepEqual(eventos.at(-1), ['expirou']);
  });
}

test('fechar aborta mesmo durante JSON e não aceita o retorno atrasado', async t => {
  const { abrir, respostas, eventos, chamadas } = fixture(t);
  const sessao = await abrir();
  const { promise, resolve } = Promise.withResolvers();
  respostas.push(() => ({ ok: true, json: () => promise }));
  const pendente = sessao.salvar({ tema: 'Pendente' });
  await setImmediate();
  const conta = sessao.conta;
  sessao.fechar();
  assert.equal(await pendente, false);
  assert.equal(chamadas.at(-1).signal.aborted, true);
  resolve({ conta, dona: true, revisao: 1, dados: { tema: 'Atrasado' } });
  await setImmediate();
  assert.deepEqual(sessao.dados, {});
  assert.deepEqual(eventos, [['mudou', undefined]]);
  assert.equal(await sessao.conferir(), false);
  assert.equal(chamadas.length, 2);
});

test('excluir em fila serializa com o PUT ativo, descarta a cauda e bloqueia restauração', async t => {
  const { abrir, respostas, chamadas, eventos } = fixture(t);
  const sessao = await abrir(), vizinha = await abrir();
  const { geracao } = sessao;
  assert.equal(await sessao.salvar({ tema: 'Confirmado antes da exclusão' }), true);
  const antiga = suspender(respostas, true);
  const primeira = sessao.salvar({ tema: 'Anterior' });
  const segunda = sessao.salvar({ ...sessao.dados, preferencias: { grande: true } });
  await antiga.pronto;
  const apagar = sessao.apagar();
  assert.deepEqual(eventos.at(-1), ['invalidou']);
  assert.equal(chamadas.some(({ method }) => method === 'DELETE'), false);
  assert.equal(await concluiu(sessao.apagar()), false);
  assert.equal(await concluiu(sessao.salvar({ tema: 'Ainda apagando' })), false);
  assert.deepEqual(await Promise.all([primeira, segunda]), [false, false]);
  assert.deepEqual(JSON.parse(sessao.exportar()), {});
  assert.deepEqual(sessao.dados, {});
  antiga.soltar();
  assert.equal(await concluiu(apagar), true);
  assert.deepEqual(chamadas.map(({ method }) => method), ['GET', 'GET', 'PUT', 'PUT', 'DELETE']);
  assert.deepEqual(eventos.filter(([nome]) => nome === 'mudou'), [
    ['mudou', undefined], ['mudou', undefined], ['mudou', undefined], ['mudou', 'apagada']
  ]);
  assert.equal(await sessao.salvar({ tema: 'Ação de antes' }, geracao), false);
  await vizinha.conferir();
  assert.deepEqual(vizinha.dados, {});
  assert.equal(vizinha.podeReverLegado, false);
});

test('excluir com PUT pausado repete o corpo incerto antes de enviar DELETE', async t => {
  const { abrir, respostas, chamadas, eventos } = fixture(t);
  const sessao = await abrir();
  respostas.push(async efetuar => {
    assert.equal((await efetuar()).status, 200);
    throw new Error('ACK perdido');
  });
  assert.equal(await sessao.salvar({ tema: 'Confirmado só no servidor' }), false);
  const retry = suspender(respostas, true);
  const apagar = sessao.apagar();
  assert.deepEqual(eventos.at(-1), ['invalidou']);
  await esperar(() => chamadas.length === 3);
  assert.equal((await retry.pronto).status, 200);
  assert.deepEqual(chamadas.map(({ method }) => method), ['GET', 'PUT', 'PUT']);
  assert.equal(chamadas[1].body, chamadas[2].body);
  assert.deepEqual(sessao.dados, {});
  retry.soltar();
  assert.equal(await concluiu(apagar), true);
  assert.equal(chamadas[3].method, 'DELETE');
  assert.equal(JSON.parse(chamadas[3].body).revisao, 1);
  assert.deepEqual(eventos.at(-1), ['mudou', 'apagada']);
  const reaberta = await abrir();
  assert.deepEqual(reaberta.dados, {});
  assert.equal(reaberta.podeReverLegado, false);
});

test('DELETE perdido repete o corpo exato e preserva o veto ao legado após novas sessões', async t => {
  const { abrir, chamadas, respostas, sqlite, eventos } = fixture(t);
  const sessao = await abrir();
  assert.equal(await sessao.salvar({ preferencias: { boasVindas: true } }), true);
  assert.equal(sessao.podeReverLegado, true);
  assert.equal(await sessao.salvar({ legado: { importado: true, tentativas: [{ id: 'cafe', fala: 1 }] } }), true);
  respostas.push(async executar => {
    assert.equal((await executar()).status, 200);
    throw new Error('DELETE sem ACK');
  });
  assert.equal(await sessao.apagar(), false);
  assert.deepEqual(eventos.at(-1), ['erro', 'A exclusão ainda não foi confirmada.', true]);
  assert.equal(sessao.podeReverLegado, false);
  assert.equal(await sessao.repetir(), true);
  assert.deepEqual(eventos.at(-1), ['mudou', 'apagada']);
  assert.equal(chamadas[3].body, chamadas[4].body);
  assert.equal(Object.hasOwn(JSON.parse(chamadas[3].body), 'dados'), false);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 3);
  sessao.fechar();
  const depois = await abrir();
  assert.deepEqual(JSON.parse(depois.exportar()), {});
  assert.equal(depois.podeReverLegado, false);
  assert.equal(await depois.salvar({ preferencias: { grande: true } }), true);
  assert.deepEqual(depois.dados, { preferencias: { grande: true }, legado: { ignorado: true } });
  depois.fechar();
  const recarregada = await abrir();
  assert.equal(recarregada.podeReverLegado, false);
  assert.deepEqual(recarregada.dados, { preferencias: { grande: true }, legado: { ignorado: true } });
});

test('limites reais do servidor rejeitam campos e bytes sem reaplicar a cauda', async t => {
  const { abrir, chamadas, eventos } = fixture(t);
  const sessao = await abrir();
  const geracao = sessao.geracao;
  const gravacao = sessao.salvar({ tema: 'x'.repeat(401) });
  const cauda = sessao.salvar({ tema: 'Ignorar junto após rejeitar' });
  assert.deepEqual(await Promise.all([gravacao, cauda]), [false, false]);
  assert.equal(chamadas.length, 2);
  assert.deepEqual(sessao.dados, {});
  assert.deepEqual(eventos.at(-1), ['erro', 'Não foi possível salvar estes dados. Confira e tente de novo.', false]);
  assert.equal(await sessao.salvar({ tema: 'Obsoleto' }, geracao), false);
  assert.equal(await sessao.salvar({ tema: 'x'.repeat(130 * 1024) }), false);
  assert.deepEqual(eventos.at(-1), ['erro', 'Os dados excedem o tamanho permitido.', false]);
  assert.equal(await sessao.salvar({ tema: 'x'.repeat(400) }), true);
});

test('apagar prossegue após rejeição definitiva de um PUT já em voo', async t => {
  const { abrir, chamadas, respostas } = fixture(t);
  const sessao = await abrir();
  const primeira = suspender(respostas, true);
  const salvar = sessao.salvar({ tema: 'x'.repeat(401) });
  await primeira.pronto;
  const apagar = sessao.apagar();
  primeira.soltar();
  assert.equal(await salvar, false);
  assert.equal(await apagar, true);
  assert.equal(chamadas.at(-1).method, 'DELETE');
  assert.deepEqual(sessao.dados, {});
});

for (const [rotulo, alterar] of [
  ['nulo', () => null],
  ['identificador inválido', valor => ({ ...valor, conta: 123 })],
  ['identificador ausente', valor => ({ ...valor, conta: undefined })],
  ['identificador vazio', valor => ({ ...valor, conta: '' })],
  ['papel malformado', valor => ({ ...valor, dona: 'true' })],
  ['revisão fracionária', valor => ({ ...valor, revisao: 0.5 })],
  ['revisão negativa', valor => ({ ...valor, revisao: -1 })],
  ['dados em array', valor => ({ ...valor, dados: [] })],
  ['dados nulos', valor => ({ ...valor, dados: null })],
  ['dados como texto', valor => ({ ...valor, dados: 'texto' })]
]) {
  test('GET rejeita envelope com ' + rotulo, async t => {
    const { abrir, respostas, eventos } = fixture(t);
    respostas.push(() => Response.json(alterar({ conta: 'conta', dona: true, revisao: 0, dados: {} })));
    const sessao = await abrir();
    assert.equal(sessao.conta, undefined);
    assert.equal(sessao.podeReverLegado, false);
    assert.equal(eventos.at(-1)?.[0], 'erro');
    assert.equal(await sessao.repetir(), true);
    assert.ok(sessao.conta);
  });
}

test('ACK com revisão incorreta não descarta o corpo e a resposta 5xx também permite repetir', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir();
  respostas.push(() => new Response(null, { status: 503 }));
  assert.equal(await sessao.salvar({ tema: 'Tema' }), false);
  respostas.push(() => Response.json({ conta: sessao.conta, dona: true, revisao: 3, dados: { tema: 'Falso ACK' } }));
  assert.equal(await sessao.repetir(), false);
  assert.deepEqual(JSON.parse(sessao.exportar()), {});
  assert.equal(await sessao.repetir(), true);
  assert.equal(chamadas[1].body, chamadas[2].body);
  assert.equal(chamadas[2].body, chamadas[3].body);
  assert.deepEqual(sessao.dados, { tema: 'Tema' });
});

test('cada conferência respondida é avisada, e a que falha ou troca de conta não é', async t => {
  const { respostas, eventos, trocar } = fixture(t);
  let conferidas = 0;
  const sessao = await abrirSessao({
    aoMudar() {}, aoErro: mensagem => eventos.push(mensagem), aoExpirar: () => eventos.push('expirou'),
    aoConferir() { conferidas++; }
  });
  t.after(() => sessao.fechar());
  assert.equal(conferidas, 1);
  respostas.push(() => new Response(null, { status: 503 }));
  assert.equal(await sessao.conferir(), false);
  assert.equal(conferidas, 1);
  assert.equal(await sessao.conferir(), true);
  assert.equal(conferidas, 2);
  trocar(aluna);
  assert.equal(await sessao.conferir(), false);
  assert.equal(conferidas, 2);
  assert.equal(eventos.at(-1), 'expirou');
});

test('fechamento torna exclusão inelegível e PUT ainda sem envio não atravessa DELETE', async t => {
  const { abrir, chamadas } = fixture(t);
  const sessao = await abrir();
  const salvar = sessao.salvar({ tema: 'Ainda sem envio' });
  const apagar = sessao.apagar();
  assert.equal(await salvar, false);
  assert.equal(await apagar, true);
  assert.deepEqual(chamadas.map(({ method }) => method), ['GET', 'DELETE']);
  sessao.fechar();
  assert.equal(await concluiu(sessao.apagar()), false);
  assert.equal(chamadas.length, 2);
});

test('erro ao preparar snapshot avisa e não envia nem dados cíclicos nem arrays', async t => {
  const { abrir, eventos, chamadas } = fixture(t);
  const sessao = await abrir();
  const dados = {};
  dados.ciclo = dados;
  assert.equal(await sessao.salvar(dados), false);
  assert.deepEqual(eventos.at(-1), ['erro', 'Não foi possível preparar os dados para salvar.', false]);
  eventos.length = 0;
  assert.equal(await sessao.salvar([]), false);
  assert.deepEqual(eventos.at(-1), ['erro', 'Não foi possível preparar os dados para salvar.', false]);
  assert.deepEqual(chamadas.map(({ method }) => method), ['GET']);
});

class No {
  constructor(tipo, foco) {
    this.tipo = tipo;
    // Fora da impressão: uma comparação que falha percorreria a árvore sem fim.
    Object.defineProperties(this, {
      foco: { value: foco },
      ownerDocument: { get: () => globalThis.document },
      pai: { value: undefined, writable: true }
    });
    this.filhos = [];
    this.ouvintes = {};
    this.textContent = '';
  }
  get isConnected() { return Boolean(this.raiz || this.pai?.isConnected); }
  set innerHTML(_) { assert.fail('A tela deve montar textos e elementos sem HTML interpolado'); }
  append(no) { this.filhos.push(no); if (typeof no === 'object') no.pai = this; }
  prepend(no) { this.append(no); this.filhos.unshift(this.filhos.pop()); }
  remove() {
    if (!this.pai) return;
    if (this.contains(this.foco.atual)) this.foco.atual = this.foco.corpo;
    this.pai.filhos.splice(this.pai.filhos.indexOf(this), 1);
    this.pai = undefined;
  }
  setAttribute(chave, valor) { this[chave] = valor; }
  addEventListener(tipo, fn) { this.ouvintes[tipo] = fn; }
  click() {
    if (!this.disabled && !this.pai?.hidden) return this.ouvintes.click?.();
  }
  focus() { if (!this.disabled) this.foco.atual = this; }
  contains(alvo) {
    return this === alvo || this.filhos.some(no => typeof no === 'object' && no.contains(alvo));
  }
}

function montar(t, sessao, armazenamento = new Map(), catalogo = {
  falas: [['Can I book a room?', 'Posso reservar um quarto?']]
}) {
  const foco = {};
  foco.corpo = new No('body', foco);
  const raiz = new No('main', foco);
  raiz.raiz = true;
  const registro = [], avisos = [];
  const criar = tipo => new No(tipo, foco);
  const globais = { document: { body: foco.corpo, createElement: criar, get activeElement() { return foco.atual; } }, localStorage: {
    getItem(chave) { registro.push(chave); return armazenamento.get(chave) ?? null; }
  }, ...catalogo };
  for (const [chave, valor] of Object.entries(globais)) {
    const anterior = Object.getOwnPropertyDescriptor(globalThis, chave);
    Object.defineProperty(globalThis, chave, { configurable: true, value: valor });
    t.after(() => anterior ? Object.defineProperty(globalThis, chave, anterior) : delete globalThis[chave]);
  }
  const remover = montarConta(raiz, sessao, aviso => avisos.push(aviso));
  function descendentes(no) {
    return [no, ...no.filhos.filter(f => typeof f === 'object').flatMap(descendentes)];
  }
  const todos = () => descendentes(raiz);
  return { foco, registro, avisos, remover, todos, achar: texto => todos().find(no => no.textContent === texto) };
}

test('não consulta legado de aluna e ao sair da tela remove todos os controles', async t => {
  const { abrir, trocar } = fixture(t);
  trocar(aluna);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.assunto', 'Assunto sintético']]));
  assert.equal(Boolean(tela.achar('Revisar registros')), false);
  assert.ok(tela.todos().some(no => /Se a opção estiver disponível.*conferir a clareza da fala/.test(no.textContent)));
  assert.equal(Boolean(tela.achar('Ignorar importação')), false);
  assert.deepEqual(tela.registro, []);
  tela.remover();
  assert.equal(tela.todos().length, 1);
});

test('a dona revisa texto literal e importa só os itens marcados, uma única vez', async t => {
  const { abrir, chamadas, respostas } = fixture(t);
  const sessao = await abrir();
  const armazenamento = new Map([
    ['charles.plano', JSON.stringify([[{ quando: 0, escuta: true, fala: 1, dias: 1, rever: 1 }], [], []])],
    ['charles.assunto', '<tema de exemplo>'],
    ['charles.frases', '[0, 0, -1, 84, "0"]']
  ]);
  const originais = [...armazenamento];
  const tela = montar(t, sessao, armazenamento);
  assert.deepEqual(tela.registro, []);
  assert.equal(tela.foco.atual.tipo, 'h1');
  const revisar = tela.achar('Revisar registros');
  revisar.focus();
  await revisar.click();
  const marcar = tela.todos().filter(({ tipo }) => tipo === 'input');
  assert.equal(marcar.length, 3);
  assert.equal(tela.foco.atual, marcar[0]);
  assert.ok(tela.todos().some(no => no.filhos.includes(' Tema guardado: <tema de exemplo>')));
  const importar = tela.achar('Importar selecionados');
  const ignorar = tela.achar('Ignorar importação');
  assert.deepEqual(importar.pai.filhos, [importar, ignorar]);
  importar.click();
  const estado = tela.achar('Marque os registros que quer importar.');
  assert.equal(estado.role, 'status');
  assert.equal(estado.pai, importar.pai.pai);
  assert.equal(chamadas.length, 2);
  marcar[1].checked = true;
  marcar[1].ouvintes.change();
  assert.equal(estado.textContent, '');
  const envio = suspender(respostas, true);
  importar.focus();
  importar.click();
  await envio.pronto;
  importar.click();
  tela.achar('Ignorar importação').click();
  assert.equal(chamadas.length, 3);
  envio.soltar();
  await esperar(() => tela.avisos.at(-1) === 'Registros importados.');
  assert.equal(tela.foco.atual, tela.achar('Conta e priva\u00adcidade'));
  assert.equal(Boolean(tela.achar('Importar selecionados')), false);
  assert.deepEqual([...armazenamento], originais);
  assert.deepEqual(sessao.dados, {
    frases: [{ id: 'legado-frase-0', en: 'Can I book a room?', pt: 'Posso reservar um quarto?', origem: 'cinema' }],
    legado: { importado: true, tentativas: [] }
  });
  assert.equal(sessao.podeReverLegado, false);
});

test('prévia e importação preservam texto, índice e origem das 27 frases clássicas', async t => {
  const { abrir } = fixture(t);
  const sessao = await abrir();
  const fonte = nome => readFileSync(new URL('../public/' + nome, import.meta.url), 'utf8');
  const { falas, desafios } = runInNewContext(fonte('conversas.js') + '\n' + fonte('plano.js') +
    '\n({ falas, desafios })');
  assert.equal(falas.length, 21);
  assert.equal(desafios.length, 6);
  const indices = Array.from({ length: 27 }, (_, i) => i);
  const origens = [
    'cinema', 'cinema', 'cinema', 'cafe', 'cafe', 'cafe', 'aeroporto', 'aeroporto', 'aeroporto',
    'cinema', 'cinema', 'cafe', 'cafe', 'aeroporto', 'aeroporto',
    'cinema', 'cinema', 'cafe', 'cafe', 'aeroporto', 'aeroporto',
    'cinema', 'cinema', 'cafe', 'cafe', 'aeroporto', 'aeroporto'
  ];
  const catalogo = [...falas, ...desafios];
  const esperado = indices.map(i => {
    const [en, pt] = catalogo[i];
    return { id: 'legado-frase-' + i, en, pt, origem: origens[i] };
  });
  const tela = montar(t, sessao, new Map([['charles.frases', JSON.stringify([...indices, 27])]]),
    { falas, desafios });
  await tela.achar('Revisar registros').click();
  const linhas = tela.todos().filter(({ tipo }) => tipo === 'label');
  assert.deepEqual(linhas.map(linha => linha.filhos[1]), esperado.map(({ en, pt }) => ' ' + en + ' / ' + pt));
  linhas.forEach(linha => { linha.filhos[0].checked = true; });
  await tela.achar('Importar selecionados').click();
  await esperar(() => tela.avisos.at(-1) === 'Registros importados.');
  assert.deepEqual(sessao.dados.frases, esperado);
});

test('ignorar é explícito, dispensa leitura e fica salvo em outro carregamento', async t => {
  const { abrir } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.assunto', 'Tema anterior']]));
  const exportar = tela.achar('Baixar meus dados');
  exportar.focus();
  await tela.achar('Ignorar importação').click();
  assert.equal(tela.foco.atual, exportar);
  assert.deepEqual(tela.registro, []);
  assert.equal(tela.avisos.at(-1), 'Importação descartada.');
  assert.deepEqual(sessao.dados, { legado: { ignorado: true } });
  const nova = await abrir();
  assert.equal(nova.podeReverLegado, false);
});

test('catálogo legado opcional com vazio e leitura impedida oferece a escolha de ignorar', async t => {
  const { abrir } = fixture(t);
  const sessao = await abrir();
  const mapa = new Map();
  const tela = montar(t, sessao, mapa);
  const revisar = tela.achar('Revisar registros');
  mapa.get = () => { throw new Error('Armazenamento indisponível'); };
  await revisar.click();
  assert.equal(tela.avisos.at(-1), 'Este navegador não permitiu ler os registros anteriores.');
  assert.equal(tela.achar('Revisar registros'), revisar);
  mapa.get = Map.prototype.get;
  revisar.focus();
  await revisar.click();
  const vazio = tela.achar('Nenhum registro disponível para importar neste navegador.');
  assert.equal(vazio.tabIndex, -1);
  assert.equal(tela.foco.atual, vazio);
  assert.ok(tela.achar('Ignorar importação'));
});

for (const [rotulo, registros] of [['vazia', []], ['preenchida', [['charles.assunto', 'Exemplo de tema']]]]) {
  for (const destino of ['Baixar meus dados', 'Ignorar importação', 'body após desabilitar', 'body sem foco inicial']) {
    test('revisão de lista ' + rotulo + ' respeita o foco em ' + destino, async t => {
      const { abrir, respostas } = fixture(t);
      const sessao = await abrir();
      const tela = montar(t, sessao, new Map(registros));
      const revisar = tela.achar('Revisar registros');
      const corpo = tela.foco.corpo;
      const espera = suspender(respostas);
      (destino === 'body sem foco inicial' ? corpo : revisar).focus();
      const abertura = revisar.click();
      await espera.pronto;
      const focoDuranteEspera = destino.startsWith('body') ? corpo : tela.achar(destino);
      focoDuranteEspera.focus();
      espera.soltar();
      await abertura;

      const resultado = registros.length
        ? tela.todos().find(no => no.tipo === 'input')
        : tela.achar('Nenhum registro disponível para importar neste navegador.');
      assert.ok(resultado);
      assert.equal(tela.foco.atual, destino === 'body após desabilitar' ? resultado : focoDuranteEspera);
    });
  }
}

const avisoConferencia = 'Não foi possível conferir a conta. Tente de novo.';
const avisoLeitura = 'Este navegador não permitiu ler os registros anteriores.';

// A consulta fica presa para a pessoa poder mudar de controle antes da falha.
async function revisarComFalha(t, caminho, focoInicial, duranteEspera) {
  const contexto = fixture(t);
  const sessao = await contexto.abrir();
  const mapa = new Map([['charles.frases', '[0]']]);
  const tela = montar(t, sessao, mapa);
  const revisar = tela.achar('Revisar registros');
  const corpo = tela.foco.corpo;
  if (caminho === 'leitura') mapa.get = () => { throw new Error('Armazenamento indisponível'); };
  const espera = suspender(contexto.respostas);
  (focoInicial === 'body' ? corpo : revisar).focus();
  const abertura = revisar.click();
  await espera.pronto;
  // O Chrome devolve o foco ao body quando o botão é desabilitado.
  corpo.focus();
  const resposta = await duranteEspera({ tela, revisar, corpo });
  espera.soltar(resposta ?? (caminho === 'conferência' ? new Response(null, { status: 503 }) : undefined));
  await abertura;
  return { ...contexto, sessao, tela, revisar, corpo };
}

for (const caminho of ['conferência', 'leitura']) {
  for (const destino of ['body após desabilitar', 'body sem foco inicial', 'o próprio botão',
    'Baixar meus dados', 'Ignorar importação']) {
    test('falha na ' + caminho + ' respeita o foco em ' + destino, async t => {
      let esperado;
      const { tela, revisar, eventos } = await revisarComFalha(t, caminho,
        destino === 'body sem foco inicial' ? 'body' : 'revisar', ({ tela, revisar, corpo }) => {
          if (destino === 'o próprio botão') tela.foco.atual = revisar;
          else if (!destino.startsWith('body')) tela.achar(destino).focus();
          esperado = destino === 'body sem foco inicial' ? corpo :
            destino.startsWith('body') || destino === 'o próprio botão' ? revisar : tela.achar(destino);
        });
      assert.equal(tela.foco.atual, esperado);
      assert.equal(revisar.disabled, false);
      assert.equal(tela.achar('Revisar registros'), revisar);
      if (caminho === 'conferência') {
        assert.deepEqual(eventos.at(-1), ['erro', avisoConferencia, true]);
        assert.deepEqual(tela.registro, []);
      } else assert.equal(tela.avisos.at(-1), avisoLeitura);
    });
  }

  test('falha na ' + caminho + ' não devolve o foco a uma conta desmontada', async t => {
    const { tela, corpo } = await revisarComFalha(t, caminho, 'revisar', ({ tela }) => tela.remover());
    assert.equal(tela.foco.atual, corpo);
    assert.deepEqual(tela.avisos, []);
    assert.deepEqual(tela.registro, []);
  });

  test('revisão com ' + caminho + ' preparada para falhar não recebe foco se a conta trocar', async t => {
    const { tela, corpo, eventos } = await revisarComFalha(t, caminho, 'revisar',
      () => Response.json({ conta: 'outra-conta-sintetica', dona: false, revisao: 0, dados: {} }));
    assert.deepEqual(eventos.at(-1), ['expirou']);
    assert.equal(tela.foco.atual, corpo);
    assert.deepEqual(tela.avisos, []);
    assert.deepEqual(tela.registro, []);
  });
}

test('conferência concluída sem revisão disponível não puxa o foco para o botão', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  const revisar = tela.achar('Revisar registros');
  const corpo = tela.foco.corpo;
  const atrasada = suspender(respostas, true);
  revisar.focus();
  const abertura = revisar.click();
  await atrasada.pronto;
  corpo.focus();
  assert.equal(await sessao.salvar({ legado: { ignorado: true } }), true);
  atrasada.soltar();
  await abertura;
  assert.equal(tela.foco.atual, corpo);
  assert.deepEqual(tela.registro, []);
});

test('troca de conta e desmontagem invalidam revisar, importar e excluir já visíveis', async t => {
  const { abrir, trocar, chamadas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.assunto', 'Tema da conta anterior']]));
  const revisar = tela.achar('Revisar registros');
  await revisar.click();
  tela.todos().find(({ tipo }) => tipo === 'input').checked = true;
  const ignorar = tela.achar('Ignorar importação');
  const importar = tela.achar('Importar selecionados');
  tela.achar('Apagar meus dados').click();
  const excluir = tela.achar('Apagar da conta');
  trocar(aluna);
  assert.equal(await sessao.conferir(), false);
  const leituras = tela.registro.length;
  await revisar.ouvintes.click();
  ignorar.click();
  importar.click();
  excluir.click();
  assert.equal(tela.registro.length, leituras);
  assert.equal(chamadas.length, 3);
  tela.remover();
  assert.equal(tela.todos().length, 1);
});

test('cancelar exclusão repõe foco, confirmar uma vez e exportar JSON confirmado', async t => {
  const { abrir, chamadas, respostas } = fixture(t);
  const sessao = await abrir();
  assert.equal(await sessao.salvar({ tema: 'Confirmado' }), true);
  const tela = montar(t, sessao);
  let blob;
  t.mock.method(URL, 'createObjectURL', arquivo => { blob = arquivo; return 'blob:sintetico'; });
  let revogada;
  t.mock.method(URL, 'revokeObjectURL', url => { revogada = url; });
  let baixou;
  t.mock.method(No.prototype, 'click', function () {
    if (this.tipo === 'a') { baixou = this.download; return; }
    if (!this.disabled && !this.pai?.hidden) return this.ouvintes.click?.();
  });
  await tela.achar('Baixar meus dados').click();
  assert.equal(blob.type, 'application/json');
  assert.deepEqual(JSON.parse(await blob.text()), { tema: 'Confirmado' });
  assert.equal(baixou, 'teacher-charles.json');
  await esperar(() => revogada === 'blob:sintetico');

  const excluir = tela.achar('Apagar meus dados');
  const cancelar = tela.achar('Cancelar');
  const confirmar = tela.achar('Apagar da conta');
  await confirmar.ouvintes.click();
  assert.equal(chamadas.length, 3);
  excluir.click();
  assert.equal(tela.foco.atual, cancelar);
  assert.equal(excluir.pai.hidden, true);
  cancelar.click();
  assert.equal(tela.foco.atual, excluir);
  assert.equal(excluir.pai.hidden, false);
  assert.equal(chamadas.length, 3);
  excluir.click();
  const atrasada = suspender(respostas, true);
  const apagar = confirmar.click();
  assert.equal(excluir.pai.hidden, false);
  assert.equal(tela.foco.atual.tipo, 'h1');
  await atrasada.pronto;
  confirmar.ouvintes.click();
  assert.equal(chamadas.filter(c => c.method === 'DELETE').length, 1);
  atrasada.soltar();
  await apagar;
  assert.equal(tela.avisos.at(-1), 'Dados apagados da conta.');
});

test('revisão do legado confirma novamente a dona antes de ler o armazenamento', async t => {
  const { abrir, trocar, eventos } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.assunto', 'Tema reservado']]));
  trocar(aluna);
  await tela.achar('Revisar registros').click();
  assert.deepEqual(tela.registro, []);
  assert.deepEqual(eventos.at(-1), ['expirou']);
  assert.equal(Boolean(tela.achar('Importar selecionados')), false);
});

test('dona pode voltar à revisão se a confirmação de conta cair na rede', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.assunto', 'Tema anterior']]));
  const revisar = tela.achar('Revisar registros');
  respostas.push(() => { throw new Error('Rede caiu'); });
  await revisar.click();
  assert.deepEqual(tela.registro, []);
  assert.equal(revisar.disabled, false);
  await revisar.click();
  assert.ok(tela.achar('Importar selecionados'));
});

test('erros HTTP com envelope válido continuam sem autorização ou ACK', async t => {
  const { abrir, respostas } = fixture(t);
  respostas.push(() => Response.json({ conta: 'opaca', dona: true, revisao: 0, dados: {} }, { status: 503 }));
  const prematura = await abrir();
  assert.equal(prematura.conta, undefined);
  const sessao = await abrir();
  respostas.push(() => Response.json({ conta: sessao.conta, dona: true, revisao: 1, dados: {} }, { status: 503 }));
  assert.equal(await sessao.salvar({}), false);
});

test('fechar invalida GET pendente mesmo sem consulta posterior', async t => {
  const { abrir, respostas, eventos } = fixture(t);
  const sessao = await abrir();
  const atrasada = suspender(respostas, true);
  const conferir = sessao.conferir();
  await atrasada.pronto;
  sessao.fechar();
  atrasada.soltar(new Response(null, { status: 401 }));
  assert.equal(await conferir, false);
  assert.deepEqual(eventos, [['mudou', undefined]]);
});

test('aluna que exclui e cria uma preferência não escreve marcador de legado', async t => {
  const { abrir, trocar, chamadas } = fixture(t);
  trocar(aluna);
  const sessao = await abrir();
  assert.equal(await sessao.apagar(), true);
  assert.equal(await sessao.salvar({ preferencias: { grande: true } }), true);
  assert.deepEqual(JSON.parse(chamadas.at(-1).body).dados, { preferencias: { grande: true } });
});

test('não anuncia sucesso de importação sem ACK e conserva seleção para tentar de novo', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.assunto', 'Tema antigo']]));
  await tela.achar('Revisar registros').click();
  const campo = tela.todos().find(({ tipo }) => tipo === 'input');
  campo.checked = true;
  respostas.push(() => { throw new Error('Rede indisponível'); });
  tela.achar('Importar selecionados').click();
  await setImmediate();
  assert.deepEqual(tela.avisos, []);
  assert.equal(campo.checked, true);
  assert.ok(tela.achar('Importar selecionados'));
  assert.equal(await sessao.repetir(), true);
  assert.deepEqual(sessao.dados, { tema: 'Tema antigo', legado: { importado: true, tentativas: [] } });
});

test('formato 415 é uma rejeição definitiva e novo snapshot pode ser enviado', async t => {
  const { abrir, respostas, chamadas, eventos } = fixture(t);
  const sessao = await abrir();
  respostas.push(() => new Response(null, { status: 415 }));
  assert.equal(await sessao.salvar({ tema: 'Formato não aceito' }), false);
  assert.equal(eventos.at(-1)?.[2], false);
  assert.equal(await sessao.salvar({ tema: 'Nova tentativa' }), true);
  assert.deepEqual(JSON.parse(chamadas.at(-1).body).dados, { tema: 'Nova tentativa' });
});

test('abrir a revisão funciona antes de carregar o catálogo de frases', async t => {
  const { abrir } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.assunto', 'Tema anterior'], ['charles.frases', '[0, 21]']]));
  delete globalThis.falas;
  await tela.achar('Revisar registros').click();
  assert.equal(tela.todos().filter(({ tipo }) => tipo === 'input').length, 1);
});

test('ao desmontar durante um ACK de importação nenhum aviso da tela antiga reaparece', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.assunto', 'Tema anterior']]));
  await tela.achar('Revisar registros').click();
  tela.todos().find(({ tipo }) => tipo === 'input').checked = true;
  const atraso = suspender(respostas, true);
  tela.achar('Importar selecionados').click();
  await atraso.pronto;
  tela.remover();
  atraso.soltar();
  await esperar(() => sessao.dados.legado?.importado && JSON.parse(sessao.exportar()).legado?.importado);
  assert.deepEqual(tela.avisos, []);
});

test('tentar de novo em duplo clique compartilha um único envio pendente', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir();
  respostas.push(() => { throw new Error('Rede'); });
  assert.equal(await sessao.salvar({ tema: 'Tema' }), false);
  const atraso = suspender(respostas, true);
  const repeticao = sessao.repetir();
  const outra = sessao.repetir();
  await atraso.pronto;
  assert.equal(chamadas.length, 3);
  atraso.soltar();
  assert.deepEqual(await Promise.all([repeticao, outra]), [true, true]);
});

test('ui obsoleta após exclusão não revela, importa, confirma ou exporta dados', async t => {
  const { abrir, chamadas } = fixture(t);
  const sessao = await abrir();
  assert.equal(await sessao.salvar({ tema: 'Tema confirmado' }), true);
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  const revisar = tela.achar('Revisar registros');
  await revisar.click();
  const importar = tela.achar('Importar selecionados');
  tela.todos().find(({ tipo }) => tipo === 'input').checked = true;
  tela.achar('Apagar meus dados').click();
  const confirmar = tela.achar('Apagar da conta');
  const exportar = tela.achar('Baixar meus dados');
  const baixar = t.mock.method(URL, 'createObjectURL', () => 'blob:teste');
  assert.equal(await sessao.apagar(), true);
  const realizadas = chamadas.length;
  await exportar.click();
  await confirmar.click();
  await revisar.click();
  await importar.click();
  assert.equal(chamadas.length, realizadas);
  assert.equal(baixar.mock.callCount(), 0);
  assert.deepEqual(tela.avisos, []);
});

test('ui revalida o acesso antes do download e ignora um controle já desmontado', async t => {
  const { abrir, chamadas, trocar } = fixture(t);
  const sessao = await abrir();
  assert.equal(await sessao.salvar({ tema: 'Tema confirmado' }), true);
  const tela = montar(t, sessao);
  const exportar = tela.achar('Baixar meus dados');
  const baixar = t.mock.method(URL, 'createObjectURL', () => 'blob:teste');
  trocar(aluna);
  await exportar.click();
  assert.equal(baixar.mock.callCount(), 0);
  const realizadas = chamadas.length;
  tela.remover();
  await exportar.click();
  assert.equal(chamadas.length, realizadas);
});

test('download resolve PUT incerto antes de expor dados excluídos em outra aba', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir();
  assert.equal(await sessao.salvar({ tema: 'Já salvo' }), true);
  const vizinha = await abrir();
  respostas.push(() => { throw new Error('PUT sem confirmação'); });
  assert.equal(await sessao.salvar({ tema: 'Alteração pendente' }), false);
  const incerto = chamadas.at(-1).body;
  assert.equal(await vizinha.apagar(), true);
  const tela = montar(t, sessao);
  const baixar = t.mock.method(URL, 'createObjectURL', () => 'blob:teste');
  await tela.achar('Baixar meus dados').click();
  assert.equal(baixar.mock.callCount(), 0);
  assert.deepEqual(chamadas.slice(-3).map(({ method }) => method), ['GET', 'PUT', 'GET']);
  assert.equal(chamadas.at(-2).body, incerto);
  assert.deepEqual(sessao.dados, {});
  assert.equal(sessao.podeReverLegado, false);
});

test('prévia resolve PUT incerto antes de ler legado ignorado em outra aba', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir(), vizinha = await abrir();
  respostas.push(() => { throw new Error('PUT sem confirmação'); });
  assert.equal(await sessao.salvar({ tema: 'Alteração pendente' }), false);
  const incerto = chamadas.at(-1).body;
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  assert.equal(await vizinha.salvar({ legado: { ignorado: true } }), true);
  await tela.achar('Revisar registros').click();
  assert.deepEqual(tela.registro, []);
  assert.deepEqual(chamadas.slice(-3).map(({ method }) => method), ['GET', 'PUT', 'GET']);
  assert.equal(chamadas.at(-2).body, incerto);
  assert.deepEqual(sessao.dados, { legado: { ignorado: true } });
  assert.equal(sessao.podeReverLegado, false);
});

async function perderAck(sessao, respostas) {
  respostas.push(async efetuar => {
    assert.equal((await efetuar()).status, 200);
    throw new Error('ACK perdido');
  });
  assert.equal(await sessao.salvar({ tema: 'Tema sintético' }), false);
}

function suspenderAckDoReenvio(respostas) {
  respostas.push(efetuar => efetuar());
  return suspender(respostas, true);
}

test('download confere a exclusão confirmada enquanto o ACK do reenvio está em trânsito', async t => {
  const { abrir, chamadas, respostas } = fixture(t);
  const sessao = await abrir(), vizinha = await abrir();
  await perderAck(sessao, respostas);
  const incerto = chamadas.at(-1).body;
  const tela = montar(t, sessao);
  const baixar = t.mock.method(URL, 'createObjectURL', () => 'blob:teste');
  const ack = suspenderAckDoReenvio(respostas);
  const download = tela.achar('Baixar meus dados').click();
  assert.equal((await ack.pronto).status, 200);
  assert.equal(chamadas.at(-1).body, incerto);
  assert.equal(await vizinha.conferir(), true);
  assert.equal(await vizinha.apagar(), true);
  ack.soltar();
  await concluiu(download);
  assert.equal(baixar.mock.callCount(), 0);
  assert.equal(chamadas.at(-1).method, 'GET');
  assert.deepEqual(sessao.dados, {});
});

test('prévia confere a decisão de ignorar confirmada enquanto o ACK do reenvio está em trânsito', async t => {
  const { abrir, chamadas, respostas } = fixture(t);
  const sessao = await abrir(), vizinha = await abrir();
  await perderAck(sessao, respostas);
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  const ack = suspenderAckDoReenvio(respostas);
  const previa = tela.achar('Revisar registros').click();
  assert.equal((await ack.pronto).status, 200);
  assert.equal(await vizinha.conferir(), true);
  assert.equal(await vizinha.salvar({ ...vizinha.dados, legado: { ignorado: true } }), true);
  ack.soltar();
  await concluiu(previa);
  assert.deepEqual(tela.registro, []);
  assert.equal(chamadas.at(-1).method, 'GET');
  assert.equal(sessao.podeReverLegado, false);
});

for (const acao of ['Baixar meus dados', 'Revisar registros']) {
  test(`${acao} aguarda nova conferência se a conta mudar com o ACK em trânsito`, async t => {
    const { abrir, respostas, trocar, eventos } = fixture(t);
    const sessao = await abrir();
    await perderAck(sessao, respostas);
    const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
    const baixar = t.mock.method(URL, 'createObjectURL', () => 'blob:teste');
    const ack = suspenderAckDoReenvio(respostas);
    const pendente = tela.achar(acao).click();
    assert.equal((await ack.pronto).status, 200);
    trocar(aluna);
    ack.soltar();
    await concluiu(pendente);
    assert.deepEqual(eventos.at(-1), ['expirou']);
    assert.deepEqual(tela.registro, []);
    assert.equal(baixar.mock.callCount(), 0);
    assert.deepEqual(sessao.dados, {});
  });

  test(`${acao} pode tentar de novo se o GET após o ACK falhar`, async t => {
    const { abrir, chamadas, respostas, eventos } = fixture(t);
    const sessao = await abrir();
    await perderAck(sessao, respostas);
    const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
    const baixar = t.mock.method(URL, 'createObjectURL', () => 'blob:teste');
    const botao = tela.achar(acao);
    const ack = suspenderAckDoReenvio(respostas);
    const pendente = botao.click();
    assert.equal((await ack.pronto).status, 200);
    respostas.push(() => { throw new Error('Rede indisponível'); });
    ack.soltar();
    await concluiu(pendente);
    assert.deepEqual(eventos.at(-1), ['erro', 'Não foi possível conferir a conta. Tente de novo.', true]);
    assert.equal(baixar.mock.callCount(), 0);
    assert.deepEqual(tela.registro, []);
    const feitas = chamadas.length;
    await concluiu(botao.click());
    assert.deepEqual(chamadas.slice(feitas).map(({ method }) => method), ['GET']);
    if (acao === 'Baixar meus dados') {
      assert.equal(baixar.mock.callCount(), 1);
      assert.deepEqual(JSON.parse(await baixar.mock.calls[0].arguments[0].text()), { tema: 'Tema sintético' });
    } else {
      assert.ok(tela.achar('Importar selecionados'));
    }
  });
}

test('GET após reenvio não repete nem descarta uma nova gravação com ACK em trânsito', async t => {
  const { abrir, chamadas, respostas } = fixture(t);
  const sessao = await abrir();
  await perderAck(sessao, respostas);
  respostas.push(efetuar => efetuar(), efetuar => efetuar());
  const get = suspender(respostas);
  const conferida = sessao.conferir();
  await concluiu(get.pronto);
  const ack = suspender(respostas, true);
  const dados = { tema: 'Alteração posterior' };
  const gravacao = sessao.salvar(dados);
  try {
    assert.equal((await ack.pronto).status, 200);
    get.soltar();
    assert.equal(await concluiu(conferida), false);
    assert.deepEqual(chamadas.slice(2).map(({ method }) => method), ['GET', 'PUT', 'GET', 'PUT']);
    assert.deepEqual(sessao.dados, dados);
  } finally {
    get.soltar();
    ack.soltar();
  }
  assert.equal(await concluiu(gravacao), true);
  assert.equal(await sessao.conferir(), true);
  assert.deepEqual(JSON.parse(sessao.exportar()), dados);
});

test('GET iniciado após reenvio não sobrescreve a gravação confirmada enquanto espera', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  await perderAck(sessao, respostas);
  respostas.push(efetuar => efetuar(), efetuar => efetuar());
  const get = suspender(respostas, true);
  const conferida = sessao.conferir();
  assert.equal((await concluiu(get.pronto)).status, 200);
  const dados = { tema: 'Alteração confirmada depois da leitura' };
  assert.equal(await sessao.salvar(dados), true);
  get.soltar();
  assert.equal(await conferida, true);
  assert.deepEqual(JSON.parse(sessao.exportar()), dados);
});

test('revisão ainda incerta impede download e prévia até confirmar o PUT', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir();
  respostas.push(async efetuar => {
    assert.equal((await efetuar()).status, 200);
    throw new Error('ACK perdido');
  });
  assert.equal(await sessao.salvar({ tema: 'Gravado' }), false);
  const incerto = chamadas.at(-1).body;
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  const baixar = t.mock.method(URL, 'createObjectURL', () => 'blob:teste');
  const perderConfirmacao = () => respostas.push(efetuar => efetuar(),
    () => { throw new Error('Rede indisponível'); });
  perderConfirmacao();
  await tela.achar('Baixar meus dados').click();
  assert.equal(baixar.mock.callCount(), 0);
  assert.equal(chamadas.at(-1).body, incerto);
  perderConfirmacao();
  await tela.achar('Revisar registros').click();
  assert.deepEqual(tela.registro, []);
  assert.equal(chamadas.at(-1).body, incerto);
  await tela.achar('Baixar meus dados').click();
  assert.equal(baixar.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(sessao.exportar()), { tema: 'Gravado' });
  await tela.achar('Revisar registros').click();
  assert.deepEqual(tela.registro, ['charles.maior', 'charles.assunto', 'charles.frases', 'charles.plano']);
});

test('ui obsoleta desconectada não revisa nem decide a importação', async t => {
  const { abrir, chamadas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  const revisar = tela.achar('Revisar registros');
  await revisar.click();
  const ignorar = tela.achar('Ignorar importação');
  tela.remover();
  const realizadas = chamadas.length;
  await revisar.click();
  await ignorar.click();
  assert.equal(chamadas.length, realizadas);
});

test('a marca importada na mesma sessão impede revisar uma segunda vez', async t => {
  const { abrir, chamadas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  const revisar = tela.achar('Revisar registros');
  await tela.achar('Ignorar importação').click();
  const realizadas = chamadas.length;
  await revisar.click();
  assert.equal(chamadas.length, realizadas);
  assert.deepEqual(tela.registro, []);
});

test('a consulta antes de revisar é invalidada se a tela sair ou a marca mudar enquanto espera', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  const revisar = tela.achar('Revisar registros');
  const atrasada = suspender(respostas, true);
  const revisarAtrasada = revisar.click();
  await atrasada.pronto;
  assert.equal(await sessao.salvar({ legado: { ignorado: true } }), true);
  atrasada.soltar();
  await revisarAtrasada;
  assert.deepEqual(tela.registro, []);
});

test('a consulta antes de revelar registros não lê após desmontagem durante o GET', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao, new Map([['charles.frases', '[0]']]));
  const atrasada = suspender(respostas, true);
  const pendente = tela.achar('Revisar registros').click();
  await atrasada.pronto;
  tela.remover();
  atrasada.soltar();
  await pendente;
  assert.deepEqual(tela.registro, []);
});

test('seleção acima do limite de tentativas avisa sem enviar a conta', async t => {
  const { abrir, chamadas } = fixture(t);
  const sessao = await abrir();
  const tentativas = Array.from({ length: 513 }, () => ({ quando: 1, rever: 2, dias: 1, escuta: false, fala: 1 }));
  const tela = montar(t, sessao, new Map([['charles.plano', JSON.stringify([tentativas, [], []])]]));
  await tela.achar('Revisar registros').click();
  for (const campo of tela.todos().filter(({ tipo }) => tipo === 'input')) campo.checked = true;
  tela.achar('Importar selecionados').click();
  assert.equal(tela.avisos.at(-1), 'Selecione menos registros para respeitar o limite da conta.');
  assert.equal(chamadas.length, 2);
});

test('não anuncia exclusão quando o servidor não confirmou', async t => {
  const { abrir, respostas } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao);
  tela.achar('Apagar meus dados').click();
  respostas.push(() => { throw new Error('Sem ACK'); });
  await tela.achar('Apagar da conta').click();
  assert.deepEqual(tela.avisos, []);
});

test('exportação ignora download se a tela for desmontada durante a revalidação', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir();
  assert.equal(await sessao.salvar({ tema: 'Tema confirmado' }), true);
  const tela = montar(t, sessao);
  const baixar = t.mock.method(URL, 'createObjectURL', () => 'blob:teste');
  const atraso = suspender(respostas, true);
  const exportar = tela.achar('Baixar meus dados');
  const pendente = exportar.click();
  await atraso.pronto;
  tela.remover();
  atraso.soltar();
  await pendente;
  assert.equal(baixar.mock.callCount(), 0);
  const realizadas = chamadas.length;
  await exportar.click();
  assert.equal(chamadas.length, realizadas);
});

test('DELETE rejeitado definitivamente mantém o snapshot confirmado e permite nova exclusão', async t => {
  const { abrir, respostas, eventos } = fixture(t);
  const sessao = await abrir();
  assert.equal(await sessao.salvar({ tema: 'Dado confirmado' }), true);
  respostas.push(() => new Response(null, { status: 400 }));
  assert.equal(await concluiu(sessao.apagar()), false);
  assert.deepEqual(sessao.dados, { tema: 'Dado confirmado' });
  assert.equal(eventos.at(-1)?.[2], false);
  assert.equal(await sessao.apagar(), true);
});

test('repetir uma falha de consulta com a fila vazia faz novo GET', async t => {
  const { abrir, respostas, chamadas } = fixture(t);
  const sessao = await abrir();
  respostas.push(() => { throw new Error('Rede indisponível'); });
  assert.equal(await sessao.conferir(), false);
  assert.equal(await sessao.repetir(), true);
  assert.deepEqual(chamadas.map(({ method }) => method), ['GET', 'GET', 'GET']);
});

test('a conta abre com o caderno e separa as seções sem cartões', async t => {
  const { abrir } = fixture(t);
  const sessao = await abrir();
  const tela = montar(t, sessao);
  const titulo = tela.achar('Conta e priva\u00adcidade');
  assert.equal(titulo['aria-label'], 'Conta e privacidade');
  const topo = titulo.pai;
  assert.equal(topo.className, 'perfil-topo');
  assert.equal(topo.filhos[0].className, 'object object-3');
  assert.equal(topo.filhos[0]['aria-hidden'], 'true');
  const pagina = topo.pai;
  assert.equal(pagina.className, 'perfil-pagina conta-pagina');
  assert.deepEqual(pagina.filhos.slice(1).map(no => no.className), ['perfil-bloco', 'perfil-bloco', 'perfil-bloco']);
  assert.equal(tela.achar('Baixar meus dados').className, 'principal conta-exportar');
  assert.equal(tela.achar('Apagar meus dados').className, 'simples');
  assert.equal(tela.achar('Cancelar').pai.pai.className, 'conta-confirmacao');
  assert.equal(tela.achar('Cancelar').pai.pai.hidden, true);
});

const falhaConsulta = ['erro', 'Não foi possível conferir a conta. Tente de novo.', true];
const naoSalvo = ['erro', 'Ainda não foi salvo.', true];
const exclusaoIncerta = ['erro', 'A exclusão ainda não foi confirmada.', true];
const dadosNovos = { tema: 'Tema sintético' };
const gravacoes = [
  { metodo: 'PUT', falha: naoSalvo, fim: ['mudou', undefined], final: dadosNovos, gravar: sessao => sessao.salvar(dadosNovos) },
  { metodo: 'DELETE', falha: exclusaoIncerta, fim: ['mudou', 'apagada'], final: {}, gravar: sessao => sessao.apagar() }
];

function acompanhar(promessa) {
  const estado = { concluiu: false };
  promessa.then(valor => Object.assign(estado, { concluiu: true, valor }));
  return estado;
}

// Uma gravação de partida deixa a revisão em 1. Os eventos dela saem da lista.
async function comDados(t) {
  const f = fixture(t);
  const relogio = simularRelogio(t);
  const sessao = await f.abrir();
  assert.equal(await sessao.salvar({ tema: 'Anterior' }), true);
  f.eventos.length = 0;
  return { ...f, relogio, sessao, ultimoSinal: () => f.chamadas.at(-1).signal };
}

test('abertura sem resposta vira falha repetível aos 20 s, sem encerrar a sessão', async t => {
  const { abrir, respostas, chamadas, eventos } = fixture(t);
  const relogio = simularRelogio(t);
  respostas.push(() => semResposta(chamadas.at(-1).signal));
  const abertura = abrir();
  const estado = acompanhar(abertura);
  await relogio.avancar(19_999);
  assert.equal(estado.concluiu, false);
  assert.deepEqual(eventos, []);
  assert.equal(chamadas[0].signal.aborted, false);
  await relogio.avancar(1);
  assert.equal(estado.concluiu, true);
  assert.deepEqual(eventos, [falhaConsulta]);
  assert.equal(chamadas[0].signal.aborted, true);
  assert.equal(relogio.armados, 0);
  const sessao = await abertura;
  assert.equal(sessao.conta, undefined);
  assert.equal(await sessao.repetir(), true);
  assert.equal(chamadas[1].signal.aborted, false);
  assert.ok(sessao.conta);
  assert.deepEqual(eventos, [falhaConsulta, ['mudou', undefined]]);
  assert.equal(await sessao.salvar(dadosNovos), true);
});

test('conferência sem resposta mantém os dados confirmados e a próxima responde', async t => {
  const { respostas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
  respostas.push(() => semResposta(ultimoSinal()));
  const estado = acompanhar(sessao.conferir());
  await relogio.avancar(19_999);
  assert.equal(estado.concluiu, false);
  assert.deepEqual(eventos, []);
  await relogio.avancar(1);
  assert.deepEqual(estado, { concluiu: true, valor: false });
  assert.deepEqual(eventos, [falhaConsulta]);
  assert.deepEqual(sessao.dados, { tema: 'Anterior' });
  assert.equal(await sessao.conferir(), true);
  assert.deepEqual(eventos, [falhaConsulta]);
});

for (const { metodo, falha, fim, final, gravar } of gravacoes) {
  for (const gravou of [false, true]) {
    test(`${metodo} sem resposta ${gravou ? 'depois' : 'antes'} de gravar repete o mesmo corpo após o prazo`, async t => {
      const { sqlite, respostas, chamadas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
      const chegou = Promise.withResolvers();
      respostas.push(async efetuar => {
        const signal = ultimoSinal();
        if (gravou) assert.equal((await efetuar()).status, 200);
        chegou.resolve();
        return semResposta(signal);
      });
      const estado = acompanhar(gravar(sessao));
      await chegou.promise;
      const envio = chamadas.at(-1);
      assert.equal(envio.method, metodo);
      eventos.length = 0;
      await relogio.avancar(19_999);
      assert.equal(estado.concluiu, false);
      assert.deepEqual(eventos, []);
      assert.equal(envio.signal.aborted, false);
      await relogio.avancar(1);
      assert.deepEqual(estado, { concluiu: true, valor: false });
      assert.deepEqual(eventos, [falha]);
      assert.equal(envio.signal.aborted, true);
      assert.equal(relogio.armados, 0);
      assert.notDeepEqual(JSON.parse(sessao.exportar()), dadosNovos);
      const antes = chamadas.length;
      assert.equal(await sessao.repetir(), true);
      assert.equal(chamadas.length, antes + 1);
      assert.equal(chamadas.at(-1).method, metodo);
      assert.equal(chamadas.at(-1).body, envio.body);
      assert.ok(JSON.parse(envio.body).operacao);
      assert.deepEqual(eventos, [falha, fim]);
      assert.deepEqual(JSON.parse(sessao.exportar()), final);
      assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 2);
    });
  }

  test(`${metodo} que recebe o cabeçalho e não termina o corpo também vence aos 20 s`, async t => {
    const { respostas, chamadas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
    respostas.push(() => corpoSemFim(ultimoSinal()));
    const estado = acompanhar(gravar(sessao));
    await assentar();
    eventos.length = 0;
    await relogio.avancar(19_999);
    assert.equal(estado.concluiu, false);
    assert.deepEqual(eventos, []);
    await relogio.avancar(1);
    assert.deepEqual(estado, { concluiu: true, valor: false });
    assert.deepEqual(eventos, [falha]);
    assert.equal(relogio.armados, 0);
    const { body } = chamadas.at(-1);
    assert.equal(await sessao.repetir(), true);
    assert.equal(chamadas.at(-1).body, body);
    assert.deepEqual(JSON.parse(sessao.exportar()), final);
  });

  for (const status of [200, 401, 409, 413]) {
    test(`${metodo} respondido com ${status} depois do prazo não muda nada`, async t => {
      const { respostas, chamadas, eventos, relogio, sessao } = await comDados(t);
      const atrasada = suspender(respostas, true);
      const estado = acompanhar(gravar(sessao));
      assert.equal((await atrasada.pronto).status, 200);
      eventos.length = 0;
      await relogio.avancar(20_000);
      assert.deepEqual(estado, { concluiu: true, valor: false });
      assert.deepEqual(eventos, [falha]);
      const { conta, geracao } = sessao, antes = chamadas.length, exportado = sessao.exportar();
      atrasada.soltar(status === 200 ? undefined : new Response(null, { status }));
      await assentar();
      assert.deepEqual(eventos, [falha]);
      assert.equal(chamadas.length, antes);
      assert.deepEqual([sessao.conta, sessao.geracao, sessao.exportar()], [conta, geracao, exportado]);
      assert.equal(await sessao.repetir(), true);
      assert.deepEqual(eventos, [falha, fim]);
    });
  }
}

test('leitura que recebe o cabeçalho e não termina o corpo também vence aos 20 s', async t => {
  const { respostas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
  respostas.push(() => corpoSemFim(ultimoSinal()));
  const estado = acompanhar(sessao.conferir());
  await relogio.avancar(19_999);
  assert.equal(estado.concluiu, false);
  assert.deepEqual(eventos, []);
  await relogio.avancar(1);
  assert.deepEqual(estado, { concluiu: true, valor: false });
  assert.deepEqual(eventos, [falhaConsulta]);
  assert.equal(relogio.armados, 0);
  assert.equal(await sessao.conferir(), true);
});

const chamadasComPrazo = [
  { metodo: 'GET', falha: falhaConsulta, agir: sessao => sessao.conferir(), repetir: sessao => sessao.conferir() },
  ...gravacoes.map(({ metodo, falha, gravar }) => ({ metodo, falha, agir: gravar, repetir: sessao => sessao.repetir() }))
];
for (const { metodo, falha, agir, repetir } of chamadasComPrazo) {
  test(`${metodo} com cabeçalho aos 15 s e corpo parado vence aos 20 s contados do pedido`, async t => {
    const { respostas, chamadas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
    const cabecalho = Promise.withResolvers();
    respostas.push(() => cabecalho.promise);
    const antes = chamadas.length;
    const estado = acompanhar(agir(sessao));
    await assentar();
    assert.equal(chamadas.length, antes + 1);
    const envio = chamadas.at(-1);
    assert.equal(envio.method, metodo);
    eventos.length = 0;
    await relogio.avancar(15_000);
    const resposta = corpoSemFim(ultimoSinal());
    cabecalho.resolve(resposta);
    await assentar();
    assert.equal(resposta.bodyUsed, true, 'A leitura do corpo deveria ter começado aos 15 s');
    await relogio.avancar(4_999);
    assert.equal(estado.concluiu, false);
    assert.deepEqual(eventos, []);
    assert.equal(envio.signal.aborted, false);
    await relogio.avancar(1);
    assert.deepEqual(estado, { concluiu: true, valor: false });
    assert.deepEqual(eventos, [falha]);
    assert.equal(envio.signal.aborted, true);
    assert.equal(relogio.armados, 0);
    assert.equal(await repetir(sessao), true);
    assert.equal(chamadas.length, antes + 2);
    assert.equal(chamadas.at(-1).method, metodo);
    assert.equal(chamadas.at(-1).body, envio.body);
  });
}

for (const status of [200, 401]) {
  test(`leitura respondida com ${status} depois do prazo não muda nada`, async t => {
    const { respostas, eventos, relogio, sessao } = await comDados(t);
    const { conta } = sessao;
    const atrasada = suspender(respostas);
    const estado = acompanhar(sessao.conferir());
    await atrasada.pronto;
    await relogio.avancar(20_000);
    assert.deepEqual(estado, { concluiu: true, valor: false });
    assert.deepEqual(eventos, [falhaConsulta]);
    atrasada.soltar(status === 200
      ? Response.json({ conta, dona: true, revisao: 2, dados: { tema: 'Atrasado' } })
      : new Response(null, { status }));
    await assentar();
    assert.deepEqual(eventos, [falhaConsulta]);
    assert.equal(sessao.conta, conta);
    assert.deepEqual(sessao.dados, { tema: 'Anterior' });
    assert.equal(await sessao.conferir(), true);
  });
}

test('leitura e gravação respondidas aos 19.999 ms valem e não deixam temporizador', async t => {
  const { respostas, chamadas, eventos, relogio, sessao } = await comDados(t);
  for (const { agir, evento } of [
    { agir: () => sessao.conferir(), evento: [] },
    { agir: () => sessao.salvar(dadosNovos), evento: [['mudou', undefined]] },
    { agir: () => sessao.apagar(), evento: [['invalidou'], ['mudou', 'apagada']] }
  ]) {
    eventos.length = 0;
    const lenta = suspender(respostas, true);
    const acao = agir();
    await lenta.pronto;
    assert.equal(relogio.armados, 1);
    await relogio.avancar(19_999);
    lenta.soltar();
    assert.equal(await acao, true);
    assert.equal(relogio.armados, 0);
    await relogio.avancar(20_000);
    assert.equal(chamadas.at(-1).signal.aborted, false);
    assert.deepEqual(eventos, evento);
  }
});

test('falha, conflito, rejeição e perda de acesso antes do prazo não deixam temporizador', async t => {
  const conflito = ['erro', 'Os dados mudaram em outra aba. Confira o que ficou salvo.', false];
  const rejeitada = ['erro', 'Não foi possível salvar estes dados. Confira e tente de novo.', false];
  const excedida = ['erro', 'Os dados excedem o tamanho permitido.', false];
  const casos = [
    ['GET', 'rede', falhaConsulta], ['GET', 503, falhaConsulta], ['GET', 401, ['expirou']], ['GET', 403, ['expirou']],
    ...gravacoes.flatMap(({ metodo, falha }) => [
      [metodo, 'rede', falha], [metodo, 503, falha], [metodo, 401, ['expirou']], [metodo, 403, ['expirou']],
      [metodo, 409, conflito], [metodo, 400, rejeitada], [metodo, 413, excedida], [metodo, 415, rejeitada]
    ])
  ];
  for (const [metodo, status, esperado] of casos) await t.test(`${metodo} ${status}`, async t => {
    const { respostas, eventos, relogio, sessao } = await comDados(t);
    respostas.push(() => {
      if (status === 'rede') throw new Error('Rede indisponível');
      return new Response(null, { status });
    });
    const acao = metodo === 'GET' ? sessao.conferir() : gravacoes.find(item => item.metodo === metodo).gravar(sessao);
    assert.equal(await acao, false);
    // O conflito ainda confere a conta antes de terminar.
    if (status === 409) await ate(() => eventos.at(-1)?.[1] === 'recarregada', 'A conta não foi conferida');
    await assentar();
    assert.equal(relogio.armados, 0);
    const avisos = () => eventos.filter(([nome]) => nome === 'erro' || nome === 'expirou');
    assert.deepEqual(avisos(), [esperado]);
    await relogio.avancar(20_000);
    assert.deepEqual(avisos(), [esperado]);
  });
});

test('fechar durante a espera encerra sem aviso, na leitura e na gravação', async t => {
  for (const { nome, agir } of [
    { nome: 'GET', agir: sessao => sessao.conferir() },
    ...gravacoes.map(({ metodo, gravar }) => ({ nome: metodo, agir: gravar }))
  ]) for (const surdo of [false, true]) await t.test(`${nome}${surdo ? ' que ignora o aborto' : ''}`, async t => {
    const { respostas, chamadas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
    respostas.push(() => surdo ? new Promise(() => {}) : semResposta(ultimoSinal()));
    const estado = acompanhar(agir(sessao));
    await relogio.avancar(10_000);
    eventos.length = 0;
    sessao.fechar();
    await assentar();
    assert.equal(chamadas.at(-1).signal.aborted, true);
    if (!surdo) {
      assert.deepEqual(estado, { concluiu: true, valor: false });
      assert.equal(relogio.armados, 0);
    }
    await relogio.avancar(20_000);
    assert.deepEqual(estado, { concluiu: true, valor: false });
    assert.equal(relogio.armados, 0);
    assert.deepEqual(eventos, []);
  });
});

test('gravação invalidada por dados novos durante a espera não gera aviso no prazo', async t => {
  const { abrir, respostas, chamadas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
  const vizinha = await abrir();
  respostas.push(() => semResposta(ultimoSinal()));
  const estado = acompanhar(sessao.salvar({ tema: 'A descartar' }));
  await assentar();
  const envio = chamadas.at(-1);
  assert.equal(await vizinha.salvar({ tema: 'Outra aba' }), true);
  assert.equal(await vizinha.salvar({ tema: 'Outra aba de novo' }), true);
  assert.equal(await sessao.conferir(), true);
  assert.equal(envio.signal.aborted, true);
  await assentar();
  assert.deepEqual(estado, { concluiu: true, valor: false });
  assert.equal(relogio.armados, 0);
  eventos.length = 0;
  await relogio.avancar(20_000);
  assert.deepEqual(eventos, []);
  assert.deepEqual(sessao.dados, { tema: 'Outra aba de novo' });
});

test('consulta substituída por outra vence em silêncio', async t => {
  const { respostas, chamadas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
  respostas.push(() => semResposta(ultimoSinal()));
  const antiga = acompanhar(sessao.conferir());
  await relogio.avancar(5_000);
  const { signal } = chamadas.at(-1);
  assert.equal(await sessao.conferir(), true);
  await relogio.avancar(15_000);
  assert.equal(signal.aborted, true);
  assert.deepEqual(antiga, { concluiu: true, valor: false });
  assert.deepEqual(eventos, []);
});

test('a fila inteira pausa no prazo e a nova tentativa segue na ordem', async t => {
  const { respostas, chamadas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
  respostas.push(() => semResposta(ultimoSinal()));
  const primeira = acompanhar(sessao.salvar(dadosNovos));
  const segunda = acompanhar(sessao.salvar({ ...dadosNovos, preferencias: { grande: true } }));
  await relogio.avancar(20_000);
  assert.deepEqual([primeira, segunda], [{ concluiu: true, valor: false }, { concluiu: true, valor: false }]);
  assert.deepEqual(eventos, [naoSalvo]);
  assert.equal(await sessao.repetir(), true);
  const [envio, repetido, seguinte] = chamadas.slice(-3).map(({ body }) => body);
  assert.equal(repetido, envio);
  assert.equal(JSON.parse(seguinte).revisao, 2);
  assert.deepEqual(JSON.parse(sessao.exportar()), { ...dadosNovos, preferencias: { grande: true } });
});

test('excluir com um PUT sem resposta espera o prazo e repete o PUT antes do DELETE', async t => {
  const { respostas, chamadas, eventos, relogio, sessao, ultimoSinal } = await comDados(t);
  respostas.push(() => semResposta(ultimoSinal()));
  acompanhar(sessao.salvar(dadosNovos));
  await assentar();
  const { body } = chamadas.at(-1);
  const exclusao = acompanhar(sessao.apagar());
  await relogio.avancar(20_000);
  assert.deepEqual(exclusao, { concluiu: true, valor: false });
  assert.deepEqual(eventos, [['invalidou'], naoSalvo]);
  assert.equal(await sessao.repetir(), true);
  assert.deepEqual(chamadas.slice(-2).map(({ method }) => method), ['PUT', 'DELETE']);
  assert.equal(chamadas.at(-2).body, body);
  assert.deepEqual(eventos.at(-1), ['mudou', 'apagada']);
  assert.deepEqual(sessao.dados, {});
});
