import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { resumir } from '../public/evolucao.js';
import { abrirSessao } from '../public/sessao.js';
import { ajuda, frases, progresso } from '../public/perfil-ui.js';

class No extends EventTarget {
  constructor(tag, doc) {
    super();
    this.tagName = tag;
    this.ownerDocument = doc;
    this.children = [];
    this.atributos = new Map();
    this.hidden = false;
    this.texto = '';
  }

  get textContent() { return this.texto + this.children.map(no => no.textContent).join(''); }
  set textContent(valor) { this.texto = String(valor); this.replaceChildren(); }
  get childElementCount() { return this.children.length; }
  set innerHTML(_) { assert.fail('O componente deve criar nós e usar texto literal.'); }

  append(...nos) {
    for (const no of nos) {
      no.remove();
      no.pai = this;
      this.children.push(no);
    }
  }

  replaceChildren(...nos) {
    for (const no of [...this.children]) no.remove();
    this.append(...nos);
  }

  remove() {
    if (!this.pai) return;
    this.pai.children.splice(this.pai.children.indexOf(this), 1);
    this.pai = null;
  }

  contains(outro) {
    return this === outro || this.children.some(no => no.contains(outro));
  }

  setAttribute(nome, valor) { this.atributos.set(nome, valor); }
  getAttribute(nome) { return this.atributos.get(nome); }
  focus() { this.ownerDocument.activeElement = this; }
  click() { this.dispatchEvent(new Event('click')); }
}

const aeroporto = { id: 'aeroporto', titulo: 'No aeroporto', habilidade: 'transporte', versao: 1,
  abertura: { en: 'Would you like the aisle?', pt: 'Você prefere o corredor?' },
  virada: { en: 'The front row is full.', pt: 'A primeira fila está cheia.' },
  confirmacao: { en: 'Is seat twenty acceptable?', pt: 'O assento vinte serve?' },
  exemplo: { en: 'The aisle, please.', pt: 'No corredor, por favor.' } };
const cafe = { id: 'cafe', titulo: 'Café', habilidade: 'combinar', versao: 1,
  abertura: { en: 'Can you meet after lunch?', pt: 'Podemos nos encontrar depois do almoço?' } };
const livro = { id: 'livro', titulo: 'Livraria', habilidade: 'comprar', versao: 1 };
const cenas = [aeroporto, cafe, livro];
const habilidades = [
  { id: 'transporte', titulo: 'Usar transporte' },
  { id: 'combinar', titulo: 'Combinar horários' },
  { id: 'comprar', titulo: 'Pedir e comprar' }
];
const primeira = { id: 'a', origem: 'aeroporto', ...aeroporto.abertura };
const segunda = { id: 'b', origem: 'legado', en: 'Would you like tea?', pt: 'Você gostaria de chá?' };

function ambiente(iniciais = {}, opcoes = {}) {
  const doc = new EventTarget();
  doc.createElement = tag => new No(tag, doc);
  const raiz = doc.createElement('main');
  const controle = new AbortController();
  const chamadas = { audio: [], parar: 0, writes: [], navega: [], resumos: [] };
  let confirmados = iniciais;
  let dados = iniciais;
  let aoConfirmar, desmontar;

  function confirmar(atual) {
    confirmados = atual;
    aoConfirmar?.();
  }

  const ctx = {
    raiz, cenas: opcoes.cenas ?? cenas, habilidades, signal: controle.signal,
    get dados() { return structuredClone(dados); },
    get confirmados() { return structuredClone(confirmados); },
    aoConfirmarDados(fn) { aoConfirmar = fn; },
    ir(...args) { chamadas.navega.push(args); },
    resumir(...args) {
      chamadas.resumos.push(args);
      return (opcoes.resumir ?? resumir)(...args);
    },
    falar(...args) {
      chamadas.audio.push(args);
      return opcoes.falar ? opcoes.falar(...args) : Promise.resolve(true);
    },
    pararAudio() { chamadas.parar++; },
    salvar(atual) {
      chamadas.writes.push(atual);
      dados = atual;
      if (opcoes.salvar) return opcoes.salvar(atual);
      confirmar(atual);
      return Promise.resolve(true);
    }
  };

  function* elementos(no = raiz) {
    yield no;
    for (const filho of no.children) yield* elementos(filho);
  }

  function visiveis(tag) {
    return [...elementos()].filter(no => no.tagName === tag && visivel(no));
  }

  function encontrar(tag, texto, onde = raiz) {
    const no = [...elementos(onde)].find(no => no.tagName === tag && no.textContent === texto);
    assert.ok(no, `Elemento ausente <${tag}> ${texto}`);
    return no;
  }

  return {
    ctx, doc, chamadas, controle, encontrar, visiveis, confirmar,
    atualizarFila: atual => { dados = atual; },
    montar(tela) { desmontar = tela(ctx); },
    desmontar() { desmontar(); },
    get texto() { return raiz.textContent; }
  };
}

