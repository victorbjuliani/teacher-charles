import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';
import { iniciarGuiada, transitarGuiada, salvarPendenciaGuiada, registrarGuiada } from '../public/guiada-evidencia.js';

async function abrirConta(t) {
  const fonte = Buffer.from(fonteWorker({})).toString('base64');
  const { default: worker } = await import('data:text/javascript;base64,' + fonte);
  const { DB, sqlite } = abrirBancoLocal(fileURLToPath(new URL('../drizzle/', import.meta.url)));
  t.after(() => sqlite.close());
  const id = 'aluna-sintetica';
  const env = { DB, CHARLES_OWNER_ID: 'dona-sintetica' };
  const origem = 'https://charles.example';
  const headers = {
    origin: origem, 'oai-authenticated-user-id': id, 'content-type': 'application/json'
  };
  const conta = (opcoes = {}) => worker.fetch(new Request(origem + '/api/conta', { headers, ...opcoes }), env);
  const inicio = await conta();
  assert.equal(inicio.status, 200);
  const inicial = await inicio.json();
  const envelope = (dados, revisao) => JSON.stringify({
    conta: inicial.conta, revisao, operacao: crypto.randomUUID(), dados
  });
  const gravar = async (snapshot, revisao) => {
    const resposta = await conta({ method: 'PUT', body: envelope(snapshot, revisao) });
    assert.equal(resposta.status, 200);
    return resposta.json();
  };
  return { conta, inicial, envelope, gravar };
}

test('a conta aceita a pendência da guiada e registra uma única conclusão após retomar', async t => {
  const { conta, inicial: { revisao, dados }, gravar } = await abrirConta(t);
  const quando = 1798484400000;
  const cena = { id: 'caso-sintetico', versao: 1, habilidade: 'comprar', escuta: { opcoes: ['Dois', 'Três'], correta: 0 } };
  const aberta = iniciarGuiada(dados, cena);
  const tocando = transitarGuiada(aberta, { tipo: 'audio-iniciar', etapa: 'abertura', token: 'audio-sintetico' });
  const ouviu = transitarGuiada(tocando, { tipo: 'audio-terminar', token: 'audio-sintetico', resultado: 'completo' });
  const marcou = transitarGuiada(ouviu, { tipo: 'escuta', opcao: 0 });
  const avaliador = { avaliar: () => ({ estado: 'avancar', feedback: 'Entendido.' }) };
  const primeira = transitarGuiada(marcou, {
    tipo: 'responder', etapa: 'abertura', texto: 'TEXTO SINTÉTICO A', modo: 'editada', quando
  }, avaliador);
  const pausa = await gravar(salvarPendenciaGuiada(dados, primeira, quando), revisao);
  const depois = await (await conta()).json();
  assert.deepEqual(depois.dados, pausa.dados);
  assert.doesNotMatch(JSON.stringify(depois.dados), /TEXTO|audio-sintetico|Entendido/);

  const retomada = iniciarGuiada(depois.dados, cena);
  assert.equal(retomada.etapa, 'virada');
  assert.equal(retomada.acertou, true);
  assert.equal(retomada.escuta, 'primeira');
  const confirmacao = transitarGuiada(retomada, {
    tipo: 'responder', etapa: 'virada', texto: 'TEXTO SINTÉTICO B', modo: 'fala', quando
  }, avaliador);
  const final = transitarGuiada(confirmacao, {
    tipo: 'responder', etapa: 'confirmacao', texto: 'TEXTO SINTÉTICO C', modo: 'fala', quando: quando + 1
  }, avaliador);
  assert.equal((await (await conta()).json()).revisao, pausa.revisao);
  const concluida = await gravar(registrarGuiada(depois.dados, final), depois.revisao);
  assert.deepEqual(concluida.dados.pendentes, {});
  assert.deepEqual(concluida.dados.progresso, [{
    id: cena.id, versao: 1, quando: quando + 1, escuta: 'primeira', modo: 'editada',
    resolveu: true, apoio: false, estrategia: false, copia: false, inedita: true
  }]);
  assert.equal(registrarGuiada(concluida.dados, final), concluida.dados);
  assert.doesNotMatch(JSON.stringify(concluida.dados), /TEXTO|audio-sintetico|Entendido/);
});

