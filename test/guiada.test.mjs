import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { guiada } from '../public/guiada.js';
import { montarRetornoOral } from '../public/retorno-oral.js';
import { montarVoz } from '../public/voz.js';
import { resumir } from '../public/evolucao.js';
import { cenas } from '../public/cenas.js';
import { avaliar as avaliarCatalogo } from '../public/avaliar.js';
import { simularRelogio } from './support/relogio.mjs';

class No extends EventTarget {
  constructor(tag, doc, texto = '') {
    super();
    this.tagName = tag;
    // Fora da impressão: uma comparação que falha percorreria a árvore sem fim.
    Object.defineProperties(this, {
      ownerDocument: { value: doc },
      parent: { value: null, writable: true }
    });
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
      (this.parent?.tagName !== 'DETAILS' || this.parent.open || this.tagName === 'SUMMARY');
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
  prepend(filho) {
    this.append(filho);
    this.children.unshift(this.children.pop());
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
      : no.tagName.toLowerCase() === seletor);
  }
  focus() { if (this.visivel) this.ownerDocument.activeElement = this; }
  scrollIntoView(opcoes) { this.rolagem = opcoes; }
  click() {
    assert.ok(this.visivel, `Controle fora da tela: ${this.textContent}`);
    this.focus();
    const evento = new Event('click', { cancelable: true });
    const retorno = this.onclick?.(evento);
    if (this.tagName === 'SUMMARY' && !evento.defaultPrevented) this.parent.open = !this.parent.open;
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
const pergunta = {
  titulo: 'Sair desta resposta?', frase: 'O rascunho e a gravação desta resposta serão descartados.',
  manter: 'Continuar respondendo', descartar: 'Sair e descartar'
};
const perguntaDaGravacao = {
  titulo: 'Pausar agora?', frase: 'A gravação será descartada.',
  manter: 'Voltar à gravação', descartar: 'Pausar e descartar'
};
const ensaioFeito = 'Você praticou em voz alta e nada foi enviado. Pode gravar de novo ou seguir a conversa.';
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
  decidir, comCatalogo = true, persistidos = dados, conta = 'conta-sintetica', avaliarResposta = avaliar,
  gravadorReal, comEspera, comVolta } = {}) {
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
  // Como no navegador, o nome de um elemento HTML vem em maiúsculas. Os de `createElementNS` ficam como foram pedidos.
  doc.createElement = tag => new No(tag.toUpperCase(), doc);
  doc.createElementNS = (_, tag) => new No(tag, doc);
  // Como no ciclo da página: os dois eventos chamam o que a tela registrou, antes dos ouvintes do gravador.
  const registros = [], saida = new EventTarget(), esconder = () => saida.dispatchEvent(new Event('ocultar'));
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) esconder(); });
  doc.defaultView.addEventListener('pagehide', esconder);
  const raiz = doc.raiz = doc.createElement('main');
  const controle = new AbortController();
  const vozes = [], escritas = [], audios = [], avisos = [], rotas = [], confirmacoes = [], avaliacoes = [], agendas = [];
  let confirmados = persistidos, politicaSair, voltar, comecarNoAlto, reaparecer, quandoConfirmar, expirou = 0, parado = 0;

  const ctx = {
    raiz, conta, cenas: comCatalogo ? catalogo : undefined, signal: signal ?? controle.signal, registrar,
    get dados() { return dados; },
    get confirmados() { return confirmados; },
    avaliar(...args) { avaliacoes.push(args); return avaliarResposta(...args); },
    resumir(...args) { agendas.push(args); return resumir(...args); },
    aoSair(fn) { politicaSair = fn; },
    aoVoltar(fn) { voltar = fn; },
    aoComecarNoAlto(fn) { comecarNoAlto = fn; },
    ...(comVolta && { aoReaparecer(fn) { reaparecer = fn; } }),
    aoOcultar(fn, signal) {
      registros.push(signal);
      saida.addEventListener('ocultar', () => fn(), { signal });
    },
    aoConfirmarDados(fn) { quandoConfirmar = fn; },
    // Como no ciclo da página: sem nada a perder, sai na hora. Com pergunta, espera a resposta.
    ir(...args) {
      const seguir = saiu => { if (saiu === true) rotas.push(args); };
      const resposta = politicaSair();
      return resposta?.then ? resposta.then(seguir) : seguir(resposta);
    },
    async perguntar(textos) {
      confirmacoes.push(textos);
      return await decidir?.() ?? true;
    },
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
      if (gravadorReal) return montarVoz(container, opcoes);
      const voz = { container, opcoes, aberta: false, desmontada: false };
      vozes.push(voz);
      const gravar = doc.createElement('button');
      gravar.textContent = opcoes.rotulo ?? 'Gravar minha resposta';
      gravar.type = 'button';
      gravar.onclick = () => {
        voz.aberta = true;
        const transcricao = doc.createElement('textarea');
        transcricao.className = 'transcricao';
        container.replaceChildren(transcricao);
      };
      for (const chave of ['aoConfirmar', 'aoEscrever', 'aoEnsaio']) {
        const original = opcoes[chave];
        if (!original) continue;
        opcoes[chave] = (...args) => {
          voz.aberta = false;
          if (!voz.desmontada) container.replaceChildren(gravar);
          original(...args);
        };
      }
      container.append(gravar);
      const desmontar = () => { voz.aberta = false; voz.desmontada = true; container.replaceChildren(); };
      desmontar.pendente = () => voz.aberta;
      // Sem esta opção, o gravador não informa a espera, e a tela pergunta.
      if (comEspera) desmontar.esperando = () => voz.aberta && voz.esperando === true;
      return desmontar;
    }
  };
  // Na volta ao aplicativo, a conta conferida já está em `ctx.confirmados`, e a tela só é avisada depois.
  function confirmar(snapshot = dados) { confirmados = snapshot; }
  function publicar(snapshot) {
    confirmar(snapshot);
    quandoConfirmar?.();
  }
  const desmontar = guiada(ctx, cenaAtual);
  function no(tag, texto, visivel = true) {
    return [...raiz.nos()].find(item => item.tagName.toLowerCase() === tag && (!texto || item.textContent === texto) &&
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
  const caixaDeAjuda = () => no('summary', 'Ajuda para responder')?.parent;
  // A pista e o exemplo ficam dentro de “Ajuda para responder”. No cartão final, o exemplo fica solto.
  function apoiar(rotulo) {
    if (caixaDeAjuda()?.open === false) alternar('Ajuda para responder');
    alternar(rotulo);
  }
  // Depois de uma falha ao salvar, a pausa continua na tela e só o segundo toque se repete.
  function naPausa(rotulo) {
    if (no('button', 'Pausar')) clique('Pausar');
    return clique(rotulo);
  }
  async function sair() {
    if (no('button', 'Pausar')) await clique('Pausar');
    return clique('Sair e continuar depois');
  }
  const pular = () => naPausa('Pular esta resposta');
  const encerrar = () => naPausa('Encerrar conversa');
  return {
    no, clique, publicar, alternar, apoiar, sair, pular, encerrar, tocar, texto, doc, raiz, controle, ctx, desmontar,
    confirmar, vozes, escritas, audios, avisos, rotas, confirmacoes, avaliacoes, agendas,
    get marcado() { return doc.activeElement; },
    get visivel() { return [...raiz.nos()].filter(item => item.visivel).map(item => item.texto).join(' '); },
    get parado() { return parado; },
    voltar: () => voltar(),
    comecarNoAlto: () => comecarNoAlto(),
    reaparecer: () => reaparecer?.(),
    registros: () => registros.filter(signal => !signal?.aborted).length,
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
  assert.match(tela.no('button', 'Ouvir o Charles').className, /\bprincipal\b/);
  assert.ok(tela.no('p', cena.objetivo));
  assert.doesNotMatch(tela.visivel, /I have|Tenho um assento|Could I have|Janela no fundo|Escrever/);
  await tela.tocar('Ouvir o Charles');
  assert.ok(tela.no('button', 'Janela no fundo'));
  assert.match(tela.no('button', 'Ouvir novamente').className, /\bapoio\b/);
  assert.equal(tela.no('p', cena.objetivo), undefined);
  tela.clique('Janela no fundo');
  assert.equal(tela.marcado.textContent, 'Sua vez');
  assert.deepEqual(tela.marcado.rolagem, { block: 'center' });
  assert.equal(tela.no('p', cena.objetivo), undefined);
  assert.match(tela.no('button', 'Ouvir novamente').className, /\bapoio\b/);
  assert.equal(tela.no('p', orientacaoInicial.resposta), undefined);
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  assert.deepEqual(tela.audios[0].args, [cena.abertura, false, '/audio/cenas/terminal-abertura.mp3']);

  const escrever = tela.no('button', 'Escrever');
  assert.equal(escrever.type, 'button');
  escrever.click();
  assert.equal(tela.marcado, tela.no('textarea'));
  assert.equal(tela.no('button', 'Escrever'), undefined);
  assert.ok(tela.no('button', 'Gravar minha resposta'));
  assert.equal(tela.marcado.lang, 'en');
  assert.equal(tela.no('label').textContent, 'Sua resposta em inglês');
  await tela.texto(frases.abertura);
  assert.equal(tela.marcado.textContent, 'Mudança de planos');
  assert.equal(tela.no('p', cena.objetivo), undefined);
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
  assert.doesNotMatch(tela.visivel, /Rever escuta e conversa em|Você pediu esclarecimento/);
  assert.match(tela.visivel, /Falta experimentar em outra situação\. Continue praticando em uma conversa conhecida\./);
  const calendario = resumir(tela.ctx.confirmados, [cena], cena.habilidade);
  const formato = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });
  assert.notEqual(calendario.escuta, calendario.interacao);
  for (const dia of [calendario.escuta, calendario.interacao]) assert.ok(tela.no('p', `Rever em ${formato.format(dia)}.`));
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

test('confirmar a resposta com a escuta da abertura tocando descarta o som antigo', async () => {
  const tela = fixture();
  await abrir(tela);
  const repeticao = tela.clique('Ouvir novamente');
  tela.vozes.at(-1).opcoes.aoConfirmar(frases.abertura, 'fala');
  await setImmediate();
  assert.equal(tela.no('h1').textContent, 'Mudança de planos');
  assert.equal(tela.parado, 1);
  assert.equal(classeDaOnda(tela), 'icone onda');
  const escritas = tela.escritas.length, etapaNova = tela.visivel;
  tela.audios.at(-1).resolve(true);
  await assert.doesNotReject(repeticao);
  assert.equal(tela.escritas.length, escritas);
  assert.equal(tela.visivel, etapaNova);
  assert.equal(tela.marcado.textContent, 'Mudança de planos');
  assert.equal(tela.no('button', 'Gravar minha resposta'), undefined);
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

// Sem geometria a regra de rolagem sai calada. Aqui a pergunta e o grupo ganham posição em px do documento,
// a janela de 720 px anota as rolagens e o grupo anota os focos. Escondido, o nó mede zero, como no navegador.
function comGeometria(tela) {
  const janela = tela.doc.defaultView;
  const rolagens = [], focos = [];
  Object.assign(janela, { innerHeight: 720, scrollY: 0, scrollTo(_, topo) { rolagens.push(topo); janela.scrollY = topo; } });
  const grupo = [...tela.raiz.nos()].find(no => no.className === 'guiada-escolhas');
  for (const [no, topo, base] of [[tela.no('h1'), 300, 340], [grupo, 700, 900]]) {
    no.getBoundingClientRect = () => no.visivel
      ? { top: topo - janela.scrollY, bottom: base - janela.scrollY } : { top: 0, bottom: 0 };
  }
  const focar = grupo.focus;
  grupo.focus = (...args) => { focos.push(args); focar.call(grupo); };
  // Zera o que já foi anotado e escolhe onde a página está.
  function partirDe(rolagem) { rolagens.length = focos.length = 0; janela.scrollY = rolagem; }
  return { grupo, rolagens, focos, partirDe };
}

const semFocoNemRolagem = ({ rolagens, focos }, caso) => assert.deepEqual({ rolagens, focos }, { rolagens: [], focos: [] }, caso);

test('a primeira escuta inteira traz a pergunta e as alternativas para a janela e dá o foco ao grupo', async () => {
  const tela = fixture();
  const { grupo, rolagens, focos } = comGeometria(tela);
  assert.equal(grupo.tabIndex, -1);
  await tela.tocar();
  // O grupo termina em 900. Com 12 px de folga, a página desce 192.
  assert.deepEqual(rolagens, [192]);
  assert.deepEqual(focos, [[{ preventScroll: true }]]);
  assert.equal(tela.marcado, grupo);
});

for (const ritmo of ['Ouvir novamente', 'Devagar']) {
  test(`“${ritmo}” com as alternativas na tela repete a rolagem e o foco no grupo`, async () => {
    const tela = fixture();
    const { grupo, rolagens, focos, partirDe } = comGeometria(tela);
    await tela.tocar();
    partirDe(600);
    await tela.tocar(ritmo);
    // A pergunta começa em 300 e ficou acima da janela. A página sobe até ela parar 8 px abaixo do topo.
    assert.deepEqual(rolagens, [292]);
    assert.deepEqual(focos, [[{ preventScroll: true }]]);
    assert.equal(tela.marcado, grupo);
  });
}

// O Menu do cabeçalho fica fora da tela da conversa, e só estes testes o acrescentam à tela falsa.
function comMenu(tela) {
  const menu = { open: false };
  const resumo = tela.doc.createElement('summary');
  tela.doc.getElementById = id => id === 'menu' ? menu : null;
  // Abrir o Menu é um toque no resumo dele, que leva o foco para lá.
  function abrir() { menu.open = true; tela.doc.activeElement = resumo; }
  return { menu, resumo, abrir };
}

test('com o Menu aberto quando a abertura termina, a tela não mexe no foco nem na rolagem', async () => {
  const tela = fixture();
  const geometria = comGeometria(tela);
  const { resumo, abrir } = comMenu(tela);
  const resposta = [...tela.raiz.nos()].find(no => no.className === 'guiada-resposta');
  const escuta = tela.clique('Ouvir o Charles');
  assert.equal(geometria.grupo.hidden, true);
  assert.equal(tela.no('button', 'Janela no fundo'), undefined);
  assert.equal(resposta.inert, true);
  const antes = tela.escritas.length;
  abrir();
  tela.audios[0].resolve(true);
  await escuta;
  await setImmediate();
  semFocoNemRolagem(geometria);
  assert.equal(tela.marcado, resumo);
  assert.equal(geometria.grupo.hidden, false);
  assert.ok(tela.no('button', 'Janela no fundo'));
  assert.ok(tela.no('button', 'Ouvir novamente'));
  assert.equal(resposta.inert, false);
  // A abertura grava o passo ao começar e de novo ao terminar.
  assert.equal(tela.escritas.length, antes + 1);
});

for (const ritmo of ['Ouvir novamente', 'Devagar']) {
  test(`“${ritmo}” com as alternativas na tela e o Menu aberto no fim não mexe no foco nem na rolagem`, async () => {
    const tela = fixture();
    const geometria = comGeometria(tela);
    const { resumo, abrir } = comMenu(tela);
    await tela.tocar();
    geometria.partirDe(600);
    const repeticao = tela.clique(ritmo);
    abrir();
    tela.audios.at(-1).resolve(true);
    await repeticao;
    semFocoNemRolagem(geometria, ritmo);
    assert.equal(tela.marcado, resumo);
    assert.equal(geometria.grupo.hidden, false);
  });
}

test('com o Menu fechado no fim, a pergunta vem para a janela e o grupo recebe o foco', async t => {
  for (const [caso, preparar] of [
    ['Menu fechado', tela => { comMenu(tela); }],
    ['página sem o Menu', tela => { tela.doc.getElementById = () => null; }],
    ['“Ajuda para ouvir” aberta', tela => { comMenu(tela); tela.alternar('Ajuda para ouvir'); }]
  ]) await t.test(caso, async () => {
    const tela = fixture();
    const { grupo, rolagens, focos } = comGeometria(tela);
    preparar(tela);
    await tela.tocar();
    assert.deepEqual(rolagens, [192]);
    assert.deepEqual(focos, [[{ preventScroll: true }]]);
    assert.equal(tela.marcado, grupo);
  });
});

test('o Menu é lido no fim do som, e não no começo', async () => {
  const tela = fixture();
  const { grupo, rolagens, focos } = comGeometria(tela);
  const { menu, abrir } = comMenu(tela);
  abrir();
  const escuta = tela.clique('Ouvir o Charles');
  menu.open = false;
  tela.audios[0].resolve(true);
  await escuta;
  assert.deepEqual(rolagens, [192]);
  assert.deepEqual(focos, [[{ preventScroll: true }]]);
  assert.equal(tela.marcado, grupo);
});

// Nas boas-vindas, o foco em outro controle também segura a página. Na conversa, só o Menu aberto segura.
test('com o Menu fechado, o foco levado a outro controle durante o som ainda vai ao grupo no fim', async t => {
  for (const [controle, focar] of [
    ['Ajuda para ouvir', tela => tela.alternar('Ajuda para ouvir')],
    // O cabeçalho fica fora da tela da conversa, como o Menu.
    ['Letra maior', tela => {
      tela.doc.activeElement = Object.assign(tela.doc.createElement('button'), { textContent: 'Letra maior' });
    }]
  ]) await t.test(controle, async () => {
    const tela = fixture();
    const { grupo, rolagens, focos } = comGeometria(tela);
    comMenu(tela);
    const escuta = tela.clique('Ouvir o Charles');
    focar(tela);
    assert.equal(tela.marcado.textContent, controle);
    tela.audios[0].resolve(true);
    await escuta;
    assert.deepEqual(rolagens, [192]);
    assert.deepEqual(focos, [[{ preventScroll: true }]]);
    assert.equal(tela.marcado, grupo);
  });
});

test('com o Menu aberto, a falha do áudio mostra o recado e deixa o foco no Menu', async () => {
  const tela = fixture();
  const geometria = comGeometria(tela);
  const { menu, resumo, abrir } = comMenu(tela);
  // Com o texto aberto, o grupo está na tela e poderia receber o foco.
  tela.clique('Ver texto');
  const escuta = tela.clique('Ouvir o Charles');
  abrir();
  tela.audios[0].resolve(false);
  await escuta;
  assert.ok(tela.no('p', 'O áudio não tocou. Tente de novo ou leia a fala.'));
  assert.equal(menu.open, true);
  assert.equal(tela.marcado, resumo);
  assert.equal(geometria.grupo.hidden, false);
  semFocoNemRolagem(geometria);
});

test('com o Menu fechado e o foco em “Letra maior”, a falha do áudio mostra o recado e deixa o foco lá', async () => {
  const tela = fixture();
  const geometria = comGeometria(tela);
  comMenu(tela);
  tela.clique('Ver texto');
  const escuta = tela.clique('Ouvir o Charles');
  const letra = Object.assign(tela.doc.createElement('button'), { textContent: 'Letra maior' });
  tela.doc.activeElement = letra;
  tela.audios[0].resolve(false);
  await escuta;
  assert.ok(tela.no('p', 'O áudio não tocou. Tente de novo ou leia a fala.'));
  assert.equal(tela.marcado, letra);
  semFocoNemRolagem(geometria);
});

test('com o Menu aberto no fim, a escuta inteira ainda libera a resposta', async t => {
  await t.test('na abertura, o botão de ouvir deixa de ser o principal', async () => {
    const tela = fixture();
    const { abrir } = comMenu(tela);
    const escuta = tela.clique('Ouvir o Charles');
    assert.match(tela.no('button', 'Parar').className, /\bprincipal\b/);
    abrir();
    tela.audios[0].resolve(true);
    await escuta;
    assert.match(tela.no('button', 'Ouvir novamente').className, /\bapoio\b/);
  });

  await t.test('na mudança de planos, a resposta aparece', async () => {
    const tela = fixture();
    const menu = comMenu(tela);
    await abrir(tela);
    await tela.texto(frases.abertura);
    assert.equal(tela.no('button', 'Escrever'), undefined);
    const escuta = tela.clique('Ouvir');
    menu.abrir();
    tela.audios.at(-1).resolve(true);
    await escuta;
    assert.ok(tela.no('button', 'Escrever'));
  });
});

test('parar o som, ocultar a página e falha de áudio não rolam nem mudam o foco', async t => {
  for (const [caso, interromper] of [
    ['Parar', tela => tela.clique('Parar')],
    ['página oculta', tela => tela.doc.defaultView.dispatchEvent(new Event('pagehide'))]
  ]) await t.test(caso, async () => {
    const tela = fixture();
    const geometria = comGeometria(tela);
    await tela.tocar();
    geometria.partirDe(600);
    const repeticao = tela.clique('Ouvir novamente');
    const marcado = tela.marcado;
    interromper(tela);
    tela.audios.at(-1).resolve(true);
    await repeticao;
    assert.equal(geometria.grupo.hidden, false);
    assert.equal(tela.marcado, marcado);
    semFocoNemRolagem(geometria, caso);
  });

  for (const [caso, antes, rotulo] of [
    ['falha na primeira escuta, com as alternativas abertas pelo texto', tela => tela.clique('Ver texto'), 'Ouvir o Charles'],
    ['falha na repetição', tela => tela.tocar(), 'Ouvir novamente']
  ]) await t.test(caso, async () => {
    const tela = fixture();
    const geometria = comGeometria(tela);
    await antes(tela);
    geometria.partirDe(600);
    await tela.tocar(rotulo, false);
    assert.match(tela.visivel, /O áudio não tocou/);
    assert.equal(geometria.grupo.hidden, false);
    assert.equal(tela.marcado.textContent, rotulo);
    semFocoNemRolagem(geometria, caso);
  });
});

test('“Ver texto” e “Traduzir” mostram as alternativas sem rolar nem mudar o foco', async t => {
  for (const ferramenta of ['Ver texto', 'Traduzir']) await t.test(ferramenta, () => {
    const tela = fixture();
    const geometria = comGeometria(tela);
    geometria.partirDe(600);
    tela.clique(ferramenta);
    assert.equal(geometria.grupo.hidden, false);
    assert.equal(tela.marcado.textContent, ferramenta);
    semFocoNemRolagem(geometria, ferramenta);
  });
});

test('escolher, seguir pelo gabarito, ouvir depois disso e ouvir o exemplo não trazem as alternativas', async t => {
  for (const [caso, controle] of [['acerto', 'Janela no fundo'], ['gabarito', 'Ver a resposta e seguir']]) {
    await t.test(caso, async () => {
      const tela = fixture();
      const geometria = comGeometria(tela);
      await tela.tocar();
      geometria.partirDe(600);
      tela.clique(controle);
      assert.equal(tela.marcado.textContent, 'Sua vez');
      semFocoNemRolagem(geometria, caso);

      await tela.tocar('Ouvir novamente');
      assert.equal(tela.marcado.textContent, 'Ouvir novamente');
      semFocoNemRolagem(geometria, 'escuta repetida');

      tela.apoiar('Ver exemplo de resposta');
      await tela.tocar('Ouvir exemplo');
      assert.equal(tela.marcado.textContent, 'Ouvir exemplo');
      semFocoNemRolagem(geometria, 'exemplo');

      // Na mudança de planos não há alternativas.
      await tela.texto(frases.abertura);
      await tela.tocar('Ouvir');
      assert.equal(tela.marcado.textContent, 'Sua vez');
      // O grupo da abertura não volta a agir. A etapa nova não tem posições aqui, e a rolagem dela está no teste próprio.
      semFocoNemRolagem(geometria, 'etapa seguinte');
    });
  }
});

test('o erro esconde as alternativas e foca o botão de ouvir; a escuta seguinte traz as alternativas de volta', async () => {
  const tela = fixture();
  const geometria = comGeometria(tela);
  await tela.tocar();
  geometria.partirDe(600);
  tela.clique('Corredor no fundo');
  assert.equal(geometria.grupo.hidden, true);
  assert.equal(tela.marcado, tela.no('button', 'Ouvir novamente'));
  semFocoNemRolagem(geometria, 'erro');
  await tela.tocar('Ouvir novamente');
  assert.deepEqual(geometria.rolagens, [292]);
  assert.equal(tela.marcado, geometria.grupo);
});

// A mudança de planos e a confirmação antes da primeira escuta, com a resposta anterior confirmada por escrito.
const antesDeOuvir = {
  async virada(tela) {
    await abrir(tela);
    await tela.texto(frases.abertura);
  },
  async confirmacao(tela) {
    await antesDeOuvir.virada(tela);
    await tela.tocar('Ouvir');
    await tela.texto(frases.virada);
  }
};

// “Sua vez”, “Escrever” e “Pausar” da etapa na tela ganham posição em px do documento. Escondidos, medem zero.
// “Escrever” tem posição para que um trecho com o começo ou o fim trocado mude a rolagem.
function comVez(tela) {
  const janela = tela.doc.defaultView;
  const rolagens = [], focos = [];
  Object.assign(janela, { innerHeight: 720, scrollY: 0, scrollTo(_, topo) { rolagens.push(topo); janela.scrollY = topo; } });
  const suaVez = tela.no('h2', 'Sua vez', false);
  for (const [no, topo, base] of [
    [suaVez, 900, 940], [tela.no('button', 'Escrever', false), 1000, 1056], [tela.no('button', 'Pausar'), 1200, 1256]
  ]) {
    no.getBoundingClientRect = () => no.visivel
      ? { top: topo - janela.scrollY, bottom: base - janela.scrollY } : { top: 0, bottom: 0 };
  }
  // O foco pedido a um título escondido também é anotado. Sem `tabindex`, o título não recebe o foco, como no navegador.
  const focar = suaVez.focus;
  suaVez.focus = (...args) => {
    focos.push(args);
    if (suaVez.tabIndex !== undefined) focar.call(suaVez);
  };
  function partirDe(rolagem) { rolagens.length = focos.length = 0; janela.scrollY = rolagem; }
  return { suaVez, rolagens, focos, partirDe };
}

// Do alto, a página desce até “Pausar” caber com 12 px de folga: 1256 + 12 - 720.
function trouxeAVez(tela, { suaVez, rolagens, focos }, caso, rolagem = 548) {
  assert.deepEqual({ rolagens, focos }, { rolagens: [rolagem], focos: [[{ preventScroll: true }]] }, caso);
  assert.equal(tela.marcado, suaVez, caso);
  assert.equal(suaVez.tabIndex, -1, caso);
}

test('a primeira escuta inteira da mudança de planos e da confirmação traz de “Sua vez” a “Pausar” e foca o título', async t => {
  for (const [etapa, chegar] of Object.entries(antesDeOuvir)) for (const ritmo of ['Ouvir', 'Devagar']) {
    // De abaixo do trecho, a página sobe até “Sua vez” parar 8 px abaixo do topo.
    for (const [ponto, partida, alvo] of [['do alto', 0, 548], ['de abaixo do trecho', 1100, 892]]) {
      await t.test(`${etapa}, “${ritmo}”, partindo ${ponto}`, async () => {
        const tela = fixture();
        await chegar(tela);
        const vez = comVez(tela);
        vez.partirDe(partida);
        assert.equal(vez.suaVez.visivel, false);
        assert.equal(vez.suaVez.tabIndex, undefined);
        const antes = tela.escritas.length;
        await tela.tocar(ritmo);
        trouxeAVez(tela, vez, ritmo, alvo);
        assert.equal(tela.escritas.length, antes, 'O fim da escuta não grava na conta');
      });
    }
  }
});

test('com o Menu fechado, o foco levado a outro controle durante o som ainda vai a “Sua vez” no fim', async t => {
  for (const [etapa, chegar] of Object.entries(antesDeOuvir)) for (const [controle, focar] of [
    ['Ajuda para ouvir', tela => tela.alternar('Ajuda para ouvir')],
    ['Letra maior', tela => {
      tela.doc.activeElement = Object.assign(tela.doc.createElement('button'), { textContent: 'Letra maior' });
    }]
  ]) await t.test(`${etapa}, ${controle}`, async () => {
    const tela = fixture();
    await chegar(tela);
    const vez = comVez(tela);
    comMenu(tela);
    const escuta = tela.clique('Ouvir');
    focar(tela);
    assert.equal(tela.marcado.textContent, controle);
    tela.audios.at(-1).resolve(true);
    await escuta;
    trouxeAVez(tela, vez, controle);
  });
});

test('com o Menu aberto no fim, a vez aparece e a tela não mexe no foco nem na rolagem', async t => {
  for (const [etapa, chegar] of Object.entries(antesDeOuvir)) await t.test(etapa, async () => {
    const tela = fixture();
    await chegar(tela);
    const vez = comVez(tela);
    const { menu, resumo, abrir: abrirMenu } = comMenu(tela);
    const escuta = tela.clique('Ouvir');
    abrirMenu();
    tela.audios.at(-1).resolve(true);
    await escuta;
    assert.equal(vez.suaVez.visivel, true);
    assert.equal(menu.open, true);
    assert.equal(tela.marcado, resumo);
    semFocoNemRolagem(vez, etapa);
  });
});

test('na mudança de planos e na confirmação, o Menu é lido no fim do som, e não no começo', async t => {
  for (const [etapa, chegar] of Object.entries(antesDeOuvir)) await t.test(etapa, async () => {
    const tela = fixture();
    await chegar(tela);
    const vez = comVez(tela);
    const { menu, abrir: abrirMenu } = comMenu(tela);
    abrirMenu();
    const escuta = tela.clique('Ouvir');
    menu.open = false;
    tela.audios.at(-1).resolve(true);
    await escuta;
    trouxeAVez(tela, vez, etapa);
  });
});

test('ouvir de novo com a vez já à vista não rola nem leva o foco a “Sua vez”', async t => {
  for (const [etapa, chegar] of Object.entries(antesDeOuvir)) {
    for (const ritmo of ['Ouvir novamente', 'Devagar']) await t.test(`${etapa}, “${ritmo}”`, async () => {
      const tela = fixture();
      await chegar(tela);
      const vez = comVez(tela);
      await tela.tocar('Ouvir');
      vez.partirDe(1100);
      await tela.tocar(ritmo);
      assert.equal(tela.marcado.textContent, ritmo);
      semFocoNemRolagem(vez, ritmo);
    });
  }
});

test('“Ver texto” e “Traduzir” na mudança de planos e na confirmação não movem nada, nem a escuta seguinte', async t => {
  for (const [etapa, chegar] of Object.entries(antesDeOuvir)) {
    for (const ferramenta of ['Ver texto', 'Traduzir']) await t.test(`${etapa}, ${ferramenta}`, async () => {
      const tela = fixture();
      await chegar(tela);
      const vez = comVez(tela);
      vez.partirDe(1100);
      tela.clique(ferramenta);
      assert.equal(vez.suaVez.visivel, true);
      assert.equal(tela.marcado.textContent, ferramenta);
      semFocoNemRolagem(vez, ferramenta);
      await tela.tocar('Ouvir');
      assert.equal(tela.marcado.textContent, 'Ouvir novamente');
      semFocoNemRolagem(vez, 'escuta depois da leitura');
    });
  }
});

test('áudio que falha ou é interrompido na mudança de planos e na confirmação não rola nem muda o foco', async t => {
  for (const [etapa, chegar] of Object.entries(antesDeOuvir)) for (const [caso, terminar] of [
    ['falha', tela => { tela.audios.at(-1).resolve(false); }],
    ['Parar', tela => { tela.clique('Parar'); tela.audios.at(-1).resolve(true); }],
    ['página oculta', tela => {
      tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
      tela.audios.at(-1).resolve(true);
    }]
  ]) await t.test(`${etapa}, ${caso}`, async () => {
    const tela = fixture();
    await chegar(tela);
    const vez = comVez(tela);
    vez.partirDe(1100);
    const escuta = tela.clique('Ouvir');
    terminar(tela);
    await escuta;
    assert.equal(vez.suaVez.visivel, false);
    assert.equal(tela.marcado.textContent, 'Ouvir');
    semFocoNemRolagem(vez, caso);
  });
});

test('com o Menu aberto, a falha do áudio na mudança de planos mostra o recado e não libera “Escrever”', async () => {
  const tela = fixture();
  await antesDeOuvir.virada(tela);
  const vez = comVez(tela);
  const { menu, resumo, abrir: abrirMenu } = comMenu(tela);
  const escuta = tela.clique('Ouvir');
  abrirMenu();
  tela.audios.at(-1).resolve(false);
  await escuta;
  assert.ok(tela.no('p', 'O áudio não tocou. Tente de novo ou leia a fala.'));
  assert.equal(tela.no('button', 'Escrever'), undefined);
  assert.equal(menu.open, true);
  assert.equal(tela.marcado, resumo);
  semFocoNemRolagem(vez);
});

test('na abertura, ouvir depois de seguir pelo gabarito sem ter ouvido não leva o foco a “Sua vez”', async () => {
  const tela = fixture();
  tela.clique('Ver a resposta e seguir');
  const vez = comVez(tela);
  assert.equal(vez.suaVez.visivel, true);
  vez.partirDe(1100);
  await tela.tocar('Ouvir o Charles');
  assert.equal(tela.marcado.textContent, 'Ouvir novamente');
  semFocoNemRolagem(vez);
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
  assert.match(tela.no('button', 'Ouvir o Charles').className, /\bapoio\b/);
  assert.deepEqual(tela.marcado.rolagem, { block: 'center' });
  tela.pular();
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
  assert.equal(tela.marcado.textContent, 'Você pode escolher o lugar oferecido.');
  await tela.texto('Please could you move me to somewhere less busy?');
  assert.match(tela.visivel, /Não consegui reconhecer essa resposta\..*Peça um lugar no corredor\./);
  assert.equal(tela.no('textarea').value, 'Please could you move me to somewhere less busy?');
  assert.ok(!tela.no('p', cena.tarefas.abertura));
  await tela.texto('Could you say that again?');
  tela.audios.at(-1).resolve(true);
  await setImmediate();
  assert.ok(tela.no('p', cena.tarefas.abertura));
  assert.doesNotMatch(tela.visivel, /Não consegui reconhecer/);

  tela.pular();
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

test('ensaiar depois de uma resposta não reconhecida volta a mostrar a instrução da etapa', async () => {
  const tela = fixture();
  await abrir(tela);
  await tela.texto('Please could you move me to somewhere less busy?');
  assert.ok(!tela.no('p', cena.tarefas.abertura));
  tela.clique('Gravar minha resposta');
  tela.vozes.at(-1).opcoes.aoEnsaio();
  assert.ok(tela.no('p', cena.tarefas.abertura));
  assert.match(tela.visivel, /Você praticou em voz alta/);
});

test('ao começar a gravar, só o recado da resposta não reconhecida sai da tela', async () => {
  const naoReconhecida = `Não consegui reconhecer essa resposta. Tente de novo. ${cena.tarefas.abertura}`;
  const outraOpcao = `Você pediu outra opção. Ouça o que está disponível e tente de novo. ${cena.tarefas.abertura}`;
  const tela = fixture({ avaliarResposta: (...args) => {
    const feedback = avaliar(...args);
    return feedback.estado === 'alternativa' ? { ...feedback, feedback: outraOpcao } : feedback;
  } });
  await abrir(tela);
  const gravar = async () => { tela.clique('Gravar minha resposta'); await setImmediate(); };

  await tela.texto('Please could you move me to somewhere less busy?');
  assert.ok(tela.no('p', naoReconhecida), 'antes de gravar, o recado fica à vista');
  await gravar();
  assert.ok(!tela.no('p', naoReconhecida));
  assert.ok(tela.no('p', cena.tarefas.abertura));

  tela.vozes.at(-1).opcoes.aoEnsaio();
  await gravar();
  assert.ok(tela.no('p', ensaioFeito));
  assert.ok(tela.no('p', cena.tarefas.abertura));

  tela.vozes.at(-1).opcoes.aoConfirmar('Any other seats?', 'fala');
  await gravar();
  assert.ok(tela.no('p', outraOpcao), 'este recado também carrega a instrução e continua à vista');
  assert.ok(!tela.no('p', cena.tarefas.abertura));
});

test('o gravador recebe o título “Sua vez” da etapa que está na tela', async () => {
  const tela = fixture({ salvar: () => false });
  await abrir(tela);
  const daAbertura = tela.no('h2', 'Sua vez');
  assert.equal(tela.vozes.at(-1).opcoes.suaVez, daAbertura);
  tela.clique('Gravar minha resposta');
  await tela.clique('Pausar');
  tela.clique('Retomar a conversa');
  assert.equal(tela.vozes.length, 2);
  assert.equal(tela.vozes.at(-1).opcoes.suaVez, daAbertura);
  await tela.texto(frases.abertura);
  await tela.tocar('Ouvir');
  assert.equal(tela.no('h1').textContent, 'Mudança de planos');
  assert.equal(tela.vozes.at(-1).opcoes.suaVez, tela.no('h2', 'Sua vez'));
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
  const calendario = resumir(tela.ctx.confirmados, [cena], cena.habilidade);
  assert.equal(calendario.escuta, calendario.interacao);
  const data = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(calendario.escuta);
  assert.ok(tela.no('p', `Rever escuta e conversa em ${data}.`));
  assert.equal(tela.visivel.split(data).length, 2);
});

test('modelo a pedido marca apoio e cópia; editar uma única transcrição muda o modo final', async () => {
  const tela = fixture({ dados: { preferencias: { ajuda: 'mais' } } });
  await abrir(tela);
  assert.ok(tela.no('p', orientacaoInicial.resposta));
  assert.doesNotMatch(tela.visivel, /Aisle|Could I have/);
  assert.equal(tela.ctx.dados.pendentes.terminal.apoio, false);
  tela.apoiar('Ver pista');
  assert.equal(tela.no('span', 'Aisle').lang, 'en');
  tela.apoiar('Ver exemplo de resposta');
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
  assert.equal(tela.marcado.textContent, 'Seguir a conversa');
  tela.encerrar();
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
    tela.pular();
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

test('quem entende de primeira e confirma falando sem ajuda lê no fim o conselho de entender de novo', async () => {
  const tela = fixture({ catalogo: catalogoComReserva });
  await virar(tela, etapa => confirmarFalaGuiada(tela, etapa));
  await confirmarFalaGuiada(tela, 'confirmacao');
  const [resultado] = tela.ctx.confirmados.progresso;
  assert.deepEqual([resultado.escuta, resultado.modo, resultado.resolveu, resultado.apoio, resultado.copia],
    ['primeira', 'fala', true, false, false]);
  assert.ok(tela.no('p', 'Na próxima revisão, tente de novo entender de primeira e confirmar o combinado.'));
  assert.doesNotMatch(tela.visivel, /confirmar o combinado outra vez/);
});

test('exibe a confirmação em aberto uma vez e mantém o próximo passo do resumo atualizado', async () => {
  const tela = fixture({ catalogo: catalogoComReserva });
  const resumoOriginal = tela.ctx.resumir;
  tela.ctx.resumir = (...args) => ({ ...resumoOriginal(...args),
    orientacao: 'A conversa ficou sem confirmação. Tente confirmar uma resposta em outra conversa.' });
  await abrir(tela);
  tela.encerrar();
  await setImmediate();
  assert.equal(tela.visivel.match(/ficou sem confirmação\./g)?.length, 1);
  assert.ok(tela.no('p', 'Tente confirmar uma resposta em outra conversa.'));
});

test('pausa confirma o ponto, retoma em outra visita e isola a versão da cena', async () => {
  const tela = fixture();
  await abrir(tela);
  await tela.texto(frases.abertura);
  await tela.sair();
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

const pausaAdiante = (agora, extra) => ({
  versao: 1, etapa: 'confirmacao', quando: agora + 120_000, escuta: 'primeira', apoio: false, estrategia: false,
  copia: false, ouviu: 1, texto: false, inedita: true, modo: 'fala', acertou: true, ...extra
});

test('com o relógio atrás da pausa salva, Pausar grava o passo atual e a retomada parte dele', async t => {
  const agora = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => agora);
  const terminal = pausaAdiante(agora, { etapa: 'abertura', modo: undefined });
  const tela = fixture({ dados: { pendentes: { terminal } } });
  assert.equal(tela.no('h1').textContent, cena.escuta.pergunta);
  await tela.texto(frases.abertura);
  await tela.sair();
  assert.deepEqual(tela.rotas, [['inicio']]);
  const salva = tela.ctx.confirmados.pendentes.terminal;
  assert.equal(salva.etapa, 'virada');
  assert.ok(salva.quando >= terminal.quando);
  assert.equal(fixture({ dados: tela.ctx.confirmados }).no('h1').textContent, 'Mudança de planos');
});

for (const inedita of [true, false]) {
  test(`com o relógio atrás da pausa salva, concluir encerra a pausa com inedita ${inedita} e conta o resultado`, async t => {
    const { recomendar } = await import('../public/evolucao.js');
    const agora = 1_800_000_000_000;
    t.mock.method(Date, 'now', () => agora);
    const dados = { pendentes: { terminal: pausaAdiante(agora, { inedita }) } };
    assert.equal(recomendar(dados, [cena], agora).retomar, true);
    const tela = fixture({ dados });
    await tela.tocar('Ouvir');
    await tela.texto(frases.confirmacao);
    const { progresso, pendentes } = tela.ctx.confirmados;
    assert.deepEqual(pendentes, {});
    assert.deepEqual(progresso.map(item => [item.quando, item.inedita, item.resolveu]), [[agora, inedita, true]]);
    const plano = recomendar(tela.ctx.confirmados, [cena], agora);
    assert.equal(plano.retomar, false);
    assert.notEqual(plano.motivo, recomendar({}, [cena], agora).motivo);
    const antes = resumir({}, [cena], cena.habilidade, agora);
    const resumo = resumir(tela.ctx.confirmados, [cena], cena.habilidade, agora);
    assert.equal(antes.escuta, null);
    assert.ok(resumo.escuta > agora);
    assert.ok(resumo.interacao > agora);
  });
}

test('se o relógio volta no meio da conversa, Pausar grava o passo atual e concluir encerra a pausa', async t => {
  let agora = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => agora);
  const tela = fixture();
  await abrir(tela);
  const { quando } = tela.ctx.confirmados.pendentes.terminal;
  assert.ok(quando >= agora);
  agora -= 60_000;
  await tela.texto(frases.abertura);
  await tela.sair();
  const salva = tela.ctx.confirmados.pendentes.terminal;
  assert.equal(salva.etapa, 'virada');
  assert.ok(salva.quando > quando);
  tela.clique('Retomar a conversa');
  await tela.tocar('Ouvir');
  await tela.texto(frases.virada);
  await tela.tocar('Ouvir');
  await tela.texto(frases.confirmacao);
  assert.deepEqual(tela.ctx.confirmados.pendentes, {});
  assert.equal(tela.ctx.confirmados.progresso[0].quando, agora);
});

test('com o relógio atrás, a pausa de uma versão mais nova não muda ao pausar nem ao concluir', async t => {
  const agora = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => agora);
  const terminal = pausaAdiante(agora, { versao: 2 });
  const tela = fixture({ dados: { pendentes: { terminal } } });
  await abrir(tela);
  await tela.sair();
  assert.equal(tela.ctx.dados.pendentes.terminal, terminal);
  tela.clique('Retomar a conversa');
  for (const etapa of ['abertura', 'virada', 'confirmacao']) {
    if (etapa !== 'abertura') await tela.tocar('Ouvir');
    await tela.texto(frases[etapa]);
  }
  assert.equal(tela.ctx.confirmados.progresso[0].quando, agora);
  assert.equal(tela.ctx.confirmados.pendentes.terminal, terminal);
});

test('a pausa de uma versão anterior não adianta o instante da tentativa nova', async t => {
  const agora = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => agora);
  const tela = fixture({ dados: { pendentes: { terminal: pausaAdiante(agora) } }, cenaAtual: { ...cena, versao: 2 } });
  assert.equal(tela.no('h1').textContent, cena.escuta.pergunta);
  await tela.sair();
  const salva = tela.ctx.confirmados.pendentes.terminal;
  assert.deepEqual([salva.versao, salva.etapa, salva.quando], [2, 'abertura', agora]);
});

test('Pausar lê o relógio uma vez para gravar e guarda o instante dessa leitura', async t => {
  let agora = 1_800_000_000_000;
  const relogio = t.mock.method(Date, 'now', () => ++agora);
  const tela = fixture();
  await abrir(tela);
  await tela.texto(frases.abertura);
  const leituras = relogio.mock.callCount();
  const gravacoes = tela.escritas.length;
  await tela.sair();
  assert.equal(tela.escritas.length - gravacoes, 1);
  assert.equal(relogio.mock.callCount() - leituras, 1);
  assert.equal(tela.ctx.confirmados.pendentes.terminal.quando, relogio.mock.calls[leituras].result);
});

test('com a primeira pausa da cena ainda na fila, Pausar grava o passo seguinte depois dela', async t => {
  const agora = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => agora);
  const terminal = pausaAdiante(agora, { etapa: 'abertura', modo: undefined });
  const tela = fixture({ dados: { pendentes: { terminal } }, persistidos: {} });
  await abrir(tela);
  await tela.texto(frases.abertura);
  await tela.sair();
  const salva = tela.ctx.confirmados.pendentes?.terminal;
  assert.equal(salva?.etapa, 'virada');
  assert.ok(salva.quando > terminal.quando);
  assert.equal(fixture({ dados: tela.ctx.confirmados }).no('h1').textContent, 'Mudança de planos');
});

test('manter na pergunta preserva a gravação, e sair da pausa encerra antes de salvar uma única vez', async () => {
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
  await pausar.click();
  assert.equal(tela.marcado, pausar);
  assert.equal(gravacao.aberta, true);
  assert.equal(gravacao.desmontada, false);
  assert.equal(campo.value, 'Aisle, please.');
  assert.equal(tela.escritas.length, antes);
  assert.deepEqual(tela.rotas, []);

  aceita = true;
  await pausar.click();
  assert.equal(gravacao.aberta, false);
  assert.equal(gravacao.desmontada, true);
  assert.deepEqual(tela.confirmacoes, [perguntaDaGravacao, perguntaDaGravacao]);
  assert.equal(tela.escritas.length, antes, 'Pausar não grava');
  assert.equal(campo.value, 'Aisle, please.', 'Só a gravação é descartada');

  rede = Promise.withResolvers();
  const sair = tela.no('button', 'Sair e continuar depois');
  const saida = sair.click();
  await setImmediate();
  assert.equal(sair.getAttribute('aria-disabled'), 'true');
  sair.click();
  assert.equal(tela.escritas.length, antes + 1);
  assert.deepEqual(tela.confirmacoes, [perguntaDaGravacao, perguntaDaGravacao, pergunta]);
  assert.deepEqual(tela.rotas, []);
  assert.equal(campo.value, '');
  assert.doesNotMatch(JSON.stringify(tela.escritas.at(-1)), /Aisle, please/);

  rede.resolve(false);
  await saida;
  assert.equal(sair.getAttribute('aria-disabled'), 'false');
  assert.equal(tela.no('h1').textContent, 'Conversa em pausa');
  assert.match(tela.visivel, /Ainda não foi salvo/);
  assert.deepEqual(tela.rotas, []);
  rede = Promise.withResolvers();
  const novaSaida = sair.click();
  await setImmediate();
  assert.equal(tela.escritas.length, antes + 2);
  rede.resolve(true);
  await novaSaida;
  assert.deepEqual(tela.rotas, [['inicio']]);
  assert.equal(tela.confirmacoes.length, 3);
});

for (const [caso, comecar, tocar] of [
  ['pausa', tela => tela.clique('Gravar minha resposta'), tela => tela.clique('Pausar')],
  ['sai', tela => {
    tela.clique('Escrever');
    tela.no('textarea').value = 'Aisle, please.';
    tela.clique('Pausar');
  }, tela => tela.clique('Sair e continuar depois')]
]) {
  test(`a resposta à pergunta não ${caso} quando a conversa já deixou a tela`, async () => {
    const resposta = Promise.withResolvers();
    const tela = fixture({ decidir: () => resposta.promise });
    await abrir(tela);
    comecar(tela);
    const { length } = tela.escritas;
    const espera = tocar(tela);
    tela.controle.abort();
    resposta.resolve(true);
    await espera;
    assert.equal(tela.vozes.length, 1);
    assert.equal(tela.escritas.length, length);
    assert.deepEqual(tela.rotas, []);
    assert.equal(tela.raiz.children.length, 0);
  });
}

test('na espera do microfone, pausar e sair só perguntam pelo rascunho', async () => {
  let aceita = false;
  const tela = fixture({ comEspera: true, decidir: () => aceita });
  await abrir(tela);
  const gravarAgora = esperando => {
    tela.clique('Gravar minha resposta');
    return Object.assign(tela.vozes.at(-1), { esperando });
  };
  const pedido = gravarAgora(true);
  await tela.ctx.ir('ajuda');
  assert.deepEqual([tela.confirmacoes, tela.rotas.splice(0)], [[], [['ajuda']]]);
  await tela.clique('Pausar');
  assert.equal(tela.no('h1').textContent, 'Conversa em pausa');
  assert.equal(pedido.desmontada, true, 'O pedido do microfone é cancelado');
  await tela.sair();
  assert.deepEqual([tela.confirmacoes, tela.rotas.splice(0)], [[], [['inicio']]]);
  tela.clique('Retomar a conversa');

  const gravacao = gravarAgora(false);
  await tela.ctx.ir('ajuda');
  await tela.clique('Pausar');
  assert.deepEqual([tela.confirmacoes.splice(0), tela.rotas], [[pergunta, perguntaDaGravacao], []], 'Com áudio');
  gravacao.opcoes.aoEscrever();
  tela.no('textarea').value = 'Aisle, please.';
  gravarAgora(true);
  await tela.ctx.ir('ajuda');
  await tela.sair();
  assert.deepEqual([tela.confirmacoes, tela.rotas], [[pergunta, pergunta], []], 'Com rascunho');
});

test('a voz oculta os controles de escrita, preserva seu rascunho e protege a saída', async () => {
  let aceita = false;
  const tela = fixture({ decidir: () => aceita });
  await abrir(tela);
  tela.clique('Escrever');
  const campo = tela.no('textarea');
  campo.value = 'Rascunho privado';
  tela.vozes[0].opcoes.aoEnsaio();
  const praticar = tela.no('button', 'Seguir a conversa');
  tela.clique('Gravar minha resposta');
  praticar.onclick();
  await setImmediate();
  assert.equal(tela.no('button', 'Escrever'), undefined);
  assert.equal(tela.no('summary', 'Ajuda para responder'), undefined);
  assert.equal(tela.no('button', 'Seguir a conversa'), undefined);
  assert.equal(tela.no('h1').textContent, cena.escuta.pergunta);
  assert.equal([...tela.raiz.nos()].filter(no => no.tagName === 'TEXTAREA' && no.visivel).length, 1);
  assert.equal(tela.no('textarea').className, 'transcricao');
  assert.equal(tela.no('textarea').lang, 'en');
  await tela.ctx.ir('inicio');
  assert.deepEqual(tela.confirmacoes, [pergunta]);
  assert.deepEqual(tela.rotas, []);
  tela.vozes[0].opcoes.aoEscrever();
  assert.equal(tela.no('textarea'), campo);
  assert.equal(tela.marcado, campo);
  assert.equal(campo.value, 'Rascunho privado');
  await tela.sair();
  assert.deepEqual(tela.rotas, []);
  aceita = true;
  await tela.sair();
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
  assert.ok(tela.no('button', 'Ouvir o Charles'));
  assert.equal(tela.vozes.length, 1);
  tela.audios[0].resolve(true);
  await espera;
  await abrir(tela);
  tela.clique('Gravar minha resposta');
  await tela.clique('Pausar');
  tela.clique('Retomar a conversa');
  const anterior = tela.vozes[0];
  const nova = tela.vozes[1];
  assert.equal(anterior.desmontada, true);
  anterior.opcoes.aoConfirmar(frases.abertura, 'fala');
  anterior.opcoes.aoEscrever();
  anterior.opcoes.aoEnsaio();
  anterior.opcoes.aoExpirar();
  assert.equal(tela.expirou, 0);
  assert.equal(tela.avaliacoes.length, 0);
  assert.equal(tela.no('textarea'), undefined);
  assert.doesNotMatch(tela.visivel, /Você praticou em voz alta/);
  tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
  assert.equal(nova.desmontada, false);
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
  await tela.ctx.ir('inicio');
  assert.deepEqual(tela.confirmacoes, [perguntaDaGravacao, pergunta]);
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
  assert.equal(tela.no('p', 'Frase guardada.').getAttribute('role'), 'status');
});

test('a confirmação de frase guardada sai quando começa a escrita ou vem uma nova resposta', async () => {
  const tela = fixture();
  await abrir(tela);
  await tela.clique('Guardar frase');
  assert.ok(tela.no('p', 'Frase guardada.'));
  tela.clique('Escrever');
  assert.equal(tela.no('p', 'Frase guardada.'), undefined);
  await tela.clique('Guardar frase');
  assert.ok(tela.no('p', 'Frase guardada.'));
  await tela.texto('Uma resposta em português');
  assert.equal(tela.no('p', 'Frase guardada.'), undefined);
});

test('o desfecho espera a escrita confirmada e reage a um ACK recuperado sem novo PUT', async () => {
  let rede = true;
  const tela = fixture({ salvar: () => rede });
  await virar(tela);
  await tela.texto('A window seat in the back.');
  assert.match(tela.visivel, /Não consegui reconhecer essa resposta\..*Confirme a posição/);
  rede = false;
  await tela.texto(frases.confirmacao);
  assert.equal(tela.no('h1').textContent, 'Confirme o combinado');
  assert.doesNotMatch(tela.visivel, /Rever em|O lugar no corredor está confirmado/);
  assert.match(tela.visivel, /Ainda não foi salvo/);
  assert.doesNotMatch(tela.visivel, /Não consegui reconhecer|Continuar sem avaliação|Escrever|Encerrar conversa/);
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
  await semEspaco.sair();
  assert.deepEqual(semEspaco.rotas, []);
  assert.match(semEspaco.visivel, /Sua conta chegou ao limite/);
  semEspaco.clique('Retomar a conversa');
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
  tela.alternar('Ajuda para responder');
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
  tela.apoiar('Ver exemplo de resposta');
  const botao = tela.no('button', 'Ouvir exemplo');
  const primeira = botao.click();
  assert.equal(tela.no('button', 'Parar'), botao);
  assert.equal(tela.audios.at(-1).args[2], '/audio/cenas/terminal-exemplo.mp3');
  tela.apoiar('Ver exemplo de resposta');
  assert.equal(tela.parado, 1);
  tela.audios.at(-1).resolve(false);
  await primeira;
  assert.equal(tela.avisos.length, 0);
  tela.apoiar('Ver exemplo de resposta');
  assert.equal(tela.no('button', 'Ouvir exemplo'), botao);
  await tela.tocar('Ouvir exemplo', false);
  assert.match(tela.avisos.at(-1), /O áudio do exemplo não tocou/);
  const avisos = tela.avisos.length;
  assert.ok(tela.no('button', 'Escrever'));
  await tela.tocar('Ouvir exemplo');
  assert.equal(tela.avisos.length, avisos);
  assert.ok(tela.no('button', 'Ouvir exemplo'));
});

function doCatalogo(id, opcoes = {}) {
  const cenaAtual = cenas.find(cena => cena.id === id);
  return fixture({ cenaAtual, catalogo: cenas, avaliarResposta: avaliarCatalogo, ...opcoes });
}

const modeloAbertoCafe = { en: 'I can meet on Friday at ten.', pt: 'Posso me encontrar com você na sexta às dez.' };
const modeloViradaCafe = { en: 'Eleven works for me.', pt: 'Às onze dá para mim.' };
const modeloConfirmacaoCafe = { en: 'See you Friday at eleven.', pt: 'Até sexta às onze.' };
const modeloConfirmacaoHotel = { en: "I'll pick up my key at three.", pt: 'Vou pegar minha chave às três.' };

async function abrirCafe(tela) {
  await tela.tocar();
  tela.clique('Sexta às dez');
}

test('o café mostra, traduz, toca e guarda o modelo da etapa em que a pessoa está', async () => {
  const guardadas = [];
  const tela = doCatalogo('cafe', { guardar: async frase => { guardadas.push(frase); return true; } });
  assert.equal(tela.audios.length, 0);
  await abrirCafe(tela);
  assert.doesNotMatch(tela.visivel, /I can meet on Friday at ten|Eleven works for me|Às onze dá para mim/);
  assert.equal(tela.no('summary', 'Ajuda para responder').parent.open, false);
  assert.equal(tela.no('summary', 'Ver exemplo de resposta', false).parent.open, false);
  tela.apoiar('Ver exemplo de resposta');
  assert.equal(tela.no('p', modeloAbertoCafe.en).lang, 'en');
  assert.equal(tela.no('p', modeloAbertoCafe.pt), undefined);
  await tela.tocar('Ouvir exemplo');
  assert.deepEqual(tela.audios.at(-1).args, [modeloAbertoCafe, false, '/audio/cenas/cafe-exemplo.mp3']);
  await tela.texto('Friday at ten works for me.');
  await tela.tocar('Ouvir');
  assert.equal(tela.no('summary', 'Ajuda para responder').parent.open, false);
  assert.equal(tela.no('summary', 'Ver exemplo de resposta', false).parent.open, false);
  tela.apoiar('Ver exemplo de resposta');
  assert.equal(tela.no('p', modeloViradaCafe.en).lang, 'en');
  assert.equal(tela.no('p', modeloAbertoCafe.en), undefined);
  assert.equal(tela.no('p', modeloViradaCafe.pt), undefined);
  tela.alternar('Traduzir exemplo');
  assert.ok(tela.no('p', modeloViradaCafe.pt));
  const caixa = tela.no('summary', 'Ver exemplo de resposta').parent;
  await [...caixa.nos()].find(no => no.tagName === 'BUTTON' && no.textContent === 'Guardar frase').click();
  assert.deepEqual(guardadas, [{ ...modeloViradaCafe, origem: 'Vamos tomar um café?' }]);

  const normal = tela.no('button', 'Ouvir exemplo');
  const devagar = tela.no('button', 'Ouvir exemplo devagar');
  const anterior = normal.click(), audioAnterior = tela.audios.at(-1);
  assert.equal(tela.marcado, normal);
  assert.equal(normal.textContent, 'Parar');
  const lento = devagar.click();
  assert.equal(tela.marcado, devagar);
  assert.equal(devagar.textContent, 'Parar');
  assert.equal(normal.textContent, 'Ouvir exemplo');
  assert.equal(tela.parado, 1);
  assert.deepEqual(audioAnterior.args, [modeloViradaCafe, false, '/audio/cenas/cafe-exemplo-virada.mp3']);
  assert.deepEqual(tela.audios.at(-1).args, [modeloViradaCafe, true, '/audio/cenas/cafe-exemplo-virada.mp3']);
  assert.ok(tela.no('button', 'Devagar'));
  audioAnterior.reject(Error('retorno atrasado'));
  await anterior;
  assert.equal(devagar.textContent, 'Parar');
  assert.ok(tela.no('p', 'Frase guardada.'));
  assert.deepEqual(tela.avisos, []);
  devagar.click();
  assert.equal(tela.marcado, devagar);
  assert.equal(devagar.textContent, 'Ouvir exemplo devagar');
  assert.equal(tela.parado, 2);
  tela.audios.at(-1).resolve(false);
  await lento;
  assert.ok(tela.no('p', 'Frase guardada.'));
  assert.deepEqual(tela.avisos, []);
  assert.ok(tela.no('p', modeloViradaCafe.en));

  tela.encerrar();
  await setImmediate();
  assert.equal(tela.no('h1').textContent, 'Fim da conversa');
  tela.apoiar('Ver exemplo de resposta');
  assert.ok(tela.no('p', modeloViradaCafe.en));
  assert.equal(tela.no('p', modeloConfirmacaoCafe.en), undefined);
});

test('pausa e retomada conservam apoio, primeira escuta e o exemplo da mudança do café', async () => {
  const tela = doCatalogo('cafe');
  await abrirCafe(tela);
  tela.vozes.at(-1).opcoes.aoConfirmar('Friday at ten works for me.', 'fala');
  await tela.tocar('Ouvir');
  tela.apoiar('Ver exemplo de resposta');
  assert.equal(tela.ctx.confirmados.pendentes.cafe.apoio, true);
  await tela.sair();
  assert.deepEqual(tela.rotas, [['inicio']]);

  const retomada = doCatalogo('cafe', { dados: structuredClone(tela.ctx.confirmados) });
  assert.equal(retomada.no('h1').textContent, 'Mudança de planos');
  assert.equal(retomada.audios.length, 0);
  await retomada.tocar('Ouvir');
  assert.equal(retomada.no('summary', 'Ajuda para responder').parent.open, false);
  assert.equal(retomada.no('summary', 'Ver exemplo de resposta', false).parent.open, false);
  retomada.apoiar('Ver exemplo de resposta');
  assert.ok(retomada.no('p', modeloViradaCafe.en));
  retomada.vozes.at(-1).opcoes.aoConfirmar(modeloViradaCafe.en, 'fala');
  await retomada.tocar('Ouvir');
  retomada.vozes.at(-1).opcoes.aoConfirmar(modeloConfirmacaoCafe.en, 'fala');
  await setImmediate();

  const [resultado] = retomada.ctx.confirmados.progresso;
  assert.deepEqual([resultado.escuta, resultado.modo, resultado.resolveu, resultado.apoio, resultado.copia],
    ['primeira', 'fala', true, true, false]);
  const amanha = new Date(resultado.quando);
  amanha.setDate(amanha.getDate() + 1);
  assert.equal(resumir(retomada.ctx.confirmados, cenas, 'combinar').interacao, amanha.setHours(0, 0, 0, 0));
});

test('coincidir com um modelo posterior fechado mantém o crédito de fala independente', async () => {
  const tela = doCatalogo('cafe');
  await abrirCafe(tela);
  tela.vozes.at(-1).opcoes.aoConfirmar('Friday at ten works for me.', 'fala');
  await tela.tocar('Ouvir');
  tela.vozes.at(-1).opcoes.aoConfirmar(modeloViradaCafe.en, 'fala');
  await tela.tocar('Ouvir');
  tela.vozes.at(-1).opcoes.aoConfirmar(modeloConfirmacaoCafe.en, 'fala');
  await setImmediate();

  const [resultado] = tela.ctx.confirmados.progresso;
  assert.deepEqual([resultado.modo, resultado.resolveu, resultado.apoio, resultado.copia], ['fala', true, false, false]);
  const daquiATresDias = new Date(resultado.quando);
  daquiATresDias.setDate(daquiATresDias.getDate() + 3);
  assert.equal(resumir(tela.ctx.confirmados, cenas, 'combinar').interacao, daquiATresDias.setHours(0, 0, 0, 0));

  const escritas = tela.escritas.length;
  assert.equal(tela.no('p', modeloConfirmacaoCafe.en), undefined);
  tela.apoiar('Ver exemplo de resposta');
  assert.ok(tela.no('p', modeloConfirmacaoCafe.en));
  assert.equal(tela.escritas.length, escritas);
});

test('ônibus orienta e foca o destino que falta na confirmação por escrita e por voz', async () => {
  const tela = doCatalogo('onibus-centro', { dados: { preferencias: { ajuda: 'mais', grande: true } } });
  await tela.tocar();
  tela.clique('O seis');
  await tela.texto('I want to go downtown.');
  assert.equal(tela.marcado.textContent, 'Mudança de planos');
  await tela.tocar('Ouvir');
  const rascunho = "I'll take the number 8.";
  await tela.texto(rascunho);
  assert.equal(tela.marcado.textContent, 'Confirme o combinado');
  await tela.tocar('Ouvir');
  await tela.texto(rascunho);
  const aviso = tela.no('p', 'Não consegui reconhecer essa resposta. Tente de novo. ' +
    'Confirme o número do ônibus e para onde você vai.');
  assert.ok(aviso);
  assert.equal(tela.marcado.textContent, aviso.textContent);
  assert.equal(aviso.tabIndex, -1);
  assert.equal(tela.no('textarea').value, rascunho);

  for (const modo of ['fala', 'editada']) {
    tela.clique('Gravar minha resposta');
    tela.vozes.at(-1).opcoes.aoConfirmar('The 6 bus downtown.', modo);
    await setImmediate();
    assert.equal(tela.marcado.textContent, aviso.textContent);
    assert.equal(tela.no('textarea').value, rascunho);
  }

  await tela.texto("I'll take the number 8 to the city centre.");
  assert.equal(tela.marcado.textContent, 'Você descobriu que hoje precisa pegar o ônibus oito para o centro.');
  assert.equal(tela.ctx.confirmados.progresso[0].resolveu, true);
});

test('hotel esclarece a confirmação e o cartão de encerramento mantém o horário e a chave', async () => {
  const guardadas = [];
  const tela = doCatalogo('hotel', { guardar: async frase => { guardadas.push(frase); return true; } });
  await tela.tocar();
  tela.clique('Duas horas');
  await tela.texto('I have a reservation under Ana Lima.');
  await tela.tocar('Ouvir');
  await tela.texto("I'll come back at three.");
  await tela.tocar('Ouvir');
  const resposta = "I'll come back when the room is ready.";
  await tela.texto(resposta);
  const instrucao = 'Confirme que horas você vai voltar e o que vai buscar.';
  const nota = tela.no('p', `Não consegui reconhecer essa resposta. Tente de novo. ${instrucao}`);
  assert.equal(nota.getAttribute('role'), 'status');
  assert.ok(!tela.no('p', instrucao));
  assert.equal(tela.no('textarea').value, resposta);
  assert.ok(tela.no('summary', 'Ajuda para responder'));
  tela.clique('Gravar minha resposta');
  await setImmediate();
  assert.equal(tela.no('summary', 'Ajuda para responder'), undefined);
  // A gravação nova tira o recado da resposta anterior. A instrução, que ele carregava, volta.
  assert.equal(nota.textContent, '');
  assert.ok(tela.no('p', instrucao));
  tela.vozes.at(-1).opcoes.aoEscrever();
  await setImmediate();
  assert.equal(tela.no('textarea').value, resposta);
  tela.encerrar();
  await setImmediate();
  assert.equal(tela.no('h1').textContent, 'Fim da conversa');
  const escritas = tela.escritas.length;
  assert.equal(tela.no('p', modeloConfirmacaoHotel.en), undefined);
  tela.apoiar('Ver exemplo de resposta');
  tela.alternar('Traduzir exemplo');
  assert.equal(tela.no('p', modeloConfirmacaoHotel.en).lang, 'en');
  assert.ok(tela.no('p', modeloConfirmacaoHotel.pt));
  await tela.tocar('Ouvir exemplo devagar');
  assert.deepEqual(tela.audios.at(-1).args, [modeloConfirmacaoHotel, true, '/audio/cenas/hotel-exemplo-confirmacao.mp3']);
  await tela.clique('Guardar frase');
  assert.deepEqual(guardadas, [{ ...modeloConfirmacaoHotel, origem: 'Chegada ao hotel' }]);
  assert.equal(tela.escritas.length, escritas);
});

for (const modo of ['fala', 'editada']) {
  test(`hotel recupera a transcrição não reconhecida em ${modo} para corrigir por escrito`, async () => {
    const tela = doCatalogo('hotel');
    await tela.tocar();
    tela.clique('Duas horas');
    await tela.texto('I have a reservation under Ana Lima.');
    await tela.tocar('Ouvir');
    await tela.texto("I'll come back at three.");
    await tela.tocar('Ouvir');

    const original = "I'll come back when the room is ready.";
    const nova = "I'll return when the room is ready.";
    const aviso = 'Não consegui reconhecer essa resposta. Tente de novo. ' +
      'Confirme que horas você vai voltar e o que vai buscar.';
    for (const transcricao of [original, nova]) {
      const editorAberto = tela.no('textarea');
      tela.clique('Gravar minha resposta');
      tela.vozes.at(-1).opcoes.aoConfirmar(transcricao, modo);
      await setImmediate();
      assert.equal(tela.marcado.textContent, aviso);
      assert.equal(tela.ctx.confirmados.progresso, undefined);
      if (editorAberto) {
        assert.equal(tela.no('button', 'Escrever'), undefined);
        assert.equal(tela.no('textarea'), editorAberto);
      } else {
        tela.clique('Escrever');
        assert.equal(tela.marcado, tela.no('textarea'));
      }
      assert.equal(tela.no('textarea').value, transcricao);
    }

    const campo = tela.no('textarea');
    campo.value = modeloConfirmacaoHotel.en;
    campo.oninput?.(new Event('input'));
    tela.clique('Gravar minha resposta');
    tela.vozes.at(-1).opcoes.aoConfirmar(original, modo);
    await setImmediate();
    assert.equal(tela.marcado.textContent, aviso);
    assert.equal(campo.value, modeloConfirmacaoHotel.en);

    tela.clique('Responder');
    await setImmediate();
    assert.equal(campo.value, '');
    assert.equal(tela.ctx.confirmados.progresso[0].modo, 'escrita');
    assert.equal(tela.ctx.confirmados.progresso[0].resolveu, true);
    assert.doesNotMatch(JSON.stringify(tela.escritas), /when the room is ready|pick up my key/);
  });
}

test('rascunho de transcrição fica na etapa e só recebe respostas que pedem esclarecimento', async () => {
  const tela = fixture();
  await abrir(tela);
  const voz = tela.vozes.at(-1);
  const confirmar = async (texto, modo = 'fala') => {
    tela.clique('Gravar minha resposta');
    voz.opcoes.aoConfirmar(texto, modo);
    await setImmediate();
  };

  await confirmar('Any other seats?');
  assert.equal(tela.marcado.textContent, 'Você pode escolher o lugar oferecido.');
  tela.clique('Escrever');
  const campo = tela.no('textarea');
  assert.equal(campo.value, '');
  await confirmar('Could you say that again?');
  tela.audios.at(-1).resolve(true);
  await setImmediate();
  assert.equal(campo.value, '');

  await confirmar('Somewhere quiet, please.');
  assert.equal(campo.value, 'Somewhere quiet, please.');
  tela.clique('Gravar minha resposta');
  voz.opcoes.aoEnsaio();
  await setImmediate();
  assert.equal(campo.value, 'Somewhere quiet, please.');
  assert.equal(tela.marcado.textContent, 'Seguir a conversa');
  assert.equal(tela.avaliacoes.length, 3);
  tela.pular();
  await tela.tocar('Ouvir');
  assert.equal(campo.value, '');
  voz.opcoes.aoConfirmar('Aisle for me.', 'editada');
  await setImmediate();
  tela.clique('Escrever');
  assert.equal(tela.no('textarea').value, '');
});

test('transcrição reaproveitada é descartada ao pausar ou desmontar', async () => {
  const tela = fixture();
  await abrir(tela);
  const transcricao = 'Somewhere quiet, please.';
  tela.clique('Gravar minha resposta');
  tela.vozes.at(-1).opcoes.aoConfirmar(transcricao, 'fala');
  await setImmediate();
  const campo = tela.no('textarea', undefined, false);
  assert.equal(campo.value, transcricao);
  await tela.sair();
  assert.deepEqual(tela.confirmacoes, [pergunta]);
  assert.equal(campo.value, '');
  assert.deepEqual(tela.rotas, [['inicio']]);

  const retomada = fixture({ dados: tela.ctx.confirmados });
  retomada.clique('Escrever');
  const campoRetomado = retomada.no('textarea');
  assert.equal(campoRetomado.value, '');
  retomada.clique('Gravar minha resposta');
  retomada.vozes.at(-1).opcoes.aoConfirmar(transcricao, 'editada');
  await setImmediate();
  assert.equal(campoRetomado.value, transcricao);
  retomada.desmontar();
  assert.equal(campoRetomado.value, '');
  retomada.vozes.at(-1).opcoes.aoConfirmar(transcricao, 'editada');
  assert.equal(campoRetomado.value, '');
  assert.doesNotMatch(JSON.stringify([...tela.escritas, ...retomada.escritas]), /Somewhere quiet/);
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
  assert.equal(erro.no('p', 'Frase guardada.'), undefined);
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

const cadernoLotado = () => Array.from({ length: 128 }, (_, i) =>
  ({ id: 'f' + i, en: 'Phrase ' + i + '.', pt: 'Frase ' + i + '.', origem: cena.titulo }));
const guardaDaFrase = tela => [...tela.raiz.nos()].find(no => no.className === 'guiada-frase' && no.visivel);

test('com 128 frases, Guardar frase explica o limite junto ao controle e não envia nada', async () => {
  const guardados = [];
  // A conta só confirmou uma parte; o resto ainda está na fila de gravação.
  const tela = fixture({ dados: { frases: cadernoLotado() }, persistidos: {}, salvar: () => new Promise(() => {}),
    guardar: async fala => { guardados.push(fala); return true; } });
  await abrir(tela);
  tela.clique('Escrever');
  tela.no('textarea').value = 'Uma resposta ainda não enviada';
  const escritas = tela.escritas.length;
  await tela.clique('Guardar frase');
  const recado = guardaDaFrase(tela);
  assert.equal(recado.textContent, 'Você já guardou 128 frases, o limite da conta. Retire uma em Frases para guardar outra.');
  assert.deepEqual(recado.rolagem, { block: 'nearest' });
  assert.equal(recado.getAttribute('role'), 'status');
  assert.deepEqual(guardados, []);
  assert.equal(tela.escritas.length, escritas);
  assert.deepEqual(tela.avisos, []);
  assert.equal(tela.no('textarea').value, 'Uma resposta ainda não enviada');
  assert.equal(tela.no('button', 'Guardar frase').getAttribute('aria-disabled') ?? 'false', 'false');
  tela.ctx.dados.frases.pop();
  await tela.clique('Guardar frase');
  assert.equal(guardados.length, 1);
  assert.equal(guardaDaFrase(tela).textContent, 'Frase guardada.');
});

const continuaOculto = (tela, fala) => {
  assert.deepEqual(tela.escritas, []);
  assert.equal(tela.no('p', fala), undefined);
  assert.equal(tela.no('button', 'Ver texto').getAttribute('aria-expanded'), 'false');
};

test('com 128 frases e o texto oculto, o toque não mostra o texto nem grava nada', async () => {
  const guardados = [];
  // A conta ainda não confirmou as frases, que estão na fila de gravação.
  const tela = fixture({ dados: { frases: cadernoLotado() }, persistidos: {},
    guardar: async fala => { guardados.push(fala); return true; } });
  await tela.clique('Guardar frase');
  continuaOculto(tela, cena.abertura.en);
  assert.deepEqual(guardados, []);
  assert.equal(guardaDaFrase(tela).textContent,
    'Você já guardou 128 frases, o limite da conta. Retire uma em Frases para guardar outra.');
});

test('com vaga no caderno e o texto oculto, o toque mostra o texto, grava o apoio e guarda a frase', async () => {
  const guardados = [];
  const tela = fixture({ dados: { frases: cadernoLotado().slice(1) },
    guardar: async fala => { guardados.push(fala); return true; } });
  await tela.clique('Guardar frase');
  assert.equal(tela.no('p', cena.abertura.en).lang, 'en');
  assert.equal(tela.escritas.length, 1);
  assert.equal(tela.escritas[0].pendentes[cena.id].texto, true);
  assert.deepEqual(guardados, [{ ...cena.abertura, origem: cena.titulo }]);
  await tela.clique('Guardar frase');
  assert.equal(tela.no('button', 'Ver texto').getAttribute('aria-expanded'), 'true', 'O segundo toque não oculta o texto');
});

// O último “Guardar frase” da tela é o do exemplo. O recado dele vem logo depois das ações.
function guardarDoExemplo(tela) {
  const controle = [...tela.raiz.nos()].findLast(no => no.textContent === 'Guardar frase' && no.tagName === 'BUTTON' && no.visivel);
  const { children } = controle.parent.parent, recado = children[children.indexOf(controle.parent) + 1];
  assert.equal(controle.parent.parent.children[0].textContent, 'Ver exemplo de resposta');
  assert.equal(recado.getAttribute('role'), 'status');
  assert.equal(recado.className, 'erro');
  return { controle, recado };
}
const recadoDoLimite = 'Você já guardou 128 frases, o limite da conta. Retire uma em Frases para guardar outra.';
const telasDoExemplo = {
  'durante a conversa': async () => {},
  'no cartão final': async tela => { tela.encerrar(); await setImmediate(); }
};

for (const [onde, chegar] of Object.entries(telasDoExemplo)) {
  for (const [motivo, recusa, frases, en] of [['128 frases', recadoDoLimite, cadernoLotado(), cena.exemplo.en],
    ['trecho recusado', 'A conta não guarda texto com “data:” colado a uma vírgula nem com “blob:”. Por isso esta frase não foi guardada.',
      [], 'Open blob:x now.']]) {
    test(`com ${motivo}, a recusa do exemplo ${onde} sai depois das ações dele, sem envio`, async () => {
      const guardados = [];
      const tela = fixture({ dados: { frases }, cenaAtual: { ...cena, exemplo: { ...cena.exemplo, en } },
        guardar: async fala => { guardados.push(fala); return true; } });
      await abrir(tela);
      await chegar(tela);
      tela.apoiar('Ver exemplo de resposta');
      guardaDaFrase(tela).textContent = 'Recado anterior.';
      const escritas = tela.escritas.length;
      const { controle, recado } = guardarDoExemplo(tela);
      assert.equal(recado.textContent, '');
      await controle.click();
      assert.equal(recado.textContent, recusa);
      assert.deepEqual(recado.rolagem, { block: 'nearest' });
      assert.equal(guardaDaFrase(tela).textContent, 'Recado anterior.');
      assert.deepEqual(guardados, []);
      assert.equal(tela.escritas.length, escritas);
      assert.deepEqual(tela.avisos, []);
      assert.equal(controle.getAttribute('aria-disabled') ?? 'false', 'false');
    });
  }
}

test('com vaga no caderno, o novo toque limpa a recusa do exemplo e guarda a frase', async () => {
  const guardados = [];
  const tela = fixture({ dados: { frases: cadernoLotado() },
    guardar: async fala => { guardados.push(fala); return true; } });
  await abrir(tela);
  tela.apoiar('Ver exemplo de resposta');
  const { controle, recado } = guardarDoExemplo(tela);
  await controle.click();
  assert.equal(recado.textContent, recadoDoLimite);
  tela.ctx.dados.frases.pop();
  await controle.click();
  assert.equal(recado.textContent, '');
  assert.equal(guardaDaFrase(tela).textContent, 'Frase guardada.');
  assert.deepEqual(guardados, [{ ...cena.exemplo, origem: cena.titulo }]);
});

for (const idioma of ['en', 'pt']) {
  test(`fala com trecho que a conta recusa em ${idioma} não é enviada e o texto continua oculto`, async () => {
    const guardados = [];
    const abertura = { ...cena.abertura, [idioma]: 'Open blob:x now.' };
    const tela = fixture({ cenaAtual: { ...cena, abertura }, guardar: async fala => { guardados.push(fala); return true; } });
    await tela.clique('Guardar frase');
    continuaOculto(tela, abertura.en);
    assert.equal(guardaDaFrase(tela).textContent, 'A conta não guarda texto com “data:” colado a uma vírgula nem com “blob:”. Por isso esta frase não foi guardada.');
    assert.deepEqual(guardados, []);
    assert.deepEqual(tela.avisos, []);
  });
}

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
  const revisoes = [...tela.raiz.nos()].filter(no => no.tagName === 'P' && no.visivel && no.textContent.startsWith('Rever em '));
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
  tela.encerrar();
  await setImmediate();
  assert.match(tela.visivel, /O áudio falhou. A escuta ficou sem avaliação./);
  assert.equal(tela.visivel.match(/Sem revisão agendada/g)?.length ?? 0, 2);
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
  tela.apoiar('Ver exemplo de resposta');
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

test('uma rejeição depois da confirmação da conta não contradiz o resultado', async () => {
  const final = Promise.withResolvers();
  const tela = fixture({ salvar: dados => dados.progresso ? final.promise : true });
  await virar(tela);
  await tela.texto(frases.confirmacao);
  tela.publicar();
  final.reject(new Error('Conexão encerrada'));
  await setImmediate();
  assert.equal(tela.no('h1').textContent, cena.desfecho);
  assert.doesNotMatch(tela.visivel, /Não consegui salvar/);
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
  tela.ctx.salvar = () => {
    // A tela sai depois que o salvamento volta e antes de a pausa pedir o plano.
    queueMicrotask(() => queueMicrotask(tela.desmontar));
    return Promise.resolve(true);
  };
  await tela.sair();
  assert.equal(tela.raiz.children.length, 0);
  assert.deepEqual(tela.rotas, []);
});

test('trocar o ritmo após acerto não reinsere o aviso de acerto no meio da reprodução', async () => {
  const tela = fixture();
  await abrir(tela);
  const acertou = tela.no('p', 'Isso mesmo.');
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

const orientacaoInicial = {
  escuta: 'Toque no botão de ouvir. Use Devagar se quiser mais tempo para acompanhar a fala.',
  resposta: 'Se gravar, confira a transcrição antes de responder. Você também pode escrever.'
};
const orientacaoIndependente = {
  escuta: 'Antes de ouvir, pense em qual informação a pergunta pede.',
  resposta: 'Leia a tarefa e responda em suas palavras.'
};
const orientacaoRitmo = 'Ouça com atenção ao detalhe que você precisa entender para responder.';
const orientacaoLeitura = 'Se faltar um detalhe depois de ouvir, confira esse trecho em Ver texto.';
const orientacaoModelo = 'Diga primeiro o que quer pedir ou confirmar. Se abrir o exemplo, adapte a frase à sua resposta.';
const ajudaEscuta = 'Ajuda para ouvir';
const ajudaResposta = 'Ajuda para responder';
const progresso = (campos = {}) => ({
  id: cena.id, versao: cena.versao, quando: 100, escuta: 'primeira', modo: 'fala', resolveu: true,
  apoio: false, copia: false, estrategia: false, inedita: true, ...campos
});
const maisAjuda = (...historico) => ({ preferencias: { ajuda: 'mais' }, progresso: historico });

test('primeira tarefa diferencia as três preferências e mantém os controles da conversa', async () => {
  for (const ajuda of ['mais', 'normal', 'menos']) {
    const tela = fixture({ dados: { preferencias: { ajuda } } });
    const ouvir = tela.no('button', 'Ouvir o Charles');
    assert.equal(tela.no('button'), ouvir);
    assert.equal(tela.marcado, tela.no('h1'));
    assert.ok(tela.no('button', 'Devagar'));
    assert.ok(tela.no('button', 'Ver texto'));
    assert.ok(tela.no('button', 'Traduzir'));
    assert.ok(tela.no('button', 'Pausar'));
    assert.equal(Boolean(tela.no('p', orientacaoInicial.escuta)), ajuda === 'mais', ajuda);
    assert.equal(Boolean(tela.no('summary', ajudaEscuta)), ajuda === 'normal', ajuda);
    assert.doesNotMatch(tela.visivel, /Tenho um assento|I have a window seat|Janela no fundo/);
    assert.deepEqual(tela.audios, []);
    assert.deepEqual(tela.escritas, []);

    await abrir(tela);
    assert.equal(tela.marcado.textContent, 'Sua vez');
    assert.ok(tela.no('p', cena.tarefas.abertura));
    assert.ok(tela.no('button', 'Gravar minha resposta'));
    assert.ok(tela.no('button', 'Escrever'));
    assert.equal(Boolean(tela.no('p', orientacaoInicial.resposta)), ajuda === 'mais', ajuda);
    const caixa = tela.no('summary', ajudaResposta).parent;
    assert.equal(caixa.open, false, ajuda);
    assert.equal(tela.no('summary', 'Ver pista'), undefined, ajuda);
    tela.alternar(ajudaResposta);
    assert.deepEqual([...caixa.nos()].filter(no => no.visivel && ['SUMMARY', 'P'].includes(no.tagName)).map(no => no.textContent),
      [ajudaResposta, ...ajuda === 'normal' ? [orientacaoInicial.resposta] : [], 'Ver pista', 'Ver exemplo de resposta'], ajuda);
    assert.doesNotMatch(tela.visivel, /Aisle|Could I have|Posso ficar/);
    assert.equal(tela.audios.length, 1);
  }
});

test('escuta e resposta recebem orientação automática só no eixo apoiado', async () => {
  for (const [escuta, apoio, escutaEsperada, respostaEsperada] of [
    ['primeira', true, null, orientacaoModelo],
    ['repetida', false, orientacaoRitmo, null],
    ['texto', true, orientacaoLeitura, orientacaoModelo],
    ['primeira', false, null, null]
  ]) {
    const tela = fixture({ dados: maisAjuda(progresso({ escuta, apoio })) });
    assert.equal(Boolean(tela.no('p', orientacaoRitmo)), escutaEsperada === orientacaoRitmo);
    assert.equal(Boolean(tela.no('p', orientacaoLeitura)), escutaEsperada === orientacaoLeitura);
    assert.equal(tela.no('p', orientacaoInicial.escuta), undefined);
    assert.equal(tela.no('p', orientacaoIndependente.escuta), undefined);
    assert.equal(tela.no('summary', ajudaEscuta), undefined);
    await abrir(tela);
    assert.equal(Boolean(tela.no('p', orientacaoModelo)), respostaEsperada === orientacaoModelo);
    assert.equal(tela.no('p', orientacaoInicial.resposta), undefined);
    assert.equal(tela.no('p', orientacaoIndependente.resposta), undefined);
    tela.alternar(ajudaResposta);
    assert.deepEqual(tela.no('summary', ajudaResposta).parent.children.map(no => no.tagName), ['SUMMARY', 'DETAILS', 'DETAILS'],
      'Com mais ajuda, a frase não entra na caixa');
  }
});

for (const { caso, falha, repetiu, apoio, escuta } of [
  { caso: 'uma reprodução completa', apoio: true, escuta: 'primeira' },
  { caso: 'falha seguida de uma reprodução completa', falha: true, apoio: true, escuta: 'primeira' },
  { caso: 'duas reproduções completas', repetiu: true, apoio: false, escuta: 'repetida' }
]) {
  test(`orientação da próxima tarefa após ${caso}`, async () => {
    const proximaCena = { ...cena, id: 'rodoviaria' };
    const catalogo = [cena, proximaCena];
    const primeira = fixture({ catalogo, dados: maisAjuda() });
    if (falha) {
      await primeira.tocar('Ouvir o Charles', false);
      assert.ok(primeira.no('p', 'O áudio não tocou. Tente de novo ou leia a fala.'));
      assert.equal(primeira.no('button', 'Janela no fundo'), undefined);
    }
    await primeira.tocar();
    if (repetiu) await primeira.tocar('Ouvir novamente');
    primeira.clique('Janela no fundo');

    if (apoio) primeira.apoiar('Ver exemplo de resposta');
    primeira.vozes[0].opcoes.aoConfirmar(frases.abertura, 'fala');
    await primeira.tocar('Ouvir');
    primeira.vozes[1].opcoes.aoConfirmar(frases.virada, 'fala');
    await primeira.tocar('Ouvir');
    primeira.vozes[2].opcoes.aoConfirmar(frases.confirmacao, 'fala');
    await setImmediate();

    const dados = primeira.ctx.confirmados;
    primeira.desmontar();
    const seguinte = fixture({ catalogo, cenaAtual: proximaCena, dados });
    assert.equal(Boolean(seguinte.no('p', orientacaoRitmo)), escuta === 'repetida',
      'Só a repetição escolhida deve antecipar a orientação de escuta');
    assert.equal(seguinte.no('p', orientacaoInicial.escuta), undefined);
    assert.equal(seguinte.no('p', orientacaoLeitura), undefined);
    await abrir(seguinte);
    assert.equal(Boolean(seguinte.no('p', orientacaoModelo)), apoio);
    assert.equal(seguinte.no('p', orientacaoInicial.resposta), undefined);
    assert.deepEqual(dados.progresso.map(item => [item.id, item.escuta, item.modo, item.resolveu, item.apoio]),
      [[cena.id, escuta, 'fala', true, apoio]]);
  });
}

test('orientação a pedido usa o histórico e preserva foco, áudio, rascunho e evidência', async () => {
  const tela = fixture({ dados: { progresso: [progresso({ escuta: 'repetida', apoio: true })] } });
  const escuta = tela.no('summary', ajudaEscuta);
  assert.ok(escuta);
  assert.equal(tela.no('p', orientacaoRitmo), undefined);
  const espera = tela.clique('Ouvir o Charles');
  const escritas = tela.escritas.length;
  escuta.click();
  assert.equal(tela.marcado, escuta);
  assert.ok(tela.no('p', orientacaoRitmo));
  escuta.click();
  assert.equal(tela.no('p', orientacaoRitmo), undefined);
  assert.ok(tela.no('button', 'Parar'));
  assert.equal(tela.parado, 0);
  assert.equal(tela.escritas.length, escritas);
  assert.equal(tela.audios.length, 1);
  tela.audios[0].resolve(true);
  await espera;
  tela.clique('Janela no fundo');
  tela.clique('Escrever');
  const campo = tela.no('textarea');
  campo.value = 'A synthetic draft';
  const resposta = tela.no('summary', ajudaResposta);
  const antes = structuredClone(tela.ctx.confirmados);
  const gravacoes = tela.escritas.length;
  resposta.click();
  assert.equal(tela.marcado, resposta);
  assert.equal(tela.no('textarea'), campo);
  assert.equal(campo.value, 'A synthetic draft');
  assert.ok(tela.no('p', orientacaoModelo));
  assert.doesNotMatch(tela.visivel, /Could I have|Posso ficar|quer dizer corredor/);
  assert.deepEqual(tela.ctx.confirmados, antes);
  assert.equal(tela.escritas.length, gravacoes);
  assert.equal(tela.avaliacoes.length, 0);
  assert.equal(tela.audios.length, 1);

  const independente = fixture({ dados: { progresso: [progresso()] } });
  independente.alternar(ajudaEscuta);
  assert.ok(independente.no('p', orientacaoIndependente.escuta));
  await abrir(independente);
  independente.alternar(ajudaResposta);
  assert.ok(independente.no('p', orientacaoIndependente.resposta));
});

test('cada eixo usa o resultado aplicável mais recente, de preferência na própria habilidade', async () => {
  const parente = { ...cena, id: 'rodoviaria' };
  const outra = { ...cena, id: 'cafe', habilidade: 'comprar' };
  const tela = fixture({ catalogo: [cena, parente, outra], dados: maisAjuda(
    progresso({ id: parente.id, quando: 250, escuta: 'pendente', apoio: true }),
    progresso({ id: outra.id, quando: 300, escuta: 'primeira', apoio: false }),
    progresso({ id: parente.id, quando: 90, escuta: 'primeira', apoio: false }),
    progresso({ quando: 200, escuta: 'texto', apoio: false })
  ) });
  assert.ok(tela.no('p', orientacaoLeitura));
  await abrir(tela);
  assert.ok(tela.no('p', orientacaoModelo));

  const depois = fixture({ catalogo: [cena, parente], dados: maisAjuda(
    progresso({ quando: 120, escuta: 'repetida', apoio: true }),
    progresso({ id: parente.id, quando: 150, escuta: 'primeira', apoio: false })
  ) });
  assert.equal(depois.no('p', orientacaoRitmo), undefined);
  await abrir(depois);
  assert.equal(depois.no('p', orientacaoModelo), undefined);
});

test('quando só há histórico de outra habilidade, a orientação lembra o uso das ferramentas', async () => {
  const outra = { ...cena, id: 'cafe', habilidade: 'comprar' };
  const dados = maisAjuda(progresso({ id: outra.id, escuta: 'repetida', copia: true }));
  const tela = fixture({ catalogo: [cena, outra], dados });
  assert.ok(tela.no('p', 'Use Devagar para repetir a fala em um ritmo mais lento.'));
  assert.equal(tela.no('p', orientacaoRitmo), undefined);
  await abrir(tela);
  assert.ok(tela.no('p', 'Abra Ver exemplo de resposta se quiser um ponto de partida.'));
  assert.equal(tela.no('p', orientacaoModelo), undefined);

  const trecho = fixture({ catalogo: [cena, outra], dados: maisAjuda(
    progresso({ id: outra.id, escuta: 'texto' })
  ) });
  assert.ok(trecho.no('p', 'Use Ver texto para acompanhar a fala por escrito.'));
  await abrir(trecho);
  assert.equal(trecho.no('p', orientacaoInicial.resposta), undefined);
});

test('versões incompatíveis, data futura, legado e pendência não orientam a conversa', async () => {
  const cenaAtual = { ...cena, versao: 2 };
  const outraVersao = { ...cena, id: 'outra-versao', versao: 1 };
  const antigo = { ...cena, id: 'antigo', versao: 3 };
  for (const registro of [
    progresso({ escuta: 'repetida', apoio: true }),
    progresso({ id: outraVersao.id, versao: 1, escuta: 'repetida', apoio: true }),
    progresso({ id: antigo.id, versao: 2, escuta: 'repetida', apoio: true }),
    progresso({ id: 'desconhecida', versao: 2, escuta: 'repetida', apoio: true }),
    progresso({ versao: 2, quando: Date.now() + 60_000, escuta: 'repetida', apoio: true }),
    progresso({ versao: 2, quando: -1, escuta: 'repetida', apoio: true }),
    progresso({ versao: 2, quando: 2.5, escuta: 'repetida', apoio: true }),
    progresso({ versao: undefined, escuta: 'repetida', apoio: true })
  ]) {
    const dados = {
      ...maisAjuda(registro),
      pendentes: { [cena.id]: { versao: 1, etapa: 'virada', quando: 100, escuta: 'texto', apoio: true } },
      legado: { tentativas: [{ id: cena.id, quando: 100, escuta: true, fala: 1 }] }
    };
    const tela = fixture({ cenaAtual, catalogo: [cenaAtual, outraVersao, antigo], dados });
    assert.ok(tela.no('p', orientacaoInicial.escuta), JSON.stringify(registro));
    await abrir(tela);
    assert.ok(tela.no('p', orientacaoInicial.resposta), JSON.stringify(registro));
    assert.equal(tela.no('p', orientacaoModelo), undefined);
  }
});

test('reentrada usa a preferência persistida e outra conta começa com seu próprio histórico', async () => {
  const antiga = maisAjuda(progresso({ escuta: 'repetida', apoio: true }));
  const tela = fixture({ dados: antiga });
  assert.ok(tela.no('p', orientacaoRitmo));
  tela.controle.abort();
  assert.equal(tela.no('h1'), undefined);

  const alterada = { ...antiga, preferencias: { ajuda: 'normal' },
    pendentes: { [cena.id]: { versao: 1, etapa: 'virada', quando: 200, escuta: 'texto', apoio: true } } };
  const mesmaConta = fixture({ dados: antiga, persistidos: alterada });
  assert.equal(mesmaConta.marcado.textContent, 'Mudança de planos');
  assert.equal(mesmaConta.no('p', orientacaoRitmo), undefined);
  mesmaConta.alternar(ajudaEscuta);
  assert.ok(mesmaConta.no('p', orientacaoRitmo));
  await mesmaConta.tocar('Ouvir');
  mesmaConta.alternar(ajudaResposta);
  assert.ok(mesmaConta.no('p', orientacaoModelo));

  const novaConta = fixture({ conta: 'outra-conta', dados: antiga, persistidos: maisAjuda() });
  assert.ok(novaConta.no('p', orientacaoInicial.escuta));
  assert.equal(novaConta.no('p', orientacaoRitmo), undefined);
  await abrir(novaConta);
  assert.ok(novaConta.no('p', orientacaoInicial.resposta));
  assert.equal(novaConta.no('p', orientacaoModelo), undefined);
});

test('áudio falho, salto e resultado pendente deixam a escuta em aberto sem apagar evidência anterior', async () => {
  for (const escuta of ['falha', 'praticar', 'pendente']) {
    const dados = maisAjuda(progresso({ escuta, resolveu: true, apoio: true }));
    const tela = fixture({ dados });
    assert.ok(tela.no('p', orientacaoInicial.escuta), escuta);
    await abrir(tela);
    assert.ok(tela.no('p', orientacaoModelo), escuta);

    const depois = fixture({ dados: maisAjuda(
      progresso({ escuta: 'repetida' }),
      progresso({ quando: 200, escuta, modo: 'ensaio', resolveu: false })
    ) });
    assert.ok(depois.no('p', orientacaoRitmo), escuta);
    await abrir(depois);
    assert.equal(depois.no('p', orientacaoInicial.resposta), undefined);
  }
});

test('registro confirmado sem escuta mantém a orientação aplicável e orienta a resposta apoiada', async () => {
  const semEscuta = progresso({ quando: 200, apoio: true });
  delete semEscuta.escuta;
  for (const [anteriores, orientacao] of [
    [[], orientacaoInicial.escuta],
    [[progresso({ escuta: 'texto' })], orientacaoLeitura]
  ]) {
    const tela = fixture({ dados: maisAjuda(...anteriores, semEscuta) });
    assert.ok(tela.no('p', orientacao), 'Registro sem escuta deve preservar a orientação aplicável');
    assert.equal(tela.no('p', orientacaoRitmo), undefined);
    await abrir(tela);
    assert.ok(tela.no('p', orientacaoModelo));
    assert.equal(tela.no('p', orientacaoInicial.resposta), undefined);
  }
});

test('escrita, ensaio, edição sem exemplo e conversa interrompida não viram dificuldade na resposta', async () => {
  for (const registro of [
    progresso({ modo: 'escrita' }),
    progresso({ modo: 'ensaio', apoio: true, resolveu: false }),
    progresso({ modo: 'ensaio', apoio: true }),
    progresso({ modo: undefined, apoio: true }),
    progresso({ modo: 'fala', apoio: undefined }),
    progresso({ modo: 'fala', copia: undefined }),
    progresso({ modo: 'editada' }),
    progresso({ resolveu: false, apoio: true })
  ]) {
    const tela = fixture({ dados: maisAjuda(registro) });
    await abrir(tela);
    assert.ok(tela.no('p', orientacaoInicial.resposta), JSON.stringify(registro));
    assert.equal(tela.no('p', orientacaoModelo), undefined);
  }
  for (const modo of ['escrita', 'editada']) {
    const tela = fixture({ dados: maisAjuda(progresso({ modo, apoio: true })) });
    await abrir(tela);
    assert.ok(tela.no('p', orientacaoModelo), modo);
  }
});

const dicaCorredor = { tipo: 'dica', trecho: 'aisle seat', dica: 'Em aisle, o s é mudo.' };
const dicaFrente = { tipo: 'dica', trecho: 'Near the front', dica: 'Dê mais força à palavra front.' };

async function confirmarFalaGuiada(tela, etapa, pronuncia, modo = 'fala') {
  tela.vozes.at(-1).opcoes.aoConfirmar(frases[etapa], modo, pronuncia);
  await setImmediate();
}

test('retorno oral guiado reserva uma dica concreta para o resultado confirmado', async () => {
  const aceite = Promise.withResolvers();
  const tela = fixture({ salvar: dados => dados.progresso ? aceite.promise : true });
  await virar(tela, etapa => confirmarFalaGuiada(tela, etapa,
    etapa === 'abertura' ? { tipo: 'clara' } : dicaFrente));
  assert.doesNotMatch(tela.visivel, /Clareza da fala|Dê mais força/);
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  assert.doesNotMatch(tela.visivel, /Clareza da fala|Dê mais força/);
  aceite.resolve(true);
  await setImmediate();
  assert.equal(tela.marcado.textContent, cena.desfecho);
  assert.doesNotMatch(tela.visivel, /Dê mais força/);
  tela.clique('Ver dica para sua fala');
  const titulo = tela.no('p', 'Clareza da fala');
  const regiao = titulo.parent;
  assert.equal(regiao.tagName, 'SECTION');
  assert.ok(titulo.id);
  assert.equal(regiao.getAttribute('aria-labelledby'), titulo.id);
  const trecho = tela.no('h1', dicaFrente.trecho);
  assert.equal(trecho.lang, 'en');
  assert.equal(tela.marcado, trecho);
  assert.ok(regiao.contains(tela.no('p', dicaFrente.dica)));
  assert.ok(!regiao.contains(tela.no('button', 'Voltar ao resultado')));
  assert.doesNotMatch(tela.visivel, /Deu para entender|Em aisle, o s é mudo/);
  assert.equal(tela.ctx.confirmados.progresso[0].modo, 'fala');
  assert.equal(tela.ctx.confirmados.progresso[0].escuta, 'primeira');
  assert.equal(tela.agendas.length, 1);
  assert.ok(tela.escritas.every(dados => !JSON.stringify(dados).includes('trecho') &&
    !JSON.stringify(dados).includes(dicaFrente.trecho)));
});

test('retorno oral guiado ignora respostas rejeitadas, editadas e de outro gravador', async () => {
  const tela = fixture();
  await abrir(tela);
  const primeiraVoz = tela.vozes[0].opcoes;
  primeiraVoz.aoConfirmar('I prefer a window seat', 'fala', {
    tipo: 'dica', trecho: 'window seat', dica: 'Passe direto de window a seat.'
  });
  await confirmarFalaGuiada(tela, 'abertura', dicaCorredor, 'editada');
  primeiraVoz.aoConfirmar(frases.virada, 'fala', dicaFrente);
  await tela.tocar('Ouvir');
  await tela.texto(frases.virada);
  await tela.tocar('Ouvir');
  await confirmarFalaGuiada(tela, 'confirmacao', { tipo: 'duvida', trecho: 'aisle seat', alternativa: 'window seat' });
  assert.equal(tela.marcado.textContent, cena.desfecho);
  assert.ok(!tela.no('h2', 'Clareza da fala'));
});

test('retorno oral guiado não elogia a cópia e não passa pela retomada da conta', async () => {
  const copiou = fixture();
  await abrir(copiou);
  copiou.vozes[0].opcoes.aoConfirmar(cena.exemplo.en, 'fala', { tipo: 'clara' });
  await telaAteFim(copiou);
  assert.equal(copiou.ctx.confirmados.progresso[0].copia, true);
  assert.equal(copiou.no('h2', 'Clareza da fala'), undefined);

  const pausou = fixture();
  await abrir(pausou);
  await confirmarFalaGuiada(pausou, 'abertura', dicaCorredor);
  await pausou.sair();
  pausou.desmontar();
  const retomou = fixture({ dados: pausou.ctx.confirmados });
  await telaAteFim(retomou);
  assert.equal(retomou.no('h2', 'Clareza da fala'), undefined);

  async function telaAteFim(tela) {
    await tela.tocar('Ouvir');
    await tela.texto(frases.virada);
    await tela.tocar('Ouvir');
    await tela.texto(frases.confirmacao);
    assert.equal(tela.marcado.textContent, cena.desfecho);
  }
});

test('retorno oral guiado ouve só o trecho local em dois ritmos e separa o ensaio da fala do Charles', async () => {
  const tela = fixture();
  await virar(tela);
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  tela.apoiar('Ver exemplo de resposta');
  const exemplo = tela.clique('Ouvir exemplo');
  const audioExemplo = tela.audios.at(-1);
  const chamadas = tela.escritas.length;
  const paradas = tela.parado;
  tela.clique('Ver dica para sua fala');
  assert.equal(tela.parado, paradas + 1);
  assert.equal(tela.no('button', 'Parar'), undefined);
  const normalBotao = tela.no('button', 'Ouvir trecho');
  const lentoBotao = tela.no('button', 'Devagar');
  const grupo = normalBotao.parent;
  assert.equal(grupo.getAttribute('role'), 'group');
  assert.equal(grupo.getAttribute('aria-label'), 'Escuta do trecho');
  assert.deepEqual(grupo.children, [normalBotao, lentoBotao]);
  const normal = tela.clique('Ouvir trecho');
  assert.deepEqual(tela.audios.at(-1).args, [{ en: 'aisle seat' }, false]);
  audioExemplo.resolve(false);
  await exemplo;
  assert.deepEqual(tela.avisos, []);
  const audioNormal = tela.audios.at(-1);
  const devagar = tela.clique('Devagar');
  assert.deepEqual(tela.audios.at(-1).args, [{ en: 'aisle seat' }, true]);
  audioNormal.resolve(false);
  await normal;
  assert.doesNotMatch(tela.visivel, /O áudio do trecho não tocou/);
  tela.audios.at(-1).reject(new Error('voz local indisponível'));
  await assert.doesNotReject(devagar);
  assert.match(tela.visivel, /O áudio do trecho não tocou/);
  assert.match(tela.visivel, /Em aisle, o s é mudo/);
  assert.ok(tela.no('p', 'Seu ensaio fica só neste aparelho.'));
  const ensaio = tela.vozes.at(-1);
  assert.equal(ensaio.opcoes.somenteEnsaio, true);
  assert.equal(ensaio.opcoes.aoConfirmar, undefined);
  assert.equal(ensaio.opcoes.aoEscrever, undefined);
  tela.clique('Gravar meu ensaio');
  const audios = tela.audios.length;
  tela.clique('Ouvir trecho');
  tela.clique('Devagar');
  assert.equal(tela.audios.length, audios);
  assert.match(tela.visivel, /Descarte a gravação do ensaio para ouvir o trecho/);
  tela.doc.hidden = true;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  // O gravador descarta o ensaio sozinho e avisa. Refazê-lo aqui apagaria o recado. Prova com o gravador real em voz.test.mjs.
  assert.equal(tela.vozes.at(-1), ensaio);
  assert.equal(ensaio.desmontada, false);
  ensaio.aberta = false;
  ensaio.opcoes.aoVoltarAoInicio();
  assert.doesNotMatch(tela.visivel, /Descarte a gravação/);
  assert.match(tela.visivel, /Em aisle, o s é mudo/);
  assert.equal(tela.escritas.length, chamadas);
  tela.clique('Voltar ao resultado');
  assert.equal(tela.marcado.textContent, 'Ver dica para sua fala');
  assert.equal(tela.vozes.at(-1).desmontada, true);
  assert.ok(tela.no('h1', cena.desfecho));
  tela.clique('Voltar ao meu plano');
  assert.deepEqual(tela.rotas, [['inicio']]);
});

test('o recado de falha só aparece quando a gravação não foi aceita', async () => {
  const tela = fixture();
  // A conta aceita, mas a confirmação ainda não chegou à tela.
  tela.ctx.salvar = async () => true;
  await tela.tocar();
  assert.doesNotMatch(tela.visivel, /Ainda não foi salvo/);
  tela.ctx.salvar = async () => false;
  await tela.tocar('Ouvir novamente');
  assert.match(tela.visivel, /Ainda não foi salvo/);
});

test('na conversa guiada o voltar do aparelho só leva da dica e do ensaio ao resultado', async () => {
  const tela = fixture();
  assert.equal(tela.voltar(), false);
  await virar(tela);
  assert.equal(tela.voltar(), false);
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  assert.equal(tela.voltar(), false);
  const escritas = tela.escritas.length;

  tela.clique('Ver dica para sua fala');
  const trecho = tela.clique('Ouvir trecho');
  const paradas = tela.parado;
  assert.equal(tela.voltar(), true);
  assert.equal(tela.parado, paradas + 1);
  tela.audios.at(-1).resolve(true);
  await trecho;
  assert.equal(tela.marcado.tagName, 'H1');
  assert.equal(tela.marcado.textContent, cena.desfecho);
  assert.equal(tela.no('button', 'Ouvir trecho'), undefined);
  assert.equal(tela.voltar(), false);

  tela.clique('Ver dica para sua fala');
  tela.clique('Gravar meu ensaio');
  const ensaio = tela.vozes.at(-1);
  assert.equal(ensaio.aberta, true);
  assert.equal(tela.voltar(), true);
  assert.equal(ensaio.desmontada, true);
  assert.equal(tela.marcado.textContent, cena.desfecho);

  tela.clique('Ver dica para sua fala');
  tela.clique('Voltar ao resultado');
  assert.equal(tela.marcado.textContent, 'Ver dica para sua fala');
  assert.equal(tela.voltar(), false);
  assert.equal(tela.escritas.length, escritas);
  assert.deepEqual(tela.confirmacoes, []);
});

test('retorno oral guiado mostra apenas uma observação breve para uma resposta clara', async () => {
  const tela = fixture();
  await virar(tela);
  await confirmarFalaGuiada(tela, 'confirmacao', { tipo: 'clara' });
  assert.match(tela.visivel, /Deu para entender sua resposta/);
  const titulo = tela.no('h2', 'Clareza da fala');
  assert.equal(titulo.parent.getAttribute('aria-labelledby'), titulo.id);
  assert.ok(!tela.no('button', 'Ver dica para sua fala'));
  assert.match(tela.no('button', 'Voltar ao meu plano').className, /\bprincipal\b/);
  assert.match(tela.visivel, /Rever em/);
});

test('retorno oral guiado mantém a dica concreta se houver cópia, sem elogio pela cópia', async () => {
  const tela = fixture();
  await abrir(tela);
  tela.vozes[0].opcoes.aoConfirmar(cena.exemplo.en, 'fala', dicaCorredor);
  await tela.tocar('Ouvir');
  await tela.texto(frases.virada);
  await tela.tocar('Ouvir');
  await confirmarFalaGuiada(tela, 'confirmacao', { tipo: 'clara' });
  assert.equal(tela.ctx.confirmados.progresso[0].copia, true);
  assert.doesNotMatch(tela.visivel, /Deu para entender/);
  assert.match(tela.no('button', 'Voltar ao meu plano').className, /\bapoio\b/);
  tela.clique('Ver dica para sua fala');
  assert.match(tela.visivel, /Em aisle, o s é mudo/);
  assert.doesNotMatch(tela.visivel, /Deu para entender/);
});

test('retorno oral guiado ignora callback do gravador descartado na mesma etapa', async () => {
  const tela = fixture();
  await abrir(tela);
  const descartado = tela.vozes[0].opcoes;
  tela.clique('Gravar minha resposta');
  await tela.clique('Pausar');
  tela.clique('Retomar a conversa');
  descartado.aoConfirmar(frases.abertura, 'fala', dicaCorredor);
  assert.equal(tela.no('h1').textContent, cena.escuta.pergunta);
  await tela.texto(frases.abertura);
  await tela.tocar('Ouvir');
  await tela.texto(frases.virada);
  await tela.tocar('Ouvir');
  await tela.texto(frases.confirmacao);
  assert.ok(!tela.no('h2', 'Clareza da fala'));
});

test('retorno oral guiado para no mesmo botão, na ocultação e na saída, sem avisos tardios', async () => {
  const tela = fixture();
  await virar(tela);
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  tela.clique('Ver dica para sua fala');
  const controle = tela.no('button', 'Ouvir trecho');
  const normal = controle.click();
  const audioNormal = tela.audios.at(-1);
  assert.equal(controle.textContent, 'Parar');
  controle.click();
  assert.equal(tela.audios.at(-1), audioNormal);
  assert.equal(controle.textContent, 'Ouvir trecho');
  audioNormal.resolve(false);
  await normal;
  assert.doesNotMatch(tela.visivel, /não tocou/);

  const lento = tela.clique('Devagar');
  tela.doc.hidden = false;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  assert.ok(tela.no('button', 'Parar'));
  tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
  assert.ok(tela.no('button', 'Devagar'));
  tela.audios.at(-1).resolve(false);
  await lento;
  assert.doesNotMatch(tela.visivel, /não tocou/);

  const ocultado = tela.clique('Ouvir trecho');
  tela.doc.hidden = true;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(tela.no('button', 'Parar'), undefined);
  tela.audios.at(-1).resolve(false);
  await ocultado;
  assert.doesNotMatch(tela.visivel, /não tocou/);

  const pendente = tela.clique('Devagar');
  const paradas = tela.parado;
  tela.desmontar();
  assert.equal(tela.parado, paradas + 1);
  const cancelado = tela.audios.at(-1);
  const audios = tela.audios.length;
  const cliqueRemovido = controle.onclick();
  if (tela.audios.length > audios) tela.audios.at(-1).resolve(true);
  cancelado.resolve(false);
  await Promise.all([pendente, cliqueRemovido]);
  assert.equal(tela.audios.length, audios);
  assert.equal(tela.visivel, '');
});

async function abrirDica(tela) {
  await virar(tela);
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  tela.clique('Ver dica para sua fala');
}

test('a conversa e a dica deixam de ser avisadas da saída do aplicativo quando saem da tela', async () => {
  const tela = fixture();
  await abrirDica(tela);
  assert.equal(tela.registros(), 2);
  tela.clique('Voltar ao resultado');
  assert.equal(tela.registros(), 1);
  tela.clique('Ver dica para sua fala');
  assert.equal(tela.registros(), 2);
  tela.desmontar();
  assert.equal(tela.registros(), 0);
});

test('retorno oral guiado descarta o ensaio ao voltar ao resultado', async () => {
  const tela = fixture();
  await abrirDica(tela);
  const ensaio = tela.vozes.at(-1);
  tela.clique('Gravar meu ensaio');
  assert.equal(ensaio.aberta, true);
  tela.clique('Voltar ao resultado');
  assert.equal(ensaio.desmontada, true);
  assert.ok(!tela.no('button', 'Gravar meu ensaio'));
  assert.ok(tela.no('button', 'Voltar ao meu plano'));
  assert.equal(tela.agendas.length, 1);
  tela.clique('Ver dica para sua fala');
  assert.notEqual(tela.vozes.at(-1), ensaio);
  assert.equal(tela.vozes.at(-1).aberta, false);
});

test('retorno oral guiado corta a reprodução ao começar a gravar o ensaio', async () => {
  const tela = fixture();
  await abrirDica(tela);
  const ensaio = tela.vozes.at(-1);
  const escuta = tela.clique('Ouvir trecho');
  const anterior = tela.parado;
  ensaio.container.dispatchEvent(new Event('click'));
  tela.clique('Gravar meu ensaio');
  assert.equal(tela.parado, anterior + 1);
  ensaio.container.dispatchEvent(new Event('click'));
  assert.equal(tela.parado, anterior + 1);
  tela.audios.at(-1).resolve(false);
  await escuta;
  assert.doesNotMatch(tela.visivel, /O áudio do trecho não tocou/);
  assert.ok(tela.no('button', 'Ouvir trecho'));
});

test('retorno oral guiado não avisa falha quando o trecho conclui', async () => {
  const tela = fixture();
  await abrirDica(tela);
  await tela.tocar('Ouvir trecho');
  assert.doesNotMatch(tela.visivel, /O áudio do trecho não tocou/);
  assert.ok(tela.no('button', 'Ouvir trecho'));
});

test('retorno oral guiado limpa o aviso de ensaio ao voltar ao início e conserva o erro do áudio', async () => {
  const tela = fixture();
  await abrirDica(tela);
  const ensaio = tela.vozes.at(-1);
  tela.clique('Gravar meu ensaio');
  tela.clique('Ouvir trecho');
  assert.match(tela.visivel, /Descarte a gravação do ensaio para ouvir o trecho/);
  ensaio.aberta = false;
  ensaio.opcoes.aoVoltarAoInicio?.();
  assert.doesNotMatch(tela.visivel, /Descarte a gravação/);
  await tela.tocar('Ouvir trecho', false);
  ensaio.opcoes.aoVoltarAoInicio?.();
  assert.match(tela.visivel, /O áudio do trecho não tocou/);
});

test('a dica retira a escuta e o ensaio também quando os dois dividem o mesmo destino', () => {
  const tela = fixture();
  const destino = tela.doc.createElement('section');
  tela.raiz.append(destino);
  const retorno = montarRetornoOral(tela.ctx, destino, dicaCorredor, () => {});
  const ensaio = tela.vozes.at(-1);
  assert.ok(destino.contains(tela.no('h2', dicaCorredor.trecho)));
  assert.ok(destino.contains(tela.no('h2', 'Quer ensaiar?')));
  retorno.remover();
  assert.deepEqual(destino.children.map(no => no.className), []);
  assert.equal(ensaio.desmontada, true);
  const gravadores = tela.vozes.length;
  tela.desmontar();
  tela.doc.hidden = true;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
  assert.equal(tela.vozes.length, gravadores);
});

const controles = tela => [...tela.raiz.nos()].filter(no => ['BUTTON', 'SUMMARY', 'TEXTAREA'].includes(no.tagName) && no.visivel)
  .map(no => no.textContent || no.tagName);

test('a leitura segue do balão para a resposta e termina em pausar ou voltar', async () => {
  const tela = fixture();
  const balao = ['Devagar', 'Ver texto', 'Traduzir', 'Guardar frase', 'Ajuda para ouvir'];
  assert.deepEqual(controles(tela), ['Ouvir o Charles', ...balao, 'Ver a resposta e seguir', 'Pausar']);
  const ritmos = tela.no('button', 'Devagar').parent;
  assert.equal(ritmos.getAttribute('role'), 'group');
  assert.equal(ritmos.getAttribute('aria-label'), 'Ritmos de escuta');
  await tela.tocar();
  assert.deepEqual(controles(tela), ['Ouvir novamente', ...balao, ...cena.escuta.opcoes, 'Ver a resposta e seguir', 'Pausar']);
  tela.clique('Janela no fundo');
  assert.deepEqual(controles(tela), ['Ouvir novamente', ...balao, 'Gravar minha resposta', 'Escrever', 'Ajuda para responder', 'Pausar']);
  await confirmarFalaGuiada(tela, 'abertura');
  await tela.tocar('Ouvir');
  await confirmarFalaGuiada(tela, 'virada');
  await tela.tocar('Ouvir');
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  const resultado = ['Ver dica para sua fala', 'Voltar ao meu plano', 'Ver exemplo de resposta', 'Minhas frases'];
  assert.deepEqual(controles(tela), resultado);
  tela.clique('Ver dica para sua fala');
  assert.deepEqual(controles(tela), ['Ouvir trecho', 'Devagar', 'Gravar meu ensaio', 'Voltar ao resultado']);
  tela.clique('Voltar ao resultado');
  assert.deepEqual(controles(tela), resultado);
});

const ondaDaMesa = tela => [...tela.raiz.nos()].find(no => /\bonda\b/.test(no.getAttribute('class') ?? ''));
const classeDaOnda = tela => ondaDaMesa(tela).getAttribute('class');

test('a onda só se move enquanto o Charles fala e fica fora da leitura', async () => {
  const tela = fixture();
  assert.equal(ondaDaMesa(tela).getAttribute('aria-hidden'), 'true');
  const balao = tela.no('h1').parent.children;
  assert.ok(balao.indexOf(tela.no('h1')) < balao.indexOf(ondaDaMesa(tela)));
  assert.equal(classeDaOnda(tela), 'icone onda');
  const escuta = tela.clique('Ouvir o Charles');
  assert.equal(classeDaOnda(tela), 'icone onda onda-ativa');
  tela.audios.at(-1).resolve(true);
  await escuta;
  assert.equal(classeDaOnda(tela), 'icone onda');

  tela.clique('Janela no fundo');
  await tela.texto(frases.abertura);
  await tela.tocar('Ouvir');
  await tela.texto(frases.virada);
  await tela.tocar('Ouvir');
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  tela.clique('Ver dica para sua fala');
  assert.equal(classeDaOnda(tela), 'icone onda');
  const trecho = tela.clique('Ouvir trecho');
  assert.equal(classeDaOnda(tela), 'icone onda onda-ativa');
  tela.clique('Parar');
  assert.equal(classeDaOnda(tela), 'icone onda');
  tela.audios.at(-1).resolve(true);
  await trecho;
  const lento = tela.clique('Devagar');
  tela.audios.at(-1).resolve(true);
  await lento;
  assert.equal(classeDaOnda(tela), 'icone onda');
});

test('cada etapa acontece na mesa, com quem fala no balão e a resposta depois do xadrez', async () => {
  const tela = fixture();
  const mesa = () => tela.raiz.querySelector('.mesa');
  const turno = () => tela.raiz.querySelector('.faixa-xadrez');
  function conferir(...noBalao) {
    const [cenario, balao] = mesa().children;
    assert.equal(cenario.className, 'cena viagem');
    assert.equal([...tela.raiz.nos()].filter(no => no.className === 'mesa').length, 1);
    assert.equal([...tela.raiz.nos()].filter(no => no.tagName === 'H1').length, 1);
    for (const texto of noBalao) assert.ok(balao.textContent.includes(texto), texto);
    return balao;
  }
  let balao = conferir(cena.papel, cena.escuta.pergunta, 'Ouvir o Charles', 'Devagar', 'Ver texto', 'Traduzir');
  assert.ok(turno().contains(tela.no('h2', 'Na sua vez')));
  assert.ok(turno().contains(tela.no('button', 'Pausar')));
  assert.ok(tela.no('p', cena.objetivo));
  assert.equal(tela.no('p', cena.tarefas.abertura), undefined);
  assert.equal(tela.no('h2', 'Sua vez'), undefined);
  await tela.tocar();
  const alternativas = tela.no('button', 'Janela no fundo').parent;
  assert.ok(turno().contains(alternativas));
  assert.equal(alternativas.className, 'guiada-escolhas');
  assert.equal(alternativas.getAttribute('role'), 'group');
  assert.equal(alternativas.getAttribute('aria-label'), cena.escuta.pergunta);
  assert.equal(tela.no('h2', 'Na sua vez'), undefined);
  tela.clique('Janela no fundo');
  assert.ok(balao.contains(tela.no('p', 'Isso mesmo.')));
  assert.ok(turno().contains(tela.no('button', 'Gravar minha resposta')));
  assert.ok(!balao.contains(tela.no('button', 'Escrever')));
  assert.equal(tela.no('h2', 'Na sua vez'), undefined);
  await confirmarFalaGuiada(tela, 'abertura');
  conferir(cena.papel, 'Mudança de planos', 'Ouvir');
  assert.ok(turno().contains(tela.no('h2', 'Na sua vez')));
  assert.ok(tela.no('p', cena.tarefas.virada));
  assert.equal(tela.no('h2', 'Sua vez'), undefined);
  await tela.tocar('Ouvir');
  assert.equal(tela.no('h2', 'Na sua vez'), undefined);
  await confirmarFalaGuiada(tela, 'virada');
  conferir(cena.papel, 'Confirme o combinado');
  await tela.tocar('Ouvir');
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  balao = conferir(cena.papel, cena.desfecho, 'Ver dica para sua fala', 'Voltar ao meu plano');
  assert.ok(turno().contains(tela.no('h2', 'Escuta')));
  assert.ok(!balao.contains(tela.no('h2', 'Conversa')));
  tela.clique('Ver dica para sua fala');
  conferir('aisle seat', 'Em aisle, o s é mudo.', 'Ouvir trecho');
  assert.ok(turno().contains(tela.no('h2', 'Quer ensaiar?')));
  assert.ok(turno().contains(tela.no('button', 'Gravar meu ensaio')));
});

test('o resultado sem confirmação fica na mesa com a nova tentativa e o aviso no balão', async () => {
  const tela = fixture({ salvar: dados => !dados.progresso });
  await virar(tela);
  await tela.texto(frases.confirmacao);
  const [, balao] = tela.raiz.querySelector('.mesa').children;
  assert.ok(balao.contains(tela.no('h1')));
  assert.ok(balao.contains(tela.no('button', 'Tentar salvar')));
  assert.match(balao.textContent, /aguarda confirmação da sua conta.*Ainda não foi salvo/);
  assert.equal(tela.raiz.querySelector('.faixa-xadrez'), undefined);
});

test('trocar o rótulo de um controle de áudio conserva o ícone', async () => {
  const tela = fixture();
  const controle = tela.no('button', 'Ouvir o Charles');
  const icone = controle.children[0];
  assert.equal(icone.tagName, 'svg');
  const escuta = controle.click();
  assert.equal(controle.textContent, 'Parar');
  assert.equal(controle.children[0], icone);
  tela.audios.at(-1).resolve(true);
  await escuta;
  assert.equal(controle.textContent, 'Ouvir novamente');
  assert.equal(controle.children[0], icone);
});

const frasesDaTela = tela => [...tela.raiz.nos()].filter(item => item.visivel && item.tagName === 'P')
  .flatMap(item => item.textContent.split(/(?<=\.)\s+/));

for (const [modo, convite] of [
  ['escrita', 'Com o combinado confirmado, na próxima revisão tente responder falando.'],
  ['editada', 'Com o combinado confirmado, na próxima revisão tente falar sem editar a transcrição.']
]) {
  test(`o desfecho sem ajuda, no modo ${modo}, convida a falar sem repetir a nota vizinha`, async () => {
    const tela = fixture({ catalogo: catalogoComReserva });
    await abrir(tela);
    if (modo === 'escrita') {
      await tela.texto(frases.abertura);
      await tela.tocar('Ouvir');
      await tela.texto(frases.virada);
      await tela.tocar('Ouvir');
      await tela.texto(frases.confirmacao);
    } else {
      tela.vozes[0].opcoes.aoConfirmar(frases.abertura, 'editada');
      await tela.tocar('Ouvir');
      tela.vozes[1].opcoes.aoConfirmar(frases.virada, 'editada');
      await tela.tocar('Ouvir');
      tela.vozes[2].opcoes.aoConfirmar(frases.confirmacao, 'editada');
      await setImmediate();
    }
    assert.equal(tela.marcado.textContent, cena.desfecho);
    assert.ok(tela.no('p', convite));
    const lidas = frasesDaTela(tela);
    assert.deepEqual(lidas, [...new Set(lidas)]);
  });
}

// Da captura à tela, o gravador abaixo é o de voz.js; só o aparelho e a rede são falsos.
function aparelho(t, { permissao, resposta } = {}) {
  const trilhas = [], gravadores = [], pedidos = [];
  let permissoes = 0;
  const substituir = (nome, value) => {
    const anterior = Object.getOwnPropertyDescriptor(globalThis, nome);
    Object.defineProperty(globalThis, nome, { configurable: true, writable: true, value });
    t.after(() => {
      if (anterior) Object.defineProperty(globalThis, nome, anterior);
      else delete globalThis[nome];
    });
  };
  substituir('navigator', { mediaDevices: { async getUserMedia() {
    permissoes++;
    await permissao;
    const trilha = { paradas: 0, stop() { this.paradas++; } };
    trilhas.push(trilha);
    return { getTracks: () => [trilha] };
  } } });
  substituir('MediaRecorder', class {
    constructor() {
      Object.assign(this, { state: 'inactive', mimeType: 'audio/webm' });
      gravadores.push(this);
    }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(['áudio sintético']) });
        this.onstop?.();
      });
    }
  });
  substituir('fetch', async (rota, opcoes) => {
    pedidos.push({ rota, ...opcoes });
    return resposta;
  });
  return { trilhas, gravadores, pedidos, get permissoes() { return permissoes; } };
}

async function acionar(tela, rotulo) {
  tela.clique(rotulo);
  await setImmediate();
}

const sair = {
  'troca de aplicativo': tela => {
    tela.doc.hidden = true;
    tela.doc.dispatchEvent(new Event('visibilitychange'));
    tela.doc.hidden = false;
    tela.doc.dispatchEvent(new Event('visibilitychange'));
  },
  'saída da página': tela => tela.doc.defaultView.dispatchEvent(new Event('pagehide'))
};

const recado = 'A gravação foi descartada ao ocultar a página.';
const aviso = tela => tela.raiz.querySelector('.voz').children[0];

for (const [saida, ocultar] of Object.entries(sair)) {
  for (const momento of ['pedido de microfone', 'gravação em curso', 'gravação pronta']) {
    test(`${saida} com ${momento}: o recado fica na tela, o microfone desliga e nada é enviado`, async t => {
      const concessao = Promise.withResolvers();
      const voz = aparelho(t, { permissao: momento === 'pedido de microfone' ? concessao.promise : undefined });
      const tela = fixture({ gravadorReal: true });
      await abrir(tela);
      tela.clique('Escrever');
      tela.no('textarea').value = 'Near the window';
      await acionar(tela, 'Gravar minha resposta');
      if (momento === 'gravação pronta') await acionar(tela, 'Parar gravação');
      const regiao = aviso(tela);
      const escritas = tela.escritas.length;

      ocultar(tela);
      await setImmediate();
      concessao.resolve();
      await setImmediate();

      // A mesma região viva troca de texto; uma região nova não seria anunciada.
      assert.equal(aviso(tela), regiao);
      assert.equal(regiao.getAttribute('role'), 'status');
      assert.equal(regiao.textContent, recado);
      assert.ok(regiao.visivel);
      assert.equal(voz.permissoes, 1);
      assert.equal(voz.trilhas.length, 1);
      assert.equal(voz.trilhas[0].paradas, 1);
      assert.ok(voz.gravadores.every(gravador => gravador.state === 'inactive'));
      assert.deepEqual(voz.pedidos, []);
      for (const rotulo of ['Parar gravação', 'Ouvir minha gravação', 'Cancelar']) {
        assert.equal(tela.no('button', rotulo, false), undefined);
      }
      assert.ok(tela.no('button', 'Gravar minha resposta'));
      assert.equal(tela.no('textarea').value, 'Near the window');
      assert.equal(tela.no('h1').textContent, cena.escuta.pergunta);
      assert.equal(tela.escritas.length, escritas);
      assert.equal(tela.avaliacoes.length, 0);
    });
  }

  test(`${saida} sem gravação pendente não mostra recado`, async t => {
    const voz = aparelho(t);
    const tela = fixture({ gravadorReal: true });
    await abrir(tela);
    ocultar(tela);
    await setImmediate();
    assert.equal(aviso(tela).textContent, '');
    assert.equal(voz.permissoes, 0);
    assert.ok(tela.no('button', 'Gravar minha resposta'));
  });
}

test('saída da página também interrompe a escuta', () => {
  const tela = fixture();
  tela.clique('Ouvir o Charles');
  tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
  assert.equal(tela.parado, 1);
  assert.ok(tela.no('button', 'Ouvir o Charles'));
});

test('a transcrição que chega depois da ocultação não vira resposta', async t => {
  const chegada = Promise.withResolvers();
  const voz = aparelho(t, { resposta: chegada.promise });
  const tela = fixture({ gravadorReal: true });
  await abrir(tela);
  await acionar(tela, 'Gravar minha resposta');
  await acionar(tela, 'Parar gravação');
  await acionar(tela, 'Ver como transcrever');
  assert.equal(voz.pedidos.length, 1);
  const escritas = tela.escritas.length;
  sair['troca de aplicativo'](tela);
  chegada.resolve({ ok: true, status: 200, json: async () => ({ ativo: true }) });
  await setImmediate();
  assert.ok(voz.pedidos[0].signal.aborted);
  assert.equal(aviso(tela).textContent, recado);
  assert.equal(voz.pedidos.length, 1);
  assert.equal(tela.escritas.length, escritas);
  assert.equal(tela.avaliacoes.length, 0);
});

test('o limite do gravador de verdade diz por que parou, e a linha do tempo não mexe na vez de responder', async t => {
  const relogio = simularRelogio(t);
  let agora = 5_000;
  t.mock.method(performance, 'now', () => agora);
  const passarUmSegundo = async () => {
    agora += 1_000;
    t.mock.timers.tick(1_000);
    await setImmediate();
  };
  const voz = aparelho(t);
  const tela = fixture({ gravadorReal: true });
  await abrir(tela);
  await acionar(tela, 'Gravar minha resposta');
  const parada = tela.raiz.querySelector('.voz-parar');
  assert.equal(parada.textContent, 'Parar gravação');
  assert.ok(tela.marcado === parada, 'foco esperado ao abrir o gravador');
  const tempo = tela.raiz.querySelector('.voz-tempo');
  assert.equal(tempo.textContent, '0:00 de 0:30');
  // Tudo o que está à vista, menos o tempo, que é o único texto que pode mudar.
  const semTempo = () => tela.visivel.replace(tempo.textContent, '');
  const antes = semTempo(), escritas = tela.escritas.length;
  for (let segundo = 1; segundo < 30; segundo++) {
    await passarUmSegundo();
    assert.equal(tempo.textContent, `0:${String(segundo).padStart(2, '0')} de 0:30`);
    assert.equal(semTempo(), antes);
    assert.ok(tela.marcado === parada, `foco esperado aos ${segundo} s`);
  }
  assert.equal(tela.escritas.length, escritas);

  await passarUmSegundo();
  assert.equal(aviso(tela).textContent,
    'A gravação parou sozinha aos 30 segundos, o limite de cada resposta. Ela está só neste aparelho.');
  assert.equal(tela.raiz.querySelector('.voz-tempo'), undefined);
  assert.equal(voz.trilhas[0].paradas, 1);
  assert.ok(tela.no('button', 'Ouvir minha gravação'));
  assert.deepEqual(voz.pedidos, []);
  assert.equal(relogio.armados, 0);
});

test('com o microfone bloqueado, os passos chegam abertos e a vez de responder mantém as outras escolhas', async t => {
  const concessao = Promise.withResolvers();
  aparelho(t, { permissao: concessao.promise });
  const tela = fixture({ gravadorReal: true });
  await abrir(tela);
  await acionar(tela, 'Gravar minha resposta');
  concessao.reject(new DOMException('Acesso negado.', 'NotAllowedError'));
  await setImmediate();

  assert.equal(aviso(tela).textContent, 'O microfone está bloqueado. Você pode escrever ou ver como liberar o acesso.');
  assert.ok(tela.no('summary', 'Ver instruções').parent.open);
  assert.ok(tela.no('li', 'Volte para esta tela e toque em Gravar minha resposta.'));
  for (const [tag, texto] of [['button', 'Escrever'], ['summary', 'Ajuda para responder'], ['button', 'Pausar']]) {
    assert.ok(tela.no(tag, texto), `${texto} continua na tela`);
  }
  assert.equal(tela.marcado, tela.no('button', 'Gravar minha resposta'));
});

test('microfone bloqueado depois do ensaio: a medida espera “Seguir a conversa” voltar, e o foco não espera', async t => {
  aparelho(t);
  const tela = fixture({ gravadorReal: true });
  await abrir(tela);
  const janela = tela.doc.defaultView, rolagens = [], eventos = [];
  Object.assign(janela, { innerHeight: 720, scrollY: 0, scrollTo(_, topo) { rolagens.push(topo); janela.scrollY = topo; } });
  const seguir = tela.no('button', 'Seguir a conversa', false);
  const criar = tela.doc.createElement;
  // O gravador refaz os botões a cada troca de tela.
  tela.doc.createElement = tag => Object.assign(criar(tag), {
    getBoundingClientRect() {
      const base = this.className.includes('voz-escrever') ? 1100 : this.tagName === 'DETAILS' ? 1044 : 0;
      return { top: 0, bottom: base - janela.scrollY };
    },
    focus() {
      if (this.textContent === 'Gravar minha resposta') eventos.push(['foco', seguir.visivel]);
      No.prototype.focus.call(this);
    }
  });
  await acionar(tela, 'Gravar minha resposta');
  await acionar(tela, 'Parar gravação');
  await acionar(tela, 'Só praticar, sem enviar');
  const recusa = Promise.withResolvers();
  navigator.mediaDevices.getUserMedia = () => recusa.promise;
  await acionar(tela, 'Gravar minha resposta');
  assert.equal(seguir.visivel, false);
  // Com o botão acima dele, o recado desce 54 px.
  aviso(tela).getBoundingClientRect = () => {
    eventos.push(['medida', seguir.visivel]);
    const topo = (seguir.visivel ? 554 : 500) - janela.scrollY;
    return { top: topo, bottom: topo + 30 };
  };
  eventos.length = rolagens.length = janela.scrollY = 0;

  recusa.reject(new DOMException('Acesso negado.', 'NotAllowedError'));
  await setImmediate();

  assert.equal(aviso(tela).textContent, 'O microfone está bloqueado. Você pode escrever ou ver como liberar o acesso.');
  assert.deepEqual(eventos, [['foco', false], ['medida', true]]);
  // “Prefiro escrever” termina em 1100. Com 12 px de folga, a página desce 392.
  assert.deepEqual(rolagens, [392]);
  assert.ok(seguir.visivel);
  assert.equal(tela.marcado, tela.no('button', 'Gravar minha resposta'));
});

test('Pausar que não salva descarta a gravação em curso e deixa o gravador pronto', async t => {
  const voz = aparelho(t);
  const tela = fixture({ gravadorReal: true, salvar: () => false });
  await abrir(tela);
  await acionar(tela, 'Gravar minha resposta');
  await tela.clique('Pausar');
  assert.equal(voz.trilhas[0].paradas, 1);
  assert.equal(voz.gravadores[0].state, 'inactive');
  await tela.sair();
  tela.clique('Retomar a conversa');
  assert.equal(tela.no('button', 'Parar gravação', false), undefined);
  assert.ok(tela.no('button', 'Gravar minha resposta'));
  assert.deepEqual(tela.rotas, []);
});

test('Pausar que não salva interrompe a escuta em curso', async () => {
  const tela = fixture({ salvar: () => false });
  tela.clique('Ouvir o Charles');
  await tela.clique('Pausar');
  assert.equal(tela.parado, 1);
  await tela.sair();
  tela.clique('Retomar a conversa');
  assert.ok(tela.no('button', 'Ouvir o Charles'));
});

// Daqui em diante, a vez de responder com as escolhas dobradas e a tela “Conversa em pausa”.
const naVezDe = {
  abertura: abrir,
  async virada(tela) {
    await abrir(tela);
    await tela.texto(frases.abertura);
    await tela.tocar('Ouvir');
  },
  async confirmacao(tela) {
    await naVezDe.virada(tela);
    await tela.texto(frases.virada);
    await tela.tocar('Ouvir');
  }
};
const escolhasDaPausa = ['Retomar a conversa', 'Sair e continuar depois', 'Pular esta resposta', 'Encerrar conversa'];
const emPausa = 'Conversa em pausa';
const naoSalvoNaPausa = 'Ainda não foi salvo. Toque em “Sair e continuar depois” para salvar.';
const naoSalvoNaConversa = 'Ainda não foi salvo. Para salvar o que você fez, toque em Pausar e escolha “Sair e continuar depois”.';
// Anota o que chega à janela: cada `scrollTo` e, por nó, a posição pedida em `scrollIntoView`.
function comRolagem(tela) {
  const rolagens = [];
  Object.assign(tela.doc.defaultView, { scrollTo: (...alvo) => { rolagens.push(alvo); } });
  return rolagens;
}

test('na vez de responder ficam quatro escolhas, na mesma ordem nas três preferências e nas três etapas', async () => {
  for (const ajuda of ['mais', 'normal', 'menos']) for (const [etapa, chegar] of Object.entries(naVezDe)) {
    const tela = fixture({ dados: { preferencias: { ajuda } } });
    await chegar(tela);
    const turno = tela.raiz.querySelector('.guiada-turno');
    const noTurno = () => [...turno.nos()].filter(no => no.visivel && ['H2', 'P', 'BUTTON', 'SUMMARY', 'TEXTAREA'].includes(no.tagName))
      .map(no => no.textContent || (no.tagName === 'TEXTAREA' ? 'campo' : '')).filter(Boolean);
    const inicio = ['Sua vez', cena.tarefas[etapa], ...etapa === 'abertura' ? [] : ['Entendi sua resposta.'], 'Gravar minha resposta'];
    const fim = [...ajuda === 'mais' ? [orientacaoInicial.resposta] : [], 'Ajuda para responder', 'Pausar'];
    assert.deepEqual(noTurno(), [...inicio, 'Escrever', ...fim], `${ajuda}, ${etapa}`);
    tela.clique('Escrever');
    assert.deepEqual(noTurno(), [...inicio, 'campo', 'Responder', ...fim], `${ajuda}, ${etapa}, com o campo aberto`);
    for (const rotulo of ['Continuar sem avaliação', 'Encerrar conversa', 'Seguir a conversa']) {
      assert.equal(tela.no('button', rotulo), undefined, rotulo);
    }
  }
});

test('a caixa de ajuda não grava ao abrir, guarda o que estava aberto e para o exemplo ao fechar', async () => {
  const tela = fixture();
  await abrir(tela);
  const antes = tela.escritas.length;
  tela.alternar('Ajuda para responder');
  assert.ok(tela.no('p', orientacaoInicial.resposta));
  tela.alternar('Ajuda para responder');
  tela.alternar('Ajuda para responder');
  assert.equal(tela.escritas.length, antes, 'Abrir e fechar a caixa não grava');
  assert.equal(tela.ctx.dados.pendentes.terminal.apoio, false);
  tela.alternar('Ver exemplo de resposta');
  assert.equal(tela.escritas.length, antes + 1, 'O exemplo grava como antes');
  assert.equal(tela.ctx.dados.pendentes.terminal.apoio, true);

  const exemplo = tela.clique('Ouvir exemplo');
  assert.ok(tela.no('button', 'Parar'));
  tela.alternar('Ajuda para responder');
  assert.equal(tela.parado, 1, 'Fechar a caixa para o exemplo');
  tela.audios.at(-1).resolve(false);
  await exemplo;
  assert.deepEqual(tela.avisos, []);
  tela.alternar('Ajuda para responder');
  assert.ok(tela.no('button', 'Ouvir exemplo'), 'O exemplo continua aberto dentro da caixa');
  assert.equal(tela.parado, 1, 'Abrir a caixa não mexe no som');
});

test('“Pausar” na vez de responder abre a pausa no alto, sem perguntar nem gravar na conta', async () => {
  for (const [etapa, chegar] of Object.entries(naVezDe)) {
    const tela = fixture();
    await chegar(tela);
    const rolagens = comRolagem(tela);
    const antes = tela.escritas.length, gravadores = tela.vozes.length;
    await tela.clique('Pausar');
    await setImmediate();
    assert.equal(tela.no('h1').textContent, emPausa);
    assert.equal(tela.marcado, tela.no('h1'));
    assert.deepEqual(rolagens, [[0, 0]]);
    assert.ok(tela.no('p', 'Você pode retomar agora. Para continuar depois, toque em “Sair e continuar depois”.'));
    assert.deepEqual(controles(tela), escolhasDaPausa, etapa);
    assert.deepEqual([...tela.raiz.nos()].filter(no => no.visivel && no.className === 'principal').map(no => no.textContent),
      ['Retomar a conversa']);
    const [painel] = tela.raiz.children;
    assert.equal(painel.className, 'pratica conversa');
    assert.deepEqual(painel.children.map(no => no.className), ['mesa', 'faixa-xadrez pratica-editor pratica-folha']);
    assert.equal(painel.querySelector('.cena').className, 'cena viagem');
    assert.deepEqual([tela.escritas.length, tela.vozes.length, tela.confirmacoes, tela.rotas], [antes, gravadores, [], []]);
  }
});

test('a pausa aberta antes da vez de responder só tem retomar e sair, e o som para', async t => {
  for (const [caso, chegar, parado] of [
    ['antes da escuta', async () => {}, 0],
    ['com a abertura tocando', async tela => { void tela.clique('Ouvir o Charles'); }, 1],
    ['com as alternativas na tela', tela => tela.tocar(), 0],
    ['em “Na sua vez”', async tela => { await abrir(tela); await tela.texto(frases.abertura); }, 0],
    ['com a mudança de planos tocando', async tela => {
      await abrir(tela);
      await tela.texto(frases.abertura);
      void tela.clique('Ouvir');
    }, 1]
  ]) await t.test(caso, async () => {
    const tela = fixture();
    await chegar(tela);
    const titulo = tela.no('h1');
    const rolagens = comRolagem(tela);
    const antes = tela.escritas.length;
    await tela.clique('Pausar');
    assert.deepEqual(controles(tela), escolhasDaPausa.slice(0, 2));
    assert.deepEqual([tela.escritas.length, tela.parado], [antes, parado]);
    // O fim atrasado do som não grava, não rola nem tira o foco da pausa.
    tela.audios.at(-1)?.resolve(true);
    await setImmediate();
    assert.deepEqual([tela.escritas.length, tela.marcado.textContent, rolagens], [antes, emPausa, [[0, 0]]]);

    tela.clique('Retomar a conversa');
    assert.equal(tela.no('h1'), titulo);
    assert.equal(tela.marcado, titulo);
    assert.deepEqual(rolagens, [[0, 0], [0, 0]], 'A volta também começa no alto');
    assert.equal(tela.escritas.length, antes);
  });

  await t.test('repetindo a fala na vez de responder, as quatro continuam', async () => {
    const tela = fixture();
    await abrir(tela);
    void tela.clique('Ouvir novamente');
    await tela.clique('Pausar');
    assert.equal(tela.parado, 1);
    assert.deepEqual(controles(tela), escolhasDaPausa);
  });
});

test('“Retomar a conversa” e o voltar do aparelho devolvem a tela de origem, sem gravar', async t => {
  for (const [caminho, retomar] of [
    ['botão', tela => tela.clique('Retomar a conversa')],
    ['voltar do aparelho', tela => {
      assert.equal(tela.voltar(), true);
      // A navegação põe a página no alto antes de devolver a posição.
      for (const no of tela.raiz.nos()) no.rolagem = undefined;
      tela.doc.activeElement = null;
      tela.comecarNoAlto();
    }]
  ]) await t.test(caminho, async () => {
    const tela = fixture();
    await abrir(tela);
    await tela.texto('A seat, please.');
    const recado = tela.marcado.textContent;
    assert.match(recado, /Não consegui reconhecer/);
    tela.apoiar('Ver exemplo de resposta');
    tela.no('textarea').value = 'An aisle seat, maybe';
    const campo = tela.no('textarea'), filhos = [...tela.raiz.children[0].children], visivel = tela.visivel;
    const rolagens = comRolagem(tela);
    const antes = tela.escritas.length;
    campo.rolagem = undefined;
    await tela.clique('Pausar');
    rolagens.length = 0;
    retomar(tela);
    const [painel] = tela.raiz.children;
    assert.equal(painel.className, 'guiada conversa');
    assert.ok(filhos.every((no, i) => painel.children[i] === no) && painel.children.length === filhos.length, 'Os nós são os mesmos');
    assert.equal(tela.visivel, visivel);
    assert.ok(tela.no('p', recado));
    assert.ok(tela.no('p', cena.exemplo.en), 'O exemplo aberto continua aberto');
    assert.equal(tela.no('textarea').value, 'An aisle seat, maybe');
    assert.equal(tela.marcado, campo);
    assert.deepEqual([campo.rolagem, campo.tabIndex], [{ block: 'center' }, undefined]);
    assert.deepEqual([rolagens, tela.confirmacoes, tela.rotas, tela.escritas.length], [[], [], [], antes]);
    assert.equal(tela.voltar(), false, 'Fora da pausa, quem decide é a navegação');
  });

  await t.test('com o campo fechado, o foco vai a “Sua vez” no meio da janela', async () => {
    for (const retomar of [tela => tela.clique('Retomar a conversa'), tela => tela.voltar()]) {
      const tela = fixture();
      await abrir(tela);
      const suaVez = tela.no('h2', 'Sua vez');
      await tela.clique('Pausar');
      suaVez.rolagem = undefined;
      retomar(tela);
      assert.equal(tela.marcado, suaVez);
      assert.deepEqual(suaVez.rolagem, { block: 'center' });
      assert.equal(tela.no('textarea'), undefined);
    }
  });
});

test('no resultado e na dica, o voltar do aparelho não mexe no foco da conversa que saiu', async () => {
  const tela = fixture();
  await virar(tela);
  await confirmarFalaGuiada(tela, 'confirmacao', dicaCorredor);
  const rolagens = comRolagem(tela);
  tela.clique('Ver dica para sua fala');
  assert.equal(tela.voltar(), true);
  tela.comecarNoAlto();
  assert.equal(tela.marcado.textContent, cena.desfecho);
  assert.deepEqual(rolagens, []);
  assert.equal(tela.voltar(), false);
});

// O que os botões “Continuar sem avaliação”, “Encerrar conversa” e “Pausar” gravavam antes da tela de pausa.
// Copiado da versão anterior, com o relógio parado em 1_800_000_001_000 no toque e um milissegundo a mais por leitura.
const comum = { versao: 1, escuta: 'primeira', estrategia: false, copia: false, inedita: true };
const pendencia = (etapa, quando, campos) => ({ pendentes: { terminal:
  { ...comum, etapa, quando: 1_800_000_001_000 + quando, apoio: false, ouviu: 1, texto: false, acertou: true, ...campos } } });
const semCombinado = campos => ({ pendentes: {}, progresso: [
  { ...comum, id: 'terminal', quando: 1_800_000_001_000, resolveu: false, apoio: false, ...campos }] });
const ajudado = { apoio: true, ensaiou: true };
const gravadoAntes = {
  'Pular esta resposta': {
    abertura: [pendencia('virada', 1, { modo: 'ensaio' }), pendencia('virada', 1, { modo: 'ensaio', ...ajudado })],
    virada: [pendencia('confirmacao', 1, { modo: 'ensaio' }), pendencia('confirmacao', 1, { modo: 'ensaio', ...ajudado })],
    confirmacao: [semCombinado({ modo: 'ensaio', ensaiou: false }), semCombinado({ modo: 'ensaio', ...ajudado })]
  },
  'Encerrar conversa': {
    abertura: [semCombinado({ modo: 'ensaio', ensaiou: false }), semCombinado({ modo: 'ensaio', ...ajudado })],
    virada: [semCombinado({ modo: 'escrita' }), semCombinado({ modo: 'escrita', apoio: true })],
    confirmacao: [semCombinado({ modo: 'escrita' }), semCombinado({ modo: 'escrita', apoio: true })]
  },
  'Sair e continuar depois': {
    abertura: [pendencia('abertura', 0), pendencia('abertura', 0, ajudado)],
    virada: [pendencia('virada', 0, { modo: 'escrita' }), pendencia('virada', 0, { modo: 'escrita', ...ajudado })],
    confirmacao: [pendencia('confirmacao', 0, { modo: 'escrita' }), pendencia('confirmacao', 0, { modo: 'escrita', ...ajudado })]
  }
};
const tituloSeguinte = { abertura: 'Mudança de planos', virada: 'Confirme o combinado', confirmacao: 'Fim da conversa' };

for (const [acao, porEtapa] of Object.entries(gravadoAntes)) {
  test(`“${acao}” grava na conta o mesmo que antes da pausa existir, nas três etapas`, async t => {
    let agora;
    t.mock.method(Date, 'now', () => agora++);
    for (const [etapa, casos] of Object.entries(porEtapa)) for (const [comAjuda, esperado] of casos.entries()) {
      const caso = `${etapa}${comAjuda ? ', com exemplo, ensaio e rascunho' : ''}`;
      agora = 1_800_000_000_000;
      const tela = fixture();
      await naVezDe[etapa](tela);
      if (comAjuda) {
        tela.apoiar('Ver exemplo de resposta');
        await setImmediate();
        tela.vozes.at(-1).opcoes.aoEnsaio();
        tela.clique('Escrever');
        tela.no('textarea').value = 'rascunho';
      }
      const campo = tela.no('textarea', undefined, false);
      const antes = tela.escritas.length;
      agora = 1_800_000_001_000;
      await tela.clique('Pausar');
      assert.equal(campo.value, comAjuda ? 'rascunho' : '', caso);
      await tela.clique(acao);
      await setImmediate();
      assert.deepEqual(tela.escritas.slice(antes), [esperado], caso);
      assert.equal(campo.value, '', caso);
      const sair = acao === 'Sair e continuar depois';
      assert.deepEqual(tela.rotas, sair ? [['inicio']] : [], caso);
      assert.deepEqual(tela.confirmacoes, sair && comAjuda ? [pergunta] : [], caso);
      if (sair) continue;
      assert.equal(tela.no('h1').textContent, acao === 'Encerrar conversa' ? 'Fim da conversa' : tituloSeguinte[etapa], caso);
      assert.equal(tela.marcado, tela.no('h1'), caso);
      assert.equal(tela.raiz.children[0].className, 'guiada conversa', caso);
      assert.equal(tela.voltar(), false, caso);
    }
  });
}

test('“Sair e continuar depois” antes da vez de responder grava a mesma pendência de antes', async t => {
  let agora;
  t.mock.method(Date, 'now', () => agora++);
  const { acertou, ...semResposta } = pendencia('abertura', 0, { escuta: 'pendente' }).pendentes.terminal;
  for (const [caso, chegar, ouviu] of [
    ['antes da escuta', async () => {}, 0],
    ['tocando', async tela => { void tela.clique('Ouvir o Charles'); await setImmediate(); }, 1],
    ['alternativas', tela => tela.tocar(), 1]
  ]) {
    agora = 1_800_000_000_000;
    const tela = fixture();
    await chegar(tela);
    const antes = tela.escritas.length;
    agora = 1_800_000_001_000;
    await tela.sair();
    assert.deepEqual(tela.escritas.slice(antes), [{ pendentes: { terminal: { ...semResposta, ouviu } } }], caso);
    assert.deepEqual(tela.rotas, [['inicio']], caso);
  }
});

for (const [acao, etapa] of [['Encerrar conversa', 'abertura'], ['Pular esta resposta', 'confirmacao']]) {
  test(`“${acao}” sem a confirmação da conta mostra o resultado com o título da conversa`, async () => {
    let salva = true;
    const tela = fixture({ salvar: () => salva });
    await naVezDe[etapa](tela);
    const titulo = tela.no('h1').textContent;
    await tela.clique('Pausar');
    salva = false;
    tela.clique(acao);
    await setImmediate();
    assert.deepEqual([...tela.raiz.nos()].filter(no => no.tagName === 'H1').map(no => no.textContent), [titulo]);
    assert.ok(tela.no('p', 'O resultado aguarda confirmação da sua conta.'));
    assert.ok(tela.no('p', 'Ainda não foi salvo. Toque em Tentar salvar para concluir.'));
    assert.equal(tela.marcado.textContent, 'Tentar salvar');
    assert.equal(tela.raiz.children[0].className, 'guiada conversa');
    assert.equal(tela.voltar(), false);
    tela.comecarNoAlto();
    assert.equal(tela.marcado.textContent, 'Tentar salvar');
  });
}

test('sair com texto pergunta antes, e manter volta à resposta com o texto, por qualquer caminho', async () => {
  for (const sair of [tela => tela.clique('Sair e continuar depois'), tela => tela.ctx.ir('frases')]) {
    let aceita = false;
    const tela = fixture({ decidir: () => aceita });
    await abrir(tela);
    tela.clique('Escrever');
    const campo = tela.no('textarea');
    campo.value = 'Aisle, please.';
    const antes = tela.escritas.length;
    await tela.clique('Pausar');
    campo.rolagem = undefined;
    await sair(tela);
    assert.deepEqual(tela.confirmacoes, [pergunta]);
    assert.equal(tela.no('h1').textContent, cena.escuta.pergunta);
    assert.equal(tela.marcado, campo);
    assert.deepEqual(campo.rolagem, { block: 'center' });
    assert.equal(campo.value, 'Aisle, please.');
    assert.deepEqual([tela.escritas.length, tela.rotas], [antes, []]);
    // Os botões voltam a agir, e a segunda resposta sai.
    aceita = true;
    await tela.sair();
    assert.deepEqual([tela.confirmacoes.length, tela.escritas.length, tela.rotas], [2, antes + 1, [['inicio']]]);
  }
});

test('fora da pausa, manter na pergunta de saída não mexe no foco nem na rolagem', async () => {
  const tela = fixture({ decidir: () => false });
  await abrir(tela);
  tela.clique('Escrever');
  const campo = tela.no('textarea');
  campo.value = 'Aisle, please.';
  const ouvir = tela.no('button', 'Devagar');
  ouvir.focus();
  campo.rolagem = undefined;
  await tela.ctx.ir('frases');
  assert.deepEqual([tela.confirmacoes, tela.marcado, campo.rolagem], [[pergunta], ouvir, undefined]);
});

test('durante o salvamento da pausa, nenhum botão nem o voltar agem, e a falha deixa a pausa com o recado', async () => {
  let rede;
  const tela = fixture({ salvar: () => rede?.promise ?? true });
  await abrir(tela);
  const antes = tela.escritas.length;
  await tela.clique('Pausar');
  rede = Promise.withResolvers();
  const saida = tela.clique('Sair e continuar depois');
  await setImmediate();
  const botoes = escolhasDaPausa.map(rotulo => tela.no('button', rotulo));
  assert.deepEqual(botoes.map(no => no.getAttribute('aria-disabled')), Array(4).fill('true'));
  for (const no of botoes) no.click();
  assert.equal(tela.voltar(), true, 'O voltar não sai da conversa no meio do salvamento');
  tela.comecarNoAlto();
  await setImmediate();
  assert.equal(tela.no('h1').textContent, emPausa);
  assert.deepEqual([tela.escritas.length, tela.rotas], [antes + 1, []], 'Um toque, um salvamento');

  rede.resolve(false);
  await saida;
  assert.deepEqual(botoes.map(no => no.getAttribute('aria-disabled')), Array(4).fill('false'));
  const recado = tela.no('p', naoSalvoNaPausa);
  assert.equal(recado.getAttribute('role'), 'status');
  assert.equal(recado.parent.children.indexOf(recado), 0, 'Na pausa, o recado vem antes dos botões');
  assert.deepEqual([tela.no('h1').textContent, tela.rotas], [emPausa, []]);

  rede = Promise.withResolvers();
  const nova = tela.clique('Sair e continuar depois');
  rede.resolve(true);
  await nova;
  const passo = ({ pendentes: { terminal: { quando, ...campos } } }) => campos;
  assert.deepEqual(passo(tela.escritas.at(-1)), passo(tela.escritas.at(-2)), 'O novo toque envia o mesmo passo');
  assert.equal(tela.escritas.length, antes + 2);
  assert.deepEqual(tela.rotas, [['inicio']]);
});

test('o recado de falha ao salvar segue a tela: um texto na pausa, outro na conversa', async t => {
  const textoDoAviso = tela => [...tela.raiz.nos()].findLast(no => no.className === 'erro' && no.texto)?.texto;
  for (const [caminho, retomar] of [
    ['botão', tela => tela.clique('Retomar a conversa')],
    ['voltar do aparelho', tela => tela.voltar()],
    ['“Continuar respondendo”', tela => tela.ctx.ir('frases')]
  ]) await t.test(caminho, async () => {
    let salva = true, aceita = true;
    const tela = fixture({ salvar: () => salva, decidir: () => aceita });
    await abrir(tela);
    await tela.clique('Pausar');
    assert.equal(textoDoAviso(tela), undefined, 'Sem falha, a pausa abre sem recado');
    salva = false;
    await tela.clique('Sair e continuar depois');
    assert.equal(textoDoAviso(tela), naoSalvoNaPausa);
    tela.clique('Retomar a conversa');
    tela.clique('Escrever');
    tela.no('textarea').value = 'Aisle, please.';
    await tela.clique('Pausar');
    assert.equal(textoDoAviso(tela), naoSalvoNaPausa, 'O recado que já estava na tela muda ao pausar');
    aceita = false;
    await retomar(tela);
    assert.equal(tela.no('textarea').value, 'Aisle, please.');
    assert.equal(textoDoAviso(tela), naoSalvoNaConversa);
  });

  await t.test('salvamento que falha com a conversa na tela', async () => {
    const tela = fixture({ salvar: () => false });
    await abrir(tela);
    await setImmediate();
    assert.equal(textoDoAviso(tela), naoSalvoNaConversa);
  });

  await t.test('salvamento que começa na conversa e falha com a pausa aberta', async () => {
    let rede;
    const tela = fixture({ salvar: () => rede?.promise ?? true });
    await abrir(tela);
    tela.alternar('Ajuda para responder');
    rede = Promise.withResolvers();
    tela.alternar('Ver exemplo de resposta');
    await tela.clique('Pausar');
    // O recado e o botão ficam abaixo da janela: se a regra agisse aqui, a página desceria.
    const pausa = comPausa(tela);
    assert.equal(tela.marcado.textContent, emPausa);
    rede.resolve(false);
    await setImmediate();
    assert.equal(textoDoAviso(tela), naoSalvoNaPausa);
    assert.deepEqual([pausa.rolagens, pausa.focos], [[], []], 'Sem toque em “Sair e continuar depois”, nada se move');
    assert.equal(tela.marcado.textContent, emPausa);
  });

  await t.test('outro recado não muda ao pausar nem ao voltar', async () => {
    const tela = fixture({ salvar() { throw new Error('Erro de teste'); } });
    await abrir(tela);
    const outro = 'Não consegui salvar esta tentativa. Você pode tentar de novo.';
    assert.equal(textoDoAviso(tela), outro);
    await tela.clique('Pausar');
    assert.equal(textoDoAviso(tela), outro);
    tela.clique('Retomar a conversa');
    assert.equal(textoDoAviso(tela), outro);
  });
});

// A etapa anterior na vez de responder, de onde saem os caminhos até a mudança de planos e a confirmação.
const vezAnterior = { virada: abrir, confirmacao: naVezDe.virada };
const etapaAnterior = { virada: 'abertura', confirmacao: 'virada' };
const responderAntes = (tela, etapa) => tela.texto(frases[etapaAnterior[etapa]]);
const pausarERetomar = retomar => async (tela, etapa) => {
  await responderAntes(tela, etapa);
  await tela.clique('Pausar');
  retomar(tela);
  return tela;
};
// Cada caminho devolve a tela em que a pessoa vai ouvir, e o que ele grava na conta até o fim da escuta.
const chegadas = {
  'resposta confirmada': [async (tela, etapa) => { await responderAntes(tela, etapa); return tela; },
    etapa => [pendencia(etapa, 1, { modo: 'escrita' })]],
  '“Seguir a conversa”': [async tela => {
    tela.vozes.at(-1).opcoes.aoEnsaio();
    tela.clique('Seguir a conversa');
    await setImmediate();
    return tela;
  }, etapa => [pendencia(etapa, 1, { modo: 'ensaio', ensaiou: true })]],
  '“Pausar” e “Pular esta resposta”': [async tela => {
    await tela.pular();
    await setImmediate();
    return tela;
  }, etapa => [pendencia(etapa, 1, { modo: 'ensaio' })]],
  '“Pausar” antes da vez e “Retomar a conversa”': [pausarERetomar(tela => tela.clique('Retomar a conversa')),
    etapa => [pendencia(etapa, 1, { modo: 'escrita' })]],
  '“Pausar” antes da vez e o voltar do aparelho': [pausarERetomar(tela => {
    assert.equal(tela.voltar(), true);
    tela.comecarNoAlto();
  }), etapa => [pendencia(etapa, 1, { modo: 'escrita' })]],
  'retomada pelo plano': [async (tela, etapa) => {
    await responderAntes(tela, etapa);
    await tela.sair();
    const nova = fixture({ dados: tela.ctx.dados });
    assert.deepEqual(nova.escritas, []);
    return nova;
  }, etapa => [pendencia(etapa, 1, { modo: 'escrita' }), pendencia(etapa, 2, { modo: 'escrita' })]]
};

test('por qualquer caminho de chegada, a escuta traz a vez e a conta recebe o mesmo', async t => {
  let agora;
  t.mock.method(Date, 'now', () => agora++);
  for (const etapa of ['virada', 'confirmacao']) for (const [caminho, [percorrer, gravado]] of Object.entries(chegadas)) {
    agora = 1_800_000_000_000;
    const tela = fixture();
    await vezAnterior[etapa](tela);
    const antes = tela.escritas.length;
    agora = 1_800_000_001_000;
    const chegada = await percorrer(tela, etapa);
    const vez = comVez(chegada);
    assert.equal(vez.suaVez.visivel, false, caminho);
    const naChegada = chegada.escritas.length;
    await chegada.tocar('Ouvir');
    assert.equal(chegada.escritas.length, naChegada, `${etapa}, ${caminho}: o fim da escuta não grava`);
    assert.deepEqual(tela.escritas.slice(antes), gravado(etapa), `${etapa}, ${caminho}`);
    trouxeAVez(chegada, vez, `${etapa}, ${caminho}`);
  }
});

test('“Retomar a conversa” com a vez já à vista fica como antes, e a escuta seguinte não move nada', async t => {
  for (const etapa of ['virada', 'confirmacao']) await t.test(etapa, async () => {
    const tela = fixture();
    await naVezDe[etapa](tela);
    const vez = comVez(tela);
    await tela.clique('Pausar');
    vez.partirDe(0);
    vez.suaVez.rolagem = undefined;
    tela.clique('Retomar a conversa');
    assert.equal(tela.marcado, vez.suaVez);
    assert.deepEqual(vez.suaVez.rolagem, { block: 'center' });
    // O foco sem opções é o de “Retomar a conversa”. A regra do fim da escuta não é chamada.
    assert.deepEqual([vez.rolagens, vez.focos], [[], [[]]]);
    vez.partirDe(1100);
    await tela.tocar('Ouvir novamente');
    semFocoNemRolagem(vez, etapa);
  });
});

// Na pausa, o recado e os botões ganham posição em px do documento. A posição não depende de haver texto no recado.
function comPausa(tela) {
  const janela = tela.doc.defaultView;
  const rolagens = [], focos = [];
  Object.assign(janela, { innerHeight: 720, scrollY: 0, scrollTo(_, topo) { rolagens.push(topo); janela.scrollY = topo; } });
  const [recado, ...botoes] = tela.raiz.querySelector('.pratica-folha').children;
  const posicoes = [[600, 640], [700, 756], [900, 956], [1000, 1056], [1100, 1156]];
  for (const [i, no] of [recado, ...botoes].entries()) {
    const [topo, base] = posicoes[i];
    no.getBoundingClientRect = () => no.visivel
      ? { top: topo - janela.scrollY, bottom: base - janela.scrollY } : { top: 0, bottom: 0 };
    const focar = no.focus;
    no.focus = (...args) => { focos.push(no.textContent); focar.apply(no, args); };
  }
  function partirDe(rolagem) { rolagens.length = focos.length = 0; janela.scrollY = rolagem; }
  return { recado, sair: botoes[1], rolagens, focos, partirDe };
}

const falhasDaConta = {
  'falha de rede': [rede => rede.resolve(false), naoSalvoNaPausa],
  'conta cheia': [rede => rede.reject(new RangeError('Limite de teste')),
    'Sua conta chegou ao limite. Esta tentativa ainda está nesta tela.'],
  'erro ao salvar': [rede => rede.reject(new Error('Erro de teste')),
    'Não consegui salvar esta tentativa. Você pode tentar de novo.']
};

// Abre a pausa com a conta em dia. Daí em diante, a resposta de cada salvamento fica com o teste.
async function pausaComContaRetida(chegar = abrir) {
  let rede;
  const tela = fixture({ salvar: () => rede?.promise ?? true, comVolta: true });
  await chegar(tela);
  await tela.clique('Pausar');
  const pausa = comPausa(tela);
  function tocarEmSair(partida = 0) {
    rede = Promise.withResolvers();
    const saida = tela.clique('Sair e continuar depois');
    pausa.partirDe(partida);
    return { rede, saida };
  }
  return { tela, pausa, tocarEmSair };
}

test('a falha de “Sair e continuar depois” traz o recado e o botão para a janela, sem mexer no foco', async t => {
  for (const [falha, [responder, texto]] of Object.entries(falhasDaConta)) {
    // Do alto, a página desce até o botão caber: 956 + 12 - 720. De abaixo, sobe até o recado ficar a 8 px do topo.
    for (const [ponto, partida, alvo] of [['do alto', 0, 248], ['de abaixo do trecho', 1000, 592]]) {
      await t.test(`${falha}, partindo ${ponto}`, async () => {
        const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
        const antes = tela.escritas.length;
        const { rede, saida } = tocarEmSair(partida);
        responder(rede);
        await saida;
        assert.equal(pausa.recado.textContent, texto);
        assert.deepEqual(pausa.rolagens, [alvo]);
        assert.deepEqual(pausa.focos, []);
        assert.equal(tela.marcado, pausa.sair);
        assert.deepEqual([tela.escritas.length, tela.rotas], [antes + 1, []]);
      });
    }
  }

  await t.test('antes da vez de responder', async () => {
    const { pausa, tocarEmSair } = await pausaComContaRetida(async () => {});
    const { rede, saida } = tocarEmSair();
    rede.resolve(false);
    await saida;
    assert.deepEqual(pausa.rolagens, [248]);
  });
});

test('a falha na pausa com o Menu aberto não rola nem muda o foco', async t => {
  for (const [falha, [responder, texto]] of Object.entries(falhasDaConta)) await t.test(falha, async () => {
    const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
    const { resumo, abrir: abrirMenu } = comMenu(tela);
    const { rede, saida } = tocarEmSair();
    abrirMenu();
    responder(rede);
    await saida;
    assert.equal(pausa.recado.textContent, texto);
    assert.deepEqual([pausa.rolagens, pausa.focos], [[], []]);
    assert.equal(tela.marcado, resumo);
  });

  await t.test('o Menu é lido quando a conta responde, e não no toque', async () => {
    const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
    const { menu, abrir: abrirMenu } = comMenu(tela);
    abrirMenu();
    const { rede, saida } = tocarEmSair();
    // O envio já saiu quando o Menu se fecha.
    await setImmediate();
    menu.open = false;
    rede.resolve(false);
    await saida;
    assert.deepEqual(pausa.rolagens, [248]);
  });
});

test('sem falha dentro da pausa aberta, a regra não é chamada', async t => {
  await t.test('pausa aberta depois de uma falha anterior', async () => {
    const tela = fixture({ salvar: () => false });
    await abrir(tela);
    await setImmediate();
    const janela = tela.doc.defaultView, rolagens = [];
    Object.assign(janela, { innerHeight: 720, scrollY: 0, scrollTo(_, topo) { rolagens.push(topo); janela.scrollY = topo; } });
    // O recado já existe, e os botões da pausa nascem no toque. Os dois ganham posição abaixo da janela.
    tela.no('p', naoSalvoNaConversa).getBoundingClientRect = () => ({ top: 600, bottom: 640 });
    const criar = tela.doc.createElement;
    tela.doc.createElement = tag => Object.assign(criar(tag), {
      getBoundingClientRect() {
        return this.textContent === 'Sair e continuar depois' ? { top: 900, bottom: 956 } : { top: 0, bottom: 0 };
      }
    });
    await tela.clique('Pausar');
    assert.ok(tela.no('p', naoSalvoNaPausa));
    assert.deepEqual(rolagens, [0], 'A pausa abre no alto, e a página fica lá');
  });

  await t.test('salvamento que dá certo', async () => {
    const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
    const { rede, saida } = tocarEmSair();
    rede.resolve(true);
    await saida;
    assert.deepEqual([pausa.rolagens, pausa.focos, tela.rotas], [[], [], [['inicio']]]);
  });

  await t.test('salvamento que dá certo depois de uma falha', async () => {
    const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
    const falha = tocarEmSair();
    falha.rede.resolve(false);
    await falha.saida;
    const { rede, saida } = tocarEmSair(1000);
    rede.resolve(true);
    await saida;
    assert.deepEqual([pausa.rolagens, pausa.focos, tela.rotas], [[], [], [['inicio']]]);
  });

  await t.test('a conta já tem o passo quando o envio volta sem confirmação, e não há recado', async () => {
    const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
    const { rede, saida } = tocarEmSair();
    await setImmediate();
    tela.publicar();
    rede.resolve(false);
    await saida;
    assert.equal(pausa.recado.textContent, '');
    assert.deepEqual([pausa.rolagens, pausa.focos], [[], []]);
  });

  await t.test('a tela sai durante o salvamento', async () => {
    const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
    const { rede, saida } = tocarEmSair();
    tela.desmontar();
    rede.resolve(false);
    await saida;
    assert.deepEqual([pausa.rolagens, pausa.focos, tela.rotas], [[], [], []]);
  });
});

// Com `raiz.hidden`, como no aplicativo escondido, nada tem tamanho nem recebe foco. Quem chama a volta é o ciclo.
async function falharEscondido({ tela, pausa, tocarEmSair }, responder = rede => rede.resolve(false)) {
  const { rede, saida } = tocarEmSair();
  tela.raiz.hidden = true;
  responder(rede);
  await saida;
  assert.deepEqual([pausa.rolagens, pausa.focos], [[], []], 'Escondida, a página fica parada');
}
function reaparecer({ tela, pausa }, rolagem = 0, escondida = false) {
  tela.raiz.hidden = escondida;
  pausa.partirDe(rolagem);
  tela.reaparecer();
  assert.deepEqual(pausa.focos, [], 'A volta não muda o foco');
  return [...pausa.rolagens];
}

test('a falha de “Sair e continuar depois” que chega com o aplicativo escondido vem à janela na volta, uma vez', async t => {
  for (const [falha, [responder, texto]] of Object.entries(falhasDaConta)) {
    for (const [ponto, rolagem, esperadas] of [
      ['recado e botão abaixo da janela', 0, [248]],
      ['recado e botão acima da janela', 1000, [592]],
      ['só o botão cortado', 200, [248]],
      ['só o recado cortado', 620, [592]],
      ['trecho inteiro na janela', 300, []]
    ]) await t.test(`${falha}, ${ponto}`, async () => {
      const volta = await pausaComContaRetida();
      await falharEscondido(volta, responder);
      assert.equal(volta.pausa.recado.textContent, texto);
      assert.deepEqual(reaparecer(volta, rolagem), esperadas);
      assert.deepEqual(reaparecer(volta), [], 'A segunda volta não move a página');
      assert.equal(volta.tela.marcado, volta.pausa.sair);
      assert.deepEqual(volta.tela.rotas, []);
    });
  }
});

test('uma escrita anterior com o mesmo conteúdo, confirmada depois do toque, não tira o recado da falha', async () => {
  const redes = [];
  const tela = fixture({ salvar: () => {
    redes.push(Promise.withResolvers());
    return redes.at(-1).promise;
  } });
  await abrir(tela);
  await tela.clique('Pausar');
  const pausa = comPausa(tela);
  const saida = tela.clique('Sair e continuar depois');
  await setImmediate();
  const [anterior, doToque] = tela.escritas.slice(-2).map(({ pendentes }) => pendentes.terminal);
  assert.ok(doToque.quando > anterior.quando);
  assert.deepEqual({ ...doToque, quando: anterior.quando }, anterior, 'Os dois passos só diferem no instante');
  assert.equal(tela.ctx.confirmados.pendentes, undefined, 'No toque, a escrita anterior ainda está a caminho');
  pausa.partirDe(0);
  tela.publicar({ pendentes: { terminal: anterior } });
  redes.at(-1).resolve(false);
  await saida;
  assert.equal(pausa.recado.textContent, naoSalvoNaPausa);
  assert.deepEqual(pausa.rolagens, [248]);
  tela.publicar();
  assert.equal(pausa.recado.textContent, '');
});

test('a confirmação de um toque anterior não tira o recado de outra falha', async t => {
  for (const falha of ['conta cheia', 'erro ao salvar']) await t.test(falha, async () => {
    const [responder, texto] = falhasDaConta[falha];
    const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
    const primeira = tocarEmSair();
    primeira.rede.resolve(false);
    await primeira.saida;
    const passo = tela.ctx.dados;
    const { rede, saida } = tocarEmSair();
    responder(rede);
    await saida;
    tela.publicar(passo);
    assert.equal(pausa.recado.textContent, texto);
  });
});

test('a confirmação do próprio passo não tira o recado de um erro ao salvar', async () => {
  const [responder, texto] = falhasDaConta['erro ao salvar'];
  const { tela, pausa, tocarEmSair } = await pausaComContaRetida();
  const { rede, saida } = tocarEmSair();
  responder(rede);
  await saida;
  tela.publicar();
  assert.equal(pausa.recado.textContent, texto);
});

test('o recado fica quando o passo que falhou é igual ao que a conta já tinha', async t => {
  const agora = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => agora);
  const antes = fixture();
  await antes.sair();
  const persistidos = antes.ctx.confirmados;
  // Com a conversa encerrada na fila, os dados já não têm a pausa que a conta guarda.
  const tela = fixture({ dados: {}, persistidos, salvar: () => false });
  await tela.sair();
  assert.deepEqual(tela.escritas.at(-1).pendentes, persistidos.pendentes);
  assert.ok(tela.no('p', naoSalvoNaPausa));
});

test('a volta que ainda não mostra a pausa guarda a falha para a seguinte', async () => {
  const volta = await pausaComContaRetida();
  await falharEscondido(volta);
  assert.deepEqual(reaparecer(volta, 0, true), []);
  assert.deepEqual(reaparecer(volta), [248]);
  assert.deepEqual(reaparecer(volta), []);
});

// O aplicativo fecha o Menu quando esconde a tela. Os dois casos provam só a condição da pausa, sem o aplicativo.
test('na volta, o Menu aberto deixa a página parada e encerra a espera', async t => {
  await t.test('aberto na volta', async () => {
    const volta = await pausaComContaRetida();
    const { menu } = comMenu(volta.tela);
    await falharEscondido(volta);
    menu.open = true;
    assert.deepEqual(reaparecer(volta), []);
    menu.open = false;
    assert.deepEqual(reaparecer(volta), []);
  });

  await t.test('aberto só quando a falha chega', async () => {
    const volta = await pausaComContaRetida();
    const { menu } = comMenu(volta.tela);
    menu.open = true;
    await falharEscondido(volta);
    menu.open = false;
    assert.deepEqual(reaparecer(volta), [248]);
  });
});

test('a falha escondida que já não vale não move a página na volta', async t => {
  await t.test('a pessoa retomou a conversa', async () => {
    const volta = await pausaComContaRetida();
    await falharEscondido(volta);
    volta.tela.raiz.hidden = false;
    volta.tela.clique('Retomar a conversa');
    assert.equal(volta.pausa.recado.textContent, naoSalvoNaConversa);
    assert.deepEqual(reaparecer(volta, 1000), []);
  });

  await t.test('a pessoa retomou e pausou de novo', async () => {
    const { tela, ...volta } = await pausaComContaRetida();
    await falharEscondido({ tela, ...volta });
    tela.raiz.hidden = false;
    tela.clique('Retomar a conversa');
    await tela.clique('Pausar');
    const pausa = comPausa(tela);
    assert.equal(pausa.recado.textContent, naoSalvoNaPausa);
    assert.deepEqual(reaparecer({ tela, pausa }, 1000), []);
  });

  await t.test('a conta confirmou o passo, e o recado saiu', async () => {
    const volta = await pausaComContaRetida();
    await falharEscondido(volta);
    volta.tela.confirmar();
    assert.equal(volta.pausa.recado.textContent, naoSalvoNaPausa, 'O recado ainda está na tela quando a volta começa');
    assert.deepEqual(reaparecer(volta), []);
    assert.equal(volta.pausa.recado.textContent, '');
    volta.tela.publicar();
    assert.deepEqual([volta.pausa.rolagens, volta.pausa.recado.textContent], [[], ''], 'A confirmação depois não muda nada');
    assert.deepEqual(reaparecer(volta), [], 'A segunda volta não move a página');
    assert.equal(volta.tela.marcado, volta.pausa.sair);
    assert.deepEqual(volta.tela.rotas, []);
  });

  for (const [caso, ok, naChegada, rotas] of [
    ['o salvamento seguinte deu certo', true, [], [['inicio']]],
    ['o salvamento seguinte falhou à vista', false, [248], []]
  ]) await t.test(caso, async () => {
    const volta = await pausaComContaRetida();
    await falharEscondido(volta);
    volta.tela.raiz.hidden = false;
    const { rede, saida } = volta.tocarEmSair();
    rede.resolve(ok);
    await saida;
    assert.deepEqual([volta.pausa.rolagens, volta.tela.rotas], [naChegada, rotas]);
    assert.deepEqual(reaparecer(volta), []);
  });
});

test('sem falha escondida na pausa, a volta não move a página', async t => {
  for (const comMenuAberto of [false, true]) {
    await t.test(`falha vista antes de esconder${comMenuAberto ? ', com o Menu aberto' : ''}`, async () => {
      const volta = await pausaComContaRetida();
      const { menu } = comMenu(volta.tela);
      const { rede, saida } = volta.tocarEmSair();
      menu.open = comMenuAberto;
      rede.resolve(false);
      await saida;
      assert.deepEqual(volta.pausa.rolagens, comMenuAberto ? [] : [248]);
      menu.open = false;
      assert.deepEqual(reaparecer(volta), []);
    });
  }

  await t.test('salvamento que dá certo escondido', async () => {
    const volta = await pausaComContaRetida();
    await falharEscondido(volta, rede => rede.resolve(true));
    assert.deepEqual(volta.tela.rotas, [['inicio']]);
    assert.deepEqual(reaparecer(volta), []);
  });
});

// A frase sai para a conta, e a resposta fica retida até o teste soltar.
function comFraseRetida() {
  const rede = Promise.withResolvers(), guardados = [];
  const tela = fixture({ guardar: fala => { guardados.push(fala); return rede.promise; } });
  return { rede, guardados, tela };
}
const recusas = { 'a conta recusa': rede => rede.resolve(false), 'o envio falha': rede => rede.reject(new Error('Erro de teste')) };

test('o recado de “Guardar frase” que chega com a pausa aberta não se perde', async t => {
  const origens = {
    'da fala': async tela => tela.no('button', 'Guardar frase'),
    'do exemplo': async tela => {
      tela.apoiar('Ver exemplo de resposta');
      await setImmediate();
      return guardarDoExemplo(tela).controle;
    }
  };
  const voltas = { botão: tela => tela.clique('Retomar a conversa'), 'voltar do aparelho': tela => tela.voltar() };
  const respostas = { 'a conta confirma': rede => rede.resolve(true), ...recusas };
  for (const [origem, achar] of Object.entries(origens)) for (const [volta, voltar] of Object.entries(voltas)) {
    for (const [caso, soltar] of Object.entries(respostas)) await t.test(`${origem}, ${caso}, ${volta}`, async () => {
      const { rede, guardados, tela } = comFraseRetida();
      await abrir(tela);
      const controle = await achar(tela), lugar = guardaDaFrase(tela);
      const espera = controle.click();
      await tela.clique('Pausar');
      assert.equal(controle.getAttribute('aria-disabled'), 'true');
      soltar(rede);
      await espera;
      const confirmou = caso === 'a conta confirma';
      const avisos = confirmou ? [] : ['A frase ainda não foi guardada.'];
      assert.equal(tela.no('h1').textContent, emPausa);
      assert.deepEqual(tela.avisos, avisos);
      voltar(tela);
      assert.equal(guardaDaFrase(tela), lugar, 'O recado volta no lugar de sempre');
      assert.equal(lugar.textContent, confirmou ? 'Frase guardada.' : '');
      assert.deepEqual(tela.avisos, avisos, 'A volta não repete o aviso');
      assert.equal(guardados.length, 1);
      assert.equal(controle.getAttribute('aria-disabled'), 'false');
    });
  }
});

test('quem deixa a conversa com a pausa aberta não recebe recado da frase', async t => {
  for (const [saida, sair] of Object.entries({
    'pelo plano': async tela => { await tela.clique('Sair e continuar depois'); tela.desmontar(); },
    'por outra aba': async tela => { await tela.ctx.ir('frases'); tela.desmontar(); },
    'com a tela desmontada': async tela => tela.controle.abort()
  })) for (const [caso, soltar] of Object.entries({ 'a conta confirma': rede => rede.resolve(true), ...recusas })) {
    await t.test(`${saida}, ${caso}`, async () => {
      const { rede, guardados, tela } = comFraseRetida();
      await abrir(tela);
      const lugar = guardaDaFrase(tela);
      const espera = tela.clique('Guardar frase');
      await tela.clique('Pausar');
      await sair(tela);
      assert.equal(tela.raiz.children.length, 0);
      soltar(rede);
      await espera;
      assert.deepEqual([tela.avisos, lugar.textContent, guardados.length], [[], '', 1]);
    });
  }
});

test('a frase de uma etapa que já passou não deixa recado na pausa da etapa seguinte', async t => {
  for (const [caso, soltar] of Object.entries({ 'a conta confirma': rede => rede.resolve(true), ...recusas })) {
    await t.test(caso, async () => {
      const { rede, tela } = comFraseRetida();
      await abrir(tela);
      const espera = tela.clique('Guardar frase');
      await tela.clique('Pausar');
      tela.clique('Pular esta resposta');
      await tela.tocar('Ouvir');
      await tela.clique('Pausar');
      soltar(rede);
      await espera;
      tela.clique('Retomar a conversa');
      assert.equal(tela.no('h1').textContent, 'Mudança de planos');
      assert.deepEqual([tela.avisos, guardaDaFrase(tela).textContent], [[], '']);
    });
  }
});

test('com a pergunta da saída aberta, um segundo toque não volta à resposta nem grava', async () => {
  const resposta = Promise.withResolvers();
  let perguntas = 0;
  // Como no app, a segunda pergunta não abre e vale como manter.
  const tela = fixture({ decidir: () => perguntas++ ? false : resposta.promise });
  await abrir(tela);
  tela.clique('Escrever');
  tela.no('textarea').value = 'Aisle, please.';
  await tela.clique('Pausar');
  const antes = tela.escritas.length;
  const saida = tela.clique('Sair e continuar depois');
  await tela.clique('Sair e continuar depois');
  assert.equal(tela.no('h1').textContent, emPausa);
  resposta.resolve(true);
  await saida;
  assert.deepEqual([perguntas, tela.escritas.length, tela.rotas], [1, antes + 1, [['inicio']]]);
});

for (const [momento, manter] of [['gravação em curso', 'Continuar gravando'], ['gravação pronta', 'Voltar à gravação']]) {
  test(`“Pausar” com ${momento} pergunta antes, e só o descarte desliga o gravador e abre a pausa`, async t => {
    const voz = aparelho(t);
    let aceita = false;
    const tela = fixture({ gravadorReal: true, decidir: () => aceita });
    await abrir(tela);
    tela.clique('Escrever');
    tela.no('textarea').value = 'Near the window';
    await acionar(tela, 'Gravar minha resposta');
    if (momento === 'gravação pronta') await acionar(tela, 'Parar gravação');
    const antes = tela.visivel, escritas = tela.escritas.length, paradas = voz.trilhas[0].paradas;
    await tela.clique('Pausar');
    assert.deepEqual(tela.confirmacoes, [{ ...perguntaDaGravacao, manter }]);
    assert.equal(tela.visivel, antes, 'Manter não muda nada');
    assert.equal(voz.trilhas[0].paradas, paradas);

    aceita = true;
    await tela.clique('Pausar');
    assert.equal(tela.no('h1').textContent, emPausa);
    assert.equal(voz.trilhas[0].paradas, 1);
    assert.equal(voz.gravadores[0].state, 'inactive');
    assert.deepEqual(controles(tela), escolhasDaPausa);
    assert.equal(tela.escritas.length, escritas);
    tela.clique('Retomar a conversa');
    await setImmediate();
    for (const rotulo of ['Parar gravação', 'Ouvir minha gravação']) assert.equal(tela.no('button', rotulo, false), undefined);
    assert.ok(tela.no('button', 'Gravar minha resposta'));
    assert.equal(tela.no('textarea').value, 'Near the window', 'O texto escrito fica');
  });
}

test('sem gravação pendente, a pausa guarda o recado do gravador', async t => {
  const permissao = Promise.reject(new DOMException('Acesso negado.', 'NotAllowedError'));
  permissao.catch(() => {});
  aparelho(t, { permissao });
  const tela = fixture({ gravadorReal: true });
  await abrir(tela);
  await acionar(tela, 'Gravar minha resposta');
  const recadoDaVoz = aviso(tela).textContent;
  assert.match(recadoDaVoz, /O microfone está bloqueado/);
  await tela.clique('Pausar');
  assert.deepEqual(tela.confirmacoes, []);
  tela.clique('Retomar a conversa');
  assert.equal(aviso(tela).textContent, recadoDaVoz);
});

test('depois de “Só praticar, sem enviar”, “Seguir a conversa” vem com o recado, o foco e o trecho à vista', async t => {
  aparelho(t);
  const tela = fixture({ gravadorReal: true });
  await abrir(tela);
  const seguir = tela.no('button', 'Seguir a conversa', false);
  assert.equal(seguir.visivel, false);
  const janela = tela.doc.defaultView, rolagens = [], focos = [];
  Object.assign(janela, { innerHeight: 720, scrollY: 0, scrollTo(_, topo) { rolagens.push(topo); janela.scrollY = topo; } });
  tela.no('h2', 'Sua vez').getBoundingClientRect = () => ({ top: 700 - janela.scrollY, bottom: 730 - janela.scrollY });
  const { focus } = seguir;
  seguir.focus = (...args) => { focos.push(args); focus.call(seguir); };
  const criar = tela.doc.createElement;
  // O gravador refaz o botão ao voltar ao início.
  tela.doc.createElement = tag => Object.assign(criar(tag), {
    getBoundingClientRect() {
      return this.textContent === 'Gravar minha resposta' ? { top: 900 - janela.scrollY, bottom: 956 - janela.scrollY } : { top: 0, bottom: 0 };
    }
  });
  await acionar(tela, 'Gravar minha resposta');
  assert.equal(seguir.visivel, false);
  await acionar(tela, 'Parar gravação');
  rolagens.length = janela.scrollY = 0;
  await acionar(tela, 'Só praticar, sem enviar');

  const recado = tela.no('p', ensaioFeito);
  assert.equal(recado.getAttribute('role'), 'status');
  const irmaos = recado.parent.children;
  assert.equal(irmaos[irmaos.indexOf(recado) + 1], seguir.parent, 'O botão vem logo abaixo do recado');
  assert.equal(seguir.className, 'apoio');
  assert.equal(tela.marcado, seguir);
  assert.deepEqual(focos, [[{ preventScroll: true }]]);
  // “Gravar minha resposta” termina em 956. Com 12 px de folga, a página desce 248.
  assert.deepEqual(rolagens, [248]);
  // Com “Sua vez” acima da janela, a página sobe até o título parar 8 px abaixo do topo.
  await acionar(tela, 'Gravar minha resposta');
  await acionar(tela, 'Parar gravação');
  rolagens.length = 0;
  janela.scrollY = 800;
  await acionar(tela, 'Só praticar, sem enviar');
  assert.deepEqual(rolagens, [692]);

  await acionar(tela, 'Gravar minha resposta');
  assert.equal(seguir.visivel, false, 'Com gravação pendente, o botão some');
  await acionar(tela, 'Descartar gravação');
  assert.equal(seguir.visivel, true, 'O recado ainda vale, e o botão volta com ele');
  await tela.clique('Pausar');
  tela.clique('Retomar a conversa');
  assert.ok(seguir.visivel, 'A pausa devolve o recado e o botão');
  await tela.texto('A seat, please.');
  assert.match(tela.marcado.textContent, /Não consegui reconhecer/);
  assert.equal(seguir.visivel, false, 'Quando o recado muda, o botão some');
});

test('“Seguir a conversa” grava o mesmo que “Continuar sem avaliação” gravava, nas três etapas', async t => {
  let agora;
  t.mock.method(Date, 'now', () => agora++);
  for (const [etapa, esperado] of [
    ['abertura', pendencia('virada', 1, { modo: 'ensaio', ensaiou: true })],
    ['virada', pendencia('confirmacao', 1, { modo: 'ensaio', ensaiou: true })],
    ['confirmacao', semCombinado({ modo: 'ensaio', ensaiou: true })]
  ]) {
    agora = 1_800_000_000_000;
    const tela = fixture();
    await naVezDe[etapa](tela);
    tela.vozes.at(-1).opcoes.aoEnsaio();
    const antes = tela.escritas.length;
    agora = 1_800_000_001_000;
    tela.clique('Seguir a conversa');
    await setImmediate();
    assert.deepEqual(tela.escritas.slice(antes), [esperado], etapa);
    assert.equal(tela.no('h1').textContent, tituloSeguinte[etapa]);
  }
});

test('a página desmontada com a pausa aberta não volta à tela quando a pergunta se fecha', async () => {
  const resposta = Promise.withResolvers();
  const tela = fixture({ decidir: () => resposta.promise });
  await abrir(tela);
  tela.clique('Escrever');
  const campo = tela.no('textarea');
  campo.value = 'Aisle, please.';
  await tela.clique('Pausar');
  const [painel] = tela.raiz.children;
  const saida = tela.clique('Sair e continuar depois');
  tela.desmontar();
  resposta.resolve(false);
  await saida;
  assert.deepEqual([painel.children.length, tela.raiz.children.length, campo.value, tela.rotas], [0, 0, '', []]);
});
