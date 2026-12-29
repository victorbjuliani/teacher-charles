import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { guiada } from '../public/guiada.js';
import { resumir } from '../public/evolucao.js';

class No {
  constructor(tag, doc, texto = '') {
    this.tagName = tag;
    this.ownerDocument = doc;
    this.children = [];
    this.attributes = new Map();
    this.mutacoesTexto = [];
    this.texto = texto;
    this.className = '';
    this.value = '';
    this.hidden = this.inert = this.open = false;
  }

  set textContent(texto) { this.mutacoesTexto.push(texto); this.texto = texto; this.replaceChildren(); }
  get textContent() { return this.texto + this.children.map(filho => filho.textContent).join(''); }
  get visivel() {
    return this.conectado && !this.hidden && !this.inert && (this.parent?.visivel ?? true) &&
      (this.parent?.tagName !== 'details' || this.parent.open || this.tagName === 'summary');
  }
  get conectado() { return this === this.ownerDocument.raiz || (this.parent?.conectado ?? false); }
  setAttribute(nome, valor) { this.attributes.set(nome, valor); }
  getAttribute(nome) { return this.attributes.get(nome); }
  append(...filhos) {
    for (let filho of filhos) {
      if (typeof filho === 'string') filho = new No('#text', this.ownerDocument, filho);
      filho.remove();
      filho.parent = this;
      this.children.push(filho);
    }
    this.ownerDocument.notificar(this);
  }
  remove() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.ownerDocument.notificar(this.parent);
    this.parent = null;
  }
  replaceChildren(...filhos) {
    for (const filho of [...this.children]) filho.remove();
    this.append(...filhos);
  }
  *nos() {
    yield this;
    for (const filho of this.children) yield* filho.nos();
  }
  contains(no) { return [...this.nos()].includes(no); }
  querySelector(seletor) {
    return [...this.nos()].find(no => seletor.startsWith('.')
      ? no.className.split(' ').includes(seletor.slice(1))
      : no.tagName === seletor);
  }
  focus() { if (this.visivel) this.ownerDocument.activeElement = this; }
  click() {
    assert.ok(this.visivel, `Controle fora da tela: ${this.textContent}`);
    this.focus();
    const evento = new Event('click', { cancelable: true });
    const retorno = this.onclick?.(evento);
    if (this.tagName === 'summary' && !evento.defaultPrevented) this.parent.open = !this.parent.open;
    return retorno;
  }
}

const cena = {
  id: 'terminal', versao: 1, habilidade: 'transporte', tipo: 'base', titulo: 'No aeroporto',
  objetivo: 'Peça um assento no corredor.', papel: 'Atendente do aeroporto', arte: 'viagem',
  abertura: { en: 'I have a window seat at the back.', pt: 'Tenho um assento na janela, lá atrás.' },
  virada: { en: 'I can offer an aisle seat near the front.', pt: 'Posso oferecer um lugar no corredor, mais à frente.' },
  confirmacao: { en: 'What seat are you taking?', pt: 'Qual lugar você vai levar?' },
  tarefas: { abertura: 'Peça um lugar no corredor.', virada: 'Responda à oferta.', confirmacao: 'Confirme a posição.' },
  escuta: { pergunta: 'Qual lugar o atendente oferece primeiro?', opcoes: ['Corredor no fundo', 'Janela no fundo'], correta: 1 },
  pista: '“Aisle” quer dizer corredor.',
  exemplo: { en: 'Could I have an aisle seat?', pt: 'Posso ficar com um lugar no corredor?' },
  desfecho: 'O lugar no corredor está confirmado.'
};
const frases = {
  abertura: 'An aisle seat, please.',
  virada: 'Near the front works for me.',
  confirmacao: "I'll take the aisle seat near the front."
};
const catalogoComReserva = [cena, { ...cena, id: 'hotel', tipo: 'reserva' }];

function avaliar(cena, etapa, texto) {
  if (texto === frases[etapa] || texto === cena.exemplo.en) {
    return { estado: 'avancar', feedback: 'Entendi sua resposta.', copia: texto === cena.exemplo.en };
  }
  if (texto === 'Could you say that again?') return { estado: 'repetir', feedback: 'Ouça de novo.', estrategia: true };
  if (texto === 'Any other seats?') return { estado: 'alternativa', feedback: 'Você pode escolher o lugar oferecido.', estrategia: true };
  return {
    estado: 'esclarecer',
    feedback: texto === 'A window seat in the back.' ? cena.tarefas[etapa] : 'Falta dizer onde fica o lugar.'
  };
}

