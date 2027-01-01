import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { criarCiclo } from '../public/ciclo-pagina.js';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { lerRegras, listarRegras } from './support/regras-css.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';

const pasta = new URL('../public/', import.meta.url);
const fonte = arquivo => readFileSync(new URL(arquivo, pasta), 'utf8');
const origens = ['conversas.js', 'plano.js'];

const origem = 'https://charles.example';
const arquivos = {};

function incluir(nome) {
  if (Object.hasOwn(arquivos, '/' + nome)) return;
  const texto = fonte(nome);
  const tipo = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' }[nome.split('.').at(-1)];
  arquivos['/' + nome] = [tipo + '; charset=utf-8', Buffer.from(texto).toString('base64')];
  const padrao = nome.endsWith('.html') ? /(?:href|src)="([^"]+\.(?:css|js|svg))(?:#[^"]+)?"/g : /from '\.\/([^']+\.js)'/g;
  for (const [, arquivo] of texto.matchAll(padrao)) incluir(arquivo);
}

incluir('index.html');
const base64 = Buffer.from(fonteWorker(arquivos)).toString('base64');
const { default: worker } = await import('data:text/javascript;base64,' + base64);
const empacotado = async caminho => (await worker.fetch(new Request(origem + caminho), {})).text();
const [html, entrada, navegacaoCss] = await Promise.all(['/', '/charles.js', '/navegacao.css'].map(empacotado));

function botoesDaNavegacao(trecho) {
  return [...trecho.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].flatMap(([, atributos, texto]) => {
    const pagina = atributos.match(/\bdata-pagina=["']([^"']+)["']/)?.[1];
    return pagina ? [[texto.replace(/<[^>]+>/g, '').trim(), pagina]] : [];
  });
}

const navegacaoHtml = html.match(/<div\b[^>]*\bid="navegacao"[^>]*>([\s\S]*?)<\/header>/)?.[1];
const menuHtml = navegacaoHtml?.match(/<details\b[^>]*\bid="menu"[^>]*>([\s\S]*?)<\/details>/)?.[1];
const botoes = botoesDaNavegacao(navegacaoHtml ?? '');
const nomesDoMenu = botoesDaNavegacao(menuHtml ?? '').map(([texto]) => texto);

function fixture(montarCiclo) {
  const registros = { ir: [], retorno: [], navegacao: [], letra: [], voltar: 0, quadros: [], rolagem: [] };
  const names = ['app', 'navegacao', 'menu', 'letter', 'estado', 'erro-sessao', 'aviso-sessao', 'repetir', 'reabrir', 'conexao'];
  const classes = new Set();
  let opcoes, seletor, titulo, observar, permitir = true, etapas = 0, iniciou = false, repetiu = false, recarregou = false;
  const documento = new EventTarget();
  const janela = new EventTarget();
  janela.scrollTo = (...destino) => registros.rolagem.push(destino);
  documento.body = new EventTarget();
  function no(pagina) {
    return Object.assign(new EventTarget(), {
      dataset: { pagina },
      atributos: new Map(),
      setAttribute(nome, valor) { this.atributos.set(nome, valor); },
      removeAttribute(nome) { this.atributos.delete(nome); },
      focus() { documento.activeElement = this; },
      scrollIntoView(opcoes) { registros.rolagem.push([this, opcoes.block]); }
    });
  }
  const elementos = Object.fromEntries(names.map(nome => [nome, no()]));
  const barra = Object.fromEntries(botoes.map(([texto, pagina]) => [texto, no(pagina)]));
  const menu = elementos.menu;
  menu.firstElementChild = no();
  menu.contains = filho => filho === menu.firstElementChild || nomesDoMenu.some(nome => barra[nome] === filho);
  elementos.navegacao.querySelectorAll = () => Object.values(barra);
  elementos.navegacao.contains = filho => Object.values(barra).includes(filho) || filho === elementos.letter || menu.contains(filho);
  elementos.app.querySelector = consulta => consulta === 'h1' ? titulo : seletor;
  documento.getElementById = id => elementos[id];
  documento.documentElement = { classList: {
    contains: nome => classes.has(nome),
    add: nome => { classes.add(nome); },
    toggle: (nome, valor) => { if (valor) classes.add(nome); else classes.delete(nome); }
  } };
  Object.defineProperty(elementos.app, 'ownerDocument', { value: documento });
  elementos.app.contains = filho => Boolean(filho && filho === titulo);
  elementos.app.replaceChildren = () => { titulo = undefined; };
  const globals = {
    document: documento, window: janela, navigator: { onLine: true }, Event, crypto,
    MutationObserver: class { constructor(fn) { observar = fn; } observe() {} },
    requestAnimationFrame: fn => registros.quadros.push(fn),
    history: {
      replaceState: estado => registros.navegacao.push(estado),
      pushState: estado => registros.navegacao.push(estado),
      go: distancia => registros.retorno.push(distancia)
    },
    location: { reload() { recarregou = true; } },
    criarCiclo(injecao) {
      opcoes = injecao;
      if (montarCiclo) return montarCiclo(injecao);
      return {
        ir(nome, argumento, gravar = true) {
          registros.ir.push({ nome, argumento, gravar });
          if (!permitir) return false;
          if (permitir.then) return permitir;
          if (gravar) injecao.aoNavegar({ nome, argumento });
          return true;
        },
        voltar() {
          registros.voltar++;
          return etapas > 0 && Boolean(etapas--);
        },
        comecarNoAlto() { registros.rolagem.push(['a tela desce']); },
        iniciar() { iniciou = true; },
        repetir() { repetiu = true; },
        limparAviso() { registros.limpou = (registros.limpou ?? 0) + 1; },
        visibilidade(oculta) { registros.visibilidade ??= []; registros.visibilidade.push(oculta); },
        ajustarLetra(letra) { registros.letra.push(letra); }
      };
    }
  };
  const dependencias = [
    'cenas', 'habilidades', 'avaliar', 'recomendar', 'resumir', 'inedita', 'registrar', 'inicio', 'catalogo',
    'ajustes', 'frases', 'progresso', 'ajuda', 'guiada', 'livre', 'falar', 'pararAudio', 'montarVoz',
    'sugerirHabilidade', 'sugerirResumo', 'montarConta'
  ];
  for (const nome of dependencias) globals[nome] = () => {};
  const cena = { id: 'cena-para-teste' };
  globals.cenas = [{ id: 'outra-cena' }, cena];
  globals.guiada = (ctx, selecionada) => { registros.guiada = { ctx, selecionada }; };
  globals.montarConta = (raiz, sessao, avisar) => { registros.conta = { raiz, sessao, avisar }; };

  for (const nome of origens) runInNewContext(fonte(nome), globals);
  runInNewContext(entrada.replace(/^import .*\n/gm, ''), globals);

  return {
    documento, janela, elementos, menu, barra, globals, registros, cena,
    get opcoes() { return opcoes; },
    get iniciou() { return iniciou; },
    get repetiu() { return repetiu; },
    get recarregou() { return recarregou; },
    seletor(letra) {
      seletor = no();
      seletor.value = letra;
      seletor.addEventListener('change', e => {
        assert.ok(e.bubbles);
        documento.documentElement.classList.toggle('large', seletor.value === 'grande');
        elementos.app.dispatchEvent(new Event('change'));
      });
      return seletor;
    },
    permitir(valor) { permitir = valor; },
    abrirEtapas(quantas) { etapas = quantas; },
    get etapas() { return etapas; },
    montarTitulo(novo) { titulo = novo; observar(); },
    tituloFocalizavel: () => no(),
    evento(nome, detalhe = {}) {
      janela.dispatchEvent(Object.assign(new Event(nome), detalhe));
    },
    exibir(estado = {}) {
      opcoes.exibir({
        liberada: true, expirada: false, erro: undefined, aviso: '', recuperando: false,
        rota: { nome: 'inicio' }, ...estado
      });
    }
  };
}

