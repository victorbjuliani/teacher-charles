import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { cenas as acervo, habilidades as areasReais } from '../public/cenas.js';
import { recomendar } from '../public/evolucao.js';
import { ajustes, catalogo, inicio } from '../public/plano-ui.js';
import { lerRegras } from './support/regras-css.mjs';

class No extends EventTarget {
  constructor(tag, documento, parent = null) {
    super();
    this.tagName = tag;
    // Fora da impressão: uma comparação que falha percorreria a árvore sem fim.
    Object.defineProperties(this, {
      ownerDocument: { value: documento },
      parent: { value: parent, writable: true }
    });
    this.children = [];
    this.attributes = new Map();
    this.className = '';
    this.texto = '';
  }

  get textContent() { return this.texto + this.children.map(filho => filho.textContent).join(''); }
  set textContent(texto) { this.texto = texto; this.replaceChildren(); }
  get value() {
    if (this.tagName === 'select') return this.valor ?? this.children[0]?.value ?? '';
    return this.valor;
  }
  set value(valor) { this.valor = valor; }
  get selectedOptions() { return this.children.filter(filho => filho.value === this.value); }
  get isConnected() { return this === this.ownerDocument.documentElement || Boolean(this.parent?.isConnected); }
  append(...filhos) {
    for (const filho of filhos) filho.parent = this;
    this.children.push(...filhos);
  }
  prepend(filho) {
    filho.remove();
    filho.parent = this;
    this.children.unshift(filho);
  }
  insertBefore(filho, referencia) {
    filho.remove();
    filho.parent = this;
    this.children.splice(this.children.indexOf(referencia), 0, filho);
  }
  replaceChildren(...filhos) {
    for (const filho of [...this.children]) filho.remove();
    this.append(...filhos);
  }
  remove() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  setAttribute(nome, valor) { this.attributes.set(nome, valor); }
  removeAttribute(nome) { this.attributes.delete(nome); }
  getAttribute(nome) { return this.attributes.get(nome); }
  focus(opcoes) {
    this.ownerDocument.activeElement = this;
    this.ownerDocument.opcoesDoFoco = opcoes;
  }
  click() {
    if (!this.disabled) this.dispatchEvent(new Event('click'));
  }
}

const habilidades = [
  ['combinar', 'Combinar horários', 'Dia a dia'],
  ['comprar', 'Pedir e comprar', 'Dia a dia'],
  ['transporte', 'Usar transporte', 'Viagens'],
  ['reservas', 'Fazer uma reserva', 'Viagens'],
  ['problemas', 'Resolver um problema', 'Outras conversas'],
  ['conversar', 'Conversar por prazer', 'Outras conversas']
].map(([id, titulo, grupo]) => ({ id, titulo, grupo, descritor: 'Escolha o que quer praticar.' }));

const cenas = [
  { id: 'cafe', habilidade: 'combinar', titulo: 'Vamos tomar um café?', arte: 'cafe', tipo: 'base', versao: 1 },
  { id: 'parque', habilidade: 'combinar', titulo: 'Caminhada no parque', arte: 'charles', tipo: 'mudanca', versao: 1 },
  { id: 'trem', habilidade: 'transporte', titulo: 'Uma passagem de trem', arte: 'viagem', tipo: 'base', versao: 1 }
].map(cena => ({
  ...cena, exemplo: { en: 'Private example marker', pt: 'Marcador de exemplo' },
  escuta: { opcoes: ['Marcador de opção correta'], correta: 0 }
}));

function fixture(dadosIniciais = {}, opcoes = {}) {
  const documento = {
    createElement: tag => new No(tag, documento),
    createElementNS: (_, tag) => new No(tag, documento)
  };
  const raiz = documento.createElement('main');
  const classes = new Set(dadosIniciais.preferencias?.grande ? ['large'] : []);
  documento.documentElement = documento.createElement('html');
  documento.documentElement.append(raiz);
  documento.documentElement.classList = {
    toggle: (classe, ativa) => ativa ? classes.add(classe) : classes.delete(classe),
    contains: classe => classes.has(classe)
  };

  const chamadas = { navegacao: [], gravacoes: [], recomendacoes: [], audio: [], parar: 0 };
  let controle = new AbortController();
  let dados = dadosIniciais;
  let confirmados = dadosIniciais;
  let podeSair = () => true;
  const ctx = {
    raiz, habilidades, cenas,
    get signal() { return controle.signal; },
    get dados() { return dados; },
    get confirmados() { return confirmados; },
    recomendar(...args) {
      chamadas.recomendacoes.push(args);
      return (opcoes.recomendar ?? recomendar)(...args);
    },
    aoSair: fn => { podeSair = fn; },
    ir(...args) {
      if (podeSair()) chamadas.navegacao.push(args);
    },
    async salvar(atualizado) {
      chamadas.gravacoes.push(atualizado);
      if (opcoes.reterNaFila) dados = atualizado;
      const ok = await (opcoes.salvar?.() ?? true);
      if (ok) dados = confirmados = atualizado;
      return ok;
    },
    falar(...args) {
      chamadas.audio.push(args);
      return opcoes.falar?.() ?? Promise.resolve(true);
    },
    pararAudio() { chamadas.parar++; }
  };

  function* nos(no = raiz) {
    yield no;
    for (const filho of no.children) yield* nos(filho);
  }
  return {
    ctx, documento, chamadas, classes,
    get controle() { return controle; },
    renovarContexto() {
      controle = new AbortController();
      podeSair = () => true;
    },
    enfileirar: novos => { dados = novos; },
    buscar: (tag, texto) => [...nos()].find(no => no.tagName === tag && no.textContent === texto),
    todos: tag => [...nos()].filter(no => no.tagName === tag),
    campo: nome => [...nos()].find(no => no.tagName === 'select' && no.name === nome),
    get texto() { return raiz.textContent; }
  };
}

function conferirTitulo(tela, texto) {
  const titulo = tela.buscar('h1', texto);
  assert.ok(titulo, 'a página tem um título');
  assert.equal(titulo.tabIndex, -1);
  assert.equal(tela.documento.activeElement, titulo);
  assert.equal(tela.todos('h1').length, 1);
}

function mudar(campo, valor) {
  campo.value = valor;
  campo.dispatchEvent(new Event('change'));
}

// Posições em px do documento, com vizinhos diferentes para cada ponta da rolagem. `scrollTo` só anota:
// com a página parada, uma segunda chamada da regra também aparece. Com `raiz.hidden`, nada tem tamanho.
function comGeometria(tela) {
  const rolagens = [];
  const janela = { innerHeight: 720, scrollY: 0, scrollTo(...alvo) { rolagens.push(alvo); } };
  tela.documento.defaultView = janela;
  const acoes = tela.todos('div').find(no => no.className === 'acoes');
  const [recadoDoSom, recadoDaGravacao] = [acoes.parent.parent.children[0].children[1], acoes.parent]
    .map(pai => pai.children.find(no => no.getAttribute('role') === 'status'));
  for (const [no, topo, base] of [
    [tela.todos('h1')[0], 500, 530], [tela.buscar('button', 'Testar o som'), 560, 620], [recadoDoSom, 630, 650],
    [acoes, 850, 930], [acoes.children[0], 856, 912], [acoes.children[1], 862, 906], [recadoDaGravacao, 940, 990]
  ]) no.getBoundingClientRect = () => tela.ctx.raiz.hidden ? { top: 0, bottom: 0 }
    : { top: topo - janela.scrollY, bottom: base - janela.scrollY };
  return { janela, rolagens, recadoDoSom, recadoDaGravacao };
}

test('início usa a recomendação injetada com dados da sessão e abre sua cena', () => {
  const dados = { preferencias: { boasVindas: true, interesse: 'transporte' } };
  const tela = fixture(dados);
  tela.enfileirar({ preferencias: { boasVindas: true, interesse: 'combinar' } });
  const sair = inicio(tela.ctx);
  conferirTitulo(tela, 'Uma passagem de trem');
  assert.deepEqual(tela.chamadas.recomendacoes, [[dados, cenas]]);
  assert.match(tela.texto, /Pratique uma habilidade que você escolheu/);
  assert.ok(tela.todos('div').some(no => no.className === 'cena viagem'));
  assert.equal(tela.buscar('button', 'Começar a conversa').type, 'button');
  tela.buscar('button', 'Começar a conversa').click();
  tela.buscar('button', 'Meu progresso').click();
  assert.deepEqual(tela.chamadas.navegacao, [['cena', 'trem'], ['progresso']]);
  sair();
  assert.equal(tela.ctx.raiz.children.length, 0);
});

