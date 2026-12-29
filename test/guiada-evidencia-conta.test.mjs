import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';
import { iniciarGuiada, transitarGuiada, salvarPendenciaGuiada, registrarGuiada } from '../public/guiada-evidencia.js';

test('a conta aceita a pendência da guiada e registra uma única conclusão após retomar', async t => {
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
  const { conta: identificador, revisao, dados } = await inicio.json();
  const gravar = async (snapshot, revisao) => {
    const resposta = await conta({
      method: 'PUT',
      body: JSON.stringify({ conta: identificador, revisao, operacao: crypto.randomUUID(), dados: snapshot })
    });
    assert.equal(resposta.status, 200);
    return resposta.json();
  };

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