test('entrada empacotada resolve estilos, scripts clássicos e todos os imports locais', async () => {
  assert.match(html, /href="pratica\.css"[\s\S]+href="guiada\.css"/);
  assert.match(html, /<script src="conversas\.js" defer><\/script>\s*<script src="plano\.js" defer><\/script>\s*<script type="module" src="charles\.js">/);
  assert.doesNotMatch(html, /src="(?:app|livre|gravador)\.js"/);
  assert.match(html, /<details id="menu">\s*<summary aria-label="Menu"><svg[^>]+aria-hidden="true"><use href="img\/icones\.svg#menu">/);
  for (const nome of [...origens, 'charles.js', 'perfil.css', 'guiada.css', 'voz.css', 'navegacao.css',
    'avaliar.js', 'cenas.js', 'evolucao.js', 'guiada-evidencia.js', 'tema-livre.js', 'sessao.js', 'mesa-ui.js', 'img/icones.svg']) {
    assert.ok(arquivos['/' + nome], nome);
  }
  for (const [caminho, [tipo]] of Object.entries(arquivos)) {
    const resposta = await worker.fetch(new Request(origem + caminho), {});
    assert.equal(resposta.status, 200, caminho);
    assert.equal(resposta.headers.get('content-type'), tipo);
    assert.equal(await resposta.text(), fonte(caminho.slice(1)));
  }
});

test('a montagem fornece módulos, catálogo legado e rotas reais de Conta e cena', () => {
  const f = fixture();
  assert.equal(f.iniciou, true);
  const { telas, servicos } = f.opcoes;
  const esperadas = runInNewContext('[...falas, ...desafios.map(linha => linha.slice(0, 2))]', f.globals);
  assert.deepEqual(JSON.parse(JSON.stringify(servicos.falasLegadas)), JSON.parse(JSON.stringify(esperadas)));
  assert.equal(servicos.falasLegadas.length, 27);
  for (const nome of ['avaliar', 'registrar', 'recomendar', 'resumir', 'sugerirHabilidade', 'sugerirResumo']) {
    assert.equal(servicos[nome], f.globals[nome]);
  }
  const ctx = { raiz: f.elementos.app, avisar() {} };
  const sessao = {};
  telas.conta(ctx, undefined, sessao);
  assert.equal(f.registros.conta.raiz, ctx.raiz);
  assert.equal(f.registros.conta.avisar, ctx.avisar);
  assert.equal(f.registros.conta.sessao, sessao);
  telas.cena(ctx, f.cena.id);
  assert.equal(f.registros.guiada.selecionada, f.cena);
});