function visivel(no) {
  return !no.hidden && (!no.pai || visivel(no.pai));
}

function pressionar(doc, no, tecla) {
  assert.equal(doc.activeElement, no);
  assert.equal(no.tagName, 'button');
  assert.equal(no.type, 'button');
  assert.equal(visivel(no), true);
  assert.ok(['Enter', ' '].includes(tecla));
  no.click();
}

test('oriente a guardar em conta vazia e exiba apenas as frases confirmadas', () => {
  const pagina = ambiente();
  pagina.atualizarFila({ frases: [primeira] });
  pagina.montar(frases);

  const titulo = pagina.encontrar('h1', 'Minhas frases');
  assert.equal(pagina.doc.activeElement, titulo);
  assert.equal(titulo.tabIndex, -1);
  assert.match(pagina.texto, /Durante uma conversa, toque em “Guardar frase”/);
  assert.equal(pagina.visiveis('h2').length, 0);
  pagina.encontrar('button', 'Escolher uma conversa').click();
  assert.deepEqual(pagina.chamadas.navega, [['catalogo']]);

  pagina.confirmar({ frases: [primeira, { id: 'parcial' }] });
  assert.deepEqual(pagina.visiveis('h2').map(no => no.textContent), [primeira.en]);
  assert.equal(pagina.visiveis('button').some(no => no.textContent === 'Escolher uma conversa'), false);
  assert.equal(pagina.doc.activeElement, titulo);

  pagina.confirmar({ frases: [] });
  assert.equal(pagina.visiveis('h2').length, 0);
  assert.equal(pagina.visiveis('button').filter(no => no.textContent === 'Escolher uma conversa').length, 1);
});

test('lista 128 frases, mantém texto literal e abre a prática livre com a frase inteira', () => {
  const referencia = 'Compare os sinais <b> & > no texto.';
  const longa = { id: 'longa', en: '<long-word>'.repeat(36), pt: referencia.repeat(11) };
  const lista = [longa, ...Array.from({ length: 127 }, (_, i) => ({ ...segunda, id: 'l' + i, en: 'Line ' + i }))];
  const pagina = ambiente({ frases: lista });

  pagina.montar(frases);
  assert.equal(pagina.visiveis('h2').length, 128);
  assert.equal(pagina.visiveis('p').some(no => no.className === 'perfil-origem'), false);
  const ingles = pagina.encontrar('h2', longa.en);
  assert.equal(ingles.lang, 'en');
  assert.equal(ingles.children.length, 0);
  assert.equal(pagina.encontrar('h2', 'Line 126').textContent, 'Line 126');
  const traducao = pagina.encontrar('p', longa.pt);
  assert.equal(traducao.children.length, 0);
  assert.equal(visivel(traducao), false);
  assert.equal(pagina.visiveis('button').filter(no => no.textContent === 'Mostrar tradução').length, 128);

  const controle = pagina.encontrar('button', 'Mostrar tradução', ingles.pai);
  assert.equal(controle.getAttribute('aria-expanded'), 'false');
  controle.focus();
  pressionar(pagina.doc, controle, 'Enter');
  assert.equal(controle.getAttribute('aria-expanded'), 'true');
  assert.equal(controle.textContent, 'Ocultar tradução');
  assert.equal(visivel(traducao), true);
  pressionar(pagina.doc, controle, ' ');
  assert.equal(controle.getAttribute('aria-expanded'), 'false');
  assert.equal(controle.textContent, 'Mostrar tradução');
  assert.equal(visivel(traducao), false);
  assert.equal(pagina.doc.activeElement, controle);

  const reusar = pagina.encontrar('button', 'Usar em uma conversa', ingles.pai);
  reusar.focus();
  pressionar(pagina.doc, reusar, 'Enter');
  assert.deepEqual(pagina.chamadas.navega, [['livre', longa.en]]);
  assert.deepEqual(pagina.chamadas.writes, []);
});