function fixture({ dados = {}, guardar, salvar, registrar, cenaAtual = cena, catalogo = [cenaAtual], signal,
  decidir, comCatalogo = true } = {}) {
  const doc = new EventTarget();
  doc.defaultView = new EventTarget();
  const observadores = new Set();
  doc.notificar = alvo => {
    for (const observador of observadores) {
      if (observador.no.contains(alvo)) queueMicrotask(() => {
        if (observadores.has(observador)) observador.callback();
      });
    }
  };
  doc.defaultView.MutationObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(no) { this.no = no; observadores.add(this); }
    disconnect() { observadores.delete(this); }
  };
  doc.createElement = tag => new No(tag, doc);
  const raiz = doc.raiz = doc.createElement('main');
  const controle = new AbortController();
  const vozes = [], escritas = [], audios = [], avisos = [], rotas = [], confirmacoes = [], avaliacoes = [], agendas = [];
  let confirmados = dados, politicaSair, quandoConfirmar, expirou = 0, parado = 0;

  const ctx = {
    raiz, conta: 'conta-sintetica', cenas: comCatalogo ? catalogo : undefined, signal: signal ?? controle.signal, registrar,
    get dados() { return dados; },
    get confirmados() { return confirmados; },
    avaliar(...args) { avaliacoes.push(args); return avaliar(...args); },
    resumir(...args) { agendas.push(args); return resumir(...args); },
    aoSair(fn) { politicaSair = fn; },
    aoConfirmarDados(fn) { quandoConfirmar = fn; },
    ir(...args) { if (politicaSair()) rotas.push(args); },
    avisar(texto) { avisos.push(texto); },
    sessaoExpirada() { expirou++; },
    async salvar(novos) {
      escritas.push(structuredClone(novos));
      dados = novos;
      const ok = salvar ? await salvar(novos) : true;
      if (ok) publicar(novos);
      return ok;
    },
    guardar: guardar ?? (() => Promise.resolve(true)),
    falar(...args) {
      const audio = Promise.withResolvers();
      audios.push({ ...audio, args });
      return audio.promise;
    },
    pararAudio() { parado++; },
    montarVoz(container, opcoes) {
      const voz = { opcoes, aberta: false, desmontada: false };
      vozes.push(voz);
      const gravar = doc.createElement('button');
      gravar.textContent = 'Gravar minha resposta';
      gravar.type = 'button';
      gravar.onclick = () => {
        voz.aberta = true;
        const transcricao = doc.createElement('textarea');
        transcricao.className = 'transcricao';
        container.replaceChildren(transcricao);
      };
      for (const chave of ['aoConfirmar', 'aoEscrever', 'aoEnsaio']) {
        const original = opcoes[chave];
        opcoes[chave] = (...args) => {
          voz.aberta = false;
          if (!voz.desmontada) container.replaceChildren(gravar);
          original(...args);
        };
      }
      container.append(gravar);
      const desmontar = () => { voz.aberta = false; voz.desmontada = true; container.replaceChildren(); };
      desmontar.pendente = () => voz.aberta;
      return desmontar;
    }
  };
  function publicar(snapshot = dados) {
    confirmados = snapshot;
    quandoConfirmar?.();
  }
  doc.defaultView.confirm = texto => {
    confirmacoes.push(texto);
    return decidir?.() ?? true;
  };
  const desmontar = guiada(ctx, cenaAtual);
  function no(tag, texto, visivel = true) {
    return [...raiz.nos()].find(item => item.tagName === tag && (!texto || item.textContent === texto) &&
      (!visivel || item.visivel));
  }
  function clique(texto, tag = 'button') {
    const item = no(tag, texto);
    assert.ok(item, `${tag} “${texto}” precisa estar visível`);
    return item.click();
  }

  async function tocar(rotulo = 'Ouvir o Charles', valor = true) {
    const espera = clique(rotulo);
    audios.at(-1).resolve(valor);
    await espera;
    await setImmediate();
  }
  async function texto(valor) {
    if (!no('textarea')) clique('Escrever');
    no('textarea').value = valor;
    clique('Responder');
    await setImmediate();
  }
  function alternar(rotulo) { clique(rotulo, 'summary'); }
  return {
    no, clique, publicar, alternar, tocar, texto, doc, raiz, controle, ctx, desmontar,
    vozes, escritas, audios, avisos, rotas, confirmacoes, avaliacoes, agendas,
    get marcado() { return doc.activeElement; },
    get visivel() { return [...raiz.nos()].filter(item => item.visivel).map(item => item.texto).join(' '); },
    get parado() { return parado; },
    get expirou() { return expirou; }
  };
}

async function abrir(tela) {
  await tela.tocar();
  tela.clique('Janela no fundo');
}

async function virar(tela, responder = (etapa => tela.texto(frases[etapa]))) {
  await abrir(tela);
  await responder('abertura');
  await tela.tocar('Ouvir');
  await responder('virada');
  await tela.tocar('Ouvir');
}

test('aeroporto por escrita, três turnos e calendários calculados do resultado confirmado', async t => {
  let agora = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => agora);
  const tela = fixture({ salvar(novos) {
    if (novos.progresso) agora += 60_000;
    return true;
  } });
  assert.equal(tela.marcado.textContent, cena.escuta.pergunta);
  assert.equal(tela.no('h1').tabIndex, -1);
  assert.equal(tela.audios.length, 0);
  assert.equal(tela.no('button').textContent, 'Ouvir o Charles');
  assert.doesNotMatch(tela.visivel, /I have|Tenho um assento|Could I have|Janela no fundo|Escrever|Se precisar, peça/);
  await abrir(tela);
  assert.equal(tela.marcado.textContent, 'Sua vez');
  assert.doesNotMatch(tela.visivel, /Se precisar, peça/);
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  assert.deepEqual(tela.audios[0].args, [cena.abertura, false, '/audio/cenas/terminal-abertura.mp3']);

  const escrever = tela.no('button', 'Escrever');
  assert.equal(escrever.type, 'button');
  escrever.click();
  assert.equal(tela.marcado, tela.no('textarea'));
  assert.equal(tela.marcado.lang, 'en');
  assert.equal(tela.no('label').textContent, 'Sua resposta em inglês');
  await tela.texto(frases.abertura);
  assert.equal(tela.marcado.textContent, 'Mudança de planos');
  assert.equal(tela.no('button', 'Escrever'), undefined);
  const escritas = tela.escritas.length;
  tela.clique('Traduzir');
  assert.match(tela.visivel, /Posso oferecer/);
  assert.equal(tela.escritas.length, escritas);
  await tela.texto(frases.virada);
  await tela.tocar('Ouvir');
  await tela.texto(frases.confirmacao);

  assert.equal(tela.marcado.textContent, cena.desfecho);
  assert.deepEqual(tela.avaliacoes.map(([, etapa, fala]) => [etapa, fala]), Object.entries(frases));
  const resultado = tela.ctx.confirmados.progresso[0];
  assert.equal(resultado.escuta, 'primeira');
  assert.equal(resultado.resolveu, true);
  assert.equal(resultado.modo, 'escrita');
  assert.deepEqual(tela.ctx.confirmados.pendentes, {});
  assert.equal(tela.agendas.length, 1);
  assert.deepEqual(tela.agendas[0], [tela.ctx.confirmados, [cena], cena.habilidade, agora]);
  assert.ok(agora > resultado.quando);
  assert.match(tela.visivel, /confirmou o combinado por escrito/);
  assert.match(tela.visivel, /Falta experimentar em outra situação\. Continue praticando em uma conversa conhecida\./);
  const calendario = resumir(tela.ctx.confirmados, [cena], cena.habilidade);
  const formato = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });
  for (const dia of [calendario.escuta, calendario.interacao]) assert.ok(tela.visivel.includes(formato.format(dia)));
  assert.ok(tela.escritas.every(dados => !JSON.stringify(dados).includes(frases.abertura)));
  tela.clique('Minhas frases');
  tela.clique('Voltar ao meu plano');
  assert.deepEqual(tela.rotas, [['frases'], ['inicio']]);
});