test('o Worker aceita a retentativa após salvar uma escolha errada com falha no áudio', async t => {
  const { conta, inicial: { dados, revisao }, gravar } = await abrirConta(t);
  const quando = 1798484400000;
  const cena = { id: 'retentativa-sintetica', versao: 1, escuta: { opcoes: ['Dois', 'Três'], correta: 0 } };
  const ouvir = (estado, token, resultado) => transitarGuiada(
    transitarGuiada(estado, { tipo: 'audio-iniciar', etapa: 'abertura', token }),
    { tipo: 'audio-terminar', token, resultado }
  );
  const falhou = ouvir(iniciarGuiada(dados, cena), 'primeiro', 'falha');
  const errou = transitarGuiada(transitarGuiada(falhou, { tipo: 'texto' }), { tipo: 'escuta', opcao: 1 });
  const pausa = await gravar(salvarPendenciaGuiada(dados, errou, quando), revisao);
  const retomou = iniciarGuiada(pausa.dados, cena);
  assert.deepEqual([retomou.acertou, retomou.escuta], [false, 'falha']);
  const ouviu = ouvir(retomou, 'segundo', 'completo');
  assert.equal(ouviu.podeResponderEscuta, true);
  assert.equal(transitarGuiada(ouviu, { tipo: 'escuta', opcao: 0 }).escuta, 'texto');

  await gravar(salvarPendenciaGuiada(pausa.dados, ouviu, quando + 1), pausa.revisao);
  const depois = await (await conta()).json();
  const recuperada = iniciarGuiada(depois.dados, cena);
  assert.deepEqual([recuperada.escuta, recuperada.acertou], ['praticar', false]);
  const leu = transitarGuiada(recuperada, { tipo: 'texto' });
  assert.equal(transitarGuiada(leu, { tipo: 'escuta', opcao: 0 }).escuta, 'texto');
});

test('pausa cabe no envelope PUT de 128 KiB e recusa um byte a mais antes do envio', async t => {
  const { conta, inicial: { revisao }, envelope, gravar } = await abrirConta(t);
  const quando = 1798484400000;
  const cena = { id: 'caso-sintetico', versao: 1 };
  const ensaio = transitarGuiada(iniciarGuiada({}, cena), { tipo: 'ensaio' });
  const { pendentes } = salvarPendenciaGuiada({}, ensaio, quando);
  const trecho = 'á'.repeat(400);
  const frases = Array.from({ length: 79 }, (_, n) => ({
    id: String(n), en: trecho, pt: trecho, origem: 'cena-sintetica'
  }));
  const limite = 128 * 1024;
  const maiorRevisao = Number.MAX_SAFE_INTEGER - 1;
  const tamanho = dados => Buffer.byteLength(envelope(dados, maiorRevisao));
  const livres = limite - tamanho({ frases, tema: '', pendentes });
  assert.ok(livres > 0 && livres < 399);
  const tema = 'é'.repeat(Math.floor(livres / 2)) + 'a'.repeat(livres % 2);

  const base = await gravar({ frases, tema: tema + 'a' }, revisao);
  assert.equal(tamanho({ ...base.dados, pendentes }), limite + 1);
  assert.throws(() => salvarPendenciaGuiada(base.dados, ensaio, quando), {
    name: 'RangeError', message: /limite de armazenamento/
  });
  assert.deepEqual(await (await conta()).json(), base);

  const snapshot = salvarPendenciaGuiada({ ...base.dados, tema }, ensaio, quando);
  assert.equal(tamanho(snapshot), limite);
  const confirmada = await gravar(snapshot, base.revisao);
  assert.deepEqual(confirmada.dados, snapshot);
});
