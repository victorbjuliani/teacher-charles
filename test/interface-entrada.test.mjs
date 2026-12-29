import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fonteWorker } from '../scripts/empacotar.mjs';

const pasta = new URL('../public/', import.meta.url);
const fonte = arquivo => readFileSync(new URL(arquivo, pasta), 'utf8');
const entrada = fonte('charles.js');
const origens = ['conversas.js', 'plano.js'];

function fixture() {
  const registros = { ir: [], retorno: [], navegacao: [], letra: [] };
  const names = ['app', 'navegacao', 'menu', 'letter', 'estado', 'erro-sessao', 'aviso-sessao', 'repetir', 'reabrir', 'conexao'];
  const paginas = ['inicio', 'livre', 'frases', 'ajuda', 'ajustes', 'conta', 'progresso'];
  let opcoes, seletor, titulo, observar, grande = false, permitir = true, iniciou = false, repetiu = false, recarregou = false;
  const documento = new EventTarget();
  const janela = new EventTarget();
  documento.body = new EventTarget();
  function no(pagina) {
    return Object.assign(new EventTarget(), {
      dataset: { pagina },
      atributos: new Map(),
      setAttribute(nome, valor) { this.atributos.set(nome, valor); },
      removeAttribute(nome) { this.atributos.delete(nome); },
      focus() { documento.activeElement = this; }
    });
  }
  const elementos = Object.fromEntries(names.map(nome => [nome, no()]));
  const barra = Object.fromEntries(paginas.map(pagina => [pagina, no(pagina)]));
  const menu = elementos.menu;
  menu.firstElementChild = no();
  menu.contains = filho => filho === menu.firstElementChild || paginas.slice(3).some(nome => barra[nome] === filho);
  elementos.navegacao.querySelectorAll = () => Object.values(barra);
  elementos.navegacao.contains = filho => Object.values(barra).includes(filho) || filho === elementos.letter || menu.contains(filho);
  elementos.app.querySelector = consulta => consulta === 'h1' ? titulo : seletor;
  documento.getElementById = id => elementos[id];
  documento.documentElement = { classList: { contains: () => grande } };
  const globals = {
    document: documento, window: janela, navigator: { onLine: true }, Event, crypto,
    MutationObserver: class { constructor(fn) { observar = fn; } observe() {} },
    history: {
      replaceState: estado => registros.navegacao.push(estado),
      pushState: estado => registros.navegacao.push(estado),
      go: distancia => registros.retorno.push(distancia)
    },
    location: { reload() { recarregou = true; } },
    criarCiclo(injecao) {
      opcoes = injecao;
      return {
        ir(nome, argumento, gravar = true) {
          registros.ir.push({ nome, argumento, gravar });
          if (!permitir) return false;
          if (gravar) injecao.aoNavegar({ nome, argumento });
          return true;
        },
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
        grande = seletor.value === 'grande';
        elementos.app.dispatchEvent(new Event('change'));
      });
      return seletor;
    },
    permitir(valor) { permitir = valor; },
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
  const arquivos = {};
  function incluir(nome) {
    if (Object.hasOwn(arquivos, '/' + nome)) return;
    const texto = fonte(nome);
    const tipo = { html: 'text/html', css: 'text/css', js: 'text/javascript' }[nome.split('.').at(-1)];
    arquivos['/' + nome] = [tipo + '; charset=utf-8', Buffer.from(texto).toString('base64')];
    const padrao = nome.endsWith('.html') ? /(?:href|src)="([^"]+\.(?:css|js))"/g : /from '\.\/([^']+\.js)'/g;
    for (const [, arquivo] of texto.matchAll(padrao)) incluir(arquivo);
  }
  incluir('index.html');
  const html = fonte('index.html');
  assert.match(html, /href="pratica\.css"[\s\S]+href="guiada\.css"/);
  assert.match(html, /<script src="conversas\.js" defer><\/script>\s*<script src="plano\.js" defer><\/script>\s*<script type="module" src="charles\.js">/);
  assert.doesNotMatch(html, /src="(?:app|livre|gravador)\.js"/);
  assert.match(html, /<details id="menu">\s*<summary>Menu<\/summary>/);
  for (const nome of [...origens, 'charles.js', 'perfil.css', 'guiada.css', 'voz.css', 'navegacao.css',
    'avaliar.js', 'cenas.js', 'evolucao.js', 'guiada-evidencia.js', 'tema-livre.js', 'sessao.js']) {
    assert.ok(arquivos['/' + nome], nome);
  }
  const base64 = Buffer.from(fonteWorker(arquivos)).toString('base64');
  const { default: worker } = await import('data:text/javascript;base64,' + base64);
  for (const [caminho, [tipo]] of Object.entries(arquivos)) {
    const resposta = await worker.fetch(new Request('https://charles.example' + caminho), {});
    assert.equal(resposta.status, 200, caminho);
    assert.match(resposta.headers.get('content-type'), new RegExp(tipo));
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
  f.barra.ajuda.focus();
  f.menu.open = true;
  assert.equal(tecla('Enter'), true);
  assert.equal(f.menu.open, true);
  assert.equal(f.documento.activeElement, f.barra.ajuda);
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
    f.barra.ajuda.focus();
    f.documento.dispatchEvent(Object.defineProperty(new Event('focusin'), 'target', { value: f.barra.ajuda }));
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
  f.barra.ajuda.focus();
  f.permitir(false);
  f.barra.ajuda.onclick();
  assert.equal(clique(f.barra.ajuda), true);
  assert.equal(f.menu.open, true);
  assert.equal(clique(f.elementos.app), true);
  assert.equal(f.menu.open, false);
  assert.equal(f.documento.activeElement, f.barra.ajuda);
  f.menu.open = true;
  f.permitir(true);
  f.barra.ajuda.onclick();
  assert.equal(f.menu.open, false);
  assert.equal(f.registros.ir.at(-1).nome, 'ajuda');
});