test('Parar usa o mesmo botão, impede crédito sem fim e ignora uma conclusão atrasada', async () => {
  const tela = fixture();
  const ouvir = tela.no('button', 'Ouvir o Charles');
  const primeira = ouvir.click();
  assert.equal(tela.no('button', 'Parar'), ouvir);
  assert.equal(tela.marcado, ouvir);
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  ouvir.click();
  assert.equal(tela.no('button', 'Ouvir o Charles'), ouvir);
  assert.equal(tela.marcado, ouvir);
  tela.audios[0].resolve(true);
  await primeira;
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  assert.equal(tela.parado, 1);

  await tela.tocar('Devagar');
  assert.equal(tela.audios[1].args[1], true);
  assert.ok(tela.no('button', 'Devagar'));
  tela.clique('Janela no fundo');
  assert.equal(tela.ctx.dados.pendentes.terminal.escuta, 'repetida');
});

test('trocar o ritmo cancela o som anterior sem aceitar a conclusão antiga', async () => {
  const tela = fixture();
  const anterior = tela.clique('Devagar');
  const atual = tela.clique('Ouvir o Charles');
  assert.equal(tela.no('button', 'Devagar').textContent, 'Devagar');
  tela.audios[0].resolve(true);
  await anterior;
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  tela.audios[1].resolve(true);
  await atual;
  assert.equal(tela.parado, 1);
  assert.ok(tela.no('button', 'Janela no fundo'));
});

test('ao parar a repetição, voltam as alternativas da escuta completa anterior', async () => {
  const tela = fixture();
  await tela.tocar();
  const correta = tela.no('button', 'Janela no fundo');
  const repeticao = tela.clique('Ouvir novamente');
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  tela.clique('Parar');
  assert.equal(tela.no('button', 'Janela no fundo'), correta);
  const antes = tela.escritas.length;
  tela.audios.at(-1).resolve(true);
  await repeticao;
  assert.equal(tela.escritas.length, antes);
  correta.click();
  assert.equal(tela.ctx.dados.pendentes.terminal.escuta, 'repetida');
});

test('falha, leitura, erro e nova escuta preservam a chance de responder', async () => {
  const tela = fixture();
  const falha = tela.clique('Ouvir o Charles');
  tela.audios[0].reject(new Error('Falha de áudio sintética'));
  await falha;
  assert.match(tela.visivel, /O áudio não tocou/);
  assert.equal(tela.ctx.dados.pendentes.terminal.escuta, 'falha');
  tela.clique('Traduzir');
  assert.match(tela.visivel, /Tenho um assento/);
  assert.deepEqual(tela.no('button', 'Traduzir').getAttribute('aria-expanded'), 'true');
  tela.clique('Traduzir');
  assert.doesNotMatch(tela.visivel, /Tenho um assento/);
  tela.clique('Corredor no fundo');
  assert.match(tela.visivel, /Ainda não/);
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  assert.equal(tela.marcado.textContent, 'Ouvir o Charles');
  assert.notEqual(tela.marcado.tabIndex, -1);
  await tela.tocar();
  tela.clique('Janela no fundo');
  assert.equal(tela.ctx.dados.pendentes.terminal.escuta, 'texto');
  assert.doesNotMatch(tela.visivel, /O áudio não tocou/);
});

test('gabarito fecha a marcação e permite prosseguir sem acerto', async () => {
  const tela = fixture();
  await tela.tocar();
  assert.equal(tela.no('p', 'Janela no fundo'), undefined);
  tela.clique('Ver a resposta e seguir');
  assert.ok(tela.no('p', 'Janela no fundo'));
  assert.equal(tela.marcado.textContent, 'Sua vez');
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  assert.equal(tela.ctx.dados.pendentes.terminal.escuta, 'praticar');
  await tela.tocar('Ouvir novamente');
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
});

test('seguir pelo gabarito sem tocar áudio não atribui prática de escuta', async () => {
  const tela = fixture();
  tela.clique('Ver a resposta e seguir');
  tela.clique('Continuar sem avaliação');
  for (const etapa of ['virada', 'confirmacao']) {
    tela.clique('Ver texto');
    await tela.texto(frases[etapa]);
  }
  assert.equal(tela.audios.length, 0);
  assert.ok(tela.no('p', 'A escuta ficou sem acerto confirmado.'));
  assert.doesNotMatch(tela.visivel, /praticou a escuta|Você entendeu/);
});

test('pedido de repetição, alternativa e paráfrase não reconhecida ficam na etapa e permitem praticar', async () => {
  const tela = fixture();
  await abrir(tela);
  const escritas = tela.escritas.length;
  await tela.texto('Could you say that again?');
  assert.equal(tela.escritas.length, escritas + 1);
  assert.equal(tela.audios.length, 2);
  assert.equal(tela.marcado.textContent, 'Parar');
  assert.equal(tela.no('textarea'), undefined);
  assert.equal(tela.ctx.dados.pendentes.terminal.estrategia, true);
  tela.audios[1].resolve(true);
  await setImmediate();
  assert.equal(tela.no('textarea').value, 'Could you say that again?');
  assert.equal(tela.marcado.textContent, 'Ouvir novamente');
  await tela.texto('Any other seats?');
  assert.match(tela.visivel, /escolher o lugar oferecido/);
  await tela.texto('Please could you move me to somewhere less busy?');
  assert.match(tela.visivel, /Falta dizer onde fica/);
  tela.clique('Continuar sem avaliação');
  await tela.tocar('Ouvir');
  await tela.texto(frases.virada);
  await tela.tocar('Ouvir');
  await tela.texto(frases.confirmacao);
  const [resultado] = tela.ctx.confirmados.progresso;
  assert.equal(resultado.escuta, 'primeira');
  assert.equal(resultado.modo, 'ensaio');
  assert.equal(resultado.resolveu, false);
  assert.match(tela.visivel, /O combinado ficou sem confirmação/);
  assert.match(tela.visivel, /Você pediu esclarecimento ou conferiu uma informação/);
  assert.doesNotMatch(tela.visivel, /lugar no corredor está confirmado/);
});

