import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { criarCiclo } from '../public/ciclo-pagina.js';
import { inedita, registrar, resumir } from '../public/evolucao.js';
import { guiada } from '../public/guiada.js';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { assentar, ate, semResposta, simularRelogio } from './support/relogio.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';

const fonte = Buffer.from(fonteWorker({})).toString('base64');
const { default: worker } = await import('data:text/javascript;base64,' + fonte);
const origem = 'https://charles.example';
const dona = 'dona-sintetica';
const aluna = 'aluna-sintetica';
const migracoes = fileURLToPath(new URL('../drizzle/', import.meta.url));
const semServico = () => new Response(null, { status: 503 });
const grande = { preferencias: { grande: true, boasVindas: true } };

const cena = {
  id: 'terminal', versao: 1, habilidade: 'transporte', tipo: 'base', titulo: 'No aeroporto',
  objetivo: 'Peça um assento no corredor.', papel: 'Atendente', arte: 'viagem',
  abertura: { en: 'I have a window seat.', pt: 'Tenho um assento na janela.' },
  virada: { en: 'Would row six work?', pt: 'A fileira seis serve?' },
  confirmacao: { en: 'Which seat will you take?', pt: 'Qual assento você vai levar?' },
  escuta: { pergunta: 'Qual é o assento oferecido?', opcoes: ['Janela', 'Corredor'], correta: 0 },
  tarefas: { abertura: 'Peça um assento.', virada: 'Aceite a oferta.', confirmacao: 'Confirme o assento.' },
  pista: '“Aisle” quer dizer corredor.', exemplo: { en: 'An aisle seat, please.', pt: 'No corredor, por favor.' },
  desfecho: 'Assento confirmado.'
};

function documentoGuiada() {
  const doc = new EventTarget();
  doc.defaultView = Object.assign(new EventTarget(), {
    MutationObserver: class { observe() {} disconnect() {} }
  });
  class No {
    constructor(tag) {
      // Fora da impressão: uma comparação que falha percorreria a árvore sem fim.
      Object.defineProperties(this, {
        ownerDocument: { value: doc },
        pai: { value: undefined, writable: true }
      });
      this.tag = tag;
      this.filhos = [];
      this.atributos = new Map();
      this.texto = this.value = '';
      this.hidden = this.inert = false;
    }
    get children() { return this.filhos; }
    get textContent() { return this.texto + this.filhos.map(filho => filho.textContent).join(''); }
    set textContent(texto) { this.replaceChildren(); this.texto = texto; }
    append(...filhos) {
      for (const filho of filhos) {
        const no = typeof filho === 'string' ? Object.assign(new No('#text'), { textContent: filho }) : filho;
        no.remove();
        no.pai = this;
        this.filhos.push(no);
      }
    }
    remove() {
      if (!this.pai) return;
      this.pai.filhos.splice(this.pai.filhos.indexOf(this), 1);
      this.pai = undefined;
    }
    prepend(filho) {
      this.append(filho);
      this.filhos.unshift(this.filhos.pop());
    }
    replaceChildren(...filhos) {
      for (const filho of [...this.filhos]) filho.remove();
      this.append(...filhos);
    }
    *nos() {
      yield this;
      for (const filho of this.filhos) yield* filho.nos();
    }
    contains(no) { return [...this.nos()].includes(no); }
    querySelector(seletor) {
      return [...this.nos()].find(no => seletor.startsWith('.')
        ? no.className?.split(' ').includes(seletor.slice(1)) : no.tag === seletor);
    }
    setAttribute(chave, valor) { this.atributos.set(chave, valor); }
    getAttribute(chave) { return this.atributos.get(chave); }
    focus() { doc.activeElement = this; }
  }
  doc.createElement = tag => new No(tag);
  doc.createElementNS = (_, tag) => new No(tag);
  return doc;
}

function fixture(t, escondida = false, comGuiada = false) {
  const { DB, sqlite } = abrirBancoLocal(migracoes);
  t.after(() => sqlite.close());
  const env = { DB, CHARLES_OWNER_ID: dona };
  const chamadas = [], respostas = [], montadas = [], desmontadas = [], navegacoes = [];
  const publicacoes = [];
  let pessoa = dona, estado, sessao, observar, observarEstado, paradas = 0, vozes = 0, falas = 0;
  const classes = new Set();
  const audioPendente = Promise.withResolvers();
  const documento = Object.assign(comGuiada ? documentoGuiada() : {}, {
    documentElement: { classList: { toggle: (nome, ligada) => ligada ? classes.add(nome) : classes.delete(nome) } },
    activeElement: null, hidden: escondida, body: { focus() {} }
  });
  documento.defaultView ??= {};
  // Com o app escondido, o documento encolhe e a rolagem não sai do zero.
  Object.assign(documento.defaultView, {
    scrollY: 0,
    scrollTo(_, topo) { this.scrollY = estado.liberada ? topo : 0; }
  });
  // Um elemento fora da tela ou escondido não recebe o foco.
  const focalizavel = () => ({
    focus(opcoes) {
      if (!raiz.contains(this) || !estado.liberada) return;
      documento.activeElement = this;
      this.opcoesDoFoco = opcoes;
    }
  });
  let atual;
  const raiz = comGuiada ? documento.createElement('main') : Object.defineProperty({
    contains: no => Boolean(no && atual && [atual.titulo, atual.campo].includes(no)),
    // A tela pode ter outro role="status" antes do recado do gravador, como o de acerto da escuta.
    querySelector: seletor => (seletor === 'h1' ? atual?.titulo :
      seletor === '[role="status"]' ? atual?.outroStatus ?? atual?.status : atual?.status) ?? null,
    replaceChildren() { atual = undefined; }
  }, 'ownerDocument', { value: documento });
  function tela(nome) {
    return (ctx, argumento, conta) => {
      const montada = { nome, ctx, argumento, titulo: focalizavel(), campo: focalizavel(), dados: ctx.confirmados };
      montadas.push(montada);
      atual = montada;
      montada.titulo.focus();
      sessao = conta;
      observar?.(montada);
      return () => desmontadas.push(montada);
    };
  }
  const fetch = async (url, opcoes) => {
    assert.equal(url, '/api/conta');
    const { method = 'GET', body, signal } = opcoes;
    const headers = new Headers(opcoes.headers);
    headers.set('origin', origem);
    if (pessoa) headers.set('oai-authenticated-user-id', pessoa);
    const pedido = new Request(origem + url, { method, body, headers, signal });
    chamadas.push({ method, body, signal });
    const efetuar = () => worker.fetch(pedido, env);
    return respostas.length ? respostas.shift()(efetuar) : efetuar();
  };
  t.mock.method(globalThis, 'fetch', fetch);
  const telas = Object.fromEntries(['inicio', 'ajuda', 'livre', 'frases', 'conta'].map(nome => [nome, tela(nome)]));
  if (comGuiada) telas.cena = (ctx, id, conta) => {
    assert.equal(id, cena.id);
    atual = { nome: 'cena', ctx };
    sessao = conta;
    return guiada(ctx, cena);
  };
  const ciclo = criarCiclo({
    raiz, telas,
    servicos: comGuiada ? {
      cenas: [cena], inedita, registrar, resumir,
      avaliar: () => ({ estado: 'avancar', feedback: 'Resposta de teste.' })
    } : { cenas: ['cena sintética'] },
    exibir(novo) {
      estado = novo;
      publicacoes.push(novo);
      if (!novo.liberada) {
        documento.defaultView.scrollY = 0;
        if (raiz.contains(documento.activeElement)) documento.activeElement = documento.body;
      }
      observarEstado?.(novo);
    },
    aoNavegar: rota => navegacoes.push(rota),
    audio: {
      pararAudio() { paradas++; },
      falar() { falas++; return audioPendente.promise; },
      montarVoz(local, opcoes) {
        vozes++;
        return comGuiada ? Object.assign(() => {}, { pendente: () => false }) : opcoes;
      }
    }
  });
  t.after(() => sessao?.fechar());
  return {
    ciclo, chamadas, respostas, montadas, desmontadas, navegacoes, classes, documento, raiz,
    audioPendente, sqlite, publicacoes, aoMontar(fn) { observar = fn; },
    aoExibir(fn) { observarEstado = fn; }, trocar: usuario => { pessoa = usuario; },
    get estado() { return estado; },
    get atual() { return atual; },
    get sessao() { return sessao; },
    get paradas() { return paradas; },
    get vozes() { return vozes; },
    get falas() { return falas; }
  };
}

function suspender(alvo, executar = false) {
  const pronto = Promise.withResolvers();
  const liberar = Promise.withResolvers();
  alvo.respostas.push(async efetuar => {
    const original = executar ? await efetuar() : undefined;
    pronto.resolve();
    return await liberar.promise ?? original ?? efetuar();
  });
  return { pronto: pronto.promise, liberar: liberar.resolve };
}

test('primeira leitura não monta antes do GET e permite recuperar a conta indisponível', async t => {
  const f = fixture(t);
  const espera = suspender(f);
  const inicio = f.ciclo.iniciar();
  await espera.pronto;
  assert.equal(f.atual, undefined);
  assert.equal(f.ciclo.ajustarLetra(true), undefined);
  assert.equal(f.ciclo.ir('ajuda'), false);
  espera.liberar(semServico());
  await inicio;
  assert.equal(f.estado.liberada, false);
  assert.equal(f.estado.erro.repetivel, true);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.atual?.nome, 'inicio');
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.documento.activeElement, f.atual.titulo);
});

test('503 nas boas-vindas mantém alerta fora da página e repete exatamente a operação pendente', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  const primeira = f.atual;
  f.respostas.push(semServico);
  assert.equal(await primeira.ctx.salvar(grande), false);
  assert.deepEqual(primeira.ctx.dados, grande);
  assert.deepEqual(primeira.ctx.confirmados, {});
  assert.ok(!f.classes.has('large'));
  assert.equal(f.estado.erro.repetivel, true);
  assert.equal(f.ciclo.ir('ajuda'), true);
  assert.equal(f.estado.erro.repetivel, true);
  assert.equal(f.ciclo.ir('inicio'), true);
  assert.deepEqual(f.atual.dados, {});
  const pendente = f.atual;
  assert.equal(await pendente.ctx.salvar(grande), false);
  assert.equal(f.chamadas.length, 2);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.chamadas[1].body, f.chamadas[2].body);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 1);
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.atual.nome, 'inicio');
  assert.notEqual(f.atual, pendente);
  assert.deepEqual(f.atual.dados, grande);
  assert.ok(f.classes.has('large'));
});

test('413 descarta a fila e o contexto rejeitado, mostra o confirmado e desabilita o reenvio', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  assert.equal(await f.ciclo.ajustarLetra(true), true);
  assert.equal(f.ciclo.ir('frases'), true);
  const velha = f.atual;
  velha.ctx.avisar('Mensagem da página');
  f.respostas.push(() => new Response(null, { status: 413 }));
  assert.equal(await velha.ctx.salvar({ tema: 'Excedeu o limite' }), false);
  assert.equal(velha.ctx.signal.aborted, true);
  assert.deepEqual(velha.ctx.dados, {});
  assert.deepEqual(velha.ctx.confirmados, {});
  assert.equal(velha.ctx.conta, undefined);
  assert.notEqual(f.atual, velha);
  assert.equal(f.atual.nome, 'frases');
  assert.deepEqual(f.atual.dados, { preferencias: { grande: true } });
  assert.equal(f.estado.aviso, '');
  assert.match(f.estado.erro.mensagem, /tamanho permitido/);
  assert.equal(await f.ciclo.repetir(), false);
  assert.equal(f.chamadas.length, 3);
  assert.equal(f.ciclo.ir('ajuda'), true);
  assert.equal(f.estado.erro, undefined);
});

test('a mesma guarda atende navegação e voltar, com foco e cancelamento por contexto', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  assert.equal(f.ciclo.ir('inexistente'), false);
  assert.equal(f.ciclo.ir('constructor'), false);
  assert.equal(f.ciclo.ir('inicio'), true);
  assert.equal(f.montadas.length, 1);
  assert.equal(f.navegacoes.length, 0);
  assert.ok(f.ciclo.ir('livre', 'Tema em memória'));
  const { ctx, campo } = f.atual;
  assert.deepEqual(ctx.cenas, ['cena sintética']);
  campo.valor = 'Rascunho';
  campo.focus();
  let aceita = false;
  ctx.aoSair(() => aceita);
  ctx.avisar('Mensagem ativa');
  const som = ctx.falar({ en: 'Test' });
  const filho = new AbortController();
  const voz = ctx.montarVoz({}, { signal: filho.signal, conta: 'outra' });
  const vozComContexto = ctx.montarVoz({}, {});
  assert.equal(voz.conta, ctx.conta);
  assert.equal(vozComContexto.signal, ctx.signal);
  filho.abort();
  assert.equal(voz.signal.aborted, true);
  assert.equal(f.ciclo.ir('ajuda'), false);
  assert.equal(f.ciclo.ir('inicio', undefined, false), false);
  assert.equal(campo.valor, 'Rascunho');
  assert.equal(f.documento.activeElement, campo);
  assert.equal(ctx.signal.aborted, false);
  const antes = f.paradas;
  aceita = true;
  assert.equal(f.ciclo.ir('inicio', undefined, false), true);
  assert.equal(ctx.signal.aborted, true);
  assert.equal(f.desmontadas.at(-1).ctx, ctx);
  assert.ok(f.paradas > antes);
  assert.equal(f.documento.activeElement, f.atual.titulo);
  assert.equal(f.navegacoes.length, 1);
  assert.equal(f.estado.aviso, '');
  f.audioPendente.resolve(true);
  assert.equal(await som, false);
  assert.equal(await ctx.falar({ en: 'Test' }), false);
  assert.equal(f.falas, 1);
  assert.equal(ctx.ir('frases'), false);
  assert.equal(ctx.montarVoz({}, {}), undefined);
  assert.equal(f.vozes, 2);
  ctx.pararAudio();
  assert.equal(f.paradas, antes + 1);
  ctx.avisar('Mensagem atrasada');
  assert.equal(f.estado.aviso, '');
  ctx.sessaoExpirada();
  assert.equal(f.estado.expirada, false);
  assert.equal(await ctx.salvar({ tema: 'Ação atrasada' }), false);
  assert.equal(f.chamadas.length, 1);
});