test('retoma só o que o recomendador confirmou e preserva pendências ao trocar de cena', () => {
  const dados = {
    preferencias: { boasVindas: true },
    pendentes: { cafe: { etapa: 'virada', quando: 1, versao: 1 } }
  };
  const tela = fixture(dados);
  const sair = inicio(tela.ctx);
  conferirTitulo(tela, 'Vamos tomar um café?');
  assert.match(tela.texto, /Volte à mudança que apareceu na conversa/);
  tela.buscar('button', 'Retomar a conversa').click();
  tela.buscar('button', 'Viagens').click();
  sair();
  const sairCatalogo = catalogo(tela.ctx, 'transporte');
  tela.buscar('button', 'Uma passagem de trem').click();
  sairCatalogo();
  inicio(tela.ctx);
  assert.ok(tela.buscar('button', 'Retomar a conversa'));
  assert.deepEqual(tela.chamadas.navegacao, [['cena', 'cafe'], ['catalogo', 'Viagens'], ['cena', 'trem']]);
  assert.deepEqual(tela.ctx.dados, dados);
  assert.deepEqual(tela.chamadas.gravacoes, []);
});

test('início aceita recomendação sem cena e mantém as alternativas', () => {
  const tela = fixture({ preferencias: { boasVindas: true } }, {
    recomendar: () => ({ cena: null, motivo: 'Nenhuma conversa disponível agora.', retomar: false })
  });
  inicio(tela.ctx);
  conferirTitulo(tela, 'Meu plano');
  assert.match(tela.texto, /Nenhuma conversa disponível agora/);
  assert.equal(tela.todos('button').some(no => no.className === 'principal'), false);
  assert.ok(tela.todos('div').some(no => no.className === 'cena charles'));
  tela.buscar('button', 'Viagens').click();
  assert.deepEqual(tela.chamadas.navegacao, [['catalogo', 'Viagens']]);
});

test('início coloca um título e um motivo longos inteiros no papel', () => {
  const titulo = 'Uma conversa sobre o que fazer quando o horário do trem muda';
  const motivo = 'Você pode praticar como pedir uma alternativa e depois confirmar o novo horário da viagem. '.repeat(6).trim();
  const tela = fixture({ preferencias: { boasVindas: true } }, {
    recomendar: () => ({ cena: { ...cenas[2], titulo }, motivo, retomar: false })
  });
  inicio(tela.ctx);
  conferirTitulo(tela, titulo);
  assert.equal(tela.buscar('p', motivo)?.parent.className, 'balao');
});

test('catálogo agrupa seis habilidades por área e mostra somente títulos da habilidade escolhida', () => {
  const tela = fixture();
  const sair = catalogo(tela.ctx, '<Rota desconhecida>');
  conferirTitulo(tela, 'O que você quer fazer?');
  assert.deepEqual(tela.todos('h2').map(no => no.textContent), ['Dia a dia', 'Viagens', 'Outras conversas']);
  assert.deepEqual(tela.todos('section').slice(1).map(no => no.children[1].children.map(li => li.textContent)),
    [['Combinar horários', 'Pedir e comprar'], ['Usar transporte', 'Fazer uma reserva'],
      ['Resolver um problema', 'Conversar por prazer']]);
  assert.doesNotMatch(tela.texto, /Escolha uma habilidade para ver as conversas/);
  tela.buscar('button', 'Combinar horários').click();
  tela.buscar('button', 'Voltar').click();
  sair();
  const sairAreas = catalogo(tela.ctx);
  conferirTitulo(tela, 'O que você quer fazer?');
  sairAreas();
  catalogo(tela.ctx, 'combinar');
  conferirTitulo(tela, 'Combinar horários');
  assert.match(tela.texto, /Escolha o que quer praticar/);
  assert.deepEqual(tela.todos('button').map(no => no.textContent),
    ['Vamos tomar um café?', 'Caminhada no parque', 'Voltar']);
  assert.doesNotMatch(tela.texto, /exemplo|marker|correta/);
  tela.buscar('button', 'Caminhada no parque').click();
  tela.buscar('button', 'Voltar').click();
  assert.deepEqual(tela.chamadas.navegacao,
    [['catalogo', 'combinar'], ['inicio'], ['cena', 'parque'], ['catalogo', 'Dia a dia']]);
});

test('primeira visita permite seguir sem som nem interesse e monta o plano só após confirmação', async () => {
  const gravacao = Promise.withResolvers();
  const tela = fixture({}, { salvar: () => gravacao.promise });
  const sair = inicio(tela.ctx);
  conferirTitulo(tela, 'Boas-vindas!');
  const salvar = tela.buscar('button', 'Ir para meu plano');
  const letra = tela.campo('grande');
  assert.ok(letra.parent.textContent.startsWith('Tamanho da letra'));
  assert.equal(tela.campo('interesse').value, '');
  assert.equal(tela.campo('ajuda'), undefined);
  mudar(letra, 'grande');
  assert.equal(letra.parent.children[1].textContent, 'Maior');
  assert.ok(tela.classes.has('large'));
  assert.deepEqual(tela.chamadas.gravacoes, []);
  salvar.focus();
  salvar.click();
  salvar.click();
  assert.equal(tela.documento.activeElement, salvar);
  assert.equal(salvar.getAttribute('aria-disabled'), 'true');
  assert.equal(tela.todos('fieldset')[0].disabled, true);
  assert.equal(tela.buscar('button', 'Ajuda').disabled, true);
  tela.ctx.ir('frases');
  assert.deepEqual(tela.chamadas.navegacao, []);
  assert.deepEqual(tela.chamadas.audio, []);
  assert.deepEqual(tela.chamadas.gravacoes, [{ preferencias: { grande: true, ajuda: 'normal', boasVindas: true } }]);
  gravacao.resolve(true);
  await setImmediate();
  assert.deepEqual(tela.chamadas.navegacao, [['inicio']]);
  sair();
  assert.ok(tela.classes.has('large'));
  inicio(tela.ctx);
  conferirTitulo(tela, 'Vamos tomar um café?');
});

test('as boas-vindas trazem as ações antes das listas, e Ajustes fica com a ordem de sempre', () => {
  const listas = (...nomes) => ['fieldset', 'plano-campos', nomes];
  const recado = ['p', 'plano-estado', ''];
  for (const [abrir, abertura, acao, faixa] of [
    [inicio, ['Boas-vindas!', 'Sou o Charles. Vamos praticar inglês juntos, no seu ritmo.'], 'Ir para meu plano', acoes => [
      acoes, recado, ['p', 'plano-ajuste', 'Se quiser, ajuste agora. Estas opções também ficam em Ajustes.'],
      listas('Tamanho da letra', 'O que você quer praticar?')]],
    [ajustes, ['Ajustes'], 'Salvar e voltar ao plano', acoes => [
      listas('Tamanho da letra', 'Ajuda nas conversas', 'O que você quer praticar?'), recado, acoes]]
  ]) {
    const tela = fixture();
    abrir(tela.ctx);
    const papel = tela.todos('div').find(no => no.className === 'plano-preferencias faixa-xadrez');
    assert.deepEqual(papel.children.map(no => [no.tagName, no.className, {
      div: () => no.children.map(filho => filho.textContent), fieldset: () => no.children.map(filho => filho.texto)
    }[no.tagName]?.() ?? no.textContent]), faixa(['div', 'acoes', [acao, 'Ajuda']]));
    assert.equal(papel.children.find(no => no.className === 'plano-estado').getAttribute('role'), 'status');
    const balao = tela.todos('h1')[0].parent;
    assert.deepEqual(balao.children.slice(1).map(no => no.textContent), [...abertura, 'Testar o som', '']);
  }
});