test('usa MP3 apenas para o inglês exato, em qualquer etapa e nas duas velocidades', async () => {
  const gravadas = ['abertura', 'virada', 'confirmacao', 'exemplo'].map(etapa =>
    ({ ...aeroporto[etapa], id: etapa, origem: 'livre' }));
  const parecida = { ...primeira, id: 'parecida', en: primeira.en.replace('?', '.') };
  const registro = { ...segunda, id: 'novo', origem: 'aeroporto' };
  const pagina = ambiente({ frases: [...gravadas, parecida, registro] });
  pagina.montar(frases);
  for (const frase of gravadas) {
    const cartao = pagina.encontrar('h2', frase.en).pai;
    for (const [rotulo, lento] of [['Ouvir', false], ['Devagar', true]]) {
      const controle = pagina.encontrar('button', rotulo, cartao);
      controle.click();
      assert.equal(controle.textContent, 'Parar áudio');
      assert.deepEqual(pagina.chamadas.audio.at(-1), [frase, lento, '/audio/cenas/aeroporto-' + frase.id + '.mp3']);
      await setImmediate();
      assert.equal(controle.textContent, rotulo);
    }
  }
  for (const frase of [parecida, registro]) {
    const cartao = pagina.encontrar('h2', frase.en).pai;
    pagina.encontrar('button', 'Ouvir', cartao).click();
    assert.deepEqual(pagina.chamadas.audio.at(-1), [frase, false, '']);
    await setImmediate();
  }
  assert.equal(pagina.chamadas.parar, 0);
  assert.doesNotMatch(pagina.texto, /Áudio indisponível/);
});

test('prioriza o catálogo novo e encontra áudio legado pelo texto, sem deduzir pelo identificador', async () => {
  const importada = { ...segunda, id: 'legado-frase-7' };
  const divergente = { ...segunda, id: 'legado-frase-1', en: 'Would you like tea now?' };
  const pagina = ambiente({ frases: [primeira, importada, divergente] });
  pagina.ctx.falasLegadas = [[primeira.en, primeira.pt], [importada.en, importada.pt]];
  pagina.montar(frases);
  for (const [frase, arquivo] of [[primeira, '/audio/cenas/aeroporto-abertura.mp3'],
    [importada, '/audio/1.mp3'], [divergente, '']]) {
    const item = pagina.encontrar('h2', frase.en).pai;
    pagina.encontrar('button', 'Ouvir', item).click();
    assert.deepEqual(pagina.chamadas.audio.at(-1), [frase, false, arquivo]);
    await setImmediate();
  }
});

test('parar ou trocar o áudio conserva o controle certo e ignora resultados antigos', async () => {
  const a = Promise.withResolvers();
  const b = Promise.withResolvers();
  const c = Promise.withResolvers();
  const pedidos = [a.promise, b.promise, c.promise];
  const pagina = ambiente({ frases: [primeira, segunda] }, { falar: () => pedidos.shift() });
  pagina.montar(frases);
  const cartao1 = pagina.encontrar('h2', primeira.en).pai;
  const cartao2 = pagina.encontrar('h2', segunda.en).pai;
  assert.equal(pagina.encontrar('p', 'No aeroporto', cartao1).className, 'perfil-origem');
  const ouvir = pagina.encontrar('button', 'Ouvir', cartao1);
  const lento = pagina.encontrar('button', 'Devagar', cartao2);

  ouvir.focus();
  ouvir.click();
  ouvir.click();
  assert.equal(pagina.chamadas.audio.length, 1);
  assert.equal(pagina.chamadas.parar, 1);
  assert.equal(ouvir.textContent, 'Ouvir');
  assert.equal(pagina.doc.activeElement, ouvir);

  ouvir.click();
  lento.click();
  assert.equal(pagina.chamadas.parar, 2);
  a.resolve(false);
  b.resolve(false);
  await setImmediate();
  assert.equal(ouvir.textContent, 'Ouvir');
  assert.equal(lento.textContent, 'Parar áudio');
  assert.doesNotMatch(pagina.texto, /Áudio indisponível/);
  c.reject(new Error('Som local indisponível'));
  await setImmediate();
  assert.equal(lento.textContent, 'Devagar');
  assert.match(cartao2.textContent, /Áudio indisponível/);
  assert.doesNotMatch(cartao1.textContent, /Áudio indisponível/);
});

test('som continua ao focar e ao revelar a página, para ao ocultar e ao desmontar', async () => {
  const pedidos = Array.from({ length: 3 }, () => Promise.withResolvers());
  const resolucoes = pedidos.slice();
  const pagina = ambiente({ frases: [primeira] }, { falar: () => pedidos.shift().promise });
  pagina.montar(frases);
  const ouvir = pagina.encontrar('button', 'Ouvir');
  ouvir.click();

  pagina.doc.hidden = false;
  pagina.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(pagina.chamadas.parar, 0);
  pagina.doc.hidden = true;
  pagina.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(pagina.chamadas.parar, 1);
  assert.equal(ouvir.textContent, 'Ouvir');
  assert.doesNotMatch(pagina.texto, /Áudio indisponível/);

  ouvir.click();
  resolucoes[1].resolve(false);
  await setImmediate();
  assert.match(pagina.texto, /Áudio indisponível/);
  ouvir.click();
  assert.doesNotMatch(pagina.texto, /Áudio indisponível/);
  pagina.controle.abort();
  pagina.desmontar();
  assert.equal(pagina.chamadas.parar, 2);
  resolucoes[0].resolve(false);
  resolucoes[2].resolve(false);
  await setImmediate();
  assert.equal(pagina.texto, '');
});