test('a resposta que a página espera antes de sair só vale se ela continua montada e à vista', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('livre');
  const { ctx } = f.atual;
  const pedir = () => {
    const resposta = Promise.withResolvers();
    ctx.aoSair(() => resposta.promise);
    return { saida: f.ciclo.ir('frases'), responder: resposta.resolve };
  };
  const recusada = pedir();
  recusada.responder(false);
  assert.equal(await recusada.saida, false);
  assert.equal(f.atual.nome, 'livre');

  const oculta = pedir();
  f.ciclo.visibilidade(true);
  oculta.responder(true);
  assert.equal(await oculta.saida, false);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(f.atual.nome, 'livre');

  const trocada = pedir();
  ctx.aoSair(() => true);
  assert.equal(f.ciclo.ir('ajuda'), true);
  trocada.responder(true);
  assert.equal(await trocada.saida, false);
  assert.equal(f.atual.nome, 'ajuda');
  assert.equal(f.navegacoes.length, 2);
});

test('o voltar chega só à página montada e à vista', async t => {
  const f = fixture(t);
  assert.ok(!f.ciclo.voltar());
  await f.ciclo.iniciar();
  assert.doesNotThrow(() => assert.ok(!f.ciclo.voltar()), 'Uma página sem etapas deixa o voltar com a navegação');
  f.ciclo.ir('livre');
  const antiga = f.atual.ctx;
  let recebidos = 0, consome = true;
  antiga.aoVoltar(() => { recebidos++; return consome; });
  assert.equal(f.ciclo.voltar(), true);
  consome = false;
  assert.equal(f.ciclo.voltar(), false);
  assert.equal(recebidos, 2);

  f.ciclo.visibilidade(true);
  assert.ok(!f.ciclo.voltar());
  assert.equal(await f.ciclo.visibilidade(false), true);
  f.ciclo.ir('ajuda');
  antiga.aoVoltar(() => { recebidos++; return true; });
  assert.ok(!f.ciclo.voltar());

  f.ciclo.ir('livre');
  f.atual.ctx.aoVoltar(() => { recebidos++; return true; });
  f.ciclo.visibilidade(true);
  f.trocar(aluna);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(f.estado.expirada, true);
  assert.ok(!f.ciclo.voltar());
  assert.equal(recebidos, 2);
});

test('a descida a partir do alto é só da página montada, e sem página não falha', async t => {
  const f = fixture(t);
  assert.doesNotThrow(() => f.ciclo.comecarNoAlto(), 'Antes de a conta abrir');
  await f.ciclo.iniciar();
  assert.doesNotThrow(() => f.ciclo.comecarNoAlto(), 'Uma página que não pede a descida fica no alto');
  f.ciclo.ir('livre');
  const antiga = f.atual.ctx, descidas = [];
  antiga.aoComecarNoAlto(() => descidas.push('primeira'));
  f.ciclo.comecarNoAlto();
  assert.deepEqual(descidas, ['primeira']);
  f.ciclo.comecarNoAlto();
  assert.deepEqual(descidas, ['primeira', 'primeira'], 'A mesma página desce de novo');

  f.ciclo.ir('ajuda');
  antiga.aoComecarNoAlto(() => descidas.push('atrasada'));
  f.ciclo.comecarNoAlto();
  f.ciclo.ir('livre');
  f.ciclo.comecarNoAlto();
  assert.deepEqual(descidas, ['primeira', 'primeira'], 'A página seguinte não herda a descida da anterior');

  const { ctx } = f.atual;
  ctx.aoComecarNoAlto(() => descidas.push('segunda'));
  assert.equal(await ctx.salvar({ tema: 'Meu tema' }), true);
  f.sqlite.exec('UPDATE charles_contas SET revisao = revisao + 2');
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.notEqual(f.atual.ctx, ctx);
  f.ciclo.comecarNoAlto();
  assert.deepEqual(descidas, ['primeira', 'primeira'], 'A tela remontada também não');

  f.atual.ctx.aoComecarNoAlto(() => descidas.push('terceira'));
  f.ciclo.visibilidade(true);
  f.trocar(undefined);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(f.estado.expirada, true);
  assert.doesNotThrow(() => f.ciclo.comecarNoAlto(), 'Depois de a sessão terminar');
  assert.deepEqual(descidas, ['primeira', 'primeira']);
});

test('ACK compõe a fila, avisa só a tela atual e preserva texto, foco e Desfazer', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const velha = f.atual;
  let antiga = 0;
  velha.ctx.aoConfirmarDados(() => { antiga++; });
  const espera = suspender(f, true);
  const tema = velha.ctx.salvar({ tema: 'Tema guardado' });
  await espera.pronto;
  f.ciclo.ir('frases');
  const atual = f.atual;
  const confirmacoes = [];
  atual.campo.valor = 'Desfazer';
  atual.campo.focus();
  atual.ctx.aoConfirmarDados(() => {
    const { tema, frases } = atual.ctx.confirmados;
    confirmacoes.push({ tema, frase: frases?.[0]?.en });
    return Promise.reject(new Error('Falha do callback'));
  });
  const frase = atual.ctx.guardar({ en: 'How about tomorrow?', pt: 'Que tal amanhã?', origem: 'cena' });
  assert.deepEqual(atual.ctx.confirmados, {});
  assert.equal(atual.ctx.dados.frases[0].en, 'How about tomorrow?');
  espera.liberar();
  assert.deepEqual(await Promise.all([tema, frase]), [true, true]);
  assert.deepEqual(confirmacoes, [
    { tema: 'Tema guardado', frase: undefined },
    { tema: 'Tema guardado', frase: 'How about tomorrow?' }
  ]);
  assert.equal(antiga, 0);
  assert.equal(f.atual, atual);
  assert.equal(f.documento.activeElement, atual.campo);
  assert.equal(atual.campo.valor, 'Desfazer');
  assert.equal(atual.ctx.confirmados.frases[0].en, 'How about tomorrow?');
  assert.equal(await f.ciclo.ajustarLetra(true), true);
  assert.equal(atual.ctx.confirmados.tema, 'Tema guardado');
  assert.ok(f.classes.has('large'));
});

test('o ciclo não envia mais de 128 frases, por salvar nem por guardar, e grava com 128', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const { ctx } = f.atual;
  const lista = total => Array.from({ length: total }, (_, i) =>
    ({ id: 'f' + i, en: 'Phrase ' + i + '.', pt: 'Frase ' + i + '.', origem: 'cena' }));
  const envios = () => f.chamadas.filter(({ method }) => method === 'PUT').length;
  const nova = { en: 'Thank you.', pt: 'Obrigada.', origem: 'cena' };
  assert.equal(await ctx.salvar({ frases: lista(129) }), false);
  assert.equal(envios(), 0);
  assert.equal(await ctx.salvar({ frases: lista(127) }), true);
  assert.equal(await ctx.guardar(nova), true);
  assert.equal(await ctx.salvar({ frases: ctx.dados.frases }), true);
  assert.equal(envios(), 3);
  assert.equal(await ctx.guardar(nova), false);
  assert.equal(envios(), 3);
  assert.equal(ctx.confirmados.frases.length, 128);
  assert.equal(f.atual.ctx, ctx);
  assert.equal(f.estado.erro, undefined);
});

test('volta à aba confirma ACK perdido e preserva contexto, rascunho e foco da mesma conta', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('livre');
  const { ctx, campo } = f.atual;
  f.respostas.push(async executar => {
    assert.equal((await executar()).status, 200);
    return semServico();
  });
  assert.equal(await ctx.salvar({ tema: 'Guardado' }), false);
  const corpo = f.chamadas[1].body;
  campo.valor = 'Meu rascunho';
  campo.focus();
  const antes = f.paradas;
  const som = ctx.falar({ en: 'Test' });
  f.ciclo.visibilidade(true);
  assert.ok(f.paradas > antes);
  assert.equal(f.estado.liberada, false);
  assert.equal(f.ciclo.ir('inicio'), false);
  f.documento.activeElement = null;
  const espera = suspender(f);
  const volta = f.ciclo.visibilidade(false);
  await espera.pronto;
  assert.equal(f.estado.liberada, false);
  assert.deepEqual(ctx.dados, {});
  assert.deepEqual(ctx.confirmados, {});
  assert.equal(await ctx.salvar({ tema: 'Não disponível' }), false);
  f.audioPendente.resolve(true);
  assert.equal(await som, false);
  espera.liberar();
  assert.equal(await volta, true);
  assert.equal(f.chamadas[3].body, corpo);
  assert.equal(f.estado.erro, undefined);
  assert.ok(f.estado.liberada);
  assert.equal(f.atual.ctx, ctx);
  assert.equal(ctx.confirmados.tema, 'Guardado');
  assert.equal(f.documento.activeElement, campo);
  assert.equal(campo.valor, 'Meu rascunho');
});

test('reenvio aguarda uma conferência atual quando a aba volta com uma gravação incerta', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.respostas.push(semServico);
  assert.equal(await f.atual.ctx.salvar({ tema: 'Por confirmar' }), false);

  f.ciclo.visibilidade(true);
  const anterior = suspender(f);
  const volta = f.ciclo.visibilidade(false);
  await anterior.pronto;
  const atual = suspender(f, true);
  const reenvio = f.ciclo.repetir();
  try {
    await Promise.race([atual.pronto, reenvio]);
    assert.deepEqual(f.chamadas.map(item => item.method), ['GET', 'PUT', 'GET', 'GET']);
    assert.equal(f.estado.liberada, false);
  } finally {
    atual.liberar();
    anterior.liberar();
  }

  assert.equal(await reenvio, true);
  assert.equal(await volta, false);
  assert.deepEqual(f.chamadas.map(item => item.method), ['GET', 'PUT', 'GET', 'GET', 'PUT']);
  assert.equal(f.chamadas[4].body, f.chamadas[1].body);
  assert.equal(f.atual.ctx.confirmados.tema, 'Por confirmar');
});

test('conferir a conta sem dados novos não notifica o componente', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  let notificacoes = 0;
  f.atual.ctx.aoConfirmarDados(() => { notificacoes++; });
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), true);
  await setImmediate();
  assert.equal(notificacoes, 0);
});

// Uma prática longa, com a pessoa no meio da tela e o foco no campo.
async function noMeioDaTela(t) {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('livre');
  const escritas = [], rolagens = [];
  let texto = 'Gravando no aparelho';
  f.atual.status = {
    get textContent() { return texto; },
    set textContent(novo) { texto = novo; escritas.push([novo, f.estado.liberada]); },
    scrollIntoView: opcoes => rolagens.push([texto, opcoes])
  };
  f.atual.campo.focus();
  const janela = f.documento.defaultView;
  janela.scrollY = 640;
  return { f, janela, tela: f.atual, escritas, rolagens, gravador: novo => { texto = novo; } };
}
const descartada = 'A gravação foi descartada ao ocultar a página.';

test('ao voltar na mesma conta, a tela retoma a posição e o controle só depois da conferência', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  const { campo, titulo } = tela;
  f.ciclo.visibilidade(true);
  const espera = suspender(f);
  const volta = f.ciclo.visibilidade(false);
  await espera.pronto;
  assert.equal(janela.scrollY, 0);
  assert.notEqual(f.documento.activeElement, campo);
  espera.liberar();
  assert.equal(await volta, true);
  assert.equal(janela.scrollY, 640);
  assert.equal(f.documento.activeElement, campo);
  assert.deepEqual(campo.opcoesDoFoco, { preventScroll: true });

  // O lugar vale para uma volta só. Um ACK que chega depois não mexe na tela.
  janela.scrollY = 120;
  titulo.focus();
  assert.equal(await tela.ctx.salvar({ tema: 'Mudança confirmada' }), true);
  assert.equal(janela.scrollY, 120);
  assert.equal(f.documento.activeElement, titulo);
});

test('sair da página, ocultar de novo e falhar a conferência não perdem o lugar', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  f.ciclo.visibilidade(true);
  f.ciclo.visibilidade(true);
  const espera = suspender(f);
  const primeira = f.ciclo.visibilidade(false);
  await espera.pronto;
  f.ciclo.visibilidade(true);
  espera.liberar();
  assert.equal(await primeira, false);
  f.respostas.push(semServico);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(f.estado.liberada, false);
  assert.equal(janela.scrollY, 0);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.atual, tela);
  assert.equal(janela.scrollY, 640);
  assert.equal(f.documento.activeElement, tela.campo);
});

test('sem o controle em que estava, o foco volta ao título sem rolar a tela', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  f.ciclo.visibilidade(true);
  tela.campo = {};
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(f.documento.activeElement, tela.titulo);
  assert.equal(tela.titulo.tabIndex, -1);
  assert.deepEqual(tela.titulo.opcoesDoFoco, { preventScroll: true });
  assert.equal(janela.scrollY, 640);
});

test('o foco que estava fora da tela, ou em lugar nenhum, continua como estava', async t => {
  const { f, tela } = await noMeioDaTela(t);
  const { body } = f.documento;
  const letra = { focus() { f.documento.activeElement = this; } };
  for (const [antes, durante] of [[letra, body], [body, body]]) {
    f.documento.activeElement = antes;
    f.ciclo.visibilidade(true);
    f.documento.activeElement = durante;
    assert.equal(await f.ciclo.visibilidade(false), true);
    assert.equal(f.documento.activeElement, antes);
  }
  assert.equal(tela.titulo.tabIndex, undefined);
});

test('sem elemento ativo ao sair, a volta continua e devolve a rolagem', async t => {
  const { f, janela } = await noMeioDaTela(t);
  f.documento.activeElement = null;
  f.ciclo.visibilidade(true);
  await assert.doesNotReject(f.ciclo.visibilidade(false));
  assert.equal(janela.scrollY, 640);
});

// Cada etapa das conversas nasce num nó `.mesa` novo.
function mesaDaTela({ raiz }) {
  const { querySelector } = raiz;
  const aberta = { no: null };
  raiz.querySelector = seletor => seletor === '.mesa' ? aberta.no : querySelector(seletor);
  return aberta;
}

test('a etapa que mudou com a página oculta começa no alto, mesmo ao ocultar de novo antes da conferência', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  const mesa = mesaDaTela(f);
  mesa.no = {};
  f.ciclo.visibilidade(true);
  mesa.no = {};
  f.ciclo.visibilidade(true);
  f.respostas.push(semServico);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.atual, tela);
  assert.equal(janela.scrollY, 0);
  assert.equal(f.documento.activeElement, tela.campo, 'O foco segue a regra de antes');

  // A etapa nova passa a ser a de referência na próxima saída.
  janela.scrollY = 120;
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(janela.scrollY, 120);
});