test('as boas-vindas guardam a ajuda que a conta já traz, inclusive a que chegou depois de abrir', async () => {
  for (const [conta, naFila, esperada] of [['mais', 'mais', 'mais'], ['mais', 'menos', 'menos'], [undefined, undefined, 'normal']]) {
    const tela = fixture({ preferencias: { boasVindas: false, ...conta && { ajuda: conta } } });
    inicio(tela.ctx);
    assert.equal(tela.campo('ajuda'), undefined);
    tela.enfileirar({ preferencias: { boasVindas: false, ...naFila && { ajuda: naFila } } });
    tela.buscar('button', 'Ir para meu plano').click();
    await setImmediate();
    assert.deepEqual(tela.chamadas.gravacoes, [{ preferencias: { grande: false, ajuda: esperada, boasVindas: true } }]);
  }
});

test('preferências importadas sem boas-vindas passam pela primeira visita', () => {
  const tela = fixture({ preferencias: { grande: true, interesse: 'reservas', boasVindas: false } });
  inicio(tela.ctx);
  conferirTitulo(tela, 'Boas-vindas!');
  assert.equal(tela.campo('grande').value, 'grande');
  assert.equal(tela.campo('interesse').value, 'reservas');
  assert.deepEqual(tela.chamadas.recomendacoes, []);
  assert.deepEqual(tela.chamadas.gravacoes, []);
});

test('ajustes carregam preferências, removem interesse antigo e preservam outros dados', async () => {
  const inicial = {
    preferencias: { boasVindas: true, grande: true, ajuda: 'mais', interesse: 'reservas', voz: 'sintetica' },
    pendentes: { cafe: { etapa: 'abertura', quando: 1 } },
    legado: { importado: true }
  };
  const tela = fixture(inicial);
  const sair = ajustes(tela.ctx);
  conferirTitulo(tela, 'Ajustes');
  assert.equal(tela.campo('grande').value, 'grande');
  assert.equal(tela.campo('ajuda').value, 'mais');
  assert.equal(tela.campo('interesse').value, 'reservas');
  mudar(tela.campo('grande'), 'normal');
  mudar(tela.campo('ajuda'), 'menos');
  mudar(tela.campo('interesse'), '');
  assert.equal(tela.classes.has('large'), false);
  const importado = { ...inicial, frases: [{ id: 'exemplo', en: 'Thanks.', pt: 'Obrigada.', origem: 'cafe' }] };
  tela.enfileirar(importado);
  tela.buscar('button', 'Salvar e voltar ao plano').click();
  await setImmediate();
  assert.deepEqual(tela.chamadas.gravacoes, [{
    ...importado, preferencias: { boasVindas: true, grande: false, ajuda: 'menos', voz: 'sintetica' }
  }]);
  sair();
  assert.equal(tela.classes.has('large'), false);
});

for (const modo of ['recusado', 'rejeitado']) {
  test(`salvamento ${modo} preserva o rascunho e permite ajuda e nova confirmação`, async () => {
    const gravacao = Promise.withResolvers();
    let primeira = true;
    const tela = fixture({}, {
      salvar: () => {
        if (!primeira) return true;
        primeira = false;
        return gravacao.promise;
      }
    });
    inicio(tela.ctx);
    const salvar = tela.buscar('button', 'Ir para meu plano');
    mudar(tela.campo('grande'), 'grande');
    mudar(tela.campo('interesse'), 'transporte');
    salvar.focus();
    salvar.click();
    if (modo === 'recusado') gravacao.resolve(false);
    else gravacao.reject(new Error('Falha simulada'));
    await setImmediate();
    assert.equal(tela.documento.activeElement, salvar);
    assert.match(tela.texto, /Não foi possível salvar suas escolhas/);
    assert.ok(tela.todos('p').some(no => no.getAttribute('role') === 'status' && no.textContent.includes('salvar')));
    assert.equal(tela.campo('interesse').value, 'transporte');
    assert.equal(tela.campo('grande').value, 'grande');
    assert.equal(tela.todos('fieldset')[0].disabled, false);
    assert.equal(salvar.getAttribute('aria-disabled'), undefined);
    assert.deepEqual(tela.chamadas.navegacao, []);
    tela.buscar('button', 'Ajuda').click();
    salvar.click();
    await setImmediate();
    assert.equal(tela.ctx.dados.preferencias.interesse, 'transporte');
    assert.deepEqual(tela.chamadas.navegacao, [['ajuda'], ['inicio']]);
  });
}

test('falha incerta preserva a fila e volta da Ajuda às preferências confirmadas', async () => {
  const tela = fixture({}, {
    salvar: async () => new Response(null, { status: 503 }).ok,
    reterNaFila: true
  });
  const sair = inicio(tela.ctx);
  mudar(tela.campo('grande'), 'grande');
  mudar(tela.campo('interesse'), 'transporte');
  tela.buscar('button', 'Ir para meu plano').click();
  await setImmediate();
  assert.match(tela.texto, /Não foi possível salvar suas escolhas/);
  assert.deepEqual(tela.ctx.confirmados, {});
  assert.deepEqual(tela.ctx.dados.preferencias, {
    boasVindas: true, grande: true, ajuda: 'normal', interesse: 'transporte'
  });
  assert.ok(tela.classes.has('large'));

  tela.buscar('button', 'Ajuda').click();
  tela.controle.abort();
  sair();
  assert.deepEqual(tela.chamadas.navegacao, [['ajuda']]);
  assert.equal(tela.classes.has('large'), false);

  tela.renovarContexto();
  inicio(tela.ctx);
  conferirTitulo(tela, 'Boas-vindas!');
  assert.equal(tela.campo('grande').value, 'normal');
  assert.equal(tela.campo('interesse').value, '');
  assert.deepEqual(tela.chamadas.gravacoes, [tela.ctx.dados]);
});

test('só a falha do salvamento nas boas-vindas move a página, até as ações e o erro caberem', async () => {
  for (const [caso, abrir, ok, rolagem, esperadas] of [
    ['falha vinda de cima', inicio, false, 0, [[0, 282]]],
    ['falha com as ações acima da janela', inicio, false, 1000, [[0, 842]]],
    ['sucesso', inicio, true, 0, []],
    ['falha em Ajustes', ajustes, false, 0, []]
  ]) {
    const gravacao = Promise.withResolvers();
    const tela = fixture({}, { salvar: () => gravacao.promise });
    abrir(tela.ctx);
    const { janela, rolagens, recadoDaGravacao } = comGeometria(tela);
    janela.scrollY = rolagem;
    tela.todos('button').find(no => ['Ir para meu plano', 'Salvar e voltar ao plano'].includes(no.textContent)).click();
    assert.equal(recadoDaGravacao.textContent, 'Salvando suas escolhas…', caso);
    assert.deepEqual(rolagens, [], caso + ': enquanto salva');
    let recadoAoRolar;
    janela.scrollTo = (...alvo) => { rolagens.push(alvo); recadoAoRolar = recadoDaGravacao.textContent; };
    gravacao.resolve(ok);
    await setImmediate();
    assert.deepEqual(rolagens, esperadas, caso);
    const erro = 'Não foi possível salvar suas escolhas. Tente de novo ou abra a Ajuda.';
    if (!ok) assert.equal(recadoDaGravacao.textContent, erro, caso);
    if (esperadas.length) assert.equal(recadoAoRolar, erro, 'a página é medida com o erro já escrito');
  }
});

// A tela que pede o aviso da volta ao aplicativo. Cada resposta da conta e cada volta devolvem as rolagens que causaram.
function comVolta(abrir = inicio) {
  const gravacoes = [];
  const tela = fixture({}, { salvar() {
    gravacoes.push(Promise.withResolvers());
    return gravacoes.at(-1).promise;
  } });
  let reaparecer;
  tela.ctx.aoReaparecer = fn => { reaparecer = fn; };
  abrir(tela.ctx);
  const { janela, rolagens, recadoDaGravacao: recado } = comGeometria(tela);
  const botao = tela.todos('button').find(no => ['Ir para meu plano', 'Salvar e voltar ao plano'].includes(no.textContent));
  return {
    tela, recado, botao,
    tocar() { tela.ctx.raiz.hidden = false; botao.focus(); botao.click(); },
    async responder(ok, { escondido = false } = {}) {
      tela.ctx.raiz.hidden = escondido;
      gravacoes.at(-1).resolve(ok);
      await setImmediate();
      return rolagens.splice(0);
    },
    voltar(rolagem = 0, { escondido = false } = {}) {
      tela.ctx.raiz.hidden = escondido;
      janela.scrollY = rolagem;
      reaparecer?.();
      return rolagens.splice(0);
    }
  };
}