test('a entrada marca abriu na raiz só depois de iniciar o ciclo sem exceção', () => {
  assert.equal(fixture().documento.documentElement.classList.contains('abriu'), true);
  let documento;
  assert.throws(() => fixture(({ raiz }) => {
    documento = raiz.ownerDocument;
    return { iniciar() { throw new Error('falha sintética ao iniciar'); } };
  }), /falha sintética ao iniciar/);
  assert.equal(documento.documentElement.classList.contains('abriu'), false);
});

test('cada atalho do HTML empacotado abre a rota indicada pelo seu rótulo', () => {
  const f = fixture();
  const destinos = {
    'Meu plano': 'inicio', 'Prática livre': 'livre', Frases: 'frases',
    Ajuda: 'ajuda', Ajustes: 'ajustes', 'Conta e privacidade': 'conta', 'Meu progresso': 'progresso'
  };
  for (const [rotulo, destino] of Object.entries(destinos)) {
    assert.ok(f.barra[rotulo], 'Atalho ausente: ' + rotulo);
    f.barra[rotulo].onclick();
    assert.equal(f.registros.ir.at(-1).nome, destino, rotulo + ' deve abrir a sua própria tela');
    assert.equal(typeof f.opcoes.telas[destino], 'function');
  }
});

test('o aviso emitido pela página aparece no cabeçalho até confirmar a mesma gravação', async t => {
  const { DB, sqlite } = abrirBancoLocal(fileURLToPath(new URL('../drizzle/', import.meta.url)));
  t.after(() => sqlite.close());
  const dona = 'dona-sintetica';
  const gravacoes = [];
  const emReenvio = Promise.withResolvers();
  const confirmar = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async (url, opcoes) => {
    assert.equal(url, '/api/conta');
    const headers = new Headers(opcoes.headers);
    headers.set('origin', origem);
    headers.set('oai-authenticated-user-id', dona);
    if (opcoes.method === 'PUT') {
      gravacoes.push(opcoes.body);
      if (gravacoes.length === 1) return new Response(null, { status: 503 });
      emReenvio.resolve();
      await confirmar.promise;
    }
    return worker.fetch(new Request(origem + url, { ...opcoes, headers }), { DB, CHARLES_OWNER_ID: dona });
  });

  let inicio, ctx;
  const f = fixture(injecao => {
    injecao.telas.inicio = (contexto, _, sessao) => {
      ctx = contexto;
      t.after(() => sessao.fechar());
    };
    const ciclo = criarCiclo(injecao);
    return { ...ciclo, iniciar() { inicio = ciclo.iniciar(); return inicio; } };
  });
  await inicio;
  assert.equal(await ctx.guardar({ en: 'Thank you.', pt: 'Obrigada.', origem: 'cena' }), false);
  const mensagem = 'A frase ainda não foi guardada.';
  ctx.avisar(mensagem);
  const aviso = f.elementos['erro-sessao'];
  assert.equal(aviso.textContent, mensagem, 'O cabeçalho deve publicar a falha específica');
  assert.equal(f.elementos['aviso-sessao'].textContent, '');
  assert.equal(f.elementos.repetir.hidden, false);
  assert.equal(ctx.confirmados.frases, undefined);

  const reenvio = f.elementos.repetir.onclick();
  try {
    await Promise.race([emReenvio.promise, reenvio]);
    assert.equal(gravacoes.length, 2);
    assert.equal(gravacoes[1], gravacoes[0]);
    assert.equal(aviso.textContent, mensagem, 'O aviso deve permanecer enquanto a confirmação estiver pendente');
    assert.equal(ctx.confirmados.frases, undefined);
  } finally {
    confirmar.resolve();
    await reenvio;
  }
  assert.equal(ctx.confirmados.frases[0].en, 'Thank you.');
  assert.equal(aviso.textContent, '');
  assert.equal(f.elementos.repetir.hidden, true);
});

test('avisos de outras operações continuam legíveis ao lado da falha de gravação', () => {
  const f = fixture();
  const erro = f.elementos['erro-sessao'];
  const aviso = f.elementos['aviso-sessao'];
  f.exibir({ erro: { mensagem: 'Ainda não foi salvo.', repetivel: true }, aviso: 'O áudio não tocou.' });
  assert.equal(erro.textContent, 'Ainda não foi salvo.');
  assert.equal(aviso.textContent, 'O áudio não tocou.');
  f.exibir({ erro: { mensagem: 'Sua conta chegou ao limite.' }, aviso: 'A frase ainda não foi guardada.' });
  assert.equal(erro.textContent, 'Sua conta chegou ao limite.');
  assert.equal(aviso.textContent, 'A frase ainda não foi guardada.');
});

test('Voltar passa pela guarda e restaura a posição quando a pessoa cancela', () => {
  const f = fixture();
  const [inicio] = f.registros.navegacao;
  f.opcoes.aoNavegar({ nome: 'livre', argumento: 'Tema confidencial de teste' });
  const [, livre] = f.registros.navegacao;
  assert.deepEqual(Object.keys(livre).sort(), ['marca', 'posicao']);
  assert.doesNotMatch(JSON.stringify(livre), /Tema|livre/);
  f.menu.open = true;
  f.permitir(false);
  f.evento('popstate', { state: { marca: 'de outra página', posicao: 0 } });
  f.evento('popstate', { state: livre });
  assert.equal(f.registros.ir.length, 0);
  f.evento('popstate', { state: inicio });
  assert.deepEqual(f.registros.retorno, [1]);
  assert.equal(f.menu.open, true);
  assert.equal(f.registros.ir.at(-1).gravar, false);
  f.permitir(true);
  f.evento('popstate', { state: inicio });
  assert.equal(f.menu.open, false);
  f.evento('popstate', { state: livre });
  assert.equal(f.registros.ir.at(-1).argumento, undefined);
  assert.equal(f.registros.ir.at(-1).nome, 'livre');
});