test('a etapa que abriu com a página oculta pode descer do alto, à vista e com o foco dado, e a mesma etapa não', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  const mesa = mesaDaTela(f), descidas = [];
  tela.ctx.aoComecarNoAlto(() => {
    descidas.push([f.estado.liberada, janela.scrollY, f.documento.activeElement === tela.titulo]);
    janela.scrollTo(0, 173);
  });
  mesa.no = {};
  f.ciclo.visibilidade(true);
  mesa.no = {};
  // O controle que tinha o foco saiu com a etapa anterior.
  tela.campo = {};
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.deepEqual(descidas, [[true, 0, true]]);
  assert.equal(janela.scrollY, 173);

  janela.scrollY = 120;
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(janela.scrollY, 120);
  assert.equal(descidas.length, 1);
});

test('a tela que pede é avisada da volta uma vez, à vista, com a rolagem e o foco repostos', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  const { campo, titulo } = tela, avisos = [];
  tela.ctx.aoReaparecer(() => {
    avisos.push([f.estado.liberada, janela.scrollY, f.documento.activeElement === campo]);
    janela.scrollTo(0, 700);
  });
  f.ciclo.visibilidade(true);
  f.respostas.push(semServico);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.deepEqual(avisos, [], 'A conta ainda não foi conferida');
  assert.equal(await f.ciclo.repetir(), true);
  assert.deepEqual(avisos, [[true, 640, true]]);
  assert.equal(janela.scrollY, 700, 'Nada desfaz o movimento da tela');
  assert.equal(f.documento.activeElement, campo);

  titulo.focus();
  assert.equal(await tela.ctx.salvar({ tema: 'Mudança confirmada' }), true);
  assert.equal(avisos.length, 1, 'Um ACK não é uma volta');
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.deepEqual(avisos.slice(1), [[true, 700, false]], 'A volta seguinte avisa de novo');
});

test('com uma etapa nova, o aviso da volta vem depois da descida a partir do alto', async t => {
  const { f, tela } = await noMeioDaTela(t);
  const mesa = mesaDaTela(f), ordem = [];
  tela.ctx.aoReaparecer(() => ordem.push('volta'));
  tela.ctx.aoComecarNoAlto(() => ordem.push('descida'));
  mesa.no = {};
  f.ciclo.visibilidade(true);
  mesa.no = {};
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.deepEqual(ordem, ['descida', 'volta']);
});

test('o aviso da volta é só da página montada, e a tela que não o pede volta como antes', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  const atrasado = () => assert.fail('A tela anterior não é avisada');
  tela.ctx.aoReaparecer(atrasado);
  async function voltarSemAviso(caso) {
    assert.notEqual(f.atual, tela);
    f.atual.campo.focus();
    janela.scrollY = 320;
    f.ciclo.visibilidade(true);
    assert.equal(await f.ciclo.visibilidade(false), true);
    assert.equal(janela.scrollY, 320, caso);
    assert.equal(f.documento.activeElement, f.atual.campo, caso);
  }
  f.ciclo.ir('ajuda');
  await voltarSemAviso('outra tela');
  tela.ctx.aoReaparecer(atrasado);
  await voltarSemAviso('pedido atrasado da tela anterior');
  f.ciclo.ir('livre');
  await voltarSemAviso('a mesma tela, montada de novo');
});

test('esconder o aplicativo chama todos os registros, com a tela já fora da vista e antes de parar o áudio', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  const { ctx, campo } = tela, chamadas = [];
  const { signal } = new AbortController();
  for (const nome of ['tela', 'componente']) {
    ctx.aoOcultar((...argumentos) => {
      chamadas.push([nome, argumentos.length, f.estado.liberada, ctx.conta, f.paradas]);
    }, signal);
  }
  for (let vez = 0; vez < 2; vez++) {
    campo.focus();
    janela.scrollY = 640;
    const { paradas } = f;
    f.ciclo.visibilidade(true);
    assert.deepEqual(chamadas.splice(0), [['tela', 0, false, undefined, paradas], ['componente', 0, false, undefined, paradas]]);
    assert.equal(f.paradas, paradas + 1, 'O ciclo para o áudio depois');
    assert.equal(await f.ciclo.visibilidade(false), true);
    assert.deepEqual(chamadas, [], 'A volta não chama');
    assert.deepEqual([janela.scrollY, f.documento.activeElement === campo], [640, true]);
  }
});

test('o registro da saída acaba com o componente ou com a página', async t => {
  const { f, tela } = await noMeioDaTela(t);
  const chamadas = [], componente = new AbortController(), vizinho = new AbortController(), pagina = new AbortController();
  tela.ctx.aoOcultar(() => chamadas.push('componente'), componente.signal);
  // Sair de uma etapa ao esconder pode levar junto um componente que ainda não foi avisado.
  tela.ctx.aoOcultar(() => { chamadas.push('tela'); vizinho.abort(); }, pagina.signal);
  tela.ctx.aoOcultar(() => chamadas.push('vizinho'), vizinho.signal);
  componente.abort();
  f.ciclo.visibilidade(true);
  assert.deepEqual(chamadas.splice(0), ['tela']);
  assert.equal(await f.ciclo.visibilidade(false), true);

  f.ciclo.ir('ajuda');
  tela.ctx.aoOcultar(() => chamadas.push('pedido atrasado'), pagina.signal);
  f.ciclo.visibilidade(true);
  assert.deepEqual(chamadas, [], 'Só a página aberta é avisada');
});

test('a tela sem mesa retoma a rolagem', async t => {
  const { f, janela, tela } = await noMeioDaTela(t);
  mesaDaTela(f);
  tela.ctx.aoComecarNoAlto(() => assert.fail('A mesma tela não desce'));
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(janela.scrollY, 640);
});

for (const [caso, mudar] of Object.entries({
  'outra conta': f => f.trocar(aluna),
  'sessão encerrada': f => f.trocar(undefined),
  'dados de outra aba': f => f.sqlite.exec('UPDATE charles_contas SET revisao = revisao + 2')
})) {
  test(`${caso}: a tela nova começa no alto, sem o foco nem o recado da anterior`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { f, janela, tela, escritas, rolagens, gravador } = await noMeioDaTela(t);
    assert.equal(await tela.ctx.salvar({ tema: 'Meu tema' }), true);
    f.ciclo.visibilidade(true);
    gravador(descartada);
    mudar(f);
    const voltou = await f.ciclo.visibilidade(false);
    assert.equal(voltou, caso === 'dados de outra aba');
    assert.notEqual(f.atual, tela);
    assert.equal(janela.scrollY, 0);
    if (voltou) assert.equal(await f.atual.ctx.salvar({ tema: 'Tema novo' }), true);
    t.mock.timers.tick(1000);
    assert.equal(janela.scrollY, 0);
    assert.notEqual(f.documento.activeElement, tela.campo);
    assert.deepEqual([escritas, rolagens], [[], []]);
  });
}

test('o recado escrito com a tela escondida é escrito uma vez à vista e trazido para a tela', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { f, janela, tela, escritas, rolagens, gravador } = await noMeioDaTela(t);
  f.ciclo.visibilidade(true);
  gravador(descartada);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.deepEqual(escritas, [['', false]], 'A região precisa reaparecer vazia');
  assert.equal(janela.scrollY, 640);
  t.mock.timers.tick(149);
  assert.equal(escritas.length, 1, 'O leitor de tela precisa de tempo para ver a região vazia');
  t.mock.timers.tick(1);
  assert.deepEqual(escritas, [['', false], [descartada, true]]);
  assert.deepEqual(rolagens, [[descartada, { block: 'nearest' }]]);
  assert.equal(f.documento.activeElement, tela.campo);

  // Outra ida e volta com o mesmo recado na tela não repete o anúncio nem rola.
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), true);
  t.mock.timers.tick(1000);
  assert.equal(escritas.length, 2);
  assert.equal(rolagens.length, 1);
});

test('com outro status antes na tela, só o recado do gravador é escrito de novo', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { f, escritas, rolagens, gravador, tela } = await noMeioDaTela(t);
  tela.outroStatus = {
    get textContent() { return 'Você acertou a frase.'; },
    set textContent(novo) { assert.fail(`O status da escuta não pode mudar: ${novo}`); },
    scrollIntoView() { assert.fail('O status da escuta não pode rolar a tela'); }
  };
  f.ciclo.visibilidade(true);
  gravador(descartada);
  assert.equal(await f.ciclo.visibilidade(false), true);
  t.mock.timers.tick(1000);
  assert.deepEqual(escritas, [['', false], [descartada, true]]);
  assert.deepEqual(rolagens, [[descartada, { block: 'nearest' }]]);
});

test('um recado que saiu com a tela escondida não rola a tela', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { f, escritas, rolagens, gravador } = await noMeioDaTela(t);
  f.ciclo.visibilidade(true);
  gravador('');
  assert.equal(await f.ciclo.visibilidade(false), true);
  t.mock.timers.tick(1000);
  assert.deepEqual([escritas, rolagens], [[], []]);
});

test('uma gravação começada logo na volta não perde a mensagem para o recado antigo', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { f, escritas, rolagens, gravador, tela } = await noMeioDaTela(t);
  f.ciclo.visibilidade(true);
  gravador(descartada);
  assert.equal(await f.ciclo.visibilidade(false), true);
  gravador('Aguardando acesso ao microfone…');
  t.mock.timers.tick(1000);
  assert.equal(tela.status.textContent, 'Aguardando acesso ao microfone…');
  assert.equal(escritas.length, 1);
  assert.deepEqual(rolagens, []);
});

test('ACK posterior preserva o foco escolhido depois da volta à aba', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('livre');
  const { ctx, campo, titulo } = f.atual;
  campo.focus();
  f.ciclo.visibilidade(true);
  f.documento.activeElement = null;
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(f.documento.activeElement, campo);

  titulo.focus();
  assert.equal(await ctx.salvar({ tema: 'Mudança confirmada' }), true);
  assert.equal(f.documento.activeElement, titulo);
});

test('uma consulta anterior não libera a página depois de voltar a ocultá-la', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.visibilidade(true);
  const espera = suspender(f);
  const volta = f.ciclo.visibilidade(false);
  await espera.pronto;
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.repetir(), false);
  espera.liberar();
  assert.equal(await volta, false);
  assert.equal(f.estado.liberada, false);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(f.estado.liberada, true);
});

test('falha de consulta mantém guardada a opção de reenviar uma escrita pendente', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.respostas.push(semServico);
  assert.equal(await f.atual.ctx.salvar({ tema: 'Por confirmar' }), false);
  f.ciclo.visibilidade(true);
  f.respostas.push(semServico);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.match(f.estado.erro.mensagem, /conferir a conta/);
  assert.equal(f.estado.liberada, false);
  assert.equal(await f.ciclo.repetir(), true);
  assert.deepEqual(f.chamadas.map(x => x.method), ['GET', 'PUT', 'GET', 'GET', 'PUT']);
  assert.equal(f.chamadas[1].body, f.chamadas[4].body);
  assert.equal(f.atual.ctx.confirmados.tema, 'Por confirmar');
  assert.equal(f.estado.erro, undefined);
});

test('a troca de conta elimina contexto, preferências, alerta e recuperação do titular anterior', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  assert.equal(await f.atual.ctx.salvar(grande), true);
  f.ciclo.ir('livre');
  const { ctx, campo } = f.atual;
  campo.valor = 'Rascunho privado';
  let notificacoes = 0;
  ctx.aoConfirmarDados(() => { notificacoes++; });
  ctx.avisar('Preferência privada');
  f.respostas.push(semServico);
  assert.equal(await ctx.salvar({ ...ctx.dados, tema: 'Tema privado' }), false);
  f.ciclo.visibilidade(true);
  f.trocar(aluna);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(f.atual, undefined);
  assert.equal(f.estado.expirada, true);
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.estado.aviso, '');
  assert.equal(f.estado.rota.nome, 'inicio');
  assert.ok(!f.classes.has('large'));
  assert.equal(ctx.signal.aborted, true);
  assert.equal(await ctx.salvar({ tema: 'Ação antiga' }), false);
  assert.equal(await f.ciclo.repetir(), false);
  assert.deepEqual(f.chamadas.map(x => x.method), ['GET', 'PUT', 'PUT', 'GET']);
  await setImmediate();
  assert.equal(notificacoes, 0);
});

test('com a tela aberta, o alerta da conferência sai quando a conta volta a responder', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const { ctx } = f.atual;
  const falhar = async () => {
    f.respostas.push(semServico);
    assert.equal(await f.sessao.conferir(), false);
    assert.match(f.estado.erro.mensagem, /conferir a conta/);
    assert.equal(f.estado.liberada, true);
  };

  await falhar();
  assert.equal(await f.sessao.conferir(), true);
  assert.equal(f.estado.erro, undefined);

  await falhar();
  f.ciclo.ir('ajuda');
  assert.match(f.estado.erro.mensagem, /conferir a conta/);
  f.respostas.push(semServico);
  assert.equal(await f.atual.ctx.salvar({ tema: 'Por confirmar' }), false);
  assert.match(f.estado.erro.mensagem, /conferir a conta/);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.estado.erro, undefined);

  await falhar();
  assert.equal(await f.atual.ctx.salvar({ tema: 'Confirmado' }), true);
  assert.equal(f.estado.erro, undefined);
  assert.equal(ctx.signal.aborted, true);
});

test('com a página oculta, nenhuma resposta tira o alerta da conferência', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  const espera = suspender(f);
  const salvamento = f.atual.ctx.salvar({ tema: 'Em trânsito' });
  await espera.pronto;
  f.respostas.push(semServico);
  assert.equal(await f.sessao.conferir(), false);
  f.ciclo.visibilidade(true);
  espera.liberar();
  await salvamento;
  assert.match(f.estado.erro.mensagem, /conferir a conta/);
  assert.equal(await f.sessao.conferir(), true);
  assert.match(f.estado.erro.mensagem, /conferir a conta/);
  assert.equal(f.estado.liberada, false);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(f.estado.erro, undefined);
});

test('trocar de conta após uma falha de consulta limpa o alerta anterior', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.visibilidade(true);
  f.respostas.push(semServico);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.match(f.estado.erro.mensagem, /conferir a conta/);

  f.trocar(aluna);
  assert.equal(await f.ciclo.repetir(), false);
  assert.equal(f.estado.expirada, true);
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.atual, undefined);
});