test('na voz, só confirmações explícitas entram na avaliação e etapas antigas são descartadas', async () => {
  const tela = fixture();
  await abrir(tela);
  tela.clique('Gravar minha resposta');
  assert.equal(tela.avaliacoes.length, 0);
  const primeira = tela.vozes[0];
  primeira.opcoes.aoConfirmar(frases.abertura, 'fala');
  primeira.opcoes.aoConfirmar(frases.virada, 'fala');
  assert.equal(tela.avaliacoes.length, 1);
  assert.equal(primeira.desmontada, true);
  await tela.tocar('Ouvir');
  tela.vozes[1].opcoes.aoConfirmar(frases.virada, 'fala');
  await tela.tocar('Ouvir');
  tela.vozes[2].opcoes.aoConfirmar(frases.confirmacao, 'fala');
  await setImmediate();
  assert.equal(tela.ctx.confirmados.progresso[0].modo, 'fala');
  assert.match(tela.visivel, /confirmou o combinado em voz alta/);
});

test('modelo a pedido marca apoio e cópia; editar uma única transcrição muda o modo final', async () => {
  const tela = fixture({ dados: { preferencias: { ajuda: 'mais' } } });
  await abrir(tela);
  assert.match(tela.visivel, /Se precisar, peça uma pista/);
  assert.doesNotMatch(tela.visivel, /Aisle|Could I have/);
  assert.equal(tela.ctx.dados.pendentes.terminal.apoio, false);
  tela.alternar('Ver pista');
  assert.equal(tela.no('span', 'Aisle').lang, 'en');
  tela.alternar('Ver exemplo de resposta');
  assert.equal(tela.no('p', cena.exemplo.en).lang, 'en');
  tela.alternar('Traduzir exemplo');
  assert.match(tela.visivel, /Posso ficar com um lugar/);
  assert.equal(tela.ctx.dados.pendentes.terminal.apoio, true);
  tela.vozes[0].opcoes.aoConfirmar(cena.exemplo.en, 'fala');
  await tela.tocar('Ouvir');
  tela.vozes[1].opcoes.aoConfirmar(frases.virada, 'editada');
  await tela.tocar('Ouvir');
  tela.vozes[2].opcoes.aoConfirmar(frases.confirmacao, 'fala');
  await setImmediate();
  assert.deepEqual(tela.ctx.confirmados.progresso.map(({ modo, copia, apoio }) => [modo, copia, apoio]), [
    ['editada', true, true]
  ]);
  assert.match(tela.visivel, /transcrição que editou/);
});

test('ensaio local não usa avaliar e encerramento mantém o combinado em aberto', async () => {
  const tela = fixture({ catalogo: catalogoComReserva });
  await abrir(tela);
  tela.clique('Gravar minha resposta');
  await setImmediate();
  tela.vozes[0].opcoes.aoEnsaio();
  assert.match(tela.visivel, /Você praticou em voz alta/);
  assert.equal(tela.marcado.textContent, 'Continuar sem avaliação');
  tela.clique('Encerrar conversa');
  await setImmediate();
  assert.equal(tela.avaliacoes.length, 0);
  assert.equal(tela.ctx.confirmados.progresso[0].modo, 'ensaio');
  assert.equal(tela.ctx.confirmados.progresso[0].resolveu, false);
  assert.equal(tela.visivel.match(/Você praticou em voz alta/g)?.length, 1);
  assert.match(tela.visivel, /Tente confirmar uma resposta em outra conversa/);
});

test('continuar por escrito sem avaliação preserva as datas e a dica sem afirmar ensaio em voz', async () => {
  const tela = fixture({ catalogo: catalogoComReserva });
  await virar(tela, async etapa => {
    if (etapa !== 'abertura') return tela.texto(frases[etapa]);
    await tela.texto('A seat, please.');
    tela.clique('Continuar sem avaliação');
  });
  await tela.texto(frases.confirmacao);
  assert.equal(tela.ctx.confirmados.progresso[0].resolveu, false);
  assert.doesNotMatch(tela.visivel, /praticou em voz alta/);
  assert.match(tela.visivel, /O combinado ficou sem confirmação/);
  assert.match(tela.visivel, /Tente confirmar uma resposta em outra conversa/);
  const calendario = resumir(tela.ctx.confirmados, catalogoComReserva, cena.habilidade);
  const formato = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });
  for (const dia of [calendario.escuta, calendario.interacao]) assert.ok(tela.no('p', `Rever em ${formato.format(dia)}.`));
});

test('exibe a confirmação em aberto uma vez e mantém o próximo passo do resumo atualizado', async () => {
  const tela = fixture({ catalogo: catalogoComReserva });
  const resumoOriginal = tela.ctx.resumir;
  tela.ctx.resumir = (...args) => ({ ...resumoOriginal(...args),
    orientacao: 'A conversa ficou sem confirmação. Tente confirmar uma resposta em outra conversa.' });
  await abrir(tela);
  tela.clique('Encerrar conversa');
  await setImmediate();
  assert.equal(tela.visivel.match(/ficou sem confirmação\./g)?.length, 1);
  assert.ok(tela.no('p', 'Tente confirmar uma resposta em outra conversa.'));
});

test('pausa confirma o ponto, retoma em outra visita e isola a versão da cena', async () => {
  const tela = fixture();
  await abrir(tela);
  await tela.texto(frases.abertura);
  await tela.clique('Pausar');
  assert.deepEqual(tela.rotas, [['inicio']]);
  const pendentes = { ...tela.ctx.confirmados.pendentes, outra: { versao: 1, etapa: 'abertura', quando: 7 } };
  const retomada = fixture({ dados: { pendentes } });
  assert.equal(retomada.no('h1').textContent, 'Mudança de planos');
  assert.doesNotMatch(retomada.visivel, /An aisle seat, please/);
  await retomada.tocar('Ouvir');
  await retomada.texto(frases.virada);
  assert.deepEqual(retomada.ctx.dados.pendentes.outra, pendentes.outra);
  const atualizada = fixture({ dados: { pendentes }, cenaAtual: { ...cena, versao: 2 } });
  assert.equal(atualizada.no('h1').textContent, cena.escuta.pergunta);
  await abrir(atualizada);
  assert.equal(atualizada.ctx.dados.pendentes.terminal.versao, 2);
  const comAcerto = fixture({ dados: { pendentes: { terminal: { ...pendentes.terminal, etapa: 'abertura' } } } });
  assert.equal(comAcerto.marcado.textContent, 'Sua vez');
  assert.equal(comAcerto.no('button', 'Janela no fundo'), undefined);
});