// Pilha de entradas como a do navegador. O `history.go` só chega depois que o evento atual termina.
function navegador(f) {
  const entradas = [f.registros.navegacao[0]], pendentes = [];
  let atual = 0;
  Object.assign(f.globals.history, {
    pushState(estado) { entradas.splice(++atual, Infinity, estado); },
    replaceState(estado) { entradas[atual] = estado; },
    go(distancia) { pendentes.push(distancia); }
  });
  function andar(distancia) {
    if (!entradas[atual + distancia]) return;
    atual += distancia;
    f.evento('popstate', { state: entradas[atual] });
  }
  return {
    entradas, andar,
    get atual() { return atual; },
    assentar() {
      let voltas = 0;
      while (pendentes.length) {
        assert.ok(++voltas < 10, 'A devolução da posição não termina');
        andar(pendentes.shift());
      }
    }
  };
}

function naPratica(quantas) {
  const f = fixture();
  const janela = navegador(f);
  for (const nome of ['frases', 'livre']) f.opcoes.aoNavegar({ nome });
  f.abrirEtapas(quantas);
  return { f, janela, abertas: () => f.registros.ir.map(({ nome }) => nome) };
}

test('voltar muda uma etapa, devolve a posição e só depois da última sai da página', () => {
  const { f, janela, abertas } = naPratica(2);
  for (const restantes of [1, 0]) {
    janela.andar(-1);
    janela.assentar();
    assert.equal(f.etapas, restantes);
    assert.equal(janela.atual, 2);
  }
  assert.deepEqual(abertas(), []);
  assert.equal(janela.entradas.length, 3);
  janela.andar(-1);
  janela.assentar();
  assert.deepEqual(abertas(), ['frases']);
  assert.equal(janela.atual, 1);
});

test('um segundo voltar antes de a posição voltar não pula etapa nem página', () => {
  const { f, janela, abertas } = naPratica(1);
  janela.andar(-1);
  janela.andar(-1);
  janela.assentar();
  assert.equal(f.registros.voltar, 1);
  assert.deepEqual(abertas(), []);
  assert.equal(janela.atual, 2);
  janela.andar(-1);
  janela.assentar();
  assert.deepEqual(abertas(), ['frases']);
  assert.equal(janela.atual, 1);
});

test('avançar depois de voltar uma etapa abre a página seguinte e nunca consulta as etapas', () => {
  const { f, janela, abertas } = naPratica(0);
  f.opcoes.aoNavegar({ nome: 'ajuda' });
  janela.andar(-1);
  assert.deepEqual(abertas(), ['livre']);
  f.abrirEtapas(2);
  janela.andar(-1);
  janela.assentar();
  assert.equal(f.etapas, 1);
  const consultas = f.registros.voltar;
  f.permitir(false);
  janela.andar(1);
  janela.assentar();
  assert.equal(janela.atual, 2);
  f.permitir(true);
  janela.andar(1);
  assert.deepEqual(abertas(), ['livre', 'ajuda', 'ajuda']);
  assert.equal(janela.atual, 3);
  assert.equal(f.registros.voltar, consultas);
  assert.equal(f.etapas, 1);
});

test('a etapa aberta pelo voltar começa no alto e a saída recusada mantém a rolagem', () => {
  const { f, janela } = naPratica(1);
  const { quadros, rolagem } = f.registros;
  const titulo = f.tituloFocalizavel();
  titulo.focus();
  janela.andar(-1);
  assert.equal(quadros.length, 0);
  janela.assentar();
  assert.equal(quadros.length, 1);
  assert.deepEqual(rolagem, []);
  quadros.shift()();
  assert.equal(rolagem.length, 3);
  assert.deepEqual(rolagem[0], [0, 0]);
  assert.equal(rolagem[1][0], titulo);
  assert.equal(rolagem[1][1], 'nearest');
  assert.deepEqual(rolagem[2], ['a tela desce']);
  f.permitir(false);
  janela.andar(-1);
  janela.assentar();
  assert.equal(janela.atual, 2);
  assert.equal(quadros.length, 0);
  assert.equal(rolagem.length, 3);
});

test('a pergunta aberta pelo voltar devolve a posição na hora, e a resposta acerta o histórico', async () => {
  for (const [saiu, rapida] of [[false, false], [true, false], [false, true], [true, true]]) {
    const caso = `saiu: ${saiu}, antes de a posição voltar: ${rapida}`;
    const { f, janela, abertas } = naPratica(0);
    const resposta = Promise.withResolvers();
    f.permitir(resposta.promise);
    janela.andar(-1);
    if (!rapida) {
      janela.assentar();
      assert.equal(janela.atual, 2, caso);
    }
    resposta.resolve(saiu);
    await resposta.promise;
    await null;
    janela.assentar();
    assert.equal(janela.atual, saiu ? 1 : 2, caso);
    assert.equal(janela.entradas.length, 3, caso);
    assert.deepEqual(abertas(), ['frases'], 'Sem pedir a saída outra vez');
    assert.deepEqual([f.registros.quadros, f.registros.rolagem], [[], []], 'A pergunta não mexe na rolagem');

    // O histórico continua certo no toque seguinte.
    f.permitir(true);
    janela.andar(-1);
    janela.assentar();
    assert.deepEqual([janela.atual, abertas().at(-1)], saiu ? [0, 'inicio'] : [1, 'frases'], caso);
  }
});