test('Conta só remonta a prévia depois de confirmar a gravação recuperada e conferir a conta', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const velha = f.atual;
  f.respostas.push(semServico);
  assert.equal(await velha.ctx.salvar({ legado: { ignorado: true } }), false);
  f.respostas.push(efetuar => efetuar());
  const espera = suspender(f);
  const retry = f.ciclo.repetir();
  await Promise.race([espera.pronto, retry]);
  assert.equal(f.chamadas.at(-1).method, 'GET');
  assert.equal(f.atual, velha);
  assert.equal(f.estado.liberada, false);
  assert.equal(f.estado.recuperando, true);
  const numero = f.chamadas.length;
  assert.equal(await f.ciclo.repetir(), false);
  assert.equal(f.chamadas.length, numero);
  espera.liberar();
  assert.equal(await retry, true);
  assert.notEqual(f.atual, velha);
  assert.equal(velha.ctx.signal.aborted, true);
  assert.equal(f.atual.dados.legado.ignorado, true);
  assert.equal(f.estado.recuperando, false);
});

test('DELETE desmonta no início, oferece recuperação e volta à conta após o ACK', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  assert.equal(await f.atual.ctx.salvar(grande), true);
  f.ciclo.ir('conta');
  const velha = f.atual;
  const espera = suspender(f);
  const excluir = f.sessao.apagar();
  await espera.pronto;
  assert.equal(velha.ctx.signal.aborted, true);
  assert.equal(f.atual, undefined);
  assert.equal(f.estado.liberada, false);
  assert.ok(!f.classes.has('large'));
  espera.liberar(semServico());
  assert.equal(await excluir, false);
  assert.equal(f.estado.erro.repetivel, true);
  assert.match(f.estado.erro.mensagem, /exclusão/);
  f.respostas.push(efetuar => efetuar());
  const conferindo = suspender(f);
  const repetir = f.ciclo.repetir();
  await Promise.race([conferindo.pronto, repetir]);
  assert.equal(f.chamadas.at(-1).method, 'GET');
  assert.equal(f.estado.liberada, false);
  assert.equal(f.atual, undefined);
  conferindo.liberar();
  assert.equal(await repetir, true);
  assert.equal(f.chamadas[2].body, f.chamadas[3].body);
  assert.equal(f.atual.nome, 'conta');
  assert.deepEqual(f.atual.dados, {});
  assert.equal(f.estado.aviso, 'Dados apagados da conta.');
  f.ciclo.ir('inicio');
  assert.equal(f.estado.aviso, '');
});

test('409 aborta contexto, descarta callbacks e remonta os dados confirmados de outra aba', { timeout: 2000 }, async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('frases');
  const velha = f.atual;
  let aviso = 0;
  velha.ctx.aoConfirmarDados(() => { aviso++; });
  const corpo = {
    conta: velha.ctx.conta, revisao: 0, operacao: crypto.randomUUID(), dados: { tema: 'Mudança em outra aba' }
  };
  const externa = await fetch('/api/conta', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  assert.equal(externa.status, 200);
  const remonte = Promise.withResolvers();
  f.aoMontar(remonte.resolve);
  assert.equal(await velha.ctx.salvar({ tema: 'Rascunho local' }), false);
  assert.equal(aviso, 0);
  assert.equal(velha.ctx.signal.aborted, true);
  assert.equal((await remonte.promise).dados.tema, 'Mudança em outra aba');
  assert.equal(f.estado.erro.repetivel, false);
});

test('um 409 durante o reenvio em Conta atualiza os dados com uma única consulta', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const anterior = f.atual;
  f.respostas.push(semServico);
  assert.equal(await anterior.ctx.salvar({ tema: 'Primeira aba' }), false);

  const outraAba = {
    conta: anterior.ctx.conta, revisao: 0, operacao: crypto.randomUUID(), dados: { tema: 'Segunda aba' }
  };
  const externa = await fetch('/api/conta', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(outraAba) });
  assert.equal(externa.status, 200);

  let statusDoReenvio;
  f.respostas.push(async efetuar => {
    const resposta = await efetuar();
    statusDoReenvio = resposta.status;
    return resposta;
  }, efetuar => efetuar(), semServico);
  assert.equal(await f.ciclo.repetir(), false);
  assert.equal(statusDoReenvio, 409);
  assert.deepEqual(f.chamadas.map(item => item.method), ['GET', 'PUT', 'PUT', 'PUT', 'GET']);
  assert.equal(anterior.ctx.signal.aborted, true);
  assert.equal(f.atual.dados.tema, 'Segunda aba');
  assert.equal(f.estado.liberada, true);
});

test('a recuperação global repete a consulta de Conta sem refazer nenhuma escrita', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  f.respostas.push(semServico);
  assert.equal(await f.sessao.conferir(), false);
  assert.match(f.estado.erro.mensagem, /conferir a conta/);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.estado.erro, undefined);
  assert.deepEqual(f.chamadas.map(x => x.method), ['GET', 'GET', 'GET']);
});

test('perder acesso ao voltar cancela um salvamento em andamento com resposta atrasada', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  const { ctx } = f.atual;
  const espera = suspender(f, true);
  const gravacao = ctx.salvar({ tema: 'Resposta da conta anterior' });
  await espera.pronto;
  f.ciclo.visibilidade(true);
  f.trocar(undefined);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(await gravacao, false);
  espera.liberar();
  assert.ok(ctx.signal.aborted);
  assert.equal(f.atual, undefined);
  assert.equal(f.estado.expirada, true);
});

test('401 inicial preserva o estado de sessão encerrada', async t => {
  const f = fixture(t);
  f.trocar(undefined);
  await f.ciclo.iniciar();
  assert.equal(f.atual, undefined);
  assert.equal(f.estado.expirada, true);
  assert.equal(f.publicacoes.length, 1);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(f.chamadas.length, 1);
});


test('geração encerrada só deixa o contexto ler dados públicos', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  const { ctx } = f.atual;
  f.sessao.fechar();
  assert.equal(ctx.avisar('Mensagem atrasada'), undefined);
  assert.equal(f.estado.aviso, '');
  ctx.sessaoExpirada();
  assert.equal(f.estado.expirada, false);
});

test('confirmação normal de boas-vindas não troca a página em uso e ACK posterior preserva Meu plano', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  assert.equal(f.publicacoes.length, 1);
  const boasVindas = f.atual;
  assert.equal(await boasVindas.ctx.ajustarLetra(true), true);
  assert.equal(f.atual, boasVindas);
  assert.equal(f.atual.ctx.confirmados.preferencias.boasVindas, undefined);
  const espera = suspender(f, true);
  const salvar = f.atual.ctx.salvar(grande);
  await espera.pronto;
  f.ciclo.ir('ajuda');
  const ajuda = f.atual;
  espera.liberar();
  assert.equal(await salvar, true);
  assert.equal(f.atual, ajuda);
  f.ciclo.ir('inicio');
  const plano = f.atual;
  assert.equal(plano.dados.preferencias.boasVindas, true);
  assert.equal(await plano.ctx.salvar({ ...grande, tema: 'Guardado' }), true);
  assert.equal(f.atual, plano);
});

test('ACK agendado é descartado se a pessoa sair antes da notificação do componente', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('frases');
  let notificacoes = 0;
  f.atual.ctx.aoConfirmarDados(() => { notificacoes++; });
  f.aoExibir(() => {
    f.aoExibir(undefined);
    f.ciclo.ir('ajuda');
  });
  assert.equal(await f.atual.ctx.salvar({ tema: 'Guardado' }), true);
  assert.equal(f.atual.nome, 'ajuda');
  assert.equal(notificacoes, 0);
});

test('expiração anunciada pelo módulo de voz fecha a sessão e cancela escrita em andamento', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  const { ctx } = f.atual;
  const espera = suspender(f, true);
  const salvar = ctx.salvar({ tema: 'Guardado' });
  await espera.pronto;
  ctx.sessaoExpirada();
  const { signal } = f.chamadas.at(-1);
  espera.liberar();
  assert.equal(signal.aborted, true);
  assert.equal(await salvar, false);
  assert.equal(f.estado.expirada, true);
});

test('Conta permanece montada em um ACK normal', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const tela = f.atual;
  assert.equal(await tela.ctx.salvar({ tema: 'Guardado' }), true);
  assert.equal(f.atual, tela);
  assert.equal(f.chamadas.length, 2);
});

test('o início em aba oculta espera uma conferência visível', async t => {
  const f = fixture(t, true);
  await f.ciclo.iniciar();
  assert.equal(f.atual, undefined);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(f.chamadas.length, 2);
  assert.equal(f.atual.nome, 'inicio');
});

test('o retorno à aba antes da abertura requer uma consulta nova assim que a sessão chega', async t => {
  const f = fixture(t);
  const espera = suspender(f);
  const iniciar = f.ciclo.iniciar();
  await espera.pronto;
  f.ciclo.visibilidade(true);
  try {
    assert.equal(await f.ciclo.visibilidade(false), false);
  } finally {
    espera.liberar();
  }
  await iniciar;
  assert.equal(f.chamadas.length, 2);
  assert.equal(f.atual.nome, 'inicio');
});

test('o aviso com erro repetível rejeita um segundo toque durante reenvio e nenhum toque em aba oculta', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.respostas.push(semServico);
  assert.equal(await f.atual.ctx.salvar({ tema: 'A confirmar' }), false);
  f.ciclo.visibilidade(true);
  const publicacoes = f.publicacoes.length;
  assert.equal(await f.ciclo.repetir(), false);
  assert.equal(f.publicacoes.length, publicacoes);
  assert.equal(await f.ciclo.visibilidade(false), true);
  const espera = suspender(f, true);
  const retry = f.ciclo.repetir();
  await espera.pronto;
  try {
    assert.equal(await Promise.race([f.ciclo.repetir(), setImmediate('Em andamento')]), false);
  } finally {
    espera.liberar();
  }
  assert.equal(await retry, true);
});


test('repetir um salvamento da conversa limpa ambos os avisos e preserva rascunho e foco', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('livre');
  const conversa = f.atual;
  conversa.campo.valor = 'Minha resposta ainda em edição';
  conversa.campo.focus();
  f.respostas.push(semServico);
  assert.equal(await conversa.ctx.guardar({ en: 'Thank you.', pt: 'Obrigada.', origem: 'cena' }), false);
  conversa.ctx.avisar('A frase ainda não foi guardada.');
  assert.equal(f.estado.aviso, 'A frase ainda não foi guardada.');
  assert.equal(f.estado.erro.repetivel, true);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.estado.aviso, '');
  assert.equal(f.atual, conversa);
  assert.equal(conversa.campo.valor, 'Minha resposta ainda em edição');
  assert.equal(f.documento.activeElement, conversa.campo);
  assert.equal(conversa.ctx.confirmados.frases.length, 1);
});

async function abrirCena(t, etapa = 'confirmacao') {
  const f = fixture(t, false, true);
  await f.ciclo.iniciar();
  const pendentes = { hotel: { etapa: 'virada', versao: 1, quando: 20 } };
  if (etapa === 'confirmacao') {
    pendentes[cena.id] = { etapa, versao: 1, quando: 10, modo: 'escrita' };
  }
  assert.equal(await f.atual.ctx.salvar({ pendentes }), true);
  assert.equal(f.ciclo.ir('cena', cena.id), true);
  function botao(texto) {
    const controle = [...f.raiz.nos()].find(no => no.tag === 'button' && no.textContent === texto);
    assert.ok(controle, `O botão ${texto} deve estar na cena.`);
    return controle;
  }
  if (etapa === 'confirmacao') {
    const ouvir = botao('Ouvir').onclick();
    f.audioPendente.resolve(true);
    await ouvir;
  }
  return Object.assign(f, {
    ctx: f.atual.ctx, pendentes, botao,
    // Sem a confirmação da conta, a pausa continua na tela e o novo toque é só o de sair.
    async sair() {
      if (!f.raiz.querySelector('.pratica-folha')) await botao('Pausar').onclick();
      return botao('Sair e continuar depois').onclick();
    },
    retomar() { botao('Retomar a conversa').onclick(); },
    concluir() {
      botao('Escrever').onclick();
      f.raiz.querySelector('textarea').value = 'The aisle seat, please.';
      botao('Responder').onclick();
    },
    async falharAoConcluir(gravou) {
      const falhou = Promise.withResolvers();
      f.aoExibir(estado => { if (estado.erro?.repetivel) falhou.resolve(); });
      f.respostas.push(async efetuar => {
        if (gravou) assert.equal((await efetuar()).status, 200);
        return semServico();
      });
      this.concluir();
      await falhou.promise;
      await setImmediate();
      assert.equal(this.ctx.confirmados.progresso, undefined);
      assert.equal(this.ctx.dados.progresso.length, 1);
    }
  });
}

for (const gravou of [false, true]) {
  test(`Tentar salvar recupera o resultado ${gravou ? 'gravado sem ACK' : 'barrado pelo 503'}`, async t => {
    const f = await abrirCena(t);
    await f.falharAoConcluir(gravou);
    const chamada = f.chamadas.at(-1);
    const antes = f.chamadas.length;
    assert.equal(await f.botao('Tentar salvar').onclick(), true);
    assert.equal(f.chamadas.length, antes + 1);
    assert.equal(f.chamadas.at(-1).body, chamada.body);
    assert.equal(f.ctx.confirmados.progresso.length, 1);
    assert.equal(f.ctx.confirmados.progresso[0].id, cena.id);
    assert.deepEqual(f.ctx.confirmados.pendentes, { hotel: f.pendentes.hotel });
    assert.equal(f.raiz.querySelector('h1').textContent, cena.desfecho);
    assert.equal(f.documento.activeElement, f.raiz.querySelector('h1'));
    assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 2);
  });
}

test('Tentar salvar aguarda o retry global em andamento com o mesmo corpo e uma única gravação', async t => {
  const f = await abrirCena(t);
  await f.falharAoConcluir();
  const chamada = f.chamadas.at(-1);
  const antes = f.chamadas.length;
  const espera = suspender(f, true);
  const global = f.ciclo.repetir();
  await espera.pronto;
  const cartao = f.botao('Tentar salvar').onclick();
  try {
    assert.equal(await Promise.race([cartao, setImmediate('aguardando')]), 'aguardando');
    assert.equal(f.ctx.confirmados.progresso, undefined);
    assert.equal(f.chamadas.length, antes + 1);
  } finally {
    espera.liberar();
  }
  assert.deepEqual(await Promise.all([global, cartao]), [true, true]);
  assert.equal(f.chamadas.at(-1).body, chamada.body);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 2);
});