test('cancelar a pausa preserva a gravação e confirmar encerra antes de salvar uma única vez', async () => {
  let aceita = false, rede;
  const tela = fixture({ decidir: () => aceita, salvar: () => rede?.promise ?? true });
  await abrir(tela);
  tela.clique('Escrever');
  const campo = tela.no('textarea');
  campo.value = 'Aisle, please.';
  tela.clique('Gravar minha resposta');
  await setImmediate();
  const gravacao = tela.vozes[0];
  const antes = tela.escritas.length;
  const pausar = tela.no('button', 'Pausar');
  pausar.click();
  assert.equal(tela.marcado, pausar);
  assert.equal(gravacao.aberta, true);
  assert.equal(gravacao.desmontada, false);
  assert.equal(campo.value, 'Aisle, please.');
  assert.equal(tela.escritas.length, antes);
  assert.deepEqual(tela.rotas, []);

  aceita = true;
  rede = Promise.withResolvers();
  const pausa = pausar.click();
  assert.equal(gravacao.aberta, false);
  assert.equal(gravacao.desmontada, true);
  assert.equal(pausar.getAttribute('aria-disabled'), 'true');
  assert.equal(tela.no('button', 'Gravar minha resposta'), undefined);
  pausar.click();
  assert.equal(tela.escritas.length, antes + 1);
  assert.equal(tela.confirmacoes.length, 2);
  assert.deepEqual(tela.rotas, []);
  assert.equal(campo.value, '');
  assert.doesNotMatch(JSON.stringify(tela.escritas.at(-1)), /Aisle, please/);

  rede.resolve(false);
  await pausa;
  assert.equal(pausar.getAttribute('aria-disabled'), 'false');
  assert.ok(tela.no('button', 'Gravar minha resposta'));
  assert.match(tela.visivel, /Ainda não foi salvo/);
  assert.deepEqual(tela.rotas, []);
  rede = Promise.withResolvers();
  const novaPausa = pausar.click();
  assert.equal(tela.escritas.length, antes + 2);
  rede.resolve(true);
  await novaPausa;
  assert.deepEqual(tela.rotas, [['inicio']]);
  assert.equal(tela.confirmacoes.length, 2);
});

test('a voz oculta os controles de escrita, preserva seu rascunho e protege a saída', async () => {
  let aceita = false;
  const tela = fixture({ decidir: () => aceita });
  await abrir(tela);
  tela.clique('Escrever');
  const campo = tela.no('textarea');
  campo.value = 'Rascunho privado';
  const praticar = tela.no('button', 'Continuar sem avaliação');
  tela.clique('Gravar minha resposta');
  praticar.onclick();
  await setImmediate();
  assert.equal(tela.no('button', 'Escrever'), undefined);
  assert.equal(tela.no('button', 'Encerrar conversa'), undefined);
  assert.equal(tela.no('button', 'Continuar sem avaliação'), undefined);
  assert.equal(tela.no('h1').textContent, cena.escuta.pergunta);
  assert.equal([...tela.raiz.nos()].filter(no => no.tagName === 'textarea' && no.visivel).length, 1);
  assert.equal(tela.no('textarea').className, 'transcricao');
  assert.equal(tela.no('textarea').lang, 'en');
  tela.ctx.ir('inicio');
  assert.deepEqual(tela.rotas, []);
  tela.vozes[0].opcoes.aoEscrever();
  assert.equal(tela.no('textarea'), campo);
  assert.equal(tela.marcado, campo);
  assert.equal(campo.value, 'Rascunho privado');
  await tela.clique('Pausar');
  assert.deepEqual(tela.rotas, []);
  aceita = true;
  await tela.clique('Pausar');
  assert.deepEqual(tela.rotas, [['inicio']]);
  assert.doesNotMatch(JSON.stringify(tela.ctx.confirmados), /Rascunho privado/);
});

test('alternativa de escrever do gravador mostra e foca o editor', async () => {
  const tela = fixture();
  await abrir(tela);
  tela.vozes[0].opcoes.aoEscrever();
  assert.equal(tela.marcado, tela.no('textarea'));
  assert.equal(tela.no('textarea').inert, false);
});

test('ocultar ou expirar invalida callbacks da voz e interrompe a reprodução', async () => {
  const tela = fixture();
  const espera = tela.clique('Ouvir o Charles');
  tela.doc.hidden = false;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  assert.ok(tela.no('button', 'Parar'));
  tela.doc.hidden = true;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(tela.parado, 1);
  tela.audios[0].resolve(true);
  await espera;
  const anterior = tela.vozes[0];
  const nova = tela.vozes[1];
  assert.equal(anterior.desmontada, true);
  anterior.opcoes.aoConfirmar(frases.abertura, 'fala');
  anterior.opcoes.aoEscrever();
  anterior.opcoes.aoEnsaio();
  anterior.opcoes.aoExpirar();
  assert.equal(tela.expirou, 0);
  assert.equal(tela.avaliacoes.length, 0);
  await abrir(tela);
  assert.equal(tela.no('textarea'), undefined);
  assert.doesNotMatch(tela.visivel, /Você praticou em voz alta/);
  tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
  assert.equal(nova.desmontada, true);
  tela.vozes.at(-1).opcoes.aoExpirar();
  assert.equal(tela.expirou, 1);
  assert.equal(tela.raiz.children.length, 0);
});

test('desmontagem cancela som e voz e ignora ação e feedback antigos', async () => {
  const tela = fixture();
  const no = tela.no('button', 'Ouvir o Charles');
  const espera = no.click();
  tela.controle.abort();
  assert.equal(tela.parado, 1);
  assert.equal(tela.vozes[0].desmontada, true);
  assert.equal(tela.raiz.children.length, 0);
  tela.audios[0].resolve(true);
  await espera;
  no.onclick();
  assert.equal(tela.audios.length, 1);
  tela.desmontar();

  const sinal = AbortSignal.abort();
  const expirada = fixture({ signal: sinal });
  assert.equal(expirada.raiz.children.length, 0);
  assert.equal(expirada.vozes.length, 0);
});

test('não toca a fala por cima da gravação nem sai sem consentimento', async () => {
  const tela = fixture({ decidir: () => false });
  await abrir(tela);
  tela.clique('Gravar minha resposta');
  await tela.clique('Pausar');
  tela.ctx.ir('inicio');
  assert.deepEqual(tela.rotas, []);
  tela.clique('Ouvir novamente');
  assert.equal(tela.audios.length, 1);
  assert.match(tela.avisos.at(-1), /Conclua ou descarte a gravação/);
  assert.equal(tela.vozes[0].aberta, true);
});