test('outro voltar antes de a posição voltar não pede a saída de novo, e avançar também pergunta', async () => {
  const { f, janela, abertas } = naPratica(0);
  f.opcoes.aoNavegar({ nome: 'ajuda' });
  janela.andar(-1);
  const resposta = Promise.withResolvers();
  f.permitir(resposta.promise);
  janela.andar(-1);
  janela.andar(-1);
  assert.deepEqual(abertas(), ['livre', 'frases']);
  janela.assentar();
  assert.equal(janela.atual, 2);
  janela.andar(1);
  janela.assentar();
  assert.deepEqual([janela.atual, abertas().at(-1)], [2, 'ajuda']);
  resposta.resolve(false);
  await resposta.promise;
  janela.assentar();
  assert.deepEqual([janela.atual, janela.entradas.length], [2, 4]);
});

test('depois de recarregar, a entrada antiga vira o início e a prática aberta dali volta por etapas', () => {
  const f = fixture();
  const janela = navegador(f);
  const [estado] = janela.entradas;
  const antiga = { marca: 'antes de recarregar', posicao: 0 };
  janela.entradas.unshift(antiga);
  f.evento('popstate', { state: antiga });
  assert.deepEqual(janela.entradas[0], estado);
  janela.entradas[0] = null;
  f.evento('popstate', { state: null });
  assert.deepEqual(janela.entradas[0], estado);
  assert.deepEqual(f.registros.ir, []);

  f.opcoes.aoNavegar({ nome: 'livre' });
  f.abrirEtapas(1);
  janela.andar(-1);
  janela.assentar();
  assert.equal(f.etapas, 0);
  assert.equal(janela.atual, 1);
  janela.entradas[0] = antiga;
  janela.andar(-1);
  assert.equal(janela.entradas[0], antiga, 'Com a prática na tela, a entrada antiga não vira a posição atual');
  assert.deepEqual(f.registros.ir, []);
});

test('Aa usa o seletor de ajustes quando aberto e a preferência da conta nas demais telas', () => {
  const f = fixture();
  f.elementos.letter.onclick();
  assert.deepEqual(f.registros.letra, [true]);
  const campo = f.seletor('normal');
  f.elementos.letter.onclick();
  assert.equal(campo.value, 'grande');
  assert.equal(f.elementos.letter.atributos.get('aria-pressed'), 'true');
  f.elementos.letter.onclick();
  assert.equal(campo.value, 'normal');
  assert.equal(f.elementos.letter.atributos.get('aria-pressed'), 'false');
  assert.deepEqual(f.registros.letra, [true]);
});

test('Escape fecha o menu aberto e devolve o foco ao acionador', () => {
  const f = fixture();
  const tecla = key => f.menu.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key }));
  f.barra.Ajuda.focus();
  f.menu.open = true;
  assert.equal(tecla('Enter'), true);
  assert.equal(f.menu.open, true);
  assert.equal(f.documento.activeElement, f.barra.Ajuda);
  assert.equal(tecla('Escape'), false);
  assert.equal(f.menu.open, false);
  assert.equal(f.documento.activeElement, f.menu.firstElementChild);
  assert.equal(tecla('Escape'), true);
});

test('o menu fecha ao avançar ou voltar o foco para fora, preservando o destino', () => {
  const f = fixture();
  const destinos = [f.tituloFocalizavel(), f.elementos.letter];
  for (const destino of destinos) {
    f.menu.open = true;
    f.barra.Ajuda.focus();
    f.documento.dispatchEvent(Object.defineProperty(new Event('focusin'), 'target', { value: f.barra.Ajuda }));
    assert.equal(f.menu.open, true);
    destino.focus();
    f.documento.dispatchEvent(Object.defineProperty(new Event('focusin'), 'target', { value: destino }));
    assert.equal(f.menu.open, false);
    assert.equal(f.documento.activeElement, destino);
  }
});

test('o clique externo fecha o menu sem mover o foco e o clique interno respeita a navegação', () => {
  const f = fixture();
  const clique = alvo => f.documento.dispatchEvent(Object.defineProperty(new Event('click', { cancelable: true }), 'target', { value: alvo }));
  f.menu.open = true;
  f.barra.Ajuda.focus();
  f.permitir(false);
  f.barra.Ajuda.onclick();
  assert.equal(clique(f.barra.Ajuda), true);
  assert.equal(f.menu.open, true);
  assert.equal(clique(f.elementos.app), true);
  assert.equal(f.menu.open, false);
  assert.equal(f.documento.activeElement, f.barra.Ajuda);
  f.menu.open = true;
  f.permitir(true);
  f.barra.Ajuda.onclick();
  assert.equal(f.menu.open, false);
  assert.equal(f.registros.ir.at(-1).nome, 'ajuda');
});