test('Tentar salvar não confirma nem reenvia outra operação que ficou na fila antes do resultado', async t => {
  const f = await abrirCena(t);
  f.respostas.push(semServico);
  assert.equal(await f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id }), false);
  const antes = f.chamadas.length;
  f.concluir();
  await setImmediate();
  assert.equal(await f.botao('Tentar salvar').onclick(), false);
  assert.equal(f.chamadas.length, antes);
  assert.equal(f.ctx.confirmados.progresso, undefined);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.ctx.confirmados.frases.length, 1);
  assert.equal(f.ctx.confirmados.progresso, undefined);
  assert.equal(await f.botao('Tentar salvar').onclick(), true);
  assert.equal(f.ctx.confirmados.frases.length, 1);
  assert.equal(f.ctx.confirmados.progresso.length, 1);
});

test('Pausar após 503 aguarda o ACK do mesmo passo antes de voltar ao plano', async t => {
  const f = await abrirCena(t);
  let agora = Date.now();
  t.mock.method(Date, 'now', () => agora);
  f.respostas.push(semServico);
  await f.sair();
  assert.equal(f.estado.rota.nome, 'cena');
  assert.equal(f.ctx.confirmados.pendentes[cena.id].quando, 10);
  const primeira = f.chamadas.at(-1).body;
  agora += 50;
  await f.sair();
  assert.equal(f.chamadas.at(-1).body, primeira);
  assert.deepEqual(JSON.parse(f.sessao.exportar()).pendentes, JSON.parse(primeira).dados.pendentes);
  assert.equal(f.estado.rota.nome, 'inicio');
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 2);
});

test('Pausar recupera uma nova pausa do mesmo passo, mesmo com a confirmação anterior disponível', async t => {
  const f = await abrirCena(t);
  let agora = Date.now();
  t.mock.method(Date, 'now', () => agora);
  await f.sair();
  const primeira = f.atual.ctx.confirmados.pendentes[cena.id].quando;
  f.ciclo.ir('cena', cena.id);
  agora += 50;
  f.respostas.push(semServico);
  await f.sair();
  const corpo = f.chamadas.at(-1).body;
  const segundo = f.atual.ctx.dados.pendentes[cena.id].quando;
  assert.notEqual(segundo, primeira);
  agora += 50;
  await f.sair();
  assert.equal(f.estado.rota.nome, 'inicio');
  assert.equal(f.atual.ctx.confirmados.pendentes[cena.id].quando, segundo);
  assert.equal(f.chamadas.at(-1).body, corpo);
});

test('Pausar mantém a conversa aberta após ACK com o carimbo do passo anterior', async t => {
  const f = await abrirCena(t);
  let agora = Date.now();
  t.mock.method(Date, 'now', () => agora);
  await f.sair();
  const anterior = f.atual.ctx.confirmados.pendentes[cena.id];
  f.ciclo.ir('cena', cena.id);
  agora += 50;
  f.respostas.push(semServico);
  await f.sair();
  f.respostas.push(async efetuar => {
    const novo = await (await efetuar()).json();
    novo.dados.pendentes[cena.id] = anterior;
    return Response.json(novo);
  });
  await f.sair();
  assert.equal(f.estado.rota.nome, 'cena');
  assert.equal(f.atual.ctx.confirmados.pendentes[cena.id].quando, anterior.quando);
});

async function prepararPausa(t) {
  const f = await abrirCena(t, 'abertura');
  let agora = Date.now();
  t.mock.method(Date, 'now', () => agora++);
  const gabarito = Promise.withResolvers();
  f.aoExibir(() => {
    if (f.ctx.confirmados.pendentes[cena.id]?.escuta === 'praticar') gabarito.resolve();
  });
  f.botao('Ver texto').onclick();
  f.botao('Ver a resposta e seguir').onclick();
  await gabarito.promise;
  f.aoExibir(undefined);
  const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
  return Object.assign(f, { aviso });
}

const avisoDeGravacao =
  'Ainda não foi salvo. Para salvar o que você fez, toque em Pausar e escolha “Sair e continuar depois”.';
const avisoNaPausa = 'Ainda não foi salvo. Toque em “Sair e continuar depois” para salvar.';

for (const gravou of [false, true]) {
  test(`O reenvio global limpa o aviso da pausa ${gravou ? 'gravada sem ACK' : 'barrada pelo 503'}`, async t => {
    const f = await prepararPausa(t);
    const antes = f.ctx.confirmados.pendentes[cena.id];
    f.respostas.push(async efetuar => {
      if (gravou) assert.equal((await efetuar()).status, 200);
      return semServico();
    });
    await f.sair();
    const corpo = f.chamadas.at(-1).body;
    const pausa = JSON.parse(corpo).dados.pendentes[cena.id];
    assert.notEqual(pausa.quando, antes.quando);
    assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], antes);
    assert.equal(f.aviso.textContent, avisoNaPausa);
    assert.equal(f.estado.erro.repetivel, true);
    f.retomar();
    assert.equal(f.aviso.textContent, avisoDeGravacao);
    f.botao('Escrever').onclick();
    const campo = f.raiz.querySelector('textarea');
    campo.value = 'Can I have an aisle seat?';
    const chamadas = f.chamadas.length;
    assert.equal(await f.ciclo.repetir(), true);
    assert.equal(f.chamadas.length, chamadas + 1);
    assert.equal(f.chamadas.at(-1).body, corpo);
    assert.deepEqual(f.ctx.confirmados.pendentes, { [cena.id]: pausa, hotel: f.pendentes.hotel });
    assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 4);
    assert.equal(f.estado.erro, undefined);
    assert.equal(f.estado.rota.nome, 'cena');
    assert.equal(f.raiz.querySelector('textarea'), campo);
    assert.equal(f.documento.activeElement, campo);
    assert.equal(campo.value, 'Can I have an aisle seat?');
    assert.equal(f.aviso.textContent, '');
  });
}

const gravarSemAck = async efetuar => {
  assert.equal((await efetuar()).status, 200);
  return semServico();
};
const conferirConta = { 'a conta é conferida': f => f.sessao.conferir(), '“Tentar de novo” responde': f => f.ciclo.repetir() };

for (const [caso, conferir] of Object.entries(conferirConta)) for (const toques of [2, 3]) {
  test(`Com ${toques} toques em sair e a resposta do último perdida, o aviso da pausa sai quando ${caso}`, async t => {
    const f = await prepararPausa(t);
    for (let toque = 1; toque < toques; toque++) {
      f.respostas.push(semServico);
      await f.sair();
      assert.equal(f.aviso.textContent, avisoNaPausa);
    }
    const passo = f.ctx.dados.pendentes[cena.id];
    f.respostas.push(gravarSemAck);
    await f.sair();
    assert.equal(f.aviso.textContent, avisoNaPausa);
    assert.equal(await conferir(f), true);
    assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
    assert.equal(f.estado.rota.nome, 'cena');
    assert.equal(f.aviso.textContent, '');
  });
}

test('O aviso da pausa sai com o passo do segundo toque quando uma frase na fila impediu o envio do primeiro', async t => {
  const f = await prepararPausa(t);
  f.respostas.push(semServico);
  assert.equal(await f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id }), false);
  const chamadas = f.chamadas.length;
  await f.sair();
  assert.equal(f.chamadas.length, chamadas, 'O passo do primeiro toque não entrou na fila');
  assert.equal(await f.ciclo.repetir(), true);
  f.respostas.push(semServico, gravarSemAck);
  await f.sair();
  const passo = f.ctx.dados.pendentes[cena.id];
  await f.sair();
  assert.equal(f.aviso.textContent, avisoNaPausa);
  assert.equal(await f.sessao.conferir(), true);
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
  assert.equal(f.aviso.textContent, '');
});

test('O aviso da pausa fica depois do segundo toque enquanto a conta não tem o passo', async t => {
  const f = await prepararPausa(t);
  const antes = f.ctx.confirmados.pendentes[cena.id];
  f.respostas.push(semServico, semServico);
  await f.sair();
  await f.sair();
  assert.equal(await f.sessao.conferir(), true);
  f.ciclo.visibilidade(true);
  await f.ciclo.visibilidade(false);
  f.respostas.push(semServico);
  assert.equal(await f.ciclo.repetir(), false);
  await setImmediate();
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], antes);
  assert.equal(f.aviso.textContent, avisoNaPausa);
});

test('Um ACK com o carimbo de um passo anterior não tira o aviso do segundo toque', async t => {
  const f = await prepararPausa(t);
  const { quando, ...conteudo } = f.ctx.confirmados.pendentes[cena.id];
  f.respostas.push(semServico, async efetuar => {
    const novo = await (await efetuar()).json();
    const { quando: _, ...enviado } = novo.dados.pendentes[cena.id];
    assert.deepEqual(enviado, conteudo, 'Os dois passos só diferem no instante');
    novo.dados.pendentes[cena.id] = { ...conteudo, quando };
    return Response.json(novo);
  });
  await f.sair();
  await f.sair();
  await setImmediate();
  assert.equal(f.ctx.confirmados.pendentes[cena.id].quando, quando);
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.estado.rota.nome, 'cena');
  assert.equal(f.aviso.textContent, avisoNaPausa);
});

// `assentar` não espera o que a conta simulada grava de verdade.
const filaGravada = f => ate(() => JSON.stringify(f.ctx.dados) === JSON.stringify(f.ctx.confirmados), 'A conta deve gravar a fila');
const filaPausada = f => ate(() => f.estado.erro?.repetivel, 'A fila deve parar na falha');

// Com a escuta já respondida, ouvir de novo grava no começo e no fim do áudio, com o conteúdo de antes.
test('Na conversa, o aviso sai quando a conta tem o passo, mesmo que o áudio ouvido de novo acabe antes da resposta', async t => {
  const f = await abrirCena(t, 'abertura');
  let agora = Date.now();
  t.mock.method(Date, 'now', () => agora++);
  const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
  f.audioPendente.resolve(true);
  await f.botao('Ouvir o Charles').onclick();
  await filaGravada(f);
  f.respostas.push(semServico);
  f.botao('Janela').onclick();
  await assentar();
  assert.equal(aviso.textContent, avisoDeGravacao);
  const passo = f.ctx.dados.pendentes[cena.id];
  const chamadas = f.chamadas.length;
  const espera = suspender(f, true);
  await f.botao('Ouvir novamente').onclick();
  await espera.pronto;
  assert.equal(aviso.textContent, '');
  espera.liberar(semServico());
  await assentar();
  assert.equal(f.chamadas.length, chamadas + 1);
  assert.equal(aviso.textContent, avisoDeGravacao);
  assert.equal(await f.sessao.conferir(), true);
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
  assert.equal(aviso.textContent, '');
});

// A frase é gravada e a resposta se perde. Na volta, a sessão reenvia a fila, e o passo do primeiro gesto fica a caminho, sem erro no ciclo.
async function deixarPassoACaminho(f, gesto) {
  const frase = suspender(f, true);
  void f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id });
  await frase.pronto;
  const primeiro = gesto();
  await assentar();
  frase.liberar(semServico());
  await primeiro;
  await assentar();
  const passo = f.ctx.dados.pendentes[cena.id];
  f.ciclo.visibilidade(true);
  // GET, reenvio da frase e, atrás dela, o passo do primeiro gesto, que demora.
  f.respostas.push(efetuar => efetuar(), efetuar => efetuar());
  const lento = suspender(f);
  void f.ciclo.visibilidade(false);
  await lento.pronto;
  // Com uma volta só, a tela ainda espera a conta e não aceita outro toque.
  f.ciclo.visibilidade(true);
  await f.ciclo.visibilidade(false);
  return { passo, lento };
}

for (const escondido of [false, true]) {
  test(`O aviso do segundo toque fica quando a conta confirma o primeiro com o segundo já na fila${escondido ? ', com o aplicativo escondido' : ''}`, async t => {
    const f = await prepararPausa(t);
    const { passo, lento } = await deixarPassoACaminho(f, f.sair);
    const segundo = f.sair();
    await assentar();
    const novo = f.ctx.dados.pendentes[cena.id];
    assert.ok(novo.quando > passo.quando, 'O segundo toque entrou na fila');
    if (escondido) f.ciclo.visibilidade(true);
    f.respostas.push(semServico);
    lento.liberar();
    await segundo;
    if (escondido) await f.ciclo.visibilidade(false);
    await assentar();
    assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
    assert.deepEqual(f.ctx.dados.pendentes[cena.id], novo);
    assert.equal(f.estado.rota.nome, 'cena');
    assert.equal(f.aviso.textContent, avisoNaPausa);
  });
}

async function responderEscuta(t) {
  const f = await abrirCena(t, 'abertura');
  let agora = Date.now();
  t.mock.method(Date, 'now', () => agora++);
  f.audioPendente.resolve(true);
  await f.botao('Ouvir o Charles').onclick();
  await filaGravada(f);
  return Object.assign(f, {
    aviso: f.raiz.querySelector('.guiada').filhos.at(-1),
    responder: () => f.botao('Janela').onclick(),
    async ouvirDeNovo() {
      await f.botao('Ouvir novamente').onclick();
      await assentar();
      return f.ctx.dados.pendentes[cena.id];
    }
  });
}

test('Na conversa, o aviso fica quando a conta confirma a resposta com a fala ouvida de novo já na fila', async t => {
  const f = await responderEscuta(t);
  const { passo, lento } = await deixarPassoACaminho(f, f.responder);
  const novo = await f.ouvirDeNovo();
  assert.ok(novo.quando > passo.quando, 'Ouvir de novo entrou na fila');
  f.respostas.push(semServico);
  lento.liberar();
  await filaPausada(f);
  await assentar();
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
  assert.deepEqual(f.ctx.dados.pendentes[cena.id], novo);
  assert.equal(f.aviso.textContent, avisoDeGravacao);
});

// Outro gesto substitui o salvamento que pôs o passo na fila, antes da resposta. O recado que fica é o desse outro gesto.
test('O aviso fica com um passo na fila quando o gesto seguinte só espera uma consulta lenta da conta', async t => {
  const f = await responderEscuta(t);
  const { passo, lento } = await deixarPassoACaminho(f, f.responder);
  const novo = await f.ouvirDeNovo();
  f.ciclo.visibilidade(true);
  f.respostas.push(semServico);
  await f.ciclo.visibilidade(false);
  const consulta = suspender(f);
  const reenvio = f.ciclo.repetir();
  await consulta.pronto;
  f.ciclo.visibilidade(true);
  await f.ciclo.visibilidade(false);
  const { liberada, recuperando, erro } = f.estado;
  assert.deepEqual({ liberada, recuperando, erro }, { liberada: true, recuperando: true, erro: undefined });
  assert.deepEqual(await f.ouvirDeNovo(), novo, 'O último gesto não entrou na fila');
  consulta.liberar();
  await reenvio;
  await assentar();
  assert.equal(f.aviso.textContent, avisoDeGravacao);
  f.respostas.push(semServico);
  lento.liberar();
  await filaPausada(f);
  await assentar();
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
  assert.deepEqual(f.ctx.dados.pendentes[cena.id], novo);
  assert.equal(f.aviso.textContent, avisoDeGravacao);
  assert.equal(await f.ciclo.repetir(), true);
  await assentar();
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], novo);
  assert.equal(f.aviso.textContent, '');
});