test('guardar uma fala usa o caderno, expõe o apoio de leitura e aguarda o ACK', async () => {
  const guardados = [];
  const atrasada = Promise.withResolvers();
  const tela = fixture({ guardar: fala => { guardados.push(fala); return atrasada.promise; } });
  const espera = tela.clique('Guardar frase');
  void tela.clique('Guardar frase');
  assert.equal(guardados.length, 1);
  assert.deepEqual(guardados[0], { ...cena.abertura, origem: cena.titulo });
  assert.equal(tela.no('p', cena.abertura.en).lang, 'en');
  assert.equal(tela.avisos.length, 0);
  tela.clique('Janela no fundo');
  assert.equal(tela.ctx.dados.pendentes.terminal.escuta, 'texto');
  atrasada.resolve(true);
  await espera;
  assert.equal(tela.avisos.at(-1), 'Frase guardada.');
});

test('o desfecho espera a escrita confirmada e reage a um ACK recuperado sem novo PUT', async () => {
  let rede = true;
  const tela = fixture({ salvar: () => rede });
  await virar(tela);
  await tela.texto('A window seat in the back.');
  assert.match(tela.visivel, /Faltou uma informação. Que detalhe você pode acrescentar/);
  rede = false;
  await tela.texto(frases.confirmacao);
  assert.equal(tela.no('h1').textContent, 'Confirme o combinado');
  assert.doesNotMatch(tela.visivel, /Rever em|O lugar no corredor está confirmado/);
  assert.match(tela.visivel, /Ainda não foi salvo/);
  assert.doesNotMatch(tela.visivel, /Faltou uma informação|Continuar sem avaliação|Escrever|Encerrar conversa/);
  assert.equal(tela.no('textarea'), undefined);
  assert.ok(tela.no('button', 'Sair para meu plano'));
  const novos = tela.ctx.dados;
  const chamadas = tela.escritas.length;
  tela.publicar({ ...novos, progresso: [{ ...novos.progresso[0], versao: 2 }] });
  assert.equal(tela.no('h1').textContent, 'Confirme o combinado');
  tela.publicar({ ...novos, progresso: [{ ...novos.progresso[0], id: 'outra-cena' }] });
  assert.equal(tela.no('h1').textContent, 'Confirme o combinado');
  tela.publicar({ ...novos, progresso: [{ ...novos.progresso[0], quando: novos.progresso[0].quando - 1 }] });
  assert.equal(tela.no('h1').textContent, 'Confirme o combinado');
  tela.publicar(novos);
  assert.equal(tela.no('h1').textContent, cena.desfecho);
  assert.doesNotMatch(tela.visivel, /Ainda não foi salvo/);
  tela.publicar(novos);
  assert.equal(tela.agendas.length, 1);
  assert.equal(tela.escritas.length, chamadas);
  assert.equal(tela.ctx.confirmados.progresso.length, 1);
});

test('a recuperação manual não reenvia enquanto houver confirmação em andamento', async () => {
  const final = Promise.withResolvers();
  const tela = fixture({ salvar: dados => dados.progresso ? final.promise : true });
  await virar(tela);
  await tela.texto(frases.confirmacao);
  const antes = tela.escritas.length;
  tela.clique('Tentar salvar');
  assert.equal(tela.escritas.length, antes);
  final.resolve(false);
  await setImmediate();
  await tela.clique('Tentar salvar');
  assert.equal(tela.escritas.length, antes + 1);
  assert.equal(tela.ctx.dados.progresso.length, 1);
});

test('limite de pendências e de resultado preserva a tela e não confirma dados', async () => {
  const pendentes = Object.fromEntries(Array.from({ length: 48 }, (_, i) => [`cena-${i}`, { quando: 1, etapa: 'abertura' }]));
  const semEspaco = fixture({ dados: { pendentes } });
  await abrir(semEspaco);
  assert.equal(semEspaco.escritas.length, 0);
  assert.match(semEspaco.visivel, /Sua conta chegou ao limite/);
  await semEspaco.clique('Pausar');
  assert.deepEqual(semEspaco.rotas, []);
  assert.equal(semEspaco.no('h1').textContent, cena.escuta.pergunta);

  const tela = fixture({ registrar() { throw new RangeError('Histórico cheio'); } });
  await virar(tela);
  const salvas = tela.escritas.length;
  await tela.texto(frases.confirmacao);
  assert.equal(tela.escritas.length, salvas);
  assert.equal(tela.ctx.confirmados.progresso, undefined);
  assert.equal(tela.ctx.confirmados.pendentes.terminal.etapa, 'confirmacao');
  assert.match(tela.visivel, /Sua conta chegou ao limite/);
  assert.equal(tela.no('h1').textContent, 'Confirme o combinado');
  assert.doesNotMatch(tela.visivel, /Rever em/);
});

test('ler e fechar não registra nova ajuda nem deixa outra marcação após o acerto', async () => {
  const tela = fixture();
  tela.clique('Ver texto');
  const antes = tela.escritas.length;
  tela.clique('Ver texto');
  assert.equal(tela.escritas.length, antes);
  tela.clique('Ver texto');
  const alternativa = tela.no('button', 'Janela no fundo');
  alternativa.click();
  const quantidade = tela.escritas.length;
  alternativa.onclick();
  assert.equal(tela.escritas.length, quantidade);
  tela.clique('Ver texto');
  assert.doesNotMatch(tela.visivel, /I have a window seat/);
  assert.equal(tela.escritas.length, quantidade);
  assert.equal(tela.ctx.dados.pendentes.terminal.escuta, 'texto');
});

test('Ver texto e Traduzir informam o estado inicial, expandido e recolhido', () => {
  const tela = fixture();
  for (const [rotulo, fala] of [['Ver texto', cena.abertura.en], ['Traduzir', cena.abertura.pt]]) {
    const controle = tela.no('button', rotulo);
    assert.equal(controle.getAttribute('aria-expanded'), 'false');
    assert.equal(tela.no('p', fala), undefined);
    controle.click();
    assert.equal(controle.getAttribute('aria-expanded'), 'true');
    assert.ok(tela.no('p', fala));
    controle.click();
    assert.equal(controle.getAttribute('aria-expanded'), 'false');
    assert.equal(tela.no('p', fala), undefined);
  }
});