test('a falha das boas-vindas que chega com o aplicativo escondido vem à janela na volta, uma vez, sem mudar o foco', async () => {
  for (const [caso, rolagem, esperadas] of [
    ['ações e recado abaixo da janela', 0, [[0, 282]]],
    ['ações e recado acima da janela', 1000, [[0, 842]]],
    ['só o recado cortado', 250, [[0, 282]]],
    ['só as ações cortadas', 900, [[0, 842]]],
    ['trecho inteiro na janela', 500, []]
  ]) {
    const { tela, recado, botao, tocar, responder, voltar } = comVolta();
    tocar();
    assert.deepEqual(await responder(false, { escondido: true }), [], `${caso}: escondida, a página fica parada`);
    assert.equal(recado.textContent, 'Não foi possível salvar suas escolhas. Tente de novo ou abra a Ajuda.');
    assert.deepEqual(voltar(rolagem), esperadas, caso);
    assert.deepEqual(voltar(), [], `${caso}: a segunda volta não move a página`);
    assert.equal(tela.documento.activeElement, botao, `${caso}: o foco fica no botão`);
  }
});

test('o toque seguinte em “Ir para meu plano” desfaz a espera da falha anterior', async () => {
  const { tocar, responder, voltar } = comVolta();
  tocar();
  await responder(false, { escondido: true });
  tocar();
  assert.deepEqual(voltar(), [], 'a página fica parada enquanto salva');
  assert.deepEqual(await responder(false), [[0, 282]]);
  assert.deepEqual(voltar(), []);
});

test('a volta que ainda não mostra as boas-vindas guarda a falha para a seguinte', async () => {
  const { tocar, responder, voltar } = comVolta();
  tocar();
  await responder(false, { escondido: true });
  assert.deepEqual(voltar(0, { escondido: true }), []);
  assert.deepEqual(voltar(), [[0, 282]]);
  assert.deepEqual(voltar(), []);
});

test('sem falha escondida nas boas-vindas, a volta não move a página', async () => {
  for (const [caso, abrir, ok, escondido, naChegada] of [
    ['falha vista antes de esconder', inicio, false, false, [[0, 282]]],
    ['sucesso escondido', inicio, true, true, []],
    ['falha escondida em Ajustes', ajustes, false, true, []],
    ['falha à vista em Ajustes', ajustes, false, false, []]
  ]) {
    const { tela, tocar, responder, voltar } = comVolta(abrir);
    tocar();
    assert.deepEqual(await responder(ok, { escondido }), naChegada, caso);
    assert.deepEqual(voltar(), [], caso);
    assert.deepEqual(tela.chamadas.navegacao, ok ? [['inicio']] : [], caso);
  }
});

test('campos mantêm o texto inteiro das opções inicial e escolhida no controle', () => {
  const tela = fixture({ preferencias: { boasVindas: true, interesse: 'problemas' } });
  ajustes(tela.ctx);
  for (const [nome, rotulo, inicial, valor, texto] of [
    ['grande', 'Tamanho da letra', 'Normal', 'grande', 'Maior'],
    ['ajuda', 'Ajuda nas conversas', 'Quando eu pedir', 'menos', 'Menos ajuda'],
    ['interesse', 'O que você quer praticar?', 'Resolver um problema', 'conversar', 'Conversar por prazer']
  ]) {
    const campo = tela.campo(nome);
    const label = campo.parent;
    assert.equal(label.tagName, 'label');
    assert.equal(label.texto, rotulo);
    const escolhido = label.children[1];
    assert.equal(escolhido.className, 'plano-valor');
    assert.equal(escolhido.getAttribute('aria-hidden'), 'true');
    assert.equal(escolhido.textContent, inicial);
    mudar(campo, valor);
    assert.equal(escolhido.textContent, texto);
  }
  const interesse = tela.campo('interesse');
  mudar(interesse, '');
  assert.equal(interesse.parent.children[1].textContent, 'Deixar para depois');
});

test('interesse salvo que saiu do catálogo volta à opção de escolher depois', () => {
  const tela = fixture({ preferencias: { boasVindas: true, interesse: 'habilidade-antiga' } });
  ajustes(tela.ctx);
  const interesse = tela.campo('interesse');
  assert.equal(interesse.value, '');
  assert.equal(interesse.parent.children[1].textContent, 'Deixar para depois');
});

test('desmontar sem confirmação descarta a letra provisória e encerra o áudio', async () => {
  const audio = Promise.withResolvers();
  const tela = fixture({}, { falar: () => audio.promise });
  const sair = inicio(tela.ctx);
  mudar(tela.campo('grande'), 'grande');
  tela.buscar('button', 'Testar o som').click();
  assert.equal(tela.classes.has('large'), true);
  tela.ctx.ir('frases');
  assert.deepEqual(tela.chamadas.navegacao, [['frases']]);
  const papelAnterior = tela.ctx.raiz.children[0];
  sair();
  assert.equal(tela.chamadas.parar, 1);
  assert.equal(tela.ctx.raiz.children.length, 0);
  assert.equal(tela.classes.has('large'), false);
  audio.resolve(false);
  await setImmediate();
  assert.doesNotMatch(papelAnterior.textContent, /som não tocou/);
  assert.deepEqual(tela.chamadas.gravacoes, []);
});

test('resposta de gravação é ignorada quando a tela foi removida', async () => {
  const gravacao = Promise.withResolvers();
  const tela = fixture({}, { salvar: () => gravacao.promise });
  const sair = inicio(tela.ctx);
  tela.buscar('button', 'Ir para meu plano').click();
  sair();
  gravacao.resolve(true);
  await setImmediate();
  assert.deepEqual(tela.chamadas.navegacao, []);
});

test('resposta de gravação é ignorada quando a sessão já foi encerrada', async () => {
  const gravacao = Promise.withResolvers();
  const tela = fixture({}, { salvar: () => gravacao.promise });
  inicio(tela.ctx);
  tela.buscar('button', 'Ir para meu plano').click();
  tela.controle.abort();
  gravacao.resolve(true);
  await setImmediate();
  assert.deepEqual(tela.chamadas.navegacao, []);
});

test('som usa o arquivo local e ignora retorno interrompido ao iniciar novo teste', async () => {
  const pendentes = [Promise.withResolvers(), Promise.withResolvers()];
  const tela = fixture({}, { falar: () => pendentes[tela.chamadas.audio.length - 1].promise });
  const sair = ajustes(tela.ctx);
  const ouvir = tela.buscar('button', 'Testar o som');
  ouvir.focus();
  ouvir.click();
  assert.equal(ouvir.textContent, 'Parar o som');
  ouvir.click();
  assert.equal(ouvir.textContent, 'Testar o som');
  assert.equal(tela.chamadas.parar, 1);
  ouvir.click();
  pendentes[0].resolve(false);
  await setImmediate();
  assert.equal(ouvir.textContent, 'Parar o som');
  assert.doesNotMatch(tela.texto, /som não tocou/);
  pendentes[1].resolve(true);
  await setImmediate();
  assert.match(tela.texto, /O teste terminou/);
  assert.equal(ouvir.textContent, 'Testar o som');
  assert.equal(tela.documento.activeElement, ouvir);
  assert.deepEqual(tela.chamadas.audio, Array(2).fill([{ en: '', pt: '' }, false, '/audio/3.mp3']));
  sair();
  assert.equal(tela.chamadas.parar, 1);
});

const perguntas = tela => tela.todos('div').filter(no => no.className === 'acoes som-ouviu');