test('retirar e desfazer compõem a fila, esperam o servidor e evitam ação duplicada', async () => {
  const tirar = Promise.withResolvers();
  const restaurar = Promise.withResolvers();
  const pedidos = [tirar.promise, restaurar.promise];
  const abertas = { frases: [primeira, segunda], preferencias: { grande: false } };
  const pagina = ambiente(abertas, { salvar: () => pedidos.shift() });
  pagina.montar(frases);
  const item = pagina.encontrar('h2', primeira.en).pai;
  const retirar = pagina.encontrar('button', 'Retirar das frases', item);
  const retirarOutra = pagina.encontrar('button', 'Retirar das frases', pagina.encontrar('h2', segunda.en).pai);
  const desfazer = pagina.encontrar('button', 'Desfazer', item.pai);
  const conjunto = { ...abertas, preferencias: { grande: true }, pendentes: { cafe: { etapa: 'virada' } } };
  pagina.atualizarFila(conjunto);

  retirar.focus();
  pressionar(pagina.doc, retirar, 'Enter');
  retirar.click();
  retirarOutra.click();
  assert.deepEqual(pagina.chamadas.writes, [{ ...conjunto, frases: [segunda] }]);
  assert.equal(retirar.getAttribute('aria-disabled'), 'true');
  assert.equal(retirarOutra.getAttribute('aria-disabled'), 'true');
  assert.match(pagina.texto, /Salvando/);
  assert.equal(visivel(item), true);
  assert.equal(visivel(desfazer), false);
  pagina.confirmar(abertas);
  assert.doesNotMatch(pagina.texto, /Frase retirada/);
  assert.equal(visivel(desfazer), false);

  pagina.confirmar(pagina.chamadas.writes[0]);
  tirar.resolve(true);
  await setImmediate();
  assert.equal(visivel(item), false);
  assert.equal(visivel(desfazer), true);
  assert.equal(pagina.doc.activeElement, desfazer);
  assert.equal(pagina.chamadas.parar, 0);
  assert.equal(retirar.getAttribute('aria-disabled'), 'false');

  const deOutraTela = { id: 'nova', en: 'A phrase saved by another action.', pt: 'Outra frase salva.' };
  const proximaFila = { ...conjunto, frases: [segunda, deOutraTela], tema: 'Um novo tema' };
  pagina.atualizarFila(proximaFila);
  pressionar(pagina.doc, desfazer, ' ');
  desfazer.click();
  assert.deepEqual(pagina.chamadas.writes, [
    { ...conjunto, frases: [segunda] },
    { ...proximaFila, frases: [primeira, segunda, deOutraTela] }
  ]);
  assert.equal(visivel(item), false);
  assert.equal(visivel(desfazer), true);

  pagina.confirmar(pagina.chamadas.writes[1]);
  restaurar.resolve(true);
  await setImmediate();
  assert.equal(visivel(desfazer), false);
  assert.equal(visivel(item), true);
  assert.equal(pagina.doc.activeElement, retirar);
  assert.deepEqual(pagina.visiveis('h2').map(no => no.textContent), [primeira.en, segunda.en, deOutraTela.en]);
  assert.match(pagina.texto, /Frase restaurada/);
});

test('desfazer suporta a lista opcional e evita duplicar frase que já está na fila', async () => {
  for (const fila of [{}, { frases: [primeira] }]) {
    const pagina = ambiente({ frases: [primeira] });
    pagina.montar(frases);
    pagina.encontrar('button', 'Retirar das frases').click();
    await setImmediate();
    pagina.atualizarFila(fila);
    pagina.encontrar('button', 'Desfazer').click();
    await setImmediate();
    assert.deepEqual(pagina.chamadas.writes.at(-1), { frases: [primeira] });
  }
});