// A conta já tem a resposta, mas uma frase presa na fila impede o salvamento do gesto seguinte.
test('O aviso de um gesto que não entrou na fila não sai com o passo que a conta já tinha confirmado', async t => {
  const f = await responderEscuta(t);
  const espera = suspender(f);
  f.responder();
  await espera.pronto;
  void f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id });
  espera.liberar(semServico());
  await assentar();
  assert.equal(f.aviso.textContent, avisoDeGravacao);
  f.respostas.push(efetuar => efetuar(), semServico);
  assert.equal(await f.ciclo.repetir(), false);
  await assentar();
  assert.equal(f.aviso.textContent, '');
  await f.ouvirDeNovo();
  assert.equal(f.aviso.textContent, avisoDeGravacao);
});

test('O aviso da segunda escuta fica quando a conta confirma só a primeira', async t => {
  const f = await abrirCena(t, 'abertura');
  const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
  f.audioPendente.resolve(true);
  f.respostas.push(semServico);
  await f.botao('Ouvir o Charles').onclick();
  await assentar();
  assert.equal(aviso.textContent, avisoDeGravacao);
  const passo = f.ctx.dados.pendentes[cena.id];
  assert.equal(passo.ouviu, 1);
  const chamadas = f.chamadas.length;
  await f.botao('Ouvir novamente').onclick();
  await assentar();
  assert.equal(f.chamadas.length, chamadas, 'A segunda escuta não entrou na fila');
  assert.equal(aviso.textContent, avisoDeGravacao);
  assert.equal(await f.ciclo.repetir(), true);
  await assentar();
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
  assert.equal(aviso.textContent, avisoDeGravacao);
});

test('O aviso do exemplo fica quando o salvamento que ele substituiu falha depois e “Tentar de novo” grava o passo antigo', async t => {
  const f = await responderEscuta(t);
  f.respostas.push(semServico);
  f.responder();
  await assentar();
  const passo = f.ctx.dados.pendentes[cena.id];
  const reenvio = suspender(f);
  await f.botao('Ouvir novamente').onclick();
  await reenvio.pronto;
  [...f.raiz.nos()].find(no => no.tag === 'summary' && no.textContent === 'Ver exemplo de resposta')
    .onclick({ preventDefault() {} });
  await assentar();
  reenvio.liberar(semServico());
  await assentar();
  assert.equal(f.aviso.textContent, avisoDeGravacao);
  assert.equal(await f.ciclo.repetir(), true);
  await assentar();
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
  assert.equal(passo.apoio, false, 'A conta ainda não sabe do exemplo');
  assert.equal(f.aviso.textContent, avisoDeGravacao);
});

test('O reenvio da pausa anterior preserva o aviso de uma etapa mais recente ainda sem gravação', async t => {
  const f = await prepararPausa(t);
  f.respostas.push(semServico);
  await f.sair();
  assert.equal(f.aviso.textContent, avisoNaPausa);
  const corpo = f.chamadas.at(-1).body;
  const chamadas = f.chamadas.length;
  f.retomar();
  f.concluir();
  await setImmediate();
  assert.equal(f.chamadas.length, chamadas);
  assert.equal(f.raiz.querySelector('h1').textContent, 'Mudança de planos');
  assert.equal(f.aviso.textContent, avisoDeGravacao);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.chamadas.length, chamadas + 1);
  assert.equal(f.chamadas.at(-1).body, corpo);
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], JSON.parse(corpo).dados.pendentes[cena.id]);
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.raiz.querySelector('h1').textContent, 'Mudança de planos');
  assert.equal(f.aviso.textContent, avisoDeGravacao);
});

for (const gravou of [false, true]) {
  test(`A pausa após responder preserva a orientação quando só a escuta é recuperada ${gravou ? 'sem ACK' : 'após 503'}`, async t => {
    const f = await abrirCena(t, 'abertura');
    let agora = Date.now();
    t.mock.method(Date, 'now', () => agora++);
    const audioIniciado = Promise.withResolvers();
    f.aoExibir(() => {
      if (f.ctx.confirmados.pendentes[cena.id]) audioIniciado.resolve();
    });
    const ouvir = f.botao('Ouvir o Charles').onclick();
    await audioIniciado.promise;
    const falhou = Promise.withResolvers();
    f.aoExibir(estado => { if (estado.erro?.repetivel) falhou.resolve(); });
    f.respostas.push(async efetuar => {
      if (gravou) assert.equal((await efetuar()).status, 200);
      return semServico();
    });
    f.audioPendente.resolve(true);
    await ouvir;
    await falhou.promise;
    await setImmediate();
    const escuta = f.chamadas.at(-1).body;
    const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
    assert.equal(aviso.textContent, avisoDeGravacao);
    f.concluir();
    await setImmediate();
    assert.equal(f.raiz.querySelector('h1').textContent, 'Mudança de planos');
    const chamadas = f.chamadas.length;
    await f.sair();
    assert.equal(f.chamadas.length, chamadas);
    assert.equal(aviso.textContent, avisoNaPausa);
    assert.equal(await f.ciclo.repetir(), true);
    assert.equal(f.chamadas.length, chamadas + 1);
    assert.equal(f.chamadas.at(-1).body, escuta);
    assert.equal(f.ctx.confirmados.pendentes[cena.id].etapa, 'abertura');
    assert.equal(f.estado.erro, undefined);
    assert.equal(f.estado.rota.nome, 'cena');
    assert.equal(aviso.textContent, avisoNaPausa);
    await f.sair();
    assert.equal(f.estado.rota.nome, 'inicio');
    assert.equal(f.ciclo.ir('cena', cena.id), true);
    assert.equal(f.raiz.querySelector('h1').textContent, 'Mudança de planos');
    assert.equal(f.atual.ctx.confirmados.pendentes[cena.id].etapa, 'virada');
  });
}

test('O aviso da pausa espera seu ACK mesmo que o reenvio confirme uma frase antes', async t => {
  const f = await prepararPausa(t);
  const antes = f.ctx.confirmados.pendentes[cena.id];
  const espera = suspender(f);
  const frase = f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id });
  await espera.pronto;
  const pausa = f.sair();
  espera.liberar(semServico());
  assert.equal(await frase, false);
  await pausa;
  assert.equal(f.aviso.textContent, avisoNaPausa);
  f.respostas.push(efetuar => efetuar(), semServico);
  assert.equal(await f.ciclo.repetir(), false);
  assert.equal(f.ctx.confirmados.frases.length, 1);
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], antes);
  assert.equal(f.aviso.textContent, avisoNaPausa);
  const corpo = f.chamadas.at(-1).body;
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.chamadas.at(-1).body, corpo);
  assert.equal(f.aviso.textContent, '');
});

test('Um passo com o mesmo instante de uma pausa já salva não toma o ACK de uma frase', async t => {
  const f = await prepararPausa(t);
  const antes = f.ctx.confirmados.pendentes[cena.id];
  t.mock.method(Date, 'now', () => antes.quando);
  f.respostas.push(semServico);
  assert.equal(await f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id }), false);
  const chamadas = f.chamadas.length;
  await f.sair();
  assert.equal(f.chamadas.length, chamadas);
  assert.equal(f.aviso.textContent, avisoNaPausa);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.ctx.confirmados.frases.length, 1);
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], antes);
  assert.equal(f.aviso.textContent, avisoNaPausa);
});

// A falha de antes fica na fila e na faixa de avisos, mas a tela aberta de novo não sabe dela.
function reabrirCena(f) {
  const passo = f.ctx.dados.pendentes[cena.id];
  assert.equal(f.ciclo.ir('inicio'), true);
  assert.equal(f.ciclo.ir('cena', cena.id), true);
  f.ctx = f.atual.ctx;
  f.aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
  assert.equal(f.estado.erro.repetivel, true);
  assert.deepEqual(f.ctx.dados.pendentes[cena.id], passo);
  assert.notDeepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
  assert.equal(f.aviso.textContent, '');
  return passo;
}

for (const escondido of [false, true]) {
  test(`Na cena aberta de novo, o aviso da pausa sai quando a conta tem o passo da fila${escondido ? ', com o aplicativo escondido' : ''}`, async t => {
    const f = await prepararPausa(t);
    f.respostas.push(semServico);
    await f.sair();
    assert.equal(f.aviso.textContent, avisoNaPausa);
    const { body } = f.chamadas.at(-1);
    const passo = reabrirCena(f);
    const espera = suspender(f, true);
    const saida = f.sair();
    await espera.pronto;
    assert.equal(f.chamadas.at(-1).body, body, 'O toque reenvia o passo de antes');
    if (escondido) f.ciclo.visibilidade(true);
    espera.liberar(semServico());
    await saida;
    assert.equal(f.aviso.textContent, avisoNaPausa);
    assert.equal(await (escondido ? f.ciclo.visibilidade(false) : f.ciclo.repetir()), true);
    await ate(() => !f.aviso.textContent, 'O aviso deve sair');
    assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
    assert.equal(f.estado.erro, undefined);
    assert.equal(f.estado.rota.nome, 'cena');
  });
}

test('Na cena aberta de novo, o aviso da pausa fica enquanto a conta não tem o passo da fila', async t => {
  const f = await prepararPausa(t);
  const antes = f.ctx.confirmados.pendentes[cena.id];
  f.respostas.push(semServico);
  await f.sair();
  const passo = reabrirCena(f);
  f.respostas.push(semServico);
  await f.sair();
  assert.equal(f.aviso.textContent, avisoNaPausa);
  assert.equal(await f.sessao.conferir(), true);
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), true);
  f.respostas.push(semServico);
  assert.equal(await f.ciclo.repetir(), false);
  await assentar();
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], antes);
  assert.deepEqual(f.ctx.dados.pendentes[cena.id], passo);
  assert.equal(f.aviso.textContent, avisoNaPausa);
});

test('Na cena aberta de novo, o aviso da conversa sai quando a conta tem o passo da fala ouvida de novo', async t => {
  const f = await responderEscuta(t);
  f.responder();
  await filaGravada(f);
  f.respostas.push(semServico);
  await f.ouvirDeNovo();
  await filaPausada(f);
  assert.equal(f.aviso.textContent, avisoDeGravacao);
  const passo = reabrirCena(f);
  const espera = suspender(f, true);
  const ouvir = f.botao('Ouvir o Charles').onclick();
  await espera.pronto;
  assert.deepEqual(f.ctx.dados.pendentes[cena.id], passo, 'O gesto não entrou na fila');
  espera.liberar(semServico());
  await ouvir;
  await ate(() => f.aviso.textContent, 'A resposta perdida deve deixar o aviso');
  assert.equal(f.aviso.textContent, avisoDeGravacao);
  assert.equal(await f.sessao.conferir(), true);
  await ate(() => !f.aviso.textContent, 'O aviso deve sair');
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
});

test('Na cena aberta de novo, o aviso de um gesto com outro conteúdo fica quando a conta confirma o passo da fila', async t => {
  const f = await prepararPausa(t);
  f.respostas.push(semServico);
  await f.sair();
  const passo = reabrirCena(f);
  const chamadas = f.chamadas.length;
  f.concluir();
  await ate(() => f.aviso.textContent, 'O gesto que não entrou na fila deve deixar o aviso');
  assert.equal(f.raiz.querySelector('h1').textContent, 'Mudança de planos');
  assert.equal(f.chamadas.length, chamadas);
  assert.equal(await f.ciclo.repetir(), true);
  await assentar();
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], passo);
  assert.equal(passo.etapa, 'abertura', 'A conta ainda não sabe da etapa nova');
  assert.equal(f.aviso.textContent, avisoDeGravacao);
});

// Refaz uma sequência desde a cena aberta. Nenhuma resposta da conta sai antes de a sequência pedir.
// Devolve as saídas do aviso no último passo, cada uma conferida no instante em que acontece, e os passos que cabem depois dele.
async function percorrer(t, naPausa, sequencia) {
  const fim = [], presas = [];
  const f = await (naPausa ? prepararPausa : responderEscuta)({ mock: t.mock, after: fn => fim.push(fn) });
  f.respostas.push(undefined);
  f.respostas.shift = () => efetuar => {
    const { promise, resolve } = Promise.withResolvers();
    presas.push({ metodo: f.chamadas.at(-1).method, efetuar, soltar: resolve });
    return promise;
  };
  let saidas, saiu, reaberta = false;
  const passoDe = dados => JSON.stringify(Object.entries(dados.pendentes?.[cena.id] ?? {}).sort());
  function vigiar() {
    const { ctx } = f.atual, { salvar } = ctx;
    const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
    const texto = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(aviso), 'textContent');
    Object.defineProperty(aviso, 'textContent', { get: texto.get, set(novo) {
      if (this.textContent && !novo) {
        saiu = { reaberta, naConta: passoDe(f.sessao.dados) === passoDe(JSON.parse(f.sessao.exportar())) };
        queueMicrotask(() => { if (saiu) saidas.push(saiu); saiu = undefined; });
      }
      texto.set.call(this, novo);
    } });
    // No começo de um gesto, quem limpa o aviso é o próprio salvamento, que chama `ctx.salvar` em seguida.
    ctx.salvar = dados => { saiu = undefined; return salvar(dados); };
  }
  const presa = metodo => presas.findLastIndex(pedido => pedido.metodo === metodo);
  async function soltar(metodo, modo) {
    const i = presa(metodo);
    assert.ok(i >= 0, `Falta um ${metodo} à espera`);
    const [pedido] = presas.splice(i, 1);
    const resposta = modo !== 'recusar' && await pedido.efetuar();
    pedido.soltar(modo === 'gravar' ? resposta : semServico());
  }
  async function voltar(modo) {
    f.ciclo.visibilidade(true);
    void f.ciclo.visibilidade(false);
    await assentar();
    await soltar('GET', modo);
  }
  const ouvir = () => [...f.raiz.nos()].find(no => /^(Ouvir novamente|Ouvir o Charles)$/.test(no.textContent) && no.onclick);
  const naCena = () => f.estado.liberada && f.estado.rota.nome === 'cena';
  const temEscrita = () => presa('PUT') >= 0;
  // Cada passo diz quando cabe e o que faz.
  const passos = {
    gesto: [naCena, () => { void (naPausa ? f.sair() : ouvir().onclick()); }],
    gravar: [temEscrita, () => soltar('PUT', 'gravar')],
    perder: [temEscrita, () => soltar('PUT', 'perder')],
    consultar: [() => presa('GET') >= 0, () => soltar('GET', 'gravar')],
    voltar: [() => true, () => voltar('gravar')],
    repetir: [() => f.estado.erro?.repetivel && !f.estado.recuperando, () => { void f.ciclo.repetir(); }],
    reabrir: [naCena, () => {
      f.ciclo.ir('inicio');
      f.ciclo.ir('cena', cena.id);
      reaberta = true;
      vigiar();
    }]
  };
  const soNoPreparo = {
    recusar: [temEscrita, () => soltar('PUT', 'recusar')],
    responder: [naCena, () => { f.responder(); }],
    frase: [naCena, () => { void f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id }); }],
    voltarSemConta: [() => true, () => voltar('recusar')]
  };
  vigiar();
  try {
    for (const nome of sequencia) {
      const [cabe, fazer] = passos[nome] ?? soNoPreparo[nome];
      assert.ok(cabe(), `${sequencia.join(', ')}: ${nome}`);
      saidas = [];
      await fazer();
      await assentar();
    }
    return { saidas, seguintes: Object.keys(passos).filter(nome => passos[nome][0]()) };
  } finally {
    for (const fn of fim) fn();
    for (const pedido of presas) pedido.soltar(semServico());
    t.mock.restoreAll();
  }
}