test('alertas globais ficam visíveis sem main e o menu fecha em navegação aceita ou expiração', async () => {
  const f = fixture();
  f.exibir({ rota: { nome: 'cena' } });
  assert.equal(f.elementos.reabrir.hidden, true, 'A sessão ativa deve ocultar a abertura de conta');
  assert.equal(f.barra['Meu plano'].atributos.get('aria-current'), 'page');
  f.exibir({ rota: { nome: 'catalogo' } });
  assert.equal(f.barra['Meu plano'].atributos.get('aria-current'), 'page');
  f.exibir({ rota: { nome: 'frases' } });
  assert.equal(f.barra['Meu plano'].atributos.has('aria-current'), false);
  assert.equal(f.barra.Frases.atributos.get('aria-current'), 'page');
  f.menu.open = true;
  f.permitir(false);
  f.barra.Ajuda.onclick();
  assert.equal(f.menu.open, true);
  f.permitir(true);
  f.barra.Ajuda.onclick();
  assert.equal(f.menu.open, false);
  f.barra.Ajuda.focus();
  f.menu.open = true;
  f.exibir({ liberada: false });
  assert.equal(f.elementos.reabrir.hidden, true, 'A revalidação deve ocultar a abertura de conta');
  assert.equal(f.elementos.estado.textContent, 'Aguarde um instante…');
  assert.equal(f.menu.open, false);
  f.exibir({ liberada: false, erro: { mensagem: 'Ainda não foi salvo.', repetivel: true }, recuperando: true });
  assert.equal(f.elementos.app.hidden, true);
  assert.equal(f.elementos.navegacao.hidden, true);
  assert.equal(f.elementos.estado.textContent, '');
  assert.equal(f.elementos.repetir.hidden, false);
  assert.equal(f.elementos.repetir.disabled, true);
  assert.match(f.elementos['erro-sessao'].textContent, /salvo/);
  await f.elementos.repetir.onclick();
  assert.equal(f.repetiu, true);
  f.exibir({ erro: { mensagem: 'Os dados excedem o tamanho permitido.', repetivel: false } });
  assert.equal(f.elementos.repetir.hidden, true);
  const [inicio] = f.registros.navegacao;
  f.exibir();
  assert.equal(f.elementos.estado.textContent, '');
  f.exibir({ liberada: false, expirada: true });
  assert.equal(f.elementos.estado.textContent, 'Sua sessão terminou.');
  assert.equal(f.elementos.reabrir.hidden, false, 'A sessão expirada deve oferecer a abertura de conta');
  assert.equal(f.elementos['erro-sessao'].textContent, '');
  assert.equal(f.elementos.repetir.hidden, true);
  assert.equal(f.documento.activeElement, f.elementos.reabrir);
  const alternativa = f.tituloFocalizavel();
  alternativa.focus();
  f.exibir({ liberada: false, expirada: true });
  assert.equal(f.documento.activeElement, alternativa);
  const navegou = f.registros.ir.length;
  f.evento('popstate', { state: inicio });
  assert.equal(f.registros.ir.length, navegou);
  assert.equal(f.registros.voltar, 0);
  f.elementos.reabrir.onclick();
  assert.equal(f.recarregou, true);
});

test('visibilidade, restauração pelo navegador e rede atualizam a disponibilidade da página', () => {
  const f = fixture();
  f.documento.hidden = true;
  f.documento.dispatchEvent(new Event('visibilitychange'));
  f.documento.hidden = false;
  f.evento('pageshow', { persisted: false });
  f.evento('pageshow', { persisted: true });
  f.evento('pagehide');
  assert.deepEqual(f.registros.visibilidade, [true, false, true]);
  f.globals.navigator.onLine = false;
  f.evento('offline');
  assert.equal(f.elementos.conexao.hidden, false);
  f.globals.navigator.onLine = true;
  f.evento('online');
  assert.equal(f.elementos.conexao.hidden, true);
});


test('avisos de ação saem quando a conversa apresenta outro título', () => {
  const f = fixture();
  const primeiraEtapa = {};
  f.montarTitulo(primeiraEtapa);
  assert.equal(f.registros.limpou, 1);
  f.montarTitulo(primeiraEtapa);
  assert.equal(f.registros.limpou, 1);
  f.montarTitulo({});
  assert.equal(f.registros.limpou, 2);
});