test('um retorno tardio sem ACK próprio não desfaz a confirmação recebida por callback', async () => {
  const pedido = Promise.withResolvers();
  const pagina = ambiente({ frases: [primeira] }, { salvar: () => pedido.promise });
  pagina.montar(frases);
  pagina.encontrar('button', 'Retirar das frases').click();
  pagina.confirmar({ frases: [] });
  pedido.resolve(false);
  await setImmediate();

  assert.match(pagina.texto, /Frase retirada/);
  assert.doesNotMatch(pagina.texto, /Ainda não foi salvo/);
  assert.equal(pagina.visiveis('button').some(no => no.textContent === 'Desfazer'), true);
});

test('não troca o foco após confirmação quando a pessoa já está em outra frase', async () => {
  const pedido = Promise.withResolvers();
  const pagina = ambiente({ frases: [primeira, segunda] }, { salvar: () => pedido.promise });
  pagina.montar(frases);
  const remover = pagina.encontrar('button', 'Retirar das frases');
  const outra = pagina.encontrar('button', 'Ouvir', pagina.encontrar('h2', segunda.en).pai);
  remover.focus();
  remover.click();
  outra.focus();
  pagina.confirmar({ frases: [segunda] });
  pedido.resolve(true);
  await setImmediate();

  assert.equal(pagina.doc.activeElement, outra);
  assert.equal(pagina.visiveis('button').filter(no => no.textContent === 'Desfazer').length, 1);
});

test('confirmação de retirada para apenas o som daquela frase', async () => {
  const audio = Promise.withResolvers();
  const pagina = ambiente({ frases: [primeira, segunda] }, { falar: () => audio.promise });
  pagina.montar(frases);
  const cartao1 = pagina.encontrar('h2', primeira.en).pai;
  const cartao2 = pagina.encontrar('h2', segunda.en).pai;
  pagina.encontrar('button', 'Ouvir', cartao2).click();
  pagina.encontrar('button', 'Retirar das frases', cartao1).click();
  await setImmediate();
  assert.equal(pagina.chamadas.parar, 0);
  pagina.encontrar('button', 'Retirar das frases', cartao2).click();
  await setImmediate();
  assert.equal(pagina.chamadas.parar, 1);
  audio.resolve(false);
  await setImmediate();
  assert.doesNotMatch(pagina.texto, /Áudio indisponível/);
});

test('falhar ao retirar preserva frase e ao desfazer preserva a opção de tentar de novo', async () => {
  const pagina = ambiente({ frases: [primeira] }, { salvar: () => Promise.reject(new Error('Sem conexão')) });
  pagina.montar(frases);
  const remover = pagina.encontrar('button', 'Retirar das frases');
  remover.focus();
  remover.click();
  await setImmediate();
  assert.equal(pagina.doc.activeElement, remover);
  assert.equal(pagina.visiveis('h2').length, 1);
  assert.match(pagina.texto, /Ainda não foi salvo/);
  assert.doesNotMatch(pagina.texto, /Frase retirada/);
  assert.equal(pagina.visiveis('button').some(no => no.textContent === 'Desfazer'), false);

  pagina.confirmar({ frases: [] });
  const desfazer = pagina.encontrar('button', 'Desfazer');
  assert.equal(pagina.doc.activeElement, desfazer);
  desfazer.click();
  await setImmediate();
  assert.equal(pagina.doc.activeElement, desfazer);
  assert.match(pagina.texto, /Ainda não foi salvo/);
  assert.doesNotMatch(pagina.texto, /Frase restaurada/);
  assert.equal(pagina.visiveis('h2').length, 0);
  assert.equal(visivel(desfazer), true);
  desfazer.click();
  await setImmediate();
  assert.deepEqual(pagina.chamadas.writes, [{ frases: [] }, { frases: [primeira] }, { frases: [primeira] }]);
  pagina.confirmar({ frases: [primeira] });
  assert.equal(pagina.visiveis('h2').length, 1);
  assert.equal(pagina.doc.activeElement, remover);
});

test('ao sair descarta o desfazer anterior e ignora a confirmação tardia no DOM velho', async () => {
  const pedido = Promise.withResolvers();
  const pagina = ambiente({ frases: [primeira] }, { salvar: () => pedido.promise });
  pagina.montar(frases);
  const retirar = pagina.encontrar('button', 'Retirar das frases');
  retirar.click();
  const item = retirar.pai.pai;
  pagina.desmontar();
  retirar.click();
  assert.equal(pagina.chamadas.writes.length, 1);
  pagina.confirmar({ frases: [] });
  pedido.resolve(true);
  await setImmediate();
  assert.equal(item.textContent.includes('Frase retirada'), false);
  assert.equal(pagina.texto, '');

  const nova = ambiente({ frases: [] });
  nova.montar(frases);
  assert.equal(nova.visiveis('button').some(no => no.textContent === 'Desfazer'), false);
});