test('O aviso nunca sai com um passo da cena na fila e fora da conta, em toda sequência de até três passos a partir de três filas', async t => {
  // Na conversa, ouvir de novo só repete o conteúdo depois da resposta.
  const filas = naPausa => {
    const primeiro = naPausa ? 'gesto' : 'responder';
    // O passo do primeiro gesto vai atrás de uma frase gravada sem ACK, e o ciclo já não tem erro.
    const aCaminho = ['frase', primeiro, 'perder', 'voltar', 'gravar', 'voltar'];
    return [
      [...naPausa ? [] : [primeiro, 'gravar'], 'gesto', 'recusar', 'reabrir', 'gesto', 'perder'],
      aCaminho,
      // Dois passos na fila. “Tentar de novo” ainda espera a conta, e a consulta da volta já respondeu.
      [...aCaminho, 'gesto', 'voltarSemConta', 'repetir', 'voltar']
    ];
  };
  const erradas = [], conferidas = { true: 0, false: 0 };
  let sequencias = 0;
  async function explorar(naPausa, sequencia, falta) {
    const { saidas, seguintes } = await percorrer(t, naPausa, sequencia);
    sequencias++;
    for (const { naConta, reaberta } of saidas) {
      conferidas[reaberta]++;
      if (!naConta) erradas.push(`${naPausa ? 'pausa' : 'conversa'}: ${sequencia.join(', ')}`);
    }
    if (!falta) return;
    // “Tentar de novo” e a reabertura só mudam o aviso com outro passo depois delas.
    const cabem = falta > 1 ? seguintes : seguintes.filter(passo => !['repetir', 'reabrir'].includes(passo));
    for (const passo of cabem) await explorar(naPausa, [...sequencia, passo], falta - 1);
  }
  for (const naPausa of [true, false]) for (const fila of filas(naPausa)) await explorar(naPausa, fila, 3);
  t.diagnostic(`${sequencias} sequências. Saídas do aviso: ${conferidas.false} na primeira abertura e ${conferidas.true} na cena aberta de novo`);
  assert.deepEqual(erradas, []);
  assert.ok(conferidas.false && conferidas.true, 'O aviso precisa sair nas duas aberturas');
});

async function reabrirComRelogioAtras(t, etapa) {
  const f = await abrirCena(t, etapa);
  let agora = Date.now();
  t.mock.method(Date, 'now', () => agora);
  await f.sair();
  const anterior = f.atual.ctx.confirmados.pendentes[cena.id];
  assert.equal(anterior.quando, agora);
  agora -= 60_000;
  assert.equal(f.ciclo.ir('cena', cena.id), true);
  return Object.assign(f, { ctx: f.atual.ctx, anterior, agora });
}

test('Com o relógio atrás, Pausar envia o passo atual depois do reenvio de outro item', async t => {
  const f = await reabrirComRelogioAtras(t, 'abertura');
  const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
  f.respostas.push(semServico);
  assert.equal(await f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id }), false);
  const chamadas = f.chamadas.length;
  f.concluir();
  await setImmediate();
  assert.equal(f.raiz.querySelector('h1').textContent, 'Mudança de planos');
  await f.sair();
  assert.equal(f.estado.rota.nome, 'cena');
  assert.equal(f.chamadas.length, chamadas);
  assert.equal(aviso.textContent, avisoNaPausa);
  assert.equal(await f.ciclo.repetir(), true);
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], f.anterior);
  assert.equal(aviso.textContent, avisoNaPausa);
  await f.sair();
  assert.equal(f.estado.rota.nome, 'inicio');
  assert.equal(f.chamadas.length, chamadas + 2);
  const enviada = JSON.parse(f.chamadas.at(-1).body).dados.pendentes[cena.id];
  assert.equal(enviada.etapa, 'virada');
  assert.ok(enviada.quando > f.anterior.quando);
  assert.deepEqual(f.atual.ctx.confirmados.pendentes[cena.id], enviada);
});

test('Com o relógio atrás, o segundo Pausar no mesmo passo reenvia a pausa sem confirmação', async t => {
  const f = await reabrirComRelogioAtras(t);
  f.respostas.push(semServico);
  await f.sair();
  assert.equal(f.estado.rota.nome, 'cena');
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], f.anterior);
  const { body } = f.chamadas.at(-1);
  const chamadas = f.chamadas.length;
  await f.sair();
  assert.equal(f.estado.rota.nome, 'inicio');
  assert.equal(f.chamadas.length, chamadas + 1);
  assert.equal(f.chamadas.at(-1).body, body);
  const { quando, ...passo } = f.anterior;
  assert.deepEqual(f.atual.ctx.confirmados.pendentes[cena.id], { ...passo, quando: quando + 1 });
});

test('Com o relógio atrás, reabrir a cena com uma pausa na fila ainda permite encerrar essa pausa', async t => {
  const f = await reabrirComRelogioAtras(t);
  f.respostas.push(semServico);
  await f.sair();
  assert.equal(f.ciclo.ir('inicio'), true);
  assert.equal(f.ciclo.ir('cena', cena.id), true);
  const { ctx } = f.atual;
  assert.equal(ctx.confirmados.pendentes[cena.id].quando, f.anterior.quando);
  assert.ok(ctx.dados.pendentes[cena.id].quando > f.anterior.quando);
  f.concluir();
  await setImmediate();
  assert.equal(ctx.confirmados.progresso, undefined);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(await f.botao('Tentar salvar').onclick(), true);
  assert.deepEqual(ctx.confirmados.pendentes, { hotel: f.pendentes.hotel });
  assert.deepEqual(ctx.confirmados.progresso.map(item => item.quando), [f.agora]);
});

test('A tarefa atual não usa a confirmação de uma pausa de outra versão', async t => {
  const f = await prepararPausa(t);
  const dados = f.ctx.dados;
  const outraVersao = { ...dados.pendentes[cena.id], versao: 2 };
  f.respostas.push(semServico, semServico);
  assert.equal(await f.ctx.salvar({ ...dados, pendentes: { ...dados.pendentes, [cena.id]: outraVersao } }), false);
  await f.sair();
  assert.equal(f.aviso.textContent, avisoNaPausa);
  assert.equal(await f.ciclo.repetir(), true);
  assert.deepEqual(f.ctx.confirmados.pendentes[cena.id], outraVersao);
  assert.equal(f.estado.rota.nome, 'cena');
  assert.equal(f.aviso.textContent, avisoNaPausa);
});

test('O reenvio global limpa o aviso da gravação de Ver a resposta e seguir', async t => {
  const f = await abrirCena(t, 'abertura');
  const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
  const falhou = Promise.withResolvers();
  f.aoExibir(estado => { if (estado.erro?.repetivel) falhou.resolve(); });
  f.respostas.push(semServico);
  f.botao('Ver a resposta e seguir').onclick();
  await falhou.promise;
  await setImmediate();
  assert.equal(aviso.textContent, avisoDeGravacao);
  const corpo = f.chamadas.at(-1).body;
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.chamadas.at(-1).body, corpo);
  assert.equal(f.ctx.confirmados.pendentes[cena.id].escuta, 'praticar');
  assert.equal(aviso.textContent, '');
});

test('O reenvio do gabarito mantém o aviso de um resultado que ainda não entrou na fila', async t => {
  const f = await abrirCena(t, 'abertura');
  const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
  const falhou = Promise.withResolvers();
  f.aoExibir(estado => { if (estado.erro?.repetivel) falhou.resolve(); });
  f.respostas.push(semServico);
  f.botao('Ver a resposta e seguir').onclick();
  await falhou.promise;
  await setImmediate();
  await f.botao('Pausar').onclick();
  f.botao('Encerrar conversa').onclick();
  await setImmediate();
  assert.equal(f.ctx.confirmados.pendentes[cena.id], undefined);
  assert.equal(aviso.textContent, 'Ainda não foi salvo. Toque em Tentar salvar para concluir.');
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.ctx.confirmados.pendentes[cena.id].escuta, 'praticar');
  assert.equal(f.ctx.confirmados.progresso, undefined);
  assert.ok(f.botao('Tentar salvar'));
  assert.equal(aviso.textContent, 'Ainda não foi salvo. Toque em Tentar salvar para concluir.');
});

test('Pausar exige que o ACK confirme o passo inteiro, mesmo quando o instante coincide', async t => {
  const f = fixture(t, false, true);
  await f.ciclo.iniciar();
  assert.equal(f.ciclo.ir('cena', cena.id), true);
  const ctx = f.atual.ctx;
  const aviso = f.raiz.querySelector('.guiada').filhos.at(-1);
  f.respostas.push(semServico);
  await f.raiz.querySelector('.guiada-pausar').onclick();
  await [...f.raiz.nos()].find(no => no.textContent === 'Sair e continuar depois').onclick();
  assert.equal(f.chamadas.at(-1).method, 'PUT');
  const enviado = JSON.parse(f.chamadas.at(-1).body).dados.pendentes[cena.id];
  assert.equal(ctx.confirmados.pendentes, undefined);
  assert.equal(aviso.textContent, avisoNaPausa);
  f.respostas.push(async efetuar => {
    const resposta = await (await efetuar()).json();
    resposta.dados.pendentes[cena.id].etapa = 'virada';
    return Response.json(resposta);
  });
  assert.equal(await f.ciclo.repetir(), true);
  assert.deepEqual(ctx.confirmados.pendentes[cena.id], { ...enviado, etapa: 'virada' });
  assert.equal(f.estado.rota.nome, 'cena');
  assert.equal(aviso.textContent, avisoNaPausa);
});

test('Tentar salvar exige o resultado no ACK antes de confirmar', async t => {
  const f = await abrirCena(t);
  await f.falharAoConcluir();
  f.respostas.push(async efetuar => {
    const novo = await (await efetuar()).json();
    novo.dados.progresso = [];
    return Response.json(novo);
  });
  assert.equal(await f.botao('Tentar salvar').onclick(), false);
  assert.deepEqual(f.ctx.confirmados.progresso, []);
  assert.ok(f.botao('Tentar salvar'));
});

test('Uma confirmação tardia da cena não responde a uma chamada de um contexto desmontado', async t => {
  const f = await abrirCena(t);
  await f.falharAoConcluir();
  const dados = f.ctx.dados;
  const espera = suspender(f, true);
  const cartao = f.ctx.salvar(dados);
  await espera.pronto;
  try {
    assert.equal(f.ciclo.ir('ajuda'), true);
    assert.equal(f.ciclo.ir('cena', cena.id), true);
  } finally {
    espera.liberar();
  }
  assert.equal(await cartao, false);
  assert.equal(f.ctx.signal.aborted, true);
  assert.equal(f.atual.ctx.confirmados.progresso.length, 1);
});

for (const status of [409, 413, 403]) {
  test(`Tentar salvar não confirma o resultado após ${status} no reenvio`, async t => {
    const f = await abrirCena(t);
    await f.falharAoConcluir();
    if (status === 403) f.trocar(aluna);
    else f.respostas.push(() => new Response(null, { status }));
    const antiga = f.botao('Tentar salvar');
    await antiga.onclick();
    assert.equal(f.ctx.signal.aborted, true);
    const chamadas = f.chamadas.length;
    assert.equal(await f.ctx.salvar({}), false);
    await antiga.onclick();
    assert.equal(f.chamadas.length, chamadas);
    assert.equal(f.estado.expirada, status === 403);
    const linha = f.sqlite.prepare('SELECT dados FROM charles_contas').get();
    assert.equal(JSON.parse(linha.dados).progresso, undefined);
  });
}

test('Uma cena desmontada e a prática livre não começam o reenvio da cena pendente', async t => {
  const f = await abrirCena(t);
  await f.falharAoConcluir();
  const dados = f.ctx.dados;
  const chamadas = f.chamadas.length;
  f.ciclo.ir('livre', cena.id);
  assert.equal(await f.atual.ctx.salvar(dados), false);
  f.ciclo.ir('cena', cena.id);
  assert.equal(await f.ctx.salvar(dados), false);
  assert.equal(f.chamadas.length, chamadas);
  assert.equal(f.atual.ctx.confirmados.progresso, undefined);
});

test('Pausar não usa uma frase pendente como confirmação de um passo já gravado', async t => {
  const f = await abrirCena(t);
  await f.sair();
  f.ciclo.ir('cena', cena.id);
  f.respostas.push(semServico);
  assert.equal(await f.atual.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id }), false);
  const chamadas = f.chamadas.length;
  await f.sair();
  assert.equal(f.estado.rota.nome, 'cena');
  assert.equal(f.chamadas.length, chamadas);
  assert.equal(f.atual.ctx.confirmados.frases, undefined);
});