test('o cabeçalho mantém Aa e Menu antes das abas no documento e reorganiza a grade pela letra', () => {
  const ordem = [...navegacaoHtml.matchAll(/id="letter"|<summary aria-label="Menu">|<nav\b/g)].map(([trecho]) => trecho);
  assert.deepEqual(ordem, ['id="letter"', '<summary aria-label="Menu">', '<nav']);
  assert.match(navegacaoHtml, /<div class="controles">\s*<button[^>]+id="letter"[\s\S]*<details id="menu">[\s\S]*<\/details>\s*<\/div>\s*<nav\b/);
  const estreito = '@container mast (max-width: 23rem)';
  const ampliado = '@container mast (max-width: 16rem)';
  const largo = '@container mast (min-width: 58rem)';
  // Em janela baixa, a marca, as abas e os controles ficam em uma linha.
  const baixo = '@media (max-height: 30rem) @container mast ';
  const umaLinha = baixo + '(28rem <= width < 58rem)';
  const regra = lerRegras('navegacao.css');
  for (const [consulta, seletor, ...esperadas] of [
    ['', '.bar', 'display: grid', 'grid-template-columns: minmax(0, 1fr) auto', 'gap: .25rem .5rem'],
    ['', '.navegacao', 'display: contents'],
    ['', '.controles', 'display: flex', 'align-items: center'],
    ['', '.navegacao nav', 'display: flex', 'grid-area: auto / 1 / auto / -1'],
    ['', '#letter', 'padding-inline: .5rem'],
    ['', '#letter::before', 'display: none'],
    ['', '#letter .type-label', 'display: none'],
    ['', '#menu summary', 'padding: .5rem'],
    [estreito, '.navegacao nav', 'display: grid', 'grid-template-columns: repeat(3, minmax(0, 1fr))'],
    [estreito, '.navegacao nav button', 'flex-direction: column'],
    [ampliado, '.bar', 'grid-template-columns: minmax(0, 1fr)'],
    [ampliado, '.controles', 'justify-self: center'],
    [ampliado, '.navegacao nav', 'grid-template-columns: minmax(0, 1fr)'],
    [ampliado, '.navegacao nav button', 'flex-direction: row'],
    [largo, '.bar', 'grid-template-columns: minmax(0, 1fr) auto auto', 'reading-flow: grid-rows'],
    [largo, '.navegacao nav', 'display: flex', 'grid-area: 1 / 2', 'border: 0'],
    [largo, '.navegacao nav button', 'min-height: 3rem'],
    [largo, '#letter .type-label', 'display: inline'],
    [umaLinha, '.bar', 'grid-template-columns: auto minmax(0, 1fr) auto', 'padding-block: .375rem', 'reading-flow: grid-rows'],
    [umaLinha, '.navegacao nav', 'flex-wrap: nowrap', 'grid-area: 1 / 2', 'border: 0', 'padding: 0'],
    [umaLinha, '.navegacao nav button', 'flex: none', 'padding-inline: .375rem'],
    [baixo + '(28rem <= width < 45rem)', '.brand:has(+ .navegacao:not([hidden]))', 'inline-size: 1.85em', 'overflow: clip', 'text-wrap: nowrap'],
    [baixo + '(28rem <= width < 32rem)', '.navegacao nav .icone', 'display: none']
  ]) {
    const declaracoes = regra(seletor, consulta);
    for (const esperada of esperadas) assert.ok(declaracoes.includes(esperada), `${consulta} ${seletor} { ${esperada} }`);
  }
});

test('as regras de janela baixa do cabeçalho vêm depois das que elas substituem', () => {
  const inicio = navegacaoCss.indexOf('@media (max-height: 30rem)');
  for (const geral of ['.charles-app .bar {', '.charles-app .brand {', '.charles-app .navegacao nav {',
    '.charles-app .navegacao nav button {', '.charles-app .navegacao nav .icone {']) {
    const posicao = navegacaoCss.indexOf(geral);
    assert.ok(posicao >= 0 && posicao < inicio, geral);
  }
});

test('sem a tela da conta, o aviso com ação traz o Charles; com a tela, só ganha folga', () => {
  const regra = lerRegras('navegacao.css');
  const comBotao = '.avisos:has(> button:not([hidden]))';
  assert.deepEqual(regra(comBotao), ['padding: 0 .5rem .65rem']);
  const semTela = comBotao + ':has(+ #app[hidden])';
  assert.deepEqual(regra(semTela), ['max-height: none', 'padding-top: 1.5rem', 'text-align: center']);
  const retrato = regra(semTela + '::before');
  for (const esperada of ['content: ""', 'width: min(10rem, 40vw, 34svh)', 'aspect-ratio: 1',
    'background: #eedeca url(img/charles-celular.webp) 50% 25% / 224%']) assert.ok(retrato.includes(esperada), esperada);
  assert.ok(regra('.avisos p:not(:empty):not([hidden])').includes('text-wrap: balance'));
  // O seletor depende de os dois botões serem filhos de .avisos e de #app vir logo depois.
  // O recado da abertura é o único bloco dentro de .avisos.
  const semRecado = html.replace(/<div id="abertura-falha">(?:(?!<\/?div\b)[\s\S])*<\/div>/, '');
  assert.notEqual(semRecado, html);
  assert.match(semRecado, /<div class="avisos">(?:(?!<\/div>)[\s\S])*id="repetir"(?:(?!<\/div>)[\s\S])*id="reabrir"(?:(?!<\/div>)[\s\S])*<\/div>\s*<main id="app" hidden>/);
});