test('um controle de um caderno desmontado não inicia nova gravação', () => {
  const pagina = ambiente({ frases: [primeira] });
  pagina.montar(frases);
  const retirar = pagina.encontrar('button', 'Retirar das frases');
  pagina.desmontar();
  retirar.click();

  assert.deepEqual(pagina.chamadas.writes, []);
  assert.equal(pagina.texto, '');
});

test('consome um ACK mesmo quando ctx não oferece callback de confirmações', async () => {
  const entrada = { frases: [primeira] };
  const pagina = ambiente(entrada);
  delete pagina.ctx.aoConfirmarDados;
  pagina.montar(frases);
  pagina.encontrar('button', 'Retirar das frases').click();
  await setImmediate();
  assert.equal(pagina.visiveis('h2').length, 0);
  assert.equal(pagina.visiveis('button').some(no => no.textContent === 'Desfazer'), true);
});

test('preserva os registros com outro texto mesmo quando dois itens têm o mesmo identificador', async () => {
  const outra = { ...segunda, id: primeira.id };
  const registroParcial = { id: 'parcial' };
  const pagina = ambiente({ frases: [primeira, outra, registroParcial] });
  pagina.montar(frases);
  assert.equal(pagina.visiveis('h2').length, 2);
  pagina.encontrar('button', 'Retirar das frases', pagina.encontrar('h2', primeira.en).pai).click();
  await setImmediate();
  assert.deepEqual(pagina.chamadas.writes, [{ frases: [outra, registroParcial] }]);
  assert.deepEqual(pagina.visiveis('h2').map(no => no.textContent), [outra.en]);
});

test('sessão real repete a operação incerta com o mesmo corpo e retoma o que ficou salvo', async t => {
  const inicial = { frases: [primeira, segunda], legado: { importado: true } };
  const pagina = ambiente(inicial);
  let servidor = { conta: 'conta-sintetica', dona: true, revisao: 20, dados: inicial };
  let falhar = true, operacao;
  const escritas = [];
  t.mock.method(globalThis, 'fetch', async (url, opcoes) => {
    assert.equal(url, '/api/conta');
    if (opcoes.method === 'PUT') {
      escritas.push(opcoes.body);
      const pedido = JSON.parse(opcoes.body);
      if (pedido.operacao !== operacao) {
        operacao = pedido.operacao;
        assert.equal(pedido.revisao, servidor.revisao);
        servidor = { ...servidor, revisao: servidor.revisao + 1, dados: pedido.dados };
      }
      if (falhar) {
        falhar = false;
        throw new Error('Resposta perdida após gravar');
      }
    }
    return Response.json(servidor);
  });
  let sessao;
  const avisos = [];
  const abrir = () => abrirSessao({
    aoMudar() { if (sessao) pagina.confirmar(JSON.parse(sessao.exportar())); },
    aoErro: (...args) => avisos.push(args),
    aoExpirar() { assert.fail('A sessão sintética não expirou'); }
  });
  sessao = await abrir();
  Object.defineProperties(pagina.ctx, {
    dados: { get: () => sessao.dados },
    confirmados: { get: () => JSON.parse(sessao.exportar()) }
  });
  pagina.ctx.salvar = dados => sessao.salvar(dados, sessao.geracao);
  pagina.montar(frases);
  const remover = pagina.encontrar('button', 'Retirar das frases');
  remover.focus();
  remover.click();
  await setImmediate();
  assert.deepEqual(avisos, [['Ainda não foi salvo.', true]]);
  assert.equal(pagina.visiveis('h2').length, 2);
  assert.deepEqual(sessao.dados.frases, [segunda]);
  assert.deepEqual(JSON.parse(sessao.exportar()), inicial);
  assert.equal(await sessao.repetir(), true);
  assert.equal(escritas[0], escritas[1]);
  assert.deepEqual(pagina.visiveis('h2').map(no => no.textContent), [segunda.en]);
  assert.equal(pagina.doc.activeElement, pagina.encontrar('button', 'Desfazer'));
  pagina.encontrar('button', 'Desfazer').click();
  await setImmediate();
  assert.equal(pagina.visiveis('h2').length, 2);
  assert.notEqual(escritas[0], escritas[2]);
  sessao.fechar();
  pagina.desmontar();

  sessao = await abrir();
  const reaberta = ambiente(JSON.parse(sessao.exportar()));
  reaberta.montar(frases);
  assert.deepEqual(reaberta.visiveis('h2').map(no => no.textContent), [primeira.en, segunda.en]);
  assert.deepEqual(JSON.parse(sessao.exportar()), inicial);
  sessao.fechar();
});