test('alertas globais ficam visíveis sem main e o menu fecha em navegação aceita ou expiração', async () => {
  const f = fixture();
  f.exibir({ rota: { nome: 'cena' } });
  assert.equal(f.barra.inicio.atributos.get('aria-current'), 'page');
  f.exibir({ rota: { nome: 'catalogo' } });
  assert.equal(f.barra.inicio.atributos.get('aria-current'), 'page');
  f.exibir({ rota: { nome: 'frases' } });
  assert.equal(f.barra.inicio.atributos.has('aria-current'), false);
  assert.equal(f.barra.frases.atributos.get('aria-current'), 'page');
  f.menu.open = true;
  f.permitir(false);
  f.barra.ajuda.onclick();
  assert.equal(f.menu.open, true);
  f.permitir(true);
  f.barra.ajuda.onclick();
  assert.equal(f.menu.open, false);
  f.barra.ajuda.focus();
  f.menu.open = true;
  f.exibir({ liberada: false });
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


test('a caixa de menu usa o cabeçalho como âncora e os avisos permanecem legíveis ao rolar', () => {
  const css = fonte('navegacao.css');
  assert.match(css, /\.charles-app \.bar\s*{[^}]*position:\s*relative/);
  assert.doesNotMatch(css, /#menu\s*{[^}]*position:\s*relative/);
  assert.match(css, /\.mast:has\(#menu\[open\]\)\s*{\s*z-index: 3;/);
  assert.match(css, /\.menu-paginas\s*{[^}]*inset:\s*100% \.75rem auto auto[^}]*width: min\(14rem, calc\(100vw - 1\.5rem\)\)/);
  assert.match(css, /@media \(max-width: 51rem\)\s*{[^}]*\.navegacao\s*{[^}]*display: contents/);
  assert.match(css, /\.avisos p:not\(:empty\):not\(\[hidden\]\)/);

  assert.match(css, /\.avisos\s*{[^}]*position:\s*sticky[^}]*overflow:\s*auto/);
  assert.match(css, /textarea\s*{[^}]*margin-bottom:\s*\.65rem/);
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