test('Tentar salvar considera o progresso da própria cena quando confere o resultado', async t => {
  const f = await abrirCena(t);
  await f.falharAoConcluir();
  f.respostas.push(async efetuar => {
    const novo = await (await efetuar()).json();
    novo.dados.progresso.push({ ...novo.dados.progresso[0], id: 'hotel' });
    return Response.json(novo);
  });
  assert.equal(await f.botao('Tentar salvar').onclick(), true);
  assert.deepEqual(f.ctx.confirmados.progresso.map(item => item.id), [cena.id, 'hotel']);
  assert.equal(f.raiz.querySelector('h1').textContent, cena.desfecho);
});

test('Um cartão desmontado no DELETE não pode reenviar nem confirmar a exclusão', async t => {
  const f = await abrirCena(t);
  await f.falharAoConcluir();
  const dados = f.ctx.dados;
  const botao = f.botao('Tentar salvar');
  f.respostas.push(efetuar => efetuar(), semServico);
  assert.equal(await f.sessao.apagar(), false);
  assert.equal(f.chamadas.at(-1).method, 'DELETE');
  assert.equal(f.ctx.signal.aborted, true);
  const chamadas = f.chamadas.length;
  assert.equal(await f.ctx.salvar(dados), false);
  await botao.onclick();
  assert.equal(f.chamadas.length, chamadas);
  assert.match(f.estado.erro.mensagem, /exclusão/);
});

test('A cena recupera um resultado pendente mesmo sem ter gravado uma pausa anterior', async t => {
  const f = fixture(t, false, true);
  await f.ciclo.iniciar();
  f.ciclo.ir('cena', cena.id);
  const { ctx } = f.atual;
  const dados = registrar(ctx.dados, cena, {
    quando: Date.now(), escuta: 'pendente', modo: 'escrita', resolveu: true, apoio: false, copia: false
  });
  f.respostas.push(semServico);
  assert.equal(await ctx.salvar(dados), false);
  assert.equal(await ctx.salvar(dados), true);
  assert.equal(ctx.confirmados.progresso.length, 1);
});

test('Tentar salvar não confunde o resultado com uma pausa diferente da mesma cena', async t => {
  const f = await abrirCena(t);
  f.respostas.push(semServico);
  await f.sair();
  const chamadas = f.chamadas.length;
  f.retomar();
  f.concluir();
  await setImmediate();
  assert.equal(f.chamadas.length, chamadas);
  assert.equal(await f.botao('Tentar salvar').onclick(), false);
  assert.equal(f.ctx.confirmados.progresso, undefined);
  assert.equal(f.chamadas.length, chamadas);
});

test('trocar apenas o argumento da rota remonta a tela e descarta o rascunho anterior', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  assert.equal(f.ciclo.ir('livre', 'Primeiro tema'), true);
  const anterior = f.atual;
  assert.equal(f.ciclo.ir('livre', 'Segundo tema'), true);
  assert.equal(anterior.ctx.signal.aborted, true);
  assert.equal(f.atual.argumento, 'Segundo tema');
  assert.notEqual(f.atual, anterior);
});

test('ocultar a aba antes de iniciar a recuperação adia a consulta', async t => {
  const f = fixture(t);
  f.respostas.push(semServico);
  await f.ciclo.iniciar();
  const recuperar = f.ciclo.repetir();
  f.ciclo.visibilidade(true);
  assert.equal(await recuperar, false);
  assert.equal(f.chamadas.length, 1);
  assert.equal(f.atual, undefined);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(f.atual.nome, 'inicio');
});

test('a expiração durante o retorno impede publicar o resultado de uma consulta já resolvida', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  const { ctx } = f.atual;
  const conferir = f.sessao.conferir;
  let conferencias = 0;
  f.sessao.conferir = async () => {
    conferencias++;
    const resultado = await conferir();
    assert.equal(resultado, true);
    ctx.sessaoExpirada();
    return resultado;
  };
  f.ciclo.visibilidade(true);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(f.estado.expirada, true);
  assert.equal(f.estado.liberada, false);
  assert.equal(f.atual, undefined);
  assert.equal(await f.ciclo.visibilidade(false), false);
  assert.equal(conferencias, 1);
});

test('ocultar após o ACK suspende a notificação e descarta o foco de um campo removido', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('livre');
  const tela = f.atual;
  const campoAntigo = tela.campo;
  campoAntigo.focus();
  let notificacoes = 0;
  tela.ctx.aoConfirmarDados(() => { notificacoes++; });
  f.aoExibir(() => {
    f.aoExibir(undefined);
    f.ciclo.visibilidade(true);
    tela.campo = { value: 'rascunho' };
    tela.titulo.focus();
  });
  assert.equal(await tela.ctx.salvar({ tema: 'Tema da conta' }), true);
  await setImmediate();
  assert.equal(notificacoes, 0);
  assert.equal(await f.ciclo.visibilidade(false), true);
  assert.equal(f.atual, tela);
  assert.equal(f.atual.campo.value, 'rascunho');
  assert.equal(f.documento.activeElement, tela.titulo);
});

test('Conta preserva a confirmação da escrita quando falha a consulta após o reenvio', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const anterior = f.atual;
  f.respostas.push(semServico);
  assert.equal(await anterior.ctx.salvar({ preferencias: { grande: true } }), false);
  f.respostas.push(efetuar => efetuar(), semServico);
  assert.equal(await f.ciclo.repetir(), false);
  assert.equal(f.atual, anterior);
  assert.equal(f.estado.liberada, false);
  assert.equal(f.chamadas[1].body, f.chamadas[2].body);
  assert.equal(f.chamadas[3].method, 'GET');
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.chamadas[4].method, 'GET');
  assert.equal(f.atual.ctx.confirmados.preferencias.grande, true);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes').get().n, 1);
});

test('Conta passa pela revalidação se o primeiro reenvio confirma e o segundo falha', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const anterior = f.atual;
  const espera = suspender(f);
  const primeiro = anterior.ctx.salvar({ tema: 'Primeiro tema' });
  await espera.pronto;
  const segundo = anterior.ctx.salvar({ tema: 'Segundo tema' });
  espera.liberar(semServico());
  assert.deepEqual(await Promise.all([primeiro, segundo]), [false, false]);
  f.respostas.push(efetuar => efetuar(), semServico);
  assert.equal(await f.ciclo.repetir(), false);
  assert.deepEqual(f.chamadas.map(chamada => chamada.method), ['GET', 'PUT', 'PUT', 'PUT', 'GET']);
  assert.equal(f.chamadas[1].body, f.chamadas[2].body);
  assert.notEqual(f.atual, anterior);
  assert.equal(f.atual.ctx.confirmados.tema, 'Primeiro tema');
  assert.equal(f.atual.ctx.dados.tema, 'Segundo tema');
  assert.equal(f.estado.erro.repetivel, true);
});

test('entrar em Conta entre dois ACKs exige conferir a conta após o último', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  const anterior = suspender(f);
  const primeiro = f.atual.ctx.salvar({ tema: 'Primeiro' });
  await anterior.pronto;
  const segundo = f.atual.ctx.salvar({ tema: 'Segundo' });
  anterior.liberar(semServico());
  assert.deepEqual(await Promise.all([primeiro, segundo]), [false, false]);

  f.respostas.push(efetuar => efetuar());
  const ultimo = suspender(f, true);
  const reenvio = f.ciclo.repetir();
  try {
    await Promise.race([ultimo.pronto, reenvio]);
    assert.equal(f.ciclo.ir('conta'), true);
    assert.equal(f.estado.liberada, true);
    assert.equal(f.atual.ctx.confirmados.tema, 'Primeiro');
    assert.deepEqual(f.chamadas.map(item => item.method), ['GET', 'PUT', 'PUT', 'PUT']);
  } finally {
    ultimo.liberar();
  }

  assert.equal(await reenvio, true);
  assert.deepEqual(f.chamadas.map(item => item.method), ['GET', 'PUT', 'PUT', 'PUT', 'GET']);
  assert.equal(f.atual.ctx.confirmados.tema, 'Segundo');
});

test('exclusão confirmada na primeira tentativa libera a tela Conta imediatamente', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('conta');
  const anterior = f.atual;
  assert.equal(await f.sessao.apagar(), true);
  assert.notEqual(f.atual, anterior);
  assert.equal(f.atual.nome, 'conta');
  assert.equal(f.estado.liberada, true);
  assert.equal(f.estado.aviso, 'Dados apagados da conta.');
  assert.deepEqual(f.chamadas.map(chamada => chamada.method), ['GET', 'DELETE']);
});

test('reenvio da exclusão restaura diretamente uma rota que não seja Conta', async t => {
  const f = fixture(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('ajuda');
  f.respostas.push(semServico);
  assert.equal(await f.sessao.apagar(), false);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.atual.nome, 'ajuda');
  assert.equal(f.estado.liberada, true);
  assert.deepEqual(f.chamadas.map(chamada => chamada.method), ['GET', 'DELETE', 'DELETE']);
});

for (const gravou of [false, true]) {
  test(`o cartão não abre outra operação quando o 503 da frase ocorre ${gravou ? 'após a gravação' : 'antes da gravação'}`, async t => {
    const f = await abrirCena(t);
    const anterior = suspender(f, gravou);
    const frase = f.ctx.guardar({ en: 'Aisle seat.', pt: 'Assento no corredor.', origem: cena.id });
    await anterior.pronto;
    f.concluir();
    assert.equal(f.ctx.dados.progresso.length, 1);
    anterior.liberar(semServico());
    assert.equal(await frase, false);
    const operacoes = f.sqlite.prepare('SELECT COUNT(*) n FROM charles_operacoes');
    assert.equal(operacoes.get().n, gravou ? 2 : 1);
    await setImmediate();

    const antes = f.chamadas.length;
    f.respostas.push(efetuar => efetuar());
    const respostaResultado = suspender(f, true);
    const global = f.ciclo.repetir();
    await respostaResultado.pronto;
    let cartao;
    try {
      assert.equal(f.ctx.confirmados.frases.length, 1);
      assert.equal(f.ctx.confirmados.progresso, undefined);
      cartao = f.botao('Tentar salvar').onclick();
      assert.equal(await Promise.race([cartao, setImmediate('aguardando')]), 'aguardando');
    } finally {
      respostaResultado.liberar();
    }
    assert.deepEqual(await Promise.all([global, cartao]), [true, true]);
    assert.equal(f.chamadas.length, antes + 2);
    assert.equal(f.chamadas[antes].body, f.chamadas[antes - 1].body);
    assert.equal(f.ctx.confirmados.progresso.length, 1);
    assert.equal(operacoes.get().n, 3);
  });
}

const falhaConsulta = { mensagem: 'Não foi possível conferir a conta. Tente de novo.', repetivel: true };

test('abertura sem resposta oferece “Tentar de novo” no prazo e o toque libera o aplicativo', async t => {
  const f = fixture(t);
  const relogio = simularRelogio(t);
  const calar = () => semResposta(f.chamadas.at(-1).signal);
  f.respostas.push(calar, calar);
  const inicio = f.ciclo.iniciar();
  await relogio.avancar(19_999);
  assert.equal(f.estado?.erro, undefined);
  await relogio.avancar(1);
  assert.deepEqual(f.estado?.erro, falhaConsulta);
  await inicio;
  assert.equal(f.estado.liberada, false);
  assert.equal(f.atual, undefined);

  // A nova tentativa também tem prazo, e o botão volta a responder.
  const segunda = f.ciclo.repetir();
  await relogio.avancar(19_999);
  assert.equal(f.estado.recuperando, true);
  await relogio.avancar(1);
  assert.equal(f.estado.recuperando, false);
  assert.equal(await segunda, false);
  assert.deepEqual(f.estado.erro, falhaConsulta);

  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.estado.liberada, true);
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.atual.nome, 'inicio');
  assert.equal(relogio.armados, 0);
});

test('volta à página sem resposta oferece “Tentar de novo” no prazo e devolve a mesma tela', async t => {
  const f = fixture(t);
  const relogio = simularRelogio(t);
  await f.ciclo.iniciar();
  f.ciclo.ir('livre');
  const { ctx } = f.atual;
  f.respostas.push(() => semResposta(f.chamadas.at(-1).signal));
  f.ciclo.visibilidade(true);
  const volta = f.ciclo.visibilidade(false);
  await relogio.avancar(19_999);
  assert.equal(f.estado.liberada, false);
  assert.equal(f.estado.erro, undefined);
  await relogio.avancar(1);
  assert.deepEqual(f.estado.erro, falhaConsulta);
  assert.equal(f.estado.liberada, false);
  assert.equal(await volta, false);
  assert.equal(await f.ciclo.repetir(), true);
  assert.equal(f.estado.liberada, true);
  assert.equal(f.estado.erro, undefined);
  assert.equal(f.atual.ctx, ctx);
  assert.equal(relogio.armados, 0);
});

test('Sair sem resposta da conta fica na pausa no prazo, com o recado, e o novo toque salva o mesmo passo', async t => {
  const f = await prepararPausa(t);
  const relogio = simularRelogio(t);
  f.respostas.push(() => semResposta(f.chamadas.at(-1).signal));
  await f.botao('Pausar').onclick();
  const pausa = f.raiz.querySelector('.pratica-folha');
  const sair = f.botao('Sair e continuar depois');
  const saida = sair.onclick();
  await relogio.avancar(19_999);
  assert.equal(sair.getAttribute('aria-disabled'), 'true');
  f.botao('Retomar a conversa').onclick();
  assert.equal(f.raiz.querySelector('.pratica-folha'), pausa, 'Durante o salvamento, os botões da pausa não agem');
  assert.equal(f.aviso.textContent, '');
  await relogio.avancar(1);
  await saida;
  assert.equal(sair.getAttribute('aria-disabled'), 'false');
  assert.equal(f.raiz.querySelector('.pratica-folha'), pausa);
  assert.equal(f.aviso.textContent, avisoNaPausa);
  assert.deepEqual(f.estado.erro, { mensagem: 'Ainda não foi salvo.', repetivel: true });
  assert.equal(f.estado.rota.nome, 'cena');
  const { body, method } = f.chamadas.at(-1);
  assert.equal(method, 'PUT');
  await sair.onclick();
  await assentar();
  assert.equal(f.chamadas.at(-1).body, body);
  assert.equal(f.estado.rota.nome, 'inicio');
  assert.deepEqual(f.atual.ctx.confirmados.pendentes, JSON.parse(body).dados.pendentes);
  assert.equal(f.estado.erro, undefined);
  assert.equal(relogio.armados, 0);
});