test('mostra só habilidades praticadas e separa evidências, apoio e revisão de cada parte', t => {
  const hoje = new Date(2026, 11, 28, 14);
  t.mock.method(Date, 'now', () => +hoje);
  const registro = (quando, escuta, modo, extra = {}) => ({
    id: aeroporto.id, versao: 1, quando, escuta, modo, ...extra
  });
  const confirmados = { progresso: [
    registro(+hoje, 'repetida', 'fala', { resolveu: true, apoio: false, copia: false }),
    registro(+hoje - 86_400_000, 'primeira', 'editada'),
    registro(+hoje + 86_400_000, 'texto', 'escrita'),
    { ...registro(+hoje, 'texto', 'ensaio', { resolveu: true, apoio: true }), id: cafe.id }
  ] };
  const pagina = ambiente(confirmados);
  pagina.atualizarFila({ progresso: [{ ...registro(+hoje, 'texto', 'escrita'), id: livro.id }] });
  pagina.montar(progresso);

  const titulo = pagina.encontrar('h1', 'Meu progresso');
  assert.equal(pagina.doc.activeElement, titulo);
  assert.deepEqual(pagina.chamadas.resumos.map(args => args.slice(0, 3)),
    habilidades.map(habilidade => [confirmados, cenas, habilidade.id]));
  assert.deepEqual(pagina.visiveis('h2').map(no => no.textContent), ['Usar transporte', 'Combinar horários']);
  const transporte = pagina.encontrar('h2', 'Usar transporte').pai;
  assert.match(pagina.encontrar('h3', 'Escuta', transporte).pai.textContent, /Entendeu depois de ouvir de novo.*Rever amanhã/);
  assert.match(pagina.encontrar('h3', 'Conversa', transporte).pai.textContent, /Confirmou a transcrição.*Resolveu a situação em inglês.*Rever em 3 dias/);
  assert.doesNotMatch(transporte.textContent, /Usou apoio/);
  const combinar = pagina.encontrar('h2', 'Combinar horários').pai;
  assert.match(pagina.encontrar('h3', 'Escuta', combinar).pai.textContent, /Entendeu com ajuda do texto/);
  assert.match(pagina.encontrar('h3', 'Conversa', combinar).pai.textContent, /Você praticou em voz alta.*Usou apoio/);
  assert.doesNotMatch(combinar.textContent, /Resolveu a situação|sotaque|nota|nível/);
  pagina.encontrar('button', 'Praticar esta habilidade', transporte).click();
  pagina.encontrar('button', 'Voltar ao meu plano').click();
  assert.deepEqual(pagina.chamadas.navega, [['catalogo', 'transporte'], ['inicio']]);
});

test('progresso trata revisão vencida, escuta indisponível e evidência de autonomia devolvida pelo plano', t => {
  const hoje = new Date(2026, 11, 28, 10);
  t.mock.method(Date, 'now', () => +hoje);
  const dados = { progresso: [
    { id: aeroporto.id, quando: +hoje, escuta: 'falha', modo: 'escrita', copia: true },
    { id: cafe.id, quando: +hoje, escuta: 'pendente', modo: 'editada' }
  ] };
  const pagina = ambiente(dados, { resumir: (_, __, id) => ({
    total: id === 'comprar' ? 0 : 1, escuta: null, interacao: +hoje - 86_400_000,
    autonomia: id === 'transporte', orientacao: 'Orientação da revisão.'
  }) });
  pagina.montar(progresso);
  const transporte = pagina.encontrar('h2', 'Usar transporte').pai;
  assert.match(transporte.textContent, /O áudio falhou nesta tentativa.*Sem revisão marcada/);
  assert.match(transporte.textContent, /Respondeu por escrito.*Usou apoio.*Rever hoje/);
  assert.match(transporte.textContent, /Resolveu em inglês e sem ajuda em situações diferentes/);
  const combinar = pagina.encontrar('h2', 'Combinar horários').pai;
  assert.match(combinar.textContent, /Escuta ainda sem registro nesta tentativa/);
  assert.match(combinar.textContent, /Editou a transcrição/);
  assert.match(combinar.textContent, /Orientação da revisão/);
  assert.doesNotMatch(combinar.textContent, /Usou apoio|Resolveu/);

  const semHistorico = ambiente({ legado: { tentativas: [{ id: aeroporto.id, fala: 2, escuta: true }] } });
  semHistorico.montar(progresso);
  assert.match(semHistorico.texto, /Quando concluir uma conversa do plano/);
  assert.equal(semHistorico.visiveis('h2').length, 0);
});