test('cada ativação de summary abre ou recolhe o apoio uma vez', async () => {
  const tela = fixture();
  await abrir(tela);
  for (const rotulo of ['Ver pista', 'Ver exemplo de resposta']) {
    const controle = tela.no('summary', rotulo);
    assert.equal(controle.parent.open, false);
    controle.click();
    assert.equal(controle.parent.open, true);
    controle.click();
    assert.equal(controle.parent.open, false);
  }
});

test('duas falas do exemplo usam o controle existente e fechar o apoio interrompe o som', async () => {
  const tela = fixture();
  await abrir(tela);
  tela.alternar('Ver exemplo de resposta');
  const botao = tela.no('button', 'Ouvir exemplo');
  const primeira = botao.click();
  assert.equal(tela.no('button', 'Parar'), botao);
  assert.equal(tela.audios.at(-1).args[2], '/audio/cenas/terminal-exemplo.mp3');
  tela.alternar('Ver exemplo de resposta');
  assert.equal(tela.parado, 1);
  tela.audios.at(-1).resolve(false);
  await primeira;
  assert.equal(tela.avisos.length, 0);
  tela.alternar('Ver exemplo de resposta');
  assert.equal(tela.no('button', 'Ouvir exemplo'), botao);
  await tela.tocar('Ouvir exemplo', false);
  assert.match(tela.avisos.at(-1), /O áudio do exemplo não tocou/);
  const avisos = tela.avisos.length;
  assert.ok(tela.no('button', 'Escrever'));
  await tela.tocar('Ouvir exemplo');
  assert.equal(tela.avisos.length, avisos);
  assert.ok(tela.no('button', 'Ouvir exemplo'));
});

test('rascunho vazio mantém o foco e transcrição inválida não muda de etapa nem salva', async () => {
  const tela = fixture();
  await abrir(tela);
  tela.clique('Escrever');
  tela.no('textarea').value = '  ';
  const quantidade = tela.escritas.length;
  tela.clique('Responder');
  assert.equal(tela.marcado, tela.no('textarea'));
  tela.vozes[0].opcoes.aoConfirmar('   ', 'fala');
  assert.equal(tela.avaliacoes.length, 0);
  assert.equal(tela.escritas.length, quantidade);
});

test('um erro de salvamento desconhecido mantém a tentativa e pede nova tentativa', async () => {
  const tela = fixture({ salvar() { throw new Error('Erro de teste'); } });
  await tela.tocar();
  assert.match(tela.visivel, /Não consegui salvar esta tentativa/);
  assert.ok(tela.no('button', 'Janela no fundo'));
  assert.equal(tela.ctx.confirmados.pendentes, undefined);
});

test('salvamento sobreposto só anuncia a última ação; ao sair, não aplica um ACK antigo', async () => {
  const antiga = Promise.withResolvers();
  let contador = 0;
  const tela = fixture({ salvar: () => ++contador === 1 ? antiga.promise : true });
  await abrir(tela);
  antiga.resolve(false);
  await setImmediate();
  assert.doesNotMatch(tela.visivel, /Ainda não foi salvo/);
  assert.equal(tela.ctx.confirmados.pendentes.terminal.acertou, true);

  const final = Promise.withResolvers();
  const semTela = fixture({ salvar: dados => dados.progresso ? final.promise : true });
  await virar(semTela);
  await semTela.texto(frases.confirmacao);
  const aviso = [...semTela.raiz.nos()].find(no => no.className === 'erro');
  semTela.desmontar();
  final.reject(new Error('Erro depois de sair'));
  await setImmediate();
  assert.equal(aviso.textContent, '');
  assert.equal(semTela.agendas.length, 0);
});

test('guardar falha sem confirmar uma frase; mensagem atrasada não aparece após desmontar', async () => {
  const erro = fixture({ guardar: () => Promise.reject(new Error('Erro de teste')) });
  await erro.clique('Guardar frase');
  assert.deepEqual(erro.avisos, ['A frase ainda não foi guardada.']);
  assert.equal(erro.no('button', 'Guardar frase').getAttribute('aria-disabled'), 'false');
  const atrasada = Promise.withResolvers();
  const tela = fixture({ guardar: () => atrasada.promise });
  const espera = tela.clique('Guardar frase');
  const controle = tela.no('button', 'Guardar frase');
  tela.desmontar();
  atrasada.resolve(true);
  await espera;
  assert.deepEqual(tela.avisos, []);
  assert.equal(controle.getAttribute('aria-disabled'), 'false');
});

test('a chave de resultado não colide com outra tentativa na mesma data', async t => {
  const quando = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => quando);
  const anterior = { id: cena.id, versao: 1, quando, escuta: 'falha', modo: 'ensaio', resolveu: false,
    apoio: false, copia: false, inedita: true };
  const tela = fixture({ dados: { progresso: [anterior] } });
  tela.publicar();
  await virar(tela);
  await tela.texto(frases.confirmacao);
  assert.deepEqual(tela.ctx.confirmados.progresso.map(item => [item.quando, item.resolveu]), [
    [quando, false], [quando + 1, true]
  ]);
  const formato = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });
  const revisoes = [...tela.raiz.nos()].filter(no => no.tagName === 'p' && no.visivel && no.textContent.startsWith('Rever em '));
  assert.deepEqual(revisoes.map(no => no.textContent), [3, 1].map(intervalo => {
    const dia = new Date(quando + 1);
    dia.setDate(dia.getDate() + intervalo);
    return `Rever em ${formato.format(dia)}.`;
  }));
});

test('não mostra calendário novo após falha técnica sem dado de escuta ou interação', async () => {
  const tela = fixture();
  await tela.tocar('Ouvir o Charles', false);
  tela.clique('Ver a resposta e seguir');
  tela.clique('Encerrar conversa');
  await setImmediate();
  assert.match(tela.visivel, /O áudio falhou. A escuta ficou sem avaliação./);
  assert.equal(tela.visivel.match(/Sem revisão agendada/g).length, 2);
  assert.equal(tela.ctx.confirmados.progresso[0].escuta, 'falha');
  assert.equal(tela.agendas.length, 1);
});