test('nas boas-vindas o teste de som termina com uma pergunta, e a página se move até ela e o próximo passo', async () => {
  for (const [caso, rolagem, alvo] of [['vinda de cima', 0, 204], ['rolada até as listas', 700, 492]]) {
    const tela = fixture();
    inicio(tela.ctx);
    const ouvir = tela.buscar('button', 'Testar o som');
    const { janela, rolagens, recadoDoSom } = comGeometria(tela);
    assert.equal(recadoDoSom.textContent, '');
    let perguntasAoRolar;
    janela.scrollY = rolagem;
    janela.scrollTo = (...destino) => { rolagens.push(destino); perguntasAoRolar = perguntas(tela).length; };
    ouvir.click();
    assert.deepEqual(perguntas(tela), [], caso);
    await setImmediate();
    assert.deepEqual(rolagens, [[0, alvo]], caso);
    assert.equal(perguntasAoRolar, 1, 'a página é medida com a pergunta já na tela');
    assert.equal(recadoDoSom.textContent, 'Deu para ouvir?');
    assert.equal(recadoDoSom.getAttribute('role'), 'status');
    const irmaos = recadoDoSom.parent.children;
    const [grupo] = perguntas(tela);
    assert.equal(irmaos.indexOf(grupo), irmaos.indexOf(recadoDoSom) + 1);
    assert.deepEqual(grupo.children.map(no => [no.tagName, no.type, no.className, no.textContent]),
      [['button', 'button', 'apoio', 'Ouvi'], ['button', 'button', 'apoio', 'Não ouvi']]);
    assert.equal(tela.documento.activeElement, ouvir);
    assert.deepEqual(tela.documento.opcoesDoFoco, { preventScroll: true });
    assert.doesNotMatch(tela.texto, /O teste terminou/);
  }
});

test('a resposta sobre o som troca o recado sem mover a página, e um teste novo volta a perguntar', async () => {
  for (const [resposta, recado] of [
    ['Ouvi', 'Som conferido.'],
    ['Não ouvi', 'Toque em Testar o som e aumente o volume do celular enquanto ele toca. Se usar fone, confira se está conectado.']
  ]) {
    const tela = fixture();
    inicio(tela.ctx);
    const ouvir = tela.buscar('button', 'Testar o som');
    const { rolagens, recadoDoSom } = comGeometria(tela);
    ouvir.click();
    await setImmediate();
    rolagens.length = 0;
    const escolhido = tela.buscar('button', resposta);
    escolhido.focus();
    escolhido.click();
    assert.equal(recadoDoSom.textContent, recado);
    assert.ok(recadoDoSom.isConnected);
    assert.deepEqual(perguntas(tela), []);
    assert.equal(tela.documento.activeElement, ouvir);
    assert.deepEqual(tela.documento.opcoesDoFoco, { preventScroll: true });
    assert.deepEqual(rolagens, [], resposta);

    ouvir.click();
    assert.equal(recadoDoSom.textContent, '');
    await setImmediate();
    assert.equal(recadoDoSom.textContent, 'Deu para ouvir?');
    assert.equal(perguntas(tela).length, 1);
    assert.deepEqual(rolagens, [[0, 204]]);
    // Sem responder, o teste seguinte tira a pergunta enquanto toca.
    ouvir.click();
    assert.equal(recadoDoSom.textContent, '');
    assert.deepEqual(perguntas(tela), []);
    await setImmediate();
    assert.equal(perguntas(tela).length, 1);
  }
});

// Termina o teste de som das boas-vindas com o Menu e o foco onde `preparar` os deixar. O `body` e o Menu
// só entram na tela falsa aqui.
async function terminarTesteDeSom(preparar) {
  const som = Promise.withResolvers();
  const tela = fixture({}, { falar: () => som.promise });
  inicio(tela.ctx);
  const ouvir = tela.buscar('button', 'Testar o som');
  const geometria = comGeometria(tela);
  const menu = { open: false };
  tela.documento.getElementById = id => id === 'menu' ? menu : null;
  tela.documento.body = tela.documento.createElement('body');
  const focos = [];
  const focar = ouvir.focus;
  ouvir.focus = opcoes => { focos.push(opcoes); focar.call(ouvir, opcoes); };
  ouvir.click();
  preparar({ tela, ouvir, menu });
  const antes = tela.documento.activeElement;
  som.resolve(true);
  await setImmediate();
  return { tela, ouvir, menu, focos, antes, ...geometria };
}

function conferirPergunta({ tela, recadoDoSom }, caso) {
  assert.equal(recadoDoSom.textContent, 'Deu para ouvir?', caso);
  assert.deepEqual(perguntas(tela).map(grupo => grupo.children.map(no => no.textContent)), [['Ouvi', 'Não ouvi']], caso);
}

function conferirParada(fim, caso) {
  conferirPergunta(fim, caso);
  assert.deepEqual(fim.rolagens, [], caso);
  assert.deepEqual(fim.focos, [], caso);
  assert.equal(fim.tela.documento.activeElement, fim.antes, caso);
}

test('nas boas-vindas com o Menu aberto no fim do teste de som, a pergunta aparece sem mover foco nem página', async () => {
  for (const [caso, onde] of [
    ['foco no botão do som', ({ ouvir }) => ouvir],
    ['sem elemento em foco', ({ tela }) => tela.documento.body]
  ]) {
    conferirParada(await terminarTesteDeSom(alvos => {
      alvos.menu.open = true;
      alvos.tela.documento.activeElement = onde(alvos);
    }), caso);
  }
});

test('nas boas-vindas com o foco em outro controle no fim do teste de som, o foco e a página ficam onde estão', async () => {
  for (const [caso, onde] of [
    ['“Tamanho da letra”', tela => tela.campo('grande')],
    ['lista de interesse', tela => tela.campo('interesse')],
    ['“Ir para meu plano”', tela => tela.buscar('button', 'Ir para meu plano')],
    ['“Ajuda”', tela => tela.buscar('button', 'Ajuda')],
    ['resumo do cabeçalho', tela => tela.documento.createElement('summary')]
  ]) {
    conferirParada(await terminarTesteDeSom(({ tela }) => { tela.documento.activeElement = onde(tela); }), caso);
  }
});

test('nas boas-vindas sem outro controle em foco, o teste de som leva o foco ao botão do som e move a página', async () => {
  for (const [caso, onde] of [
    ['botão do som', ({ ouvir }) => ouvir],
    ['título', ({ tela }) => tela.todos('h1')[0]],
    ['corpo da página', ({ tela }) => tela.documento.body],
    ['nenhum elemento', () => null]
  ]) {
    const fim = await terminarTesteDeSom(alvos => { alvos.tela.documento.activeElement = onde(alvos); });
    conferirPergunta(fim, caso);
    assert.deepEqual(fim.focos, [{ preventScroll: true }], caso);
    assert.equal(fim.tela.documento.activeElement, fim.ouvir, caso);
    assert.deepEqual(fim.rolagens, [[0, 204]], caso);
  }
});

test('a resposta sobre o som devolve o foco ao botão do som quando a pergunta nasceu com o Menu aberto', async () => {
  for (const resposta of ['Ouvi', 'Não ouvi']) {
    const { tela, ouvir, focos, rolagens } = await terminarTesteDeSom(({ menu }) => { menu.open = true; });
    const escolhido = tela.buscar('button', resposta);
    escolhido.focus();
    escolhido.click();
    assert.equal(tela.documento.activeElement, ouvir, resposta);
    assert.deepEqual(focos, [{ preventScroll: true }], resposta);
    assert.deepEqual(rolagens, [], resposta);
  }
});

test('parar, falhar, voltar atrasado ou sair da tela não pergunta nem move a página, e Ajustes também não', async () => {
  const falha = 'O som não tocou. Você pode tentar de novo.';
  for (const [caso, abrir, tocou, agir, esperado] of [
    ['parar', inicio, true, ({ ouvir }) => ouvir.click(), ''],
    ['retorno velho durante um teste novo', inicio, true, ({ ouvir }) => { ouvir.click(); ouvir.click(); }, ''],
    ['tela removida', inicio, true, ({ sair }) => sair(), ''],
    ['falha', inicio, false, () => {}, falha],
    ['fim em Ajustes', ajustes, true, () => {}, 'O teste terminou.'],
    ['falha em Ajustes', ajustes, false, () => {}, falha]
  ]) {
    const testes = [Promise.withResolvers(), Promise.withResolvers()];
    const tela = fixture({}, { falar: () => testes[tela.chamadas.audio.length - 1].promise });
    const sair = abrir(tela.ctx);
    const ouvir = tela.buscar('button', 'Testar o som');
    const { rolagens, recadoDoSom } = comGeometria(tela);
    const balao = recadoDoSom.parent, quantos = balao.children.length;
    ouvir.click();
    agir({ ouvir, sair });
    testes[0].resolve(tocou);
    await setImmediate();
    assert.equal(recadoDoSom.textContent, esperado, caso);
    assert.equal(balao.children.length, quantos, caso);
    assert.deepEqual(rolagens, [], caso);
    assert.notEqual(tela.documento.activeElement, ouvir, caso + ': o foco fica onde estava');
  }
});