test('a caixa de menu usa o cabeçalho como âncora e os avisos permanecem legíveis ao rolar', () => {
  const css = navegacaoCss;
  assert.match(css, /\.charles-app \.bar\s*{[^}]*position:\s*relative/);
  assert.doesNotMatch(css, /#menu\s*{[^}]*position:\s*relative/);
  assert.match(css, /\.mast:has\(#menu\[open\]\)\s*{\s*z-index: 3;/);
  assert.match(css, /\.menu-paginas\s*{[^}]*inset:\s*100% \.75rem auto auto[^}]*width: min\(14rem, calc\(100vw - 1\.5rem\)\)/);
  // Em `#menu` a regra não tem efeito sobre o painel.
  assert.ok(lerRegras('navegacao.css')('.menu-paginas').includes('overflow-anchor: none'));
  assert.match(css, /\.avisos p:not\(:empty\):not\(\[hidden\]\)/);

  assert.match(css, /\.charles-app \.avisos\s*{\s*width: min\(100% - 2rem, 46rem\); margin-inline: auto;/);
  assert.match(css, /\.avisos\s*{[^}]*position:\s*sticky[^}]*overflow:\s*auto/);
  assert.match(css, /textarea\s*{[^}]*margin-bottom:\s*\.65rem/);
});


test('só o painel do Menu, a cena e a ponta do balão ficam fora da âncora de rolagem', () => {
  for (const seletor of ['.mesa > .cena', '.balao-ponta']) {
    assert.ok(lerRegras('interface.css')(seletor).includes('overflow-anchor: none'), seletor);
  }
  // Em `html`, `body` ou `#app` a regra desligaria a âncora que `conferirComeco` usa.
  const folhas = readdirSync(pasta).filter(nome => nome.endsWith('.css'));
  const declaradas = folhas.flatMap(nome => listarRegras(nome).flatMap(([consulta, seletor, declaracoes]) =>
    declaracoes.flatMap(declaracao => {
      const valor = declaracao.match(/^overflow-anchor\s*:\s*(.*)$/i)?.[1];
      return valor === undefined ? [] : [[nome, consulta, seletor, valor]];
    })));
  assert.deepEqual(declaradas, [
    ['interface.css', '', '.charles-app .mesa > .cena', 'none'],
    ['interface.css', '', '.charles-app .balao-ponta', 'none'],
    ['navegacao.css', '', '.charles-app .menu-paginas', 'none']
  ]);
  // A contagem no texto das folhas pega uma regra que o leitor de regras deixe de ver.
  const noTexto = folhas.flatMap(nome =>
    [...fonte(nome).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/overflow-anchor/gi)].map(() => nome));
  assert.deepEqual(noTexto, ['interface.css', 'interface.css', 'navegacao.css']);
});

test('o pacote aplica destaque visual ao atalho que recebe aria-current ao navegar', () => {
  const f = fixture();
  const plano = f.barra['Meu plano'];
  const frases = f.barra.Frases;
  const destaque = navegacaoCss.match(/\.navegacao\s+\[aria-current(?:=["']?page["']?)?\]\s*{([^}]*)}/)?.[1];
  assert.ok(destaque, 'A regra de destaque deve selecionar o atalho com aria-current');
  assert.match(destaque, /(?:^|;)\s*(?:background(?:-color)?|color|font-weight|text-decoration(?:-line)?|box-shadow|outline)\s*:/);
  f.exibir({ rota: { nome: 'inicio' } });
  assert.equal(plano.atributos.get('aria-current'), 'page');
  assert.equal(frases.atributos.has('aria-current'), false);
  f.exibir({ rota: { nome: 'frases' } });
  assert.equal(plano.atributos.has('aria-current'), false);
  assert.equal(frases.atributos.get('aria-current'), 'page');
});

test('a área de avisos do pacote rola dentro de uma fração da altura disponível', () => {
  const avisos = navegacaoCss.match(/\.avisos\s*{([^}]*)}/)?.[1];
  assert.ok(avisos, 'O pacote deve estilizar a área de avisos');
  assert.match(avisos, /(?:^|;)\s*overflow(?:-y)?\s*:\s*(?:auto|scroll)\s*[;}]/);
  const limite = avisos.match(/(?:^|;)\s*max-(?:height|block-size)\s*:\s*(\d+(?:\.\d+)?)\s*(?:[sld]?vh)\b/);
  assert.ok(limite && Number(limite[1]) > 0 && Number(limite[1]) < 100,
    'A área rolável de avisos deve deixar parte da altura disponível para a página');
});

test('repetir mantém foco no controle, no título atual ou no destino escolhido pelo componente', async () => {
  const f = fixture();
  const titulo = f.tituloFocalizavel();
  f.montarTitulo(titulo);
  f.exibir({ erro: { mensagem: 'Ainda não foi salvo.', repetivel: true } });
  f.documento.activeElement = f.documento.body;
  await f.elementos.repetir.onclick();
  assert.equal(f.documento.activeElement, f.elementos.repetir);
  const retry = f.elementos.repetir.onclick();
  f.exibir();
  f.documento.activeElement = f.documento.body;
  await retry;
  assert.equal(f.documento.activeElement, titulo);
  const destino = f.tituloFocalizavel();
  destino.focus();
  await f.elementos.repetir.onclick();
  assert.equal(f.documento.activeElement, destino);
});

test('Tentar de novo sem controle em foco mantém a posição da tela', async () => {
  const f = fixture();
  let topo = 500, botaoInteiro = false;
  // Como no navegador, o foco sem preventScroll leva a rolagem até o controle.
  const focavel = (alvo, rolar) => Object.assign(alvo, {
    focus(opcoes) {
      f.documento.activeElement = this;
      if (!opcoes?.preventScroll) rolar();
    }
  });
  const titulo = focavel(f.tituloFocalizavel(), () => { topo = 0; });
  // A faixa de avisos fica presa no alto e rola por dentro, sem mover a página.
  const repetir = focavel(f.elementos.repetir, () => { botaoInteiro = true; });
  f.montarTitulo(titulo);
  for (const [estado, destino] of [
    [{ erro: { mensagem: 'Sem conexão.', repetivel: true } }, repetir],
    [{}, titulo]
  ]) {
    f.exibir(estado);
    f.documento.activeElement = f.documento.body;
    await repetir.onclick();
    assert.equal(f.documento.activeElement, destino);
    assert.equal(topo, 500);
    assert.equal(botaoInteiro, true);
  }
});
