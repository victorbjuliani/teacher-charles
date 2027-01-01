import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';
import { resumir } from '../public/evolucao.js';
import { cenas as catalogo, habilidades as acervo } from '../public/cenas.js';
import { lerRegras } from './support/regras-css.mjs';
import { iniciarGuiada, registrarGuiada, salvarPendenciaGuiada, transitarGuiada } from '../public/guiada-evidencia.js';
import { abrirSessao } from '../public/sessao.js';
import { ajuda, frases, progresso } from '../public/perfil-ui.js';

class No extends EventTarget {
  constructor(tag, doc) {
    super();
    this.tagName = tag;
    // Fora da impressão: uma comparação que falha percorreria a árvore sem fim.
    Object.defineProperties(this, {
      ownerDocument: { value: doc },
      pai: { value: null, writable: true }
    });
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

  prepend(no) {
    no.remove();
    no.pai = this;
    this.children.unshift(no);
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
  // Anota o que o elemento mostrava quando foi trazido à janela.
  scrollIntoView(opcoes) { this.rolagem = { ...opcoes, texto: this.textContent }; }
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
  { id: 'transporte', titulo: 'Usar transporte', grupo: 'Viagens', descritor: 'Pedir um lugar.' },
  { id: 'combinar', titulo: 'Combinar horários', grupo: 'Dia a dia', descritor: 'Acertar um encontro.' },
  { id: 'comprar', titulo: 'Pedir e comprar', grupo: 'Outras conversas', descritor: 'Fazer um pedido.' }
];
const primeira = { id: 'a', origem: 'aeroporto', ...aeroporto.abertura };
const segunda = { id: 'b', origem: 'legado', en: 'Would you like tea?', pt: 'Você gostaria de chá?' };

function ambiente(iniciais = {}, opcoes = {}) {
  const doc = new EventTarget();
  doc.createElement = tag => new No(tag, doc);
  // Como no ciclo da página, esconder chama o que a tela registrou.
  const saida = new EventTarget(), registros = [];
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) saida.dispatchEvent(new Event('ocultar')); });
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
    raiz, cenas: opcoes.cenas ?? cenas, habilidades: opcoes.habilidades ?? habilidades, signal: controle.signal,
    get dados() { return structuredClone(dados); },
    get confirmados() { return structuredClone(confirmados); },
    aoConfirmarDados(fn) { aoConfirmar = fn; },
    aoOcultar(fn, signal) {
      registros.push(signal);
      saida.addEventListener('ocultar', () => fn(), { signal });
    },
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
    get registros() { return registros.filter(signal => !signal?.aborted).length; },
    get texto() { return raiz.textContent; }
  };
}

// Lê um eixo de Meu progresso e prende a estrutura: a linha do nome com a data e um resultado só.
function lerEixo(pagina, parte, onde) {
  const titulo = pagina.encontrar('h3', parte, onde);
  const cabeca = titulo.pai, secao = cabeca.pai;
  assert.deepEqual([secao.tagName, secao.className], ['section', 'perfil-evidencia']);
  assert.deepEqual([cabeca.tagName, cabeca.className], ['div', 'perfil-eixo']);
  assert.deepEqual(secao.children.map(no => no.tagName), ['div', 'p']);
  assert.deepEqual(cabeca.children.map(no => [no.tagName, no.className]), [['h3', ''], ['p', 'perfil-data']]);
  const data = cabeca.children[1], resultado = secao.children[1];
  return [data.textContent, resultado.textContent, resultado.className];
}

const passosRetirados = /Confirmou a transcrição|Editou a transcrição|Respondeu por escrito|Usou apoio/;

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
  assert.equal(ingles.className, 'perfil-ingles');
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