for (const modo of ['indisponível', 'com erro']) {
  test(`som ${modo} informa a falha e continua opcional`, async () => {
    const tela = fixture({}, { falar: async () => {
      if (modo === 'com erro') throw new Error('Falha simulada');
      return false;
    } });
    inicio(tela.ctx);
    tela.buscar('button', 'Testar o som').click();
    await setImmediate();
    assert.ok(tela.buscar('button', 'Testar o som'));
    assert.match(tela.texto, /O som não tocou/);
    assert.ok(tela.todos('p').some(no => no.getAttribute('role') === 'status' && no.textContent.includes('som')));
    tela.buscar('button', 'Ir para meu plano').click();
    await setImmediate();
    assert.deepEqual(tela.chamadas.navegacao, [['inicio']]);
  });
}

test('a entrada aplica o tema e os alvos continuam restritos à classe da interface', () => {
  const css = readFileSync(new URL('../public/interface.css', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<body class="charles-app">/);
  assert.match(html, /<link rel="stylesheet" href="interface\.css">/);
  assert.match(html, /<script type="module" src="charles\.js"><\/script>/);
  assert.doesNotMatch(html, /src="(?:app|plano-ui|livre|gravador)\.js"/);
  for (const [, seletor] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]+\}/g)) {
    assert.match(seletor.trim(), /^(body)?\.charles-app\b/);
  }
  assert.match(css, /:is\(button, a, select, summary\)\s*{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/);
  assert.match(css, /\.charles-app main\s*{[^}]*container:\s*charles\s*\/\s*inline-size;/);
  assert.match(css, /\.principal\s*{[^}]*min-height:\s*56px;/);
});

test('tema realça o catálogo e o progresso somente em dispositivos com hover', () => {
  const css = readFileSync(new URL('../public/interface.css', import.meta.url), 'utf8');
  assert.equal([...css.matchAll(/\.charles-app [^{}]+:hover\s*{/g)].length, 1);
  assert.match(css, /@media\s*\(hover:\s*hover\)\s*{\s*\.charles-app :is\(\.plano-escolha, \.plano-progresso, \.plano-area\):hover\s*{/);
});

test('tema deixa a opção quebrar linhas sobre a área clicável e mostra o foco do seletor', () => {
  const css = readFileSync(new URL('../public/interface.css', import.meta.url), 'utf8');
  assert.match(css, /\.plano-campos label\s*{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);/);
  assert.match(css, /\.plano-campos :is\(select, \.plano-valor\)\s*{[^}]*grid-area:\s*2 \/ 1;/);
  assert.match(css, /\.plano-preferencias\s*{[^}]*padding-inline:\s*max\(1rem, 4vw\);/);
  assert.match(css, /\.plano-preferencias > \*\s*{[^}]*max-inline-size:\s*36rem;/);
  const seletor = css.match(/\.plano-campos select\s*{([^}]*)}/)?.[1] ?? '';
  for (const regra of ['width: 100%;', 'height: 100%;', 'opacity: 0;', 'font: inherit;']) {
    assert.ok(seletor.includes(regra), regra);
  }
  const rotulo = css.match(/\.charles-app \.plano-valor\s*{([^}]*)}/)?.[1] ?? '';
  assert.match(rotulo, /padding:\s*\.35em min\(\.45em, 3vw\);/);
  assert.match(rotulo, /pointer-events:\s*none;/);
  assert.match(css, /\.charles-app select:focus-visible \+ \.plano-valor\s*{[^}]*outline:/);
  assert.match(css, /select:disabled \+ \.plano-valor\)\s*{[^}]*opacity:/);
});

test('os objetos do plano levam às áreas correspondentes e o catálogo recebe o foco na área escolhida', () => {
  for (const [nome, sprite] of [['Dia a dia', 1], ['Viagens', 2], ['Outras conversas', 0]]) {
    const tela = fixture({ preferencias: { boasVindas: true } });
    inicio(tela.ctx);
    assert.deepEqual(tela.todos('button').filter(no => no.className === 'plano-area').map(no => no.textContent),
      ['Dia a dia', 'Viagens', 'Outras conversas']);
    const atalho = tela.buscar('button', nome);
    assert.equal(atalho.children[0].className, 'object object-' + sprite);
    assert.equal(atalho.children[0].getAttribute('aria-hidden'), 'true');
    atalho.click();
    assert.deepEqual(tela.chamadas.navegacao, [['catalogo', nome]]);
    assert.deepEqual(tela.documento.opcoesDoFoco, { preventScroll: true }, 'o plano abre no topo');
    catalogo(tela.ctx, nome);
    assert.equal(tela.documento.activeElement, tela.buscar('h2', nome));
    assert.equal(tela.documento.activeElement.tabIndex, -1);
    assert.deepEqual(tela.documento.opcoesDoFoco, { preventScroll: false }, 'a página rola até a área');
    assert.equal(tela.documento.activeElement.children[0].className, 'object object-' + sprite);
    assert.equal(tela.todos('h2').length, 3);
    assert.equal(tela.todos('li').length, 6);
  }
});