test('consultas de progresso com evidência parcial não declaram resolução e preferem a última em empate', () => {
  const quando = Date.now();
  const dados = { progresso: [
    { id: aeroporto.id, quando, escuta: 'primeira' },
    { id: 'metro', quando, resolveu: true, escuta: 'praticar' },
    { id: cafe.id, quando, resolveu: true }
  ] };
  const pagina = ambiente(dados, { cenas: [...cenas, { id: 'metro', habilidade: 'transporte' }] });
  pagina.montar(progresso);
  const transporte = pagina.encontrar('h2', 'Usar transporte').pai;
  assert.match(transporte.textContent, /Praticou a escuta.*Conversa ainda sem registro/);
  const cafePraticado = pagina.encontrar('h2', 'Combinar horários').pai;
  assert.match(cafePraticado.textContent, /Escuta ainda sem registro/);
  assert.doesNotMatch(pagina.texto, /Resolveu a situação em inglês/);
});

test('ensaio mantém a orientação do motor sem repetir o que já aparece em Conversa', () => {
  const dados = { progresso: [
    { id: cafe.id, versao: 1, quando: Date.now(), escuta: 'primeira', modo: 'ensaio' }
  ] };
  const pagina = ambiente(dados, { cenas: [...cenas,
    { id: 'parque', habilidade: 'combinar', versao: 1 }
  ] });
  pagina.montar(progresso);
  assert.equal(pagina.texto.match(/Você praticou em voz alta\./g).length, 1);
  assert.match(pagina.texto, /Tente confirmar uma resposta em outra conversa/);

  const sintetica = ambiente(dados, { resumir: (_, __, id) => ({
    total: id === 'combinar' ? 1 : 0, escuta: null, interacao: null,
    orientacao: 'Você praticou em voz alta.'
  }) });
  sintetica.montar(progresso);
  const secao = sintetica.encontrar('h2', 'Combinar horários').pai;
  assert.equal(secao.children.some(no => no.tagName === 'p' && no.textContent === ''), false);
});

test('frase sem tradução ainda pode ser ouvida e usada na prática livre', () => {
  const incompleta = { id: 'parcial', en: 'Tea, please.' };
  const pagina = ambiente({ frases: [incompleta] });
  pagina.montar(frases);
  assert.ok(pagina.encontrar('h2', incompleta.en));
  assert.equal(pagina.visiveis('button').some(no => no.textContent === 'Mostrar tradução'), false);
  assert.ok(pagina.encontrar('button', 'Ouvir'));
  pagina.encontrar('button', 'Usar em uma conversa').click();
  assert.deepEqual(pagina.chamadas.navega, [['livre', incompleta.en]]);
});

test('ajuda orienta ações, oferece ajustes e privacidade e desmonta', () => {
  const pagina = ambiente();
  pagina.montar(ajuda);
  assert.equal(pagina.doc.activeElement, pagina.encontrar('h1', 'Ajuda'));
  assert.match(pagina.texto, /Ouvir.*Devagar.*Grave.*Escrever.*pista.*exemplo.*Guardar frase/);
  const ajustar = pagina.encontrar('button', 'Ajustar som e letra');
  ajustar.focus();
  pressionar(pagina.doc, ajustar, 'Enter');
  const conta = pagina.encontrar('button', 'Conta e privacidade');
  conta.focus();
  pressionar(pagina.doc, conta, ' ');
  assert.deepEqual(pagina.chamadas.navega, [['ajustes'], ['conta']]);
  pagina.desmontar();
  assert.equal(pagina.texto, '');
});

test('estilos locais permitem quebrar frases e ações sem expor conteúdo oculto', () => {
  const css = readFileSync(new URL('../public/perfil.css', import.meta.url), 'utf8');
  assert.match(css, /\.charles-app \.perfil-pagina\s*\{[^}]*width: min\(100%,[^}]*overflow-wrap: anywhere/s);
  assert.match(css, /\.perfil-pagina \[hidden\],[^{]*\{\s*display: none/);
  assert.match(css, /\.perfil-audio > button\s*\{\s*flex: 1 1 auto/);
  assert.match(css, /\.perfil-pagina :is\(h1, button\)\s*\{\s*overflow-wrap: normal/);
  assert.match(css, /\.perfil-pagina button\s*\{\s*padding-inline: min\(\.75em, 4vw\)/);
  assert.match(css, /\.perfil-bloco\s*\{\s*padding-inline: clamp\(12px, 4vw, 2rem\)/);
  assert.match(css, /\.perfil-pagina \{[^}]*padding: 1.5rem clamp\(12px, 4vw, 2rem\) 2rem/s);
  assert.doesNotMatch(css, /white-space:\s*nowrap/);
});