test('o caderno toca os exemplos guardados da mudança e da confirmação', async () => {
  const registros = [
    { id: '1', en: 'Eleven works for me.', pt: 'Às onze dá para mim.', origem: 'Vamos tomar um café?' },
    { id: '2', en: "I'll pick up my key at three.", pt: 'Vou pegar minha chave às três.', origem: 'Chegada ao hotel' }
  ];
  const pagina = ambiente({ frases: registros }, { cenas: catalogo });
  pagina.montar(frases);
  for (const [i, parte] of ['cafe-exemplo-virada', 'hotel-exemplo-confirmacao'].entries()) {
    const frase = registros[i];
    const cartao = pagina.encontrar('h2', frase.en).pai;
    for (const [rotulo, lento] of [['Ouvir', false], ['Devagar', true]]) {
      pagina.encontrar('button', rotulo, cartao).click();
      assert.deepEqual(pagina.chamadas.audio.at(-1), [frase, lento, `/audio/cenas/${parte}.mp3`]);
      await setImmediate();
    }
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

test('o caderno deixa de ser avisado da saída do aplicativo quando sai da tela', () => {
  const pagina = ambiente({ frases: [primeira] });
  pagina.montar(frases);
  assert.equal(pagina.registros, 1);
  pagina.desmontar();
  assert.equal(pagina.registros, 0);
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

const outrasFrases = total => Array.from({ length: total }, (_, i) =>
  ({ id: 'f' + i, origem: 'legado', en: 'Phrase ' + i + '.', pt: 'Frase ' + i + '.' }));

test('com 128 frases, Desfazer explica o limite na linha e não envia', async () => {
  const pagina = ambiente({ frases: [primeira] });
  pagina.montar(frases);
  pagina.encontrar('button', 'Retirar das frases').click();
  await setImmediate();
  pagina.atualizarFila({ frases: outrasFrases(128) });
  const desfazer = pagina.encontrar('button', 'Desfazer');
  desfazer.focus();
  desfazer.click();
  await setImmediate();
  const recado = pagina.encontrar('p',
    'Você já guardou 128 frases, o limite da conta. Retire outra frase para restaurar esta.');
  assert.equal(recado.pai, desfazer.pai);
  assert.equal(recado.className, 'erro perfil-estado');
  // O recado cresce acima do botão e o empurra: a linha inteira é trazida à vista.
  const linha = desfazer.pai;
  assert.deepEqual(linha.rolagem, { block: 'nearest', texto: linha.textContent });
  assert.ok(linha.rolagem.texto.includes(recado.textContent));
  assert.equal(recado.getAttribute('role'), 'status');
  assert.equal(visivel(desfazer), true);
  assert.equal(pagina.doc.activeElement, desfazer);
  assert.equal(desfazer.getAttribute('aria-disabled'), 'false');
  assert.equal(pagina.chamadas.writes.length, 1);
  pagina.atualizarFila({ frases: outrasFrases(127) });
  desfazer.click();
  await setImmediate();
  assert.equal(pagina.chamadas.writes.length, 2);
  assert.equal(pagina.chamadas.writes[1].frases.length, 128);
  assert.match(pagina.texto, /Frase restaurada/);
});

test('retirar outra frase tira o recado do limite, e Desfazer restaura', async () => {
  const limite = 'Você já guardou 128 frases, o limite da conta. Retire outra frase para restaurar esta.';
  const [falha, espera] = [Promise.withResolvers(), Promise.withResolvers()];
  const respostas = [true, falha.promise, espera.promise, true, true];
  const pagina = ambiente({ frases: [primeira, segunda] }, { async salvar(atual) {
    const salvo = await respostas.shift();
    if (salvo) pagina.confirmar(atual);
    return salvo;
  } });
  pagina.montar(frases);
  const linhaDe = ({ en }) => pagina.encontrar('h2', en).pai.pai;
  const tocar = async (linha, rotulo) => {
    pagina.encontrar('button', rotulo, linha).click();
    await setImmediate();
  };
  const [linha, vizinha] = [linhaDe(primeira), linhaDe(segunda)];
  const estado = pagina.encontrar('button', 'Desfazer', linha).pai.children.find(no => no.className === 'perfil-estado');
  await tocar(linha, 'Retirar das frases');
  await tocar(vizinha, 'Retirar das frases');
  falha.resolve(false);
  await setImmediate();
  const cheia = [segunda, ...outrasFrases(127)];
  pagina.atualizarFila({ frases: cheia });
  await tocar(linha, 'Desfazer');
  assert.equal(estado.textContent, limite);
  // Uma confirmação com a conta ainda cheia não muda nada.
  pagina.confirmar({ frases: cheia });
  assert.equal(estado.textContent, limite);
  // Enquanto a retirada não é confirmada, o limite continua valendo.
  const outra = linhaDe(outrasFrases(1)[0]);
  await tocar(outra, 'Retirar das frases');
  pagina.confirmar({ frases: cheia });
  assert.equal(estado.textContent, limite);
  espera.resolve(true);
  await setImmediate();
  assert.equal(estado.textContent, 'Frase retirada.');
  assert.equal(estado.className, 'perfil-estado');
  assert.ok(pagina.encontrar('p', 'Ainda não foi salvo.', vizinha), 'O recado das outras linhas não muda');
  const desfazer = pagina.encontrar('button', 'Desfazer', linha);
  assert.equal(visivel(desfazer), true);
  await tocar(linha, 'Desfazer');
  assert.equal(pagina.chamadas.writes.at(-1).frases.length, 128);
  assert.equal(estado.textContent, 'Frase restaurada.');
});

test('com 128 frases, Desfazer segue para a frase que já está na fila', async () => {
  const pagina = ambiente({ frases: [primeira] });
  pagina.montar(frases);
  pagina.encontrar('button', 'Retirar das frases').click();
  await setImmediate();
  const fila = [primeira, ...outrasFrases(127)];
  pagina.atualizarFila({ frases: fila });
  pagina.encontrar('button', 'Desfazer').click();
  await setImmediate();
  assert.deepEqual(pagina.chamadas.writes[1], { frases: fila });
  assert.doesNotMatch(pagina.texto, /limite da conta/);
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
  assert.deepEqual(lerEixo(pagina, 'Escuta', transporte),
    ['Rever amanhã', 'Entendeu depois de ouvir de novo.', 'perfil-resultado']);
  assert.deepEqual(lerEixo(pagina, 'Conversa', transporte),
    ['Rever em 3 dias', 'Resolveu a situação em inglês.', 'perfil-resultado']);
  const combinar = pagina.encontrar('h2', 'Combinar horários').pai;
  assert.deepEqual(lerEixo(pagina, 'Escuta', combinar).slice(1), ['Entendeu com ajuda do texto.', 'perfil-resultado']);
  assert.deepEqual(lerEixo(pagina, 'Conversa', combinar).slice(1), ['Você praticou em voz alta.', 'perfil-resultado']);
  assert.doesNotMatch(pagina.texto, passosRetirados);
  assert.doesNotMatch(combinar.textContent, /Resolveu a situação|sotaque|nota|nível/);
  assert.deepEqual(pagina.visiveis('button').filter(no => no.textContent === 'Revisar').map(no => no.getAttribute('aria-label')),
    ['Revisar: Usar transporte', 'Revisar: Combinar horários']);
  pagina.encontrar('button', 'Revisar', transporte).click();
  pagina.encontrar('button', 'Voltar ao meu plano').click();
  assert.deepEqual(pagina.chamadas.navega, [['catalogo', 'transporte'], ['inicio']]);
});

test('progresso trata revisão vencida, escuta indisponível e evidência de autonomia devolvida pelo plano', t => {
  const hoje = new Date(2026, 11, 28, 10);
  t.mock.method(Date, 'now', () => +hoje);
  const dados = { progresso: [
    { id: aeroporto.id, quando: +hoje, escuta: 'falha', modo: 'escrita', copia: true, ensaiou: false },
    { id: cafe.id, quando: +hoje, escuta: 'pendente', modo: 'editada' }
  ] };
  const pagina = ambiente(dados, { resumir: (_, __, id) => ({
    total: id === 'comprar' ? 0 : 1, escuta: null, interacao: +hoje - 86_400_000,
    autonomia: id === 'transporte', orientacao: 'Orientação da revisão.'
  }) });
  pagina.montar(progresso);
  const transporte = pagina.encontrar('h2', 'Usar transporte').pai;
  assert.deepEqual(lerEixo(pagina, 'Escuta', transporte), ['Sem revisão marcada', 'O áudio falhou nesta tentativa.', '']);
  assert.deepEqual(lerEixo(pagina, 'Conversa', transporte), ['Rever hoje', 'A conversa ficou sem confirmação.', '']);
  assert.match(transporte.textContent, /Resolveu em inglês e sem ajuda em situações diferentes/);
  const combinar = pagina.encontrar('h2', 'Combinar horários').pai;
  assert.match(combinar.textContent, /Escuta ainda sem registro nesta tentativa/);
  assert.deepEqual(lerEixo(pagina, 'Conversa', combinar), ['Rever hoje', 'A conversa ficou sem confirmação.', '']);
  assert.match(combinar.textContent, /Orientação da revisão/);
  assert.doesNotMatch(combinar.textContent, /Resolveu/);
  assert.doesNotMatch(pagina.texto, passosRetirados);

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
  assert.match(transporte.textContent, /A escuta ficou sem acerto confirmado.*Conversa ainda sem registro/);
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

test('pausa e histórico distinguem ensaio e conversa sem confirmação após reabrir a conta', async t => {
  const hoje = +new Date(2026, 11, 28, 14);
  t.mock.method(Date, 'now', () => hoje);
  const fluxo = await sessaoComAckAtrasado(t, {});
  const cena = { ...cafe, escuta: { opcoes: ['Dois', 'Três'], correta: 0 } };
  const catalogo = [cena, { ...cena, id: 'parque' }];
  const quando = hoje - 20;
  for (const ensaiou of [false, true]) {
    let estado = iniciarGuiada(fluxo.sessao.dados, cena, { cenas: catalogo });
    const agir = (tipo, campos = {}) => {
      estado = transitarGuiada(estado, { tipo, etapa: estado.etapa, quando, ...campos }, {
        avaliar: () => ({ estado: 'avancar', feedback: 'FEEDBACK SINTÉTICO' })
      });
    };
    agir('audio-iniciar', { token: 'TOKEN SINTÉTICO' });
    agir('audio-terminar', { token: 'TOKEN SINTÉTICO', resultado: 'completo' });
    agir('escuta', { opcao: 0 });
    if (ensaiou) agir('ensaio');
    agir('praticar');
    assert.equal(await fluxo.sessao.salvar(salvarPendenciaGuiada(fluxo.sessao.dados, estado, quando)), true);
    await fluxo.reabrirSessao();
    estado = iniciarGuiada(fluxo.sessao.dados, cena, { cenas: catalogo });
    assert.deepEqual([estado.etapa, estado.ensaiou, estado.escuta], ['virada', ensaiou, 'primeira']);
    agir('responder', { modo: 'escrita', texto: 'RESPOSTA SINTÉTICA' });
    agir('encerrar', { quando: quando + (ensaiou ? 2 : 1) });
    assert.equal(await fluxo.sessao.salvar(registrarGuiada(fluxo.sessao.dados, estado, { cenas: catalogo })), true);
    await fluxo.reabrirSessao();

    const dados = fluxo.sessao.dados;
    assert.equal(dados.progresso.at(-1).ensaiou, ensaiou);
    assert.deepEqual(dados.pendentes, {});
    assert.doesNotMatch(fluxo.sessao.exportar(), /TOKEN|RESPOSTA|FEEDBACK|audio|transcri/i);
    const pagina = fluxo.abrir(progresso, { cenas: catalogo });
    const texto = ensaiou ? 'Você praticou em voz alta.' : 'A conversa ficou sem confirmação.';
    assert.equal(lerEixo(pagina, 'Conversa')[1], texto);
    assert.equal(pagina.texto.split(texto).length, 2);
    assert.deepEqual(lerEixo(pagina, 'Escuta'), ['Rever em 3 dias', 'Entendeu de primeira.', 'perfil-resultado']);
    assert.match(pagina.texto, /Tente confirmar uma resposta em outra conversa/);
    assert.doesNotMatch(pagina.texto, ensaiou ? /sem confirmação|Resolveu/ : /voz alta|Resolveu/);
  }
});

test('histórico descreve gabarito sem áudio, falha de áudio e escuta recuperada', t => {
  const quando = +new Date(2026, 11, 28, 14);
  t.mock.method(Date, 'now', () => quando);
  const cena = { ...cafe, escuta: { opcoes: ['Dois', 'Três'], correta: 0 } };
  const catalogo = [cena, { ...cena, id: 'parque' }];
  const inicio = iniciarGuiada({}, cena, { cenas: catalogo });
  const gabarito = transitarGuiada(inicio, { tipo: 'gabarito' });
  const tocar = (estado, token, resultado) => transitarGuiada(
    transitarGuiada(estado, { tipo: 'audio-iniciar', etapa: 'abertura', token }),
    { tipo: 'audio-terminar', token, resultado }
  );
  const falhou = tocar(inicio, 1, 'falha');
  const recuperou = tocar(falhou, 2, 'completo');
  const acertou = transitarGuiada(recuperou, { tipo: 'escuta', opcao: 0 });
  const ouviuDuasVezes = tocar(tocar(inicio, 1, 'completo'), 2, 'completo');
  const acertouAposRepetir = transitarGuiada(ouviuDuasVezes, { tipo: 'escuta', opcao: 0 });
  for (const [estado, mensagem] of [
    [gabarito, ['Rever amanhã', 'A escuta ficou sem acerto confirmado.', '']],
    [falhou, ['Sem revisão marcada', 'O áudio falhou nesta tentativa.', '']],
    [acertou, ['Rever em 3 dias', 'Entendeu de primeira.', 'perfil-resultado']],
    [acertouAposRepetir, ['Rever amanhã', 'Entendeu depois de ouvir de novo.', 'perfil-resultado']]
  ]) {
    const final = transitarGuiada(estado, { tipo: 'encerrar', quando });
    const dados = registrarGuiada({}, final, { cenas: catalogo });
    const pagina = ambiente(dados, { cenas: catalogo });
    pagina.montar(progresso);
    assert.deepEqual(lerEixo(pagina, 'Escuta'), mensagem);
  }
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
  assert.match(pagina.texto, /Ouvir.*Devagar.*ouvir no aparelho.*transcrição.*Escrever.*pista.*exemplo.*Guardar frase/);
  assert.match(pagina.texto, /Se a opção estiver disponível.*conferir a clareza da fala/);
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

// [consulta, seletor, declarações que a tela precisa]
const vazia = '.perfil-pagina:has(> .perfil-vazio:not([hidden]))';
const larga = '@container charles (min-width: 44rem)';
const estreita = '@container charles (max-width: 14rem)';
const baixa = '@media (max-height: 30rem)';
const regrasDoCaderno = [
  ['', '.perfil-pagina', '--objeto: 4rem', 'width: min(100%, 52rem)', 'overflow-wrap: anywhere',
    'padding: 1.5rem clamp(12px, 4vw, 2rem) 2rem'],
  ['', '.perfil-pagina :is(h1, h2:not(.perfil-ingles), button)', 'overflow-wrap: normal'],
  ['', '.perfil-pagina h1', 'font-size: clamp(1.75em, 1.5em + 1vw, 2.35em)'],
  ['', '.perfil-pagina button', 'padding-inline: min(.75em, 4vw)'],
  ['', '.perfil-pagina p', 'max-inline-size: 60ch'],
  ['', '.perfil-pagina .object', 'width: var(--objeto)'],
  ['', '.perfil-pagina [hidden],\n.perfil-estado:empty', 'display: none'],
  ['', '.perfil-topo', 'display: flex', 'align-items: center'],
  ['', '.perfil-topo > :not(.object)', 'flex: 1', 'min-inline-size: 0'],
  ['', vazia, '--objeto: min(12rem, 60vw)', 'text-align: center'],
  ['', vazia + ' .perfil-topo', 'flex-direction: column', 'align-items: center'],
  ['', vazia + ' p', 'max-inline-size: 38ch'],
  ['', vazia + ' .perfil-bloco', 'padding-inline-start: 0'],
  ['', vazia + ' > .simples', 'margin-inline-start: 0'],
  ['', '.perfil-vazio', 'margin-bottom: 1.5rem'],
  ['', '.perfil-vazio .principal', 'padding-inline: min(1.5rem, 4vw)'],
  ['', '.perfil-bloco', 'border-top: 1px solid var(--line, #dfd7cb)'],
  ['', '.perfil-pagina > .simples', 'margin-inline-start: max(-.75em, -4vw)'],
  ['', '.perfil-linha', 'display: grid', 'grid-template-columns: var(--objeto) minmax(0, 1fr)'],
  ['', '.perfil-linha > :is(p, .perfil-conteudo)', 'grid-column: 1 / -1'],
  ['', '.perfil-linha > button', 'grid-column: 1 / -1', 'min-height: 3.5rem', 'padding-inline: min(1.25rem, 4vw)'],
  ['', '.perfil-conteudo', 'grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr))'],
  ['', '.perfil-conteudo > p', 'grid-column: 1 / -1'],
  ['', '.perfil-resultado', 'color: var(--green, #005b50)'],
  ['', '.perfil-eixo', 'display: flex', 'flex-wrap: wrap', 'align-items: baseline', 'justify-content: space-between',
    'column-gap: 1rem'],
  ['', '.perfil-bloco .perfil-evidencia .perfil-data', 'margin: 0', 'color: var(--rust, #923616)', 'font-weight: 800'],
  ['', '.perfil-audio > button', 'flex: 1 1 auto', 'padding-inline: .375rem'],
  ['', '.perfil-acoes', 'gap: 0', 'margin: .35rem max(-.75em, -4vw) 0'],
  ['', '.perfil-frase[hidden] ~ .perfil-estado', 'display: inline-block'],
  ['', '.conta-pagina:has(.conta-confirmacao:not([hidden])) .conta-registros .principal', 'background: var(--mint, #d5eee6)',
    'color: var(--ink, #123237)', 'box-shadow: none'],
  [estreita, '.perfil-topo', 'flex-direction: column', 'align-items: flex-start'],
  [estreita, '.perfil-linha', 'grid-template-columns: minmax(0, 1fr)'],
  [larga, '.perfil-pagina', '--objeto: 7.5rem'],
  [larga, '.perfil-topo', 'gap: 1.5rem'],
  [larga, '.perfil-bloco:not(.perfil-linha)', 'padding-inline-start: calc(var(--objeto) + 1.5rem)'],
  [larga, '.perfil-linha', 'grid-template-columns: var(--objeto) minmax(0, 1fr) auto', 'column-gap: 1.5rem'],
  [larga, '.perfil-audio', 'max-inline-size: 24rem'],
  [larga, '.perfil-linha > .object', 'grid-area: 1 / 1 / span 3'],
  [larga, '.perfil-linha > :is(h2, p, .perfil-conteudo)', 'grid-column: 2'],
  [larga, '.perfil-linha > button', 'grid-area: 1 / 3 / span 3', 'margin: 0'],
  [baixa, `.perfil-pagina,\n  ${vazia}`, '--objeto: 4rem', 'padding-top: .75rem'],
  [baixa, '.perfil-topo', 'margin-bottom: 1rem']
];

test('o caderno muda de composição pela largura e pela letra e mantém a leitura inteira', () => {
  const regra = lerRegras('perfil.css');
  for (const [consulta, seletor, ...esperadas] of regrasDoCaderno) {
    const declaracoes = regra(seletor, consulta);
    for (const esperada of esperadas) assert.ok(declaracoes.includes(esperada), `${consulta} ${seletor} { ${esperada} }`);
  }
  const css = readFileSync(new URL('../public/perfil.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /white-space:\s*nowrap/);
  // Sem o prefixo, a data perde para a margem de `.perfil-evidencia :is(h3, p) + p`.
  assert.match(css, /^\.charles-app \.perfil-eixo \{/m);
  assert.match(css, /^\.charles-app \.perfil-bloco \.perfil-evidencia \.perfil-data \{/m);
  assert.ok(css.indexOf(baixa) > css.indexOf(larga), 'A janela baixa vale também na tela larga');
});

test('cada tela abre com o caderno ao lado do título e um único destaque', () => {
  const quando = Date.now();
  for (const [tela, dados, texto, destaques] of [
    [progresso, {}, /^Meu progresso.*você vai ver aqui o que entendeu/, ['Escolher uma conversa']],
    [progresso, { progresso: [{ id: cafe.id, quando }] }, /^Meu progresso.*quando rever/, []],
    [frases, {}, /^Minhas frases.*toque em “Guardar frase”/, ['Escolher uma conversa']],
    [frases, { frases: [primeira, segunda] }, /^Minhas frases.*Ouça de novo/, []],
    [ajuda, {}, /^Ajuda.*guardar frases/, ['Ajustar som e letra']]
  ]) {
    const pagina = ambiente(dados);
    pagina.montar(tela);
    const [topo] = pagina.visiveis('header');
    assert.equal(topo.children[0].className, 'object object-3');
    assert.equal(topo.children[0].getAttribute('aria-hidden'), 'true');
    assert.match(topo.textContent, texto);
    assert.deepEqual(pagina.visiveis('button').filter(no => no.className === 'principal').map(no => no.textContent), destaques);
  }
});

test('progresso vazio leva às conversas e devolve o foco ao título quando chega o primeiro registro', () => {
  const evidencia = { progresso: [{ id: cafe.id, quando: Date.now() }] };
  const pagina = ambiente();
  pagina.montar(progresso);
  const escolher = pagina.encontrar('button', 'Escolher uma conversa');
  escolher.click();
  assert.deepEqual(pagina.chamadas.navega, [['catalogo']]);
  const titulo = pagina.encontrar('h1', 'Meu progresso');
  const focar = titulo.focus.bind(titulo);
  titulo.focus = () => {
    assert.equal(visivel(escolher), true, 'o foco sai antes de a ação sumir');
    focar();
  };
  escolher.focus();
  pagina.confirmar({ progresso: [{ id: 'fora-do-acervo', quando: Date.now() }] });
  assert.equal(pagina.doc.activeElement, escolher);
  pagina.confirmar(evidencia);
  assert.equal(visivel(escolher), false);
  assert.equal(pagina.doc.activeElement, titulo);

  const outra = ambiente();
  outra.montar(progresso);
  const voltar = outra.encontrar('button', 'Voltar ao meu plano');
  voltar.focus();
  outra.confirmar(evidencia);
  assert.equal(outra.doc.activeElement, voltar);
});

test('cada habilidade do acervo aparece no progresso com o objeto da área e o que ela pratica', () => {
  const objetos = { 'Dia a dia': 'object-1', 'Viagens': 'object-2', 'Outras conversas': 'object-0' };
  const quando = Date.now();
  const dados = { progresso: acervo.map(({ id }) => ({ id: catalogo.find(cena => cena.habilidade === id).id, quando })) };
  const pagina = ambiente(dados, { cenas: catalogo, habilidades: acervo });
  pagina.montar(progresso);
  for (const { titulo, grupo, descritor } of acervo) {
    const linha = pagina.encontrar('h2', titulo).pai;
    assert.equal(linha.children[0].className, 'object ' + objetos[grupo]);
    assert.equal(linha.children[0].getAttribute('aria-hidden'), 'true');
    assert.ok(pagina.encontrar('p', descritor, linha));
  }
});

test('o resultado de cada parte fica em destaque e a revisão segue como texto', () => {
  const agora = Date.now();
  const pagina = ambiente({ progresso: [{ id: cafe.id, quando: agora, escuta: 'primeira', modo: 'fala', resolveu: true, apoio: true }] },
    { resumir: (_, __, id) => ({ total: Number(id === 'combinar'), escuta: null, interacao: null, autonomia: true, orientacao: '' }) });
  pagina.montar(progresso);
  assert.deepEqual(pagina.visiveis('p').filter(no => no.className === 'perfil-resultado').map(no => no.textContent), [
    'Entendeu de primeira.', 'Resolveu a situação em inglês, com apoio.',
    'Resolveu em inglês e sem ajuda em situações diferentes.'
  ]);
});

test('o verde marca só o que a pessoa conseguiu e o resto usa a tinta comum', () => {
  const resumo = (_, __, id) => ({ total: Number(id === 'combinar'), escuta: null, interacao: null, autonomia: false, orientacao: '' });
  function resultado(parte, dados) {
    const pagina = ambiente({ progresso: [{ id: cafe.id, quando: Date.now(), ...dados }] }, { resumir: resumo });
    pagina.montar(progresso);
    assert.doesNotMatch(pagina.texto, passosRetirados);
    return lerEixo(pagina, parte).slice(1);
  }
  for (const [escuta, texto, classe] of [
    ['primeira', 'Entendeu de primeira.', 'perfil-resultado'],
    ['repetida', 'Entendeu depois de ouvir de novo.', 'perfil-resultado'],
    ['texto', 'Entendeu com ajuda do texto.', 'perfil-resultado'],
    ['praticar', 'A escuta ficou sem acerto confirmado.', ''],
    ['falha', 'O áudio falhou nesta tentativa.', ''],
    ['pendente', 'Escuta ainda sem registro nesta tentativa.', ''],
    [undefined, 'Escuta ainda sem registro.', '']
  ]) assert.deepEqual(resultado('Escuta', { escuta }), [texto, classe]);
  const praticou = ['Você praticou em voz alta.', 'perfil-resultado'];
  const resolveu = ['Resolveu a situação em inglês.', 'perfil-resultado'];
  const comApoio = ['Resolveu a situação em inglês, com apoio.', 'perfil-resultado'];
  const semConfirmacao = ['A conversa ficou sem confirmação.', ''];
  const semRegistro = ['Conversa ainda sem registro.', ''];
  for (const [dados, esperado] of [
    [{}, semRegistro],
    [{ resolveu: true, apoio: true }, semRegistro],
    [{ modo: 'ensaio' }, praticou],
    [{ modo: 'ensaio', ensaiou: true, apoio: true }, praticou],
    [{ modo: 'ensaio', resolveu: true }, praticou],
    [{ modo: 'ensaio', ensaiou: false }, semConfirmacao],
    [{ modo: 'ensaio', ensaiou: false, resolveu: true }, semConfirmacao],
    ...['fala', 'editada', 'escrita'].flatMap(modo => [
      [{ modo }, semConfirmacao],
      [{ modo, resolveu: false, apoio: true, copia: true }, semConfirmacao],
      [{ modo, resolveu: true, apoio: false, copia: false }, resolveu],
      [{ modo, resolveu: true, apoio: true, copia: false }, comApoio],
      [{ modo, resolveu: true, apoio: false, copia: true }, comApoio]
    ]),
    [{ modo: 'fala', resolveu: true, ensaiou: false }, resolveu]
  ]) assert.deepEqual(resultado('Conversa', dados), esperado, JSON.stringify(dados));
});

test('a data da revisão fica na linha do nome, sem ponto final, em todos os formatos', t => {
  const hoje = new Date(2026, 11, 28, 14);
  t.mock.method(Date, 'now', () => +hoje);
  const emDias = dias => dias === null ? null : +new Date(2026, 11, 28 + dias, 9);
  for (const [dias, esperado] of [
    [-2, 'Rever hoje'], [0, 'Rever hoje'], [1, 'Rever amanhã'], [2, 'Rever depois de amanhã'],
    [3, 'Rever em 3 dias'], [14, 'Rever em 14 dias'], [null, 'Sem revisão marcada']
  ]) {
    const pagina = ambiente({ progresso: [{ id: cafe.id, quando: +hoje }] }, { resumir: (_, __, id) => ({
      total: Number(id === 'combinar'), escuta: emDias(dias), interacao: emDias(dias), orientacao: ''
    }) });
    pagina.montar(progresso);
    for (const parte of ['Escuta', 'Conversa']) assert.equal(lerEixo(pagina, parte)[0], esperado, parte);
  }
});

test('habilidade contada pelo resumo sem registro lido mostra os dois eixos sem resultado', () => {
  const pagina = ambiente({ progresso: [] }, { resumir: (_, __, id) => ({
    total: Number(id === 'combinar'), escuta: null, interacao: null, orientacao: ''
  }) });
  pagina.montar(progresso);
  assert.deepEqual(lerEixo(pagina, 'Escuta'), ['Sem revisão marcada', 'Escuta ainda sem registro.', '']);
  assert.deepEqual(lerEixo(pagina, 'Conversa'), ['Sem revisão marcada', 'Conversa ainda sem registro.', '']);
});

test('montar Meu progresso não altera os registros recebidos', () => {
  const quando = Date.now();
  const congelado = valor => {
    if (valor && typeof valor === 'object') Object.values(valor).forEach(congelado);
    return Object.freeze(valor);
  };
  const dados = { progresso: [
    { id: aeroporto.id, versao: 1, quando, escuta: 'primeira', modo: 'editada', resolveu: true, apoio: true,
      estrategia: false, copia: true, inedita: true },
    { id: cafe.id, versao: 1, quando, escuta: 'texto', modo: 'ensaio', ensaiou: false, resolveu: false, apoio: false,
      estrategia: false, copia: false, inedita: true }
  ] };
  const antes = structuredClone(dados);
  congelado(dados);
  const pagina = ambiente(dados);
  // O ambiente entrega cópias. Aqui a tela recebe os próprios registros.
  Object.defineProperty(pagina.ctx, 'confirmados', { get: () => dados });
  pagina.montar(progresso);
  assert.equal(pagina.visiveis('h3').length, 4);
  assert.deepEqual(dados, antes);
});

test('Meu progresso mostra o conselho de quem entendeu de primeira e confirmou sem ajuda', () => {
  const dados = { progresso: [{
    id: cafe.id, versao: 1, quando: Date.now(), escuta: 'primeira', modo: 'fala', resolveu: true, apoio: false, copia: false
  }] };
  const pagina = ambiente(dados, { cenas: [...cenas, { id: 'parque', habilidade: 'combinar', versao: 1 }] });
  pagina.montar(progresso);
  const secao = pagina.encontrar('h2', 'Combinar horários').pai;
  pagina.encontrar('p', 'Na próxima revisão, tente de novo entender de primeira e confirmar o combinado.', secao);
  assert.doesNotMatch(pagina.texto, /confirmar o combinado outra vez/);
});

test('as ações da frase ficam em texto e só os dois ritmos em menta', () => {
  const pagina = ambiente({ frases: [primeira] });
  pagina.montar(frases);
  const classes = Object.fromEntries(pagina.visiveis('button').map(no => [no.textContent, no.className]));
  assert.deepEqual(classes, { 'Ouvir': 'apoio', 'Devagar': 'apoio', 'Usar em uma conversa': 'simples',
    'Mostrar tradução': 'simples', 'Retirar das frases': 'simples' });
  assert.equal(pagina.encontrar('button', 'Desfazer').className, 'simples');
});

async function sessaoComAckAtrasado(t, dados) {
  const fonte = Buffer.from(fonteWorker({})).toString('base64');
  const { default: worker } = await import('data:text/javascript;base64,' + fonte);
  const { DB, sqlite } = abrirBancoLocal(fileURLToPath(new URL('../drizzle/', import.meta.url)));
  const origem = 'https://charles.example';
  const pessoa = 'conta-sintetica';
  const env = { DB, CHARLES_OWNER_ID: pessoa };
  let atrasar;
  let pagina;
  t.mock.method(globalThis, 'fetch', async (rota, opcoes) => {
    assert.equal(rota, '/api/conta');
    const headers = new Headers(opcoes.headers);
    headers.set('oai-authenticated-user-id', pessoa);
    headers.set('origin', origem);
    const resposta = await worker.fetch(new Request(origem + rota, { ...opcoes, headers }), env);
    if (opcoes.method === 'PUT' && atrasar) {
      const esperar = atrasar;
      atrasar = undefined;
      esperar.persistido.resolve(await resposta.clone().json());
      await esperar.liberado.promise;
    }
    return resposta;
  });
  const eventos = {
    aoMudar(motivo) {
      if (!motivo) pagina?.confirmar(JSON.parse(sessao.exportar()));
    },
    aoErro: mensagem => assert.fail(mensagem),
    aoExpirar: () => assert.fail('Sessão sintética expirou')
  };
  let sessao = await abrirSessao(eventos);
  t.after(() => {
    pagina?.desmontar();
    sessao.fechar();
    sqlite.close();
  });
  assert.equal(await sessao.salvar(dados), true);

  return {
    get sessao() { return sessao; },
    async reabrirSessao() {
      pagina?.desmontar();
      pagina = undefined;
      sessao.fechar();
      sessao = await abrirSessao(eventos);
    },
    abrir(tela, opcoes) {
      pagina?.desmontar();
      pagina = ambiente(undefined, opcoes);
      Object.defineProperties(pagina.ctx, {
        dados: { get: () => sessao.dados },
        confirmados: { get: () => JSON.parse(sessao.exportar()) }
      });
      const geracao = sessao.geracao;
      pagina.ctx.salvar = dados => sessao.salvar(dados, geracao);
      pagina.montar(tela);
      return pagina;
    },
    atrasarAck() {
      const persistido = Promise.withResolvers();
      const liberado = Promise.withResolvers();
      atrasar = { persistido, liberado };
      t.after(liberado.resolve);
      return { persistido: persistido.promise, liberar: liberado.resolve };
    }
  };
}

for (const atividade of ['na frase retirada', 'na frase que ficou']) {
  test('ao voltar antes do ACK da retirada, preserva áudio e foco ' + atividade, async t => {
    const fluxo = await sessaoComAckAtrasado(t, { frases: [primeira, segunda] });
    const original = fluxo.abrir(frases);
    const ack = fluxo.atrasarAck();
    original.encontrar('button', 'Retirar das frases').click();
    assert.deepEqual((await ack.persistido).dados.frases, [segunda]);
    assert.deepEqual(JSON.parse(fluxo.sessao.exportar()).frases, [primeira, segunda]);

    fluxo.abrir(ajuda);
    const som = Promise.withResolvers();
    t.after(() => som.resolve(false));
    const atual = fluxo.abrir(frases, { falar: () => som.promise });
    const retirarSom = atividade === 'na frase retirada';
    const cartao = atual.encontrar('h2', retirarSom ? primeira.en : segunda.en).pai;
    const ouvir = atual.encontrar('button', 'Ouvir', cartao);
    pressionarDepoisDeFocar(atual, ouvir);
    assert.equal(ouvir.textContent, 'Parar áudio');

    const enfileirada = fluxo.sessao.salvar({ ...fluxo.sessao.dados, tema: 'Viagem de trem' });
    ack.liberar();
    assert.equal(await enfileirada, true);
    assert.deepEqual(JSON.parse(fluxo.sessao.exportar()), { frases: [segunda], tema: 'Viagem de trem' });
    assert.deepEqual(atual.visiveis('h2').map(no => no.textContent), [segunda.en]);
    assert.equal(atual.chamadas.parar, Number(retirarSom));
    assert.equal(atual.doc.activeElement, retirarSom ? atual.encontrar('h1', 'Minhas frases') : ouvir);
    assert.equal(atual.ctx.raiz.contains(atual.doc.activeElement), true);
    assert.equal(visivel(atual.doc.activeElement), true);
    assert.equal(atual.visiveis('button').some(no => no.textContent === 'Desfazer'), false);
    assert.equal(original.texto, '');
  });
}

function pressionarDepoisDeFocar(pagina, botao) {
  botao.focus();
  pressionar(pagina.doc, botao, 'Enter');
}

test('move o foco antes de ocultar a orientação vazia no ACK da primeira frase', async t => {
  const fluxo = await sessaoComAckAtrasado(t, {});
  const ack = fluxo.atrasarAck();
  const gravacao = fluxo.sessao.salvar({ frases: [primeira] });
  assert.deepEqual((await ack.persistido).dados.frases, [primeira]);
  const atual = fluxo.abrir(frases);
  const escolher = atual.encontrar('button', 'Escolher uma conversa');
  const titulo = atual.encontrar('h1', 'Minhas frases');
  const focar = titulo.focus.bind(titulo);
  t.mock.method(titulo, 'focus', () => {
    assert.equal(visivel(escolher), true);
    focar();
  });
  escolher.focus();
  assert.equal(atual.visiveis('h2').length, 0);

  ack.liberar();
  assert.equal(await gravacao, true);
  assert.equal(visivel(escolher), false);
  assert.equal(atual.doc.activeElement, titulo);
  assert.deepEqual(atual.visiveis('h2').map(no => no.textContent), [primeira.en]);
});

test('confirmações do caderno preservam o foco quando a orientação vazia continua ou está fora dele', () => {
  const pagina = ambiente();
  pagina.montar(frases);
  const escolher = pagina.encontrar('button', 'Escolher uma conversa');
  escolher.focus();
  pagina.confirmar({ tema: 'Viagem de trem' });
  assert.equal(pagina.doc.activeElement, escolher);
  assert.equal(visivel(escolher), true);

  const navegacao = pagina.doc.createElement('button');
  navegacao.focus();
  pagina.confirmar({ frases: [primeira] });
  assert.equal(pagina.doc.activeElement, navegacao);
  assert.equal(visivel(escolher), false);
});

test('Meu progresso aberto lê o ACK de evidência sem mover o foco', async t => {
  const fluxo = await sessaoComAckAtrasado(t, { frases: [primeira] });
  const evidencia = {
    id: aeroporto.id, versao: 1, quando: Date.now(), escuta: 'repetida',
    modo: 'escrita', resolveu: true, apoio: false, estrategia: false, copia: false, inedita: true
  };
  const ack = fluxo.atrasarAck();
  const gravacao = fluxo.sessao.salvar({ ...fluxo.sessao.dados, progresso: [evidencia] });
  assert.deepEqual((await ack.persistido).dados.progresso, [evidencia]);
  const pagina = fluxo.abrir(progresso);
  const voltar = pagina.encontrar('button', 'Voltar ao meu plano');
  voltar.focus();
  assert.match(pagina.texto, /Quando concluir uma conversa do plano/);
  assert.equal(pagina.visiveis('h2').length, 0);

  ack.liberar();
  assert.equal(await gravacao, true);
  const transporte = pagina.encontrar('h2', 'Usar transporte').pai;
  assert.deepEqual(lerEixo(pagina, 'Escuta', transporte).slice(1),
    ['Entendeu depois de ouvir de novo.', 'perfil-resultado']);
  assert.deepEqual(lerEixo(pagina, 'Conversa', transporte).slice(1),
    ['Resolveu a situação em inglês.', 'perfil-resultado']);
  assert.deepEqual(pagina.visiveis('h2').map(no => no.textContent), ['Usar transporte']);
  assert.equal(pagina.visiveis('p').some(no => no.textContent.includes('Quando concluir')), false);
  assert.equal(pagina.doc.activeElement, voltar);
  assert.equal(pagina.ctx.raiz.contains(voltar), true);
  assert.deepEqual(JSON.parse(fluxo.sessao.exportar()).frases, [primeira]);

  const praticar = pagina.encontrar('button', 'Revisar', transporte);
  praticar.focus();
  const recentes = { ...evidencia, escuta: 'texto' };
  assert.equal(await fluxo.sessao.salvar({ ...fluxo.sessao.dados, progresso: [evidencia, recentes] }), true);
  assert.equal(pagina.doc.activeElement, praticar);
  assert.equal(pagina.ctx.raiz.contains(praticar), true);
  assert.match(transporte.textContent, /Entendeu com ajuda do texto/);
  assert.doesNotMatch(transporte.textContent, /Entendeu depois de ouvir de novo/);
  assert.equal(pagina.visiveis('h3').length, 2);

  const consultas = pagina.chamadas.resumos.length;
  assert.equal(await fluxo.sessao.salvar({ ...fluxo.sessao.dados, tema: 'Praticar no aeroporto' }), true);
  assert.equal(pagina.chamadas.resumos.length, consultas);
  assert.equal(pagina.doc.activeElement, praticar);
});

test('se a habilidade deixa de aparecer, o progresso move apenas o foco que ficaria oculto', () => {
  const pagina = ambiente({ progresso: [{ id: aeroporto.id, quando: Date.now() }] });
  pagina.montar(progresso);
  const cartao = pagina.encontrar('h2', 'Usar transporte').pai;
  const praticar = pagina.encontrar('button', 'Revisar', cartao);
  praticar.focus();
  pagina.confirmar({ progresso: [] });
  assert.equal(pagina.doc.activeElement, pagina.encontrar('h1', 'Meu progresso'));
  assert.equal(pagina.visiveis('h2').length, 0);
});

test('progresso ignora notificações de um contexto abortado ou desmontado', () => {
  for (const interromper of [pagina => pagina.controle.abort(), pagina => pagina.desmontar()]) {
    const pagina = ambiente();
    pagina.montar(progresso);
    const consultas = pagina.chamadas.resumos.length;
    interromper(pagina);
    pagina.confirmar({ progresso: [{ id: aeroporto.id, quando: Date.now() }] });
    assert.equal(pagina.chamadas.resumos.length, consultas);
    assert.equal(pagina.visiveis('h2').length, 0);
  }
});

test('progresso monta com os dados salvos mesmo sem notificação de confirmação no contexto', () => {
  const pagina = ambiente({ progresso: [{ id: aeroporto.id, quando: Date.now() }] });
  delete pagina.ctx.aoConfirmarDados;
  pagina.montar(progresso);
  assert.deepEqual(pagina.visiveis('h2').map(no => no.textContent), ['Usar transporte']);
});

test('o sinal de saída encerra áudio e desmonta o caderno sem chamada direta de limpeza', async () => {
  const som = Promise.withResolvers();
  const pagina = ambiente({ frases: [primeira] }, { falar: () => som.promise });
  pagina.montar(frases);
  const ouvir = pagina.encontrar('button', 'Ouvir');
  pressionarDepoisDeFocar(pagina, ouvir);
  assert.equal(ouvir.textContent, 'Parar áudio');

  pagina.controle.abort();
  assert.equal(pagina.chamadas.parar, 1);
  assert.equal(pagina.texto, '');
  assert.equal(pagina.ctx.raiz.contains(ouvir), false);
  assert.equal(ouvir.textContent, 'Ouvir');
  som.resolve(false);
  await setImmediate();
  assert.equal(pagina.texto, '');
});

test('o CSS esconde estados vazios e mostra os avisos de salvamento e falha de áudio preenchidos', async () => {
  const css = readFileSync(new URL('../public/perfil.css', import.meta.url), 'utf8');
  const seletores = [...css.matchAll(/([^{}]+)\{[^{}]*\bdisplay:\s*none\b[^{}]*\}/g)]
    .flatMap(([, grupo]) => grupo.split(',').map(seletor => seletor.trim()));
  const ocultoPeloCss = no => seletores.some(seletor => {
    const classe = /^\.charles-app \.([\w-]+)(:empty)?$/.exec(seletor);
    return classe && no.className.split(' ').includes(classe[1]) && (!classe[2] || !no.textContent);
  });
  const salvamento = Promise.withResolvers();
  const pagina = ambiente({ frases: [primeira] }, {
    falar: () => Promise.resolve(false),
    salvar: () => salvamento.promise
  });
  pagina.montar(frases);
  const estados = pagina.visiveis('p').filter(no => no.className.split(' ').includes('perfil-estado'));
  assert.equal(estados.length, 2);
  assert.ok(estados.every(ocultoPeloCss));

  pagina.encontrar('button', 'Ouvir').click();
  pagina.encontrar('button', 'Retirar das frases').click();
  await setImmediate();
  const audio = estados.find(no => no.textContent.startsWith('Áudio indisponível.'));
  const gravando = estados.find(no => no.textContent === 'Salvando…');
  assert.ok(audio && gravando);
  assert.equal(ocultoPeloCss(audio), false);
  assert.equal(ocultoPeloCss(gravando), false);
  salvamento.resolve(false);
  await setImmediate();
  assert.equal(gravando.textContent, 'Ainda não foi salvo.');
  assert.equal(ocultoPeloCss(gravando), false);
});

const terceira = { id: 'c', en: 'The window is open.' };
const quarta = { id: 'd', en: 'The door is closed.' };
for (const [cenario, retiradas, restauradas] of [
  ['duas retiradas desfeitas na mesma ordem', [primeira, segunda], [primeira, segunda]],
  ['duas retiradas desfeitas na ordem inversa', [primeira, segunda], [segunda, primeira]],
  ['uma retirada desfeita com duas frases anteriores salvas', [terceira], [terceira]]
]) {
  test('desfazer preserva a ordem da conta ao reabrir com ' + cenario, async t => {
    const inicial = { frases: [primeira, segunda, terceira, quarta] };
    const fluxo = await sessaoComAckAtrasado(t, inicial);
    const pagina = fluxo.abrir(frases);
    const salvar = t.mock.method(pagina.ctx, 'salvar');
    const ordem = inicial.frases.map(frase => frase.en);

    async function acionar(frase, rotulo) {
      const item = pagina.encontrar('h2', frase.en).pai.pai;
      const botao = pagina.encontrar('button', rotulo, item);
      assert.equal(visivel(botao), true);
      botao.click();
      assert.equal(await salvar.mock.calls.at(-1).result, true);
      await setImmediate();
    }

    for (const frase of retiradas) await acionar(frase, 'Retirar das frases');
    assert.deepEqual(JSON.parse(fluxo.sessao.exportar()).frases,
      inicial.frases.filter(frase => !retiradas.includes(frase)));
    for (const frase of restauradas) await acionar(frase, 'Desfazer');
    assert.deepEqual(pagina.visiveis('h2').map(no => no.textContent), ordem);

    await fluxo.reabrirSessao();
    assert.deepEqual(JSON.parse(fluxo.sessao.exportar()), inicial, 'A conta deve preservar a ordem exibida');
    const reaberta = fluxo.abrir(frases);
    assert.deepEqual(reaberta.visiveis('h2').map(no => no.textContent), ordem);
  });
}

test('progresso convida a falar quem resolveu sem ajuda por escrito ou editando, sem repetir a Conversa', () => {
  for (const [modo, convite] of [
    ['escrita', 'Com o combinado confirmado, na próxima revisão tente responder falando.'],
    ['editada', 'Com o combinado confirmado, na próxima revisão tente falar sem editar a transcrição.']
  ]) {
    const dados = { progresso: [{
      id: cafe.id, versao: 1, quando: Date.now(), escuta: 'primeira', modo, resolveu: true, apoio: false, copia: false
    }] };
    const pagina = ambiente(dados, { cenas: [...cenas, { id: 'parque', habilidade: 'combinar', versao: 1 }] });
    pagina.montar(progresso);
    const secao = pagina.encontrar('h2', 'Combinar horários').pai;
    pagina.encontrar('p', convite, secao);
    const lidas = pagina.visiveis('p').flatMap(no => no.textContent.split(/(?<=\.)\s+/));
    assert.deepEqual(lidas, [...new Set(lidas)], modo);
  }
});

const aberturaComRegistro = 'Veja o que você entendeu, como foi a conversa e quando rever.';
const aberturaSemRegistro = 'Quando concluir uma conversa do plano, você vai ver aqui o que entendeu e como foi a conversa.';
const resolvida = quando => ({
  id: aeroporto.id, versao: 1, quando, escuta: 'repetida', modo: 'fala', resolveu: true, apoio: false, copia: false
});

// O parágrafo de abertura é o que vem logo depois do título, no topo da tela.
function aberturaDoProgresso(pagina) {
  const [titulo, guia] = pagina.encontrar('h1', 'Meu progresso').pai.children;
  assert.deepEqual([titulo.tagName, guia.tagName, visivel(guia)], ['h1', 'p', true]);
  return guia;
}

test('com registro, Meu progresso abre dizendo como foi a conversa', () => {
  const pagina = ambiente({ progresso: [resolvida(Date.now())] });
  pagina.montar(progresso);
  assert.equal(aberturaDoProgresso(pagina).textContent, aberturaComRegistro);
  assert.doesNotMatch(pagina.texto, /como respondeu/);
});

test('sem registro, Meu progresso anuncia o que entendeu e como foi a conversa', () => {
  const pagina = ambiente();
  pagina.montar(progresso);
  assert.equal(aberturaDoProgresso(pagina).textContent, aberturaSemRegistro);
  assert.doesNotMatch(pagina.texto, /como respondeu/);
});

test('a abertura de Meu progresso troca quando chega o primeiro registro e quando a tela é montada de novo', () => {
  const pagina = ambiente();
  pagina.montar(progresso);
  assert.equal(aberturaDoProgresso(pagina).textContent, aberturaSemRegistro);
  pagina.confirmar({ progresso: [resolvida(Date.now())] });
  assert.equal(aberturaDoProgresso(pagina).textContent, aberturaComRegistro);
  pagina.desmontar();
  pagina.montar(progresso);
  assert.equal(aberturaDoProgresso(pagina).textContent, aberturaComRegistro);
});

test('fora da abertura, Meu progresso mantém as outras frases nos dois estados', t => {
  const hoje = new Date(2026, 11, 28, 14);
  t.mock.method(Date, 'now', () => +hoje);
  const frasesVisiveis = (no, fora) => no === fora || no.hidden ? []
    : no.texto ? [no.texto] : no.children.flatMap(filho => frasesVisiveis(filho, fora));
  const outras = pagina => frasesVisiveis(pagina.ctx.raiz, aberturaDoProgresso(pagina));
  const pagina = ambiente();
  pagina.montar(progresso);
  assert.deepEqual(outras(pagina), ['Meu progresso', 'Escolher uma conversa', 'Voltar ao meu plano']);
  pagina.confirmar({ progresso: [resolvida(+hoje)] });
  assert.deepEqual(outras(pagina), [
    'Meu progresso', 'Usar transporte', 'Pedir um lugar.',
    'Escuta', 'Rever amanhã', 'Entendeu depois de ouvir de novo.',
    'Conversa', 'Rever em 3 dias', 'Resolveu a situação em inglês.',
    'Falta experimentar em outra situação. Continue praticando em uma conversa conhecida.',
    'Revisar', 'Voltar ao meu plano'
  ]);
});