test('plano e recepção montam cena e balão juntos, com ícones sem repetir os rótulos', () => {
  for (const [boasVindas, texto] of [[true, 'Começar a conversa'], [false, 'Testar o som']]) {
    const tela = fixture({ preferencias: { boasVindas } });
    inicio(tela.ctx);
    const controle = tela.buscar('button', texto);
    const [cena, balao] = controle.parent.parent.children;
    assert.equal(cena.className, 'cena cafe');
    assert.equal(balao.className, 'balao');
    assert.equal(controle.className, 'principal');
    assert.equal(controle.children[0].getAttribute('aria-hidden'), 'true');
    assert.match(controle.children[0].children[0].getAttribute('href'), /icones\.svg#ondas$/);
    assert.equal(balao.children[0].getAttribute('class'), 'balao-ponta');
    if (!boasVindas) assert.match(balao.textContent, /Sou o Charles\./);
    else {
      const [icone] = tela.buscar('button', 'Meu progresso').children;
      assert.equal(icone.getAttribute('aria-hidden'), 'true');
      assert.match(icone.children[0].getAttribute('href'), /icones\.svg#caderno$/);
    }
  }
});

test('o aviso do teste de som aparece depois do botão', () => {
  for (const boasVindas of [false, true]) {
    const tela = fixture({ preferencias: { boasVindas } });
    (boasVindas ? ajustes : inicio)(tela.ctx);
    const som = tela.buscar('button', 'Testar o som');
    const irmaos = som.parent.children;
    assert.ok(irmaos.indexOf(som) < irmaos.findIndex(no => no.className === 'plano-estado'));
  }
});

test('ajustes usam o som como apoio e deixam o destaque para salvar', () => {
  const tela = fixture({ preferencias: { boasVindas: true } });
  ajustes(tela.ctx);
  const som = tela.buscar('button', 'Testar o som');
  assert.equal(som.className, 'apoio');
  assert.equal(som.parent.className, 'balao');
  assert.deepEqual(tela.todos('button').filter(no => no.className === 'principal').map(no => no.textContent),
    ['Salvar e voltar ao plano']);
  assert.doesNotMatch(tela.texto, /Sou o Charles/);
});

test('cada habilidade do acervo mostra ao lado do título o objeto de sua área', () => {
  const objetos = { 'Dia a dia': 'object-1', 'Viagens': 'object-2', 'Outras conversas': 'object-0' };
  assert.deepEqual([...new Set(areasReais.map(item => item.grupo))], Object.keys(objetos));
  for (const { id, titulo, grupo } of areasReais) {
    const tela = fixture();
    tela.ctx.habilidades = areasReais;
    catalogo(tela.ctx, id);
    conferirTitulo(tela, titulo);
    const [h1] = tela.todos('h1');
    assert.equal(h1.className, 'plano-ilustrado');
    assert.equal(h1.children[0].className, 'object ' + objetos[grupo]);
    assert.equal(h1.children[0].getAttribute('aria-hidden'), 'true');
  }
  const tela = fixture();
  catalogo(tela.ctx);
  assert.deepEqual(tela.todos('h1')[0].children, []);
});

test('primeiro plano do acervo convida para o café', () => {
  const tela = fixture({ preferencias: { boasVindas: true } });
  tela.ctx.cenas = acervo;
  inicio(tela.ctx);
  conferirTitulo(tela, 'Vamos tomar um café?');
  assert.ok(tela.buscar('p', 'Descobri um café perto do parque. Vamos combinar um horário?'));
});

const empilhadaBaixa = '@media (max-height: 30rem) @container charles (width < 54rem)';
const largaBaixa = '@media (max-height: 30rem) @container charles (min-width: 54rem)';

// [consulta, seletor, declarações que a tela precisa]
const regrasDaMesa = [
  ['', '.mesa > .cena', 'height: min(60vw, 23rem)', 'min-height: 0'],
  ['', '.balao', 'margin-top: -1rem', 'background: var(--milk)', 'text-align: center'],
  ['', '.balao > button', 'flex-wrap: wrap', 'width: min(100%, 22rem)', 'min-height: 3.75rem'],
  ['', '.som-ouviu', 'justify-content: center', 'margin-block-start: .5rem'],
  ['', '.som-ouviu > button', 'flex: 1 1 0', 'max-inline-size: 10.7rem'],
  ['', '.plano-preferencias > .plano-ajuste', 'margin-block: 1.25rem .8rem'],
  ['', '.plano-lembrete', 'margin-block-end: .5rem', 'text-align: center', 'text-wrap: balance'],
  ['', '.plano-areas', 'grid-template-columns: repeat(3, minmax(0, 1fr))'],
  ['', '.plano-area', 'flex-direction: column', 'justify-content: flex-start', 'overflow-wrap: normal'],
  ['', '.plano-ilustrado', 'display: flex', 'align-items: center'],
  ['', '.plano-ilustrado .object', 'width: 3rem'],
  ['', '.plano-grupo h2:focus', 'background: var(--mint)'],
  ['@container charles (max-width: 18rem)', '.plano-areas', 'grid-template-columns: minmax(0, 1fr)'],
  ['@container charles (max-width: 18rem)', '.plano-area', 'flex-direction: row'],
  ['@container charles (max-width: 14rem)', ':is(.balao, .plano-catalogo)', 'padding-inline: .25rem'],
  ['@container charles (max-width: 14rem)', '.plano-ilustrado', 'flex-wrap: wrap'],
  ['@container charles (max-width: 14rem)', '.plano-escolha', 'padding-inline: .25rem'],
  ['@container charles (min-width: 54rem)', '.mesa', 'grid-template-columns: minmax(0, 45.5%) minmax(0, 1fr)',
    'min-height: min(37.88vw, 42rem)'],
  ['@container charles (min-width: 54rem)', '.mesa > .cena', 'position: absolute', 'inset: 0', 'z-index: -1'],
  ['@container charles (min-width: 54rem)', '.mesa > .cena::before', 'background-position-x: 64%'],
  ['@container charles (min-width: 54rem)', '.mesa > .cena.charles', 'left: 46%'],
  ['@container charles (min-width: 54rem)', '.balao', 'margin: 0', 'border-radius: 2.5rem', 'text-align: start',
    'filter: drop-shadow(0 8px 12px #4c260c29)'],
  ['@container charles (min-width: 54rem)', '.balao-ponta', 'left: calc(100% - 2px)', 'transform: none'],
  ['@container charles (min-width: 54rem)', '.balao > h1', 'font-size: clamp(2.5rem, 4.05vw, 4rem)'],
  ['@container charles (min-width: 54rem)', '.balao > h1 + p', 'margin: 1rem 0 0'],
  ['@container charles (min-width: 54rem)', '.balao > button', 'width: auto'],
  ['@container charles (min-width: 54rem)', '.som-ouviu', 'justify-content: flex-start'],
  ['@container charles (min-width: 54rem)', '.plano-atalhos', 'grid-template-columns: minmax(0, 1fr) auto',
    'reading-flow: grid-rows'],
  ['@container charles (min-width: 54rem)', '.plano-atalhos::before', 'inset-inline: calc((100% - 100cqw) / 2)'],
  ['@container charles (min-width: 54rem)', '.plano-progresso', 'grid-area: 1 / 2'],
  ['@container charles (min-width: 54rem)', '.plano-lembrete', 'grid-area: 1 / 1 / auto / -1', 'text-align: start'],
  ['@container charles (min-width: 54rem)', '.plano-lembrete ~ .plano-progresso', 'grid-row: 2'],
  ['@container charles (min-width: 54rem)', '.plano-areas', 'grid-column: 1 / -1'],
  ['@container charles (min-width: 54rem)', '.plano-area', 'flex-direction: row', 'justify-content: center'],
  ['@container charles (min-width: 54rem)', '.plano-area + .plano-area::before', 'border-inline-start: 1px solid var(--line)'],
  [empilhadaBaixa, '.mesa > .cena', 'height: 6rem'],
  [empilhadaBaixa, '.mesa > .cena.cafe::before', 'background-position-y: min(0px, 3rem - 16cqw)'],
  [empilhadaBaixa, '.mesa > .cena.viagem::before', 'background-position-y: calc(100% + max(0px, 21.5cqw - 3rem))'],
  [empilhadaBaixa, '.mesa > .cena.cinema', 'background-position-y: min(0px, 3rem - 16cqw)'],
  [empilhadaBaixa, '.mesa > .cena.charles', 'background-position-y: min(0px, 3rem - 22.5cqw)'],
  [empilhadaBaixa, '.balao', 'padding-block: .5rem 1rem'],
  [empilhadaBaixa, '.balao-ponta', 'display: none'],
  [empilhadaBaixa, '.balao > h1 + p', 'max-inline-size: none', 'margin-top: .5rem'],
  [empilhadaBaixa, '.balao > button', 'margin-top: .75rem'],
  [largaBaixa, '.mesa', 'align-items: start', 'padding-block: .75rem'],
  [largaBaixa, '.balao', 'padding-block: 1rem'],
  [largaBaixa, '.balao > h1 + p', 'margin-top: .5rem'],
  [largaBaixa, '.balao > button', 'margin-top: .75rem']
];

test('em janela baixa a cena encolhe na mesa, sem perder para as regras gerais', () => {
  // As regras de janela baixa têm o mesmo peso das que substituem e só valem se vierem depois.
  const css = readFileSync(new URL('../public/interface.css', import.meta.url), 'utf8');
  const empilhada = css.indexOf('@container charles (width < 54rem)');
  for (const geral of ['.charles-app .mesa > .cena {', '.charles-app .balao {', '.charles-app .balao > h1 + p {',
    '.charles-app .balao > button {', '.charles-app .balao-ponta {']) {
    assert.ok(css.includes(geral) && css.indexOf(geral) < empilhada, geral);
  }
  const duasColunas = css.indexOf('\n@container charles (min-width: 54rem)');
  const larga = css.indexOf('  @container charles (min-width: 54rem)');
  assert.ok(duasColunas >= 0 && duasColunas < larga);
  // A pergunta do som tem o mesmo peso de `.acoes` e, no computador, o da própria regra geral.
  const pergunta = css.indexOf('.charles-app .som-ouviu {');
  assert.ok(css.indexOf('.charles-app .acoes {') < pergunta && pergunta < duasColunas);
});

test('a mesa muda de composição pela largura e pela letra, sem reduzir a fonte', () => {
  const regra = lerRegras('interface.css');
  for (const [consulta, seletor, ...esperadas] of regrasDaMesa) {
    const declaracoes = regra(seletor, consulta);
    for (const esperada of esperadas) assert.ok(declaracoes.includes(esperada), `${consulta} ${seletor} { ${esperada} }`);
  }
  for (const consulta of ['@container charles (max-width: 18rem)', '@container charles (max-width: 14rem)']) {
    for (const seletor of ['.plano-areas', '.plano-area', '.plano-ilustrado', '.plano-escolha', ':is(.balao, .plano-catalogo)']) {
      assert.ok(regra(seletor, consulta).every(item => !item.startsWith('font')), seletor);
    }
  }
});

test('a pergunta cabe na janela estreita, com os botões empilhados na largura toda', () => {
  const regra = lerRegras('interface.css');
  assert.deepEqual(regra('.pergunta'), ['width: min(92vw, 26rem)', 'max-width: none', 'margin: auto',
    'padding: 1.5rem clamp(1rem, 5vw, 1.5rem) 1.25rem', 'color: var(--ink)', 'text-align: center', 'overscroll-behavior: contain']);
  assert.deepEqual(regra('.pergunta::backdrop'), ['background: oklch(27% .048 197 / .6)']);
  assert.deepEqual(regra('.pergunta > p'), ['margin-block: .5rem 1.25rem']);
  assert.deepEqual(regra('.pergunta > button'), ['display: flex', 'width: 100%']);
  assert.deepEqual(regra('.pergunta > .simples'), ['margin-block-start: .6rem']);
  // As duas regras têm o mesmo peso, e a folga da pergunta só vale se vier depois da do papel.
  const css = readFileSync(new URL('../public/interface.css', import.meta.url), 'utf8');
  assert.ok(css.indexOf('.charles-app .papel {') < css.indexOf('.charles-app .pergunta {'));
});

function medidasWebp(nome) {
  const bytes = readFileSync(new URL('../public/img/' + nome, import.meta.url));
  assert.equal(bytes.toString('ascii', 12, 16), 'VP8 ', nome);
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

test('até 480 px cada cena usa um arquivo próprio, com o mesmo enquadramento', () => {
  const regra = lerRegras('interface.css');
  const celular = '@media (max-width: 480px)';
  assert.deepEqual(regra('.cena.cafe::before', celular), ['inset: 0', 'background-image: url(img/cafe-celular.webp)']);
  assert.deepEqual(regra('.cena.viagem::before', celular), ['inset: 0', 'background-image: url(img/aeroporto-celular.webp)']);
  assert.deepEqual(regra('.cena.cinema', celular), ['background-image: url(img/cinema-celular.webp)']);

  // As regras de celular têm o mesmo peso das gerais e só valem se vierem depois.
  const css = readFileSync(new URL('../public/interface.css', import.meta.url), 'utf8');
  for (const [geral, proprio] of [
    ['url(img/cafe-e-aeroporto.webp)', 'url(img/cafe-celular.webp)'],
    ['inset: -100% 0 0;', 'url(img/aeroporto-celular.webp)'],
    ['url(img/cinema.webp)', 'url(img/cinema-celular.webp)']
  ]) {
    assert.ok(css.includes(geral) && css.indexOf(geral) < css.indexOf(proprio), proprio);
  }

  const [largura, altura] = medidasWebp('cafe-e-aeroporto.webp');
  for (const nome of ['cafe-celular.webp', 'aeroporto-celular.webp']) {
    assert.deepEqual(medidasWebp(nome), [largura, altura / 2], nome);
  }
  const cinema = medidasWebp('cinema.webp');
  const menor = medidasWebp('cinema-celular.webp');
  assert.ok(Math.abs(menor[0] / menor[1] - cinema[0] / cinema[1]) < .0001);
  // A cena mais alta do celular tem 288 px, que pedem 576 com densidade dupla.
  assert.ok(menor[1] >= 576);
});

test('a área escolhida fica em menta e só ganha contorno com foco de teclado', () => {
  const regra = lerRegras('interface.css');
  assert.ok(regra('.plano-grupo h2:focus').every(item => !item.startsWith('outline')));
  const foco = regra(':is(button, a, input, select, textarea, summary, h2):focus-visible,\nselect:focus-visible + .plano-valor');
  assert.ok(foco.includes('outline: 3px solid var(--rust, #923616)'));
});

// Conversa independente ao meio-dia de janeiro de 2026. Com `apoio`, a revisão é no dia seguinte.
const concluida = (id, dia, campos) => ({
  id, versao: 1, quando: new Date(2026, 0, dia, 12).getTime(), escuta: 'primeira', modo: 'fala',
  resolveu: true, apoio: false, copia: false, ...campos
});
const comProgresso = (...progresso) => ({ preferencias: { boasVindas: true }, progresso });
const fixarDia = (t, dia) => t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 0, dia, 20) });
const linhasDoPlano = tela => tela.todos('p').filter(no => no.className === 'plano-lembrete');
const faixaDoPlano = tela => tela.todos('section').find(no => no.className === 'plano-atalhos faixa-xadrez');