test('mudar o ritmo ou mostrar texto depois da primeira escuta não anuncia um acerto durante o som', async () => {
  const tela = fixture();
  await abrir(tela);
  assert.match(tela.visivel, /Isso mesmo/);
  const espera = tela.clique('Ouvir novamente');
  assert.doesNotMatch(tela.visivel, /Isso mesmo/);
  assert.equal(tela.no('button', 'Escrever'), undefined);
  tela.clique('Ver texto');
  assert.match(tela.visivel, /I have a window seat/);
  assert.match(tela.visivel, /Isso mesmo/);
  tela.audios.at(-1).resolve(false);
  await espera;
  assert.doesNotMatch(tela.visivel, /O áudio não tocou/);
});

test('a abertura conta a reprodução desde o início, inclusive se for interrompida', async () => {
  const tela = fixture();
  const espera = tela.clique('Ouvir o Charles');
  await setImmediate();
  assert.equal(tela.ctx.confirmados.pendentes.terminal.ouviu, 1);
  tela.clique('Parar');
  tela.audios[0].resolve(false);
  await espera;
  const retomada = fixture({ dados: tela.ctx.confirmados });
  await abrir(retomada);
  assert.equal(retomada.ctx.confirmados.pendentes.terminal.escuta, 'repetida');
});

test('em etapa posterior, áudio falho mantém a escrita oculta até ouvir ou ler a fala', async () => {
  const tela = fixture();
  await abrir(tela);
  await tela.texto(frases.abertura);
  const escritas = tela.escritas.length;
  await tela.tocar('Ouvir', false);
  assert.equal(tela.escritas.length, escritas);
  assert.equal(tela.no('button', 'Escrever'), undefined);
  tela.clique('Ver texto');
  assert.ok(tela.no('button', 'Escrever'));
});

test('abrir o exemplo depois do desfecho não grava a mesma tentativa outra vez', async () => {
  const tela = fixture({ comCatalogo: false });
  await virar(tela);
  await tela.texto(frases.confirmacao);
  const escritas = tela.escritas.length;
  assert.deepEqual(tela.agendas[0][1], [cena]);
  tela.alternar('Ver exemplo de resposta');
  tela.alternar('Traduzir exemplo');
  assert.ok(tela.no('p', cena.exemplo.pt));
  tela.doc.hidden = true;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(tela.vozes.length, 3);
  assert.equal(tela.escritas.length, escritas);
});

test('o ACK recuperado antes de o envio antigo retornar impede aviso de falha contraditório', async () => {
  const final = Promise.withResolvers();
  const tela = fixture({ salvar: dados => dados.progresso ? final.promise : true });
  await virar(tela);
  await tela.texto(frases.confirmacao);
  tela.publicar();
  final.resolve(false);
  await setImmediate();
  assert.equal(tela.no('h1').textContent, cena.desfecho);
  assert.doesNotMatch(tela.visivel, /Ainda não foi salvo/);
});

test('resolver ou rejeitar salvamento antigo não altera o aviso e não libera novo envio', async () => {
  const antigo = Promise.withResolvers();
  const atual = Promise.withResolvers();
  let primeira = true;
  const tela = fixture({ salvar: dados => {
    if (dados.progresso) return atual.promise;
    if (primeira) { primeira = false; return antigo.promise; }
    return true;
  } });
  await virar(tela);
  await tela.texto(frases.confirmacao);
  antigo.reject(new Error('Falha superada'));
  await setImmediate();
  assert.doesNotMatch(tela.visivel, /Não consegui salvar/);
  const escritas = tela.escritas.length;
  tela.clique('Tentar salvar');
  assert.equal(tela.escritas.length, escritas);
  atual.resolve(true);
  await setImmediate();
  assert.equal(tela.no('h1').textContent, cena.desfecho);
});

test('a conclusão de uma gravação e seu callback são ignorados após sair', async () => {
  const final = Promise.withResolvers();
  const tela = fixture({ salvar: dados => dados.progresso ? final.promise : true });
  await virar(tela);
  await tela.texto(frases.confirmacao);
  const aviso = [...tela.raiz.nos()].find(no => no.className === 'erro');
  tela.desmontar();
  tela.publicar();
  final.resolve(false);
  await setImmediate();
  assert.equal(aviso.textContent, '');
  assert.equal(tela.raiz.children.length, 0);
  assert.equal(tela.agendas.length, 0);
});

test('pausa cujo contexto foi cancelado no retorno do salvamento não muda de página', async () => {
  const tela = fixture();
  tela.ctx.salvar = () => Promise.resolve(true);
  const pausa = tela.clique('Pausar');
  queueMicrotask(tela.desmontar);
  await pausa;
  assert.deepEqual(tela.rotas, []);
});

test('trocar o ritmo após acerto não reinsere o aviso de acerto no meio da reprodução', async () => {
  const tela = fixture();
  await abrir(tela);
  const acertou = tela.no('p', 'Isso mesmo. Agora é sua vez.');
  const primeira = tela.clique('Ouvir novamente');
  acertou.mutacoesTexto.length = 0;
  const segunda = tela.clique('Devagar');
  assert.ok(acertou.mutacoesTexto.every(texto => texto === ''));
  tela.audios[1].resolve(false);
  tela.audios[2].resolve(true);
  await Promise.all([primeira, segunda]);
});

test('limpa o conteúdo do campo uma vez ao desmontar com um rascunho escrito', async t => {
  const tela = fixture();
  await abrir(tela);
  tela.clique('Escrever');
  const campo = tela.no('textarea');
  campo.value = 'Rascunho sintético';
  const limpar = t.mock.method(tela.raiz.children[0], 'replaceChildren');
  tela.desmontar();
  tela.desmontar();
  assert.equal(campo.value, '');
  assert.equal(limpar.mock.callCount(), 1);
});


test('pedir repetição na confirmação toca a mesma fala e salva a estratégia sem aceitar o combinado', async () => {
  const tela = fixture();
  await virar(tela);
  const quantidade = tela.escritas.length;
  await tela.texto('Could you say that again?');
  assert.equal(tela.marcado.textContent, 'Parar');
  assert.equal(tela.audios.at(-1).args[2], '/audio/cenas/terminal-confirmacao.mp3');
  assert.equal(tela.escritas.length, quantidade + 1);
  assert.equal(tela.ctx.dados.progresso, undefined);
  assert.equal(tela.ctx.dados.pendentes.terminal.estrategia, true);
  tela.clique('Parar');
  tela.audios.at(-1).resolve(false);
  await setImmediate();
  assert.equal(tela.no('textarea').value, 'Could you say that again?');
});