test('a linha do plano diz quando foi a última conversa e quando chega a revisão', t => {
  fixarDia(t, 10);
  for (const [progresso, frase] of [
    [[concluida('cafe', 10, { apoio: true })], 'Hoje você fez “Vamos tomar um café?”. A revisão chega amanhã.'],
    [[concluida('cafe', 9)], 'Ontem você fez “Vamos tomar um café?”. A revisão chega em 2 dias.'],
    [[concluida('cafe', 4), concluida('cafe', 7)], 'Há 3 dias você fez “Vamos tomar um café?”. A revisão chega em 4 dias.'],
    [[concluida('trem', 9, { apoio: true })], 'Ontem você fez “Uma passagem de trem”.'],
    [[concluida('parque', 10, { escuta: 'falha' })], 'Hoje você fez “Caminhada no parque”.']
  ]) {
    const tela = fixture(comProgresso(...progresso));
    inicio(tela.ctx);
    assert.deepEqual(linhasDoPlano(tela).map(no => no.textContent), [frase]);
  }
});

test('a linha do plano é um parágrafo comum antes do título da faixa, sem tirar o foco do h1', t => {
  fixarDia(t, 10);
  const tela = fixture(comProgresso(concluida('cafe', 9)));
  inicio(tela.ctx);
  conferirTitulo(tela, tela.todos('h1')[0].textContent);
  const faixa = faixaDoPlano(tela);
  const [linha, titulo] = faixa.children;
  assert.equal(linha.tagName, 'p');
  assert.equal(linha.className, 'plano-lembrete');
  assert.equal(titulo.textContent, 'Seu plano de conversas');
  assert.deepEqual(linha.children, []);
  assert.equal(linha.attributes.size, 0);
  assert.equal(linha.role, undefined);
  assert.equal(linha.ariaLive, undefined);
  assert.equal(linha.tabIndex, undefined);
  assert.equal(tela.buscar('button', 'Meu progresso').parent, faixa);
  // A regra da tela larga tem o mesmo peso da geral e só vale se vier depois.
  const css = readFileSync(new URL('../public/interface.css', import.meta.url), 'utf8');
  assert.ok(css.indexOf('.charles-app .plano-lembrete {') < css.indexOf('\n@container charles (min-width: 54rem)'));
});

test('sem conversa que gere linha, a faixa do plano começa no título', t => {
  fixarDia(t, 12);
  for (const dados of [comProgresso(), { preferencias: { boasVindas: true } },
    comProgresso(concluida('cafe', 10, { apoio: true }))]) {
    const tela = fixture(dados);
    inicio(tela.ctx);
    assert.deepEqual(linhasDoPlano(tela), []);
    assert.deepEqual(faixaDoPlano(tela).children.map(no => no.tagName), ['h2', 'div', 'button']);
  }
});

test('a linha do plano lê o que a conta confirmou, não o que ainda está na fila', t => {
  fixarDia(t, 10);
  const tela = fixture(comProgresso(concluida('cafe', 9)));
  tela.enfileirar(comProgresso(concluida('cafe', 9), concluida('trem', 10)));
  inicio(tela.ctx);
  assert.deepEqual(linhasDoPlano(tela).map(no => no.textContent),
    ['Ontem você fez “Vamos tomar um café?”. A revisão chega em 2 dias.']);
});
