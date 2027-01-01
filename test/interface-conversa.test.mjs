import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lerRegras } from './support/regras-css.mjs';

const fala = lerRegras('voz.css');
const guiada = lerRegras('guiada.css');
const celular = '@container charles (width < 54rem)';
const estreita = '@container charles (width < 18rem)';
const larga = '@container charles (min-width: 48rem)';
const deitada = '@media (max-height: 30rem) @container charles (30rem <= width < 54rem)';
const recolhida = '.conversa:has(.voz-ativa, .guiada-escrita:not([hidden]), .pratica-folha)';

function conferir(regra, casos) {
  for (const [seletor, consulta, ...declaracoes] of casos) {
    const atuais = regra(seletor, consulta);
    for (const declaracao of declaracoes) assert.ok(atuais.includes(declaracao), `${consulta} ${seletor} pede ${declaracao}`);
  }
}

test('a cena deixa a escuta à vista no celular e a ponta acompanha a largura', () => {
  conferir(fala, [
    ['.conversa .mesa > .cena', celular, 'height: min(44vw, 18rem, 40svh)'],
    ['.conversa .balao-ponta', celular, 'width: min(2.75rem, 11vw)', 'top: calc(-1 * min(2.5rem, 10vw))'],
    ['.conversa .balao > .acoes', celular, 'justify-content: space-between'],
    ['.conversa .balao > .acoes', celular, 'column-gap: 0'],
    ['.conversa .balao > .acoes > .simples', celular, 'flex-direction: column', 'padding-inline: .125rem'],
    ['.conversa .balao > .acoes > :is(.principal, .apoio)', celular, 'width: 100%']
  ]);
  assert.deepEqual(fala('.conversa .mesa > .cena'), []);
});

test('com o celular deitado, o balão fica ao lado do Charles', () => {
  const css = readFileSync(new URL('../public/voz.css', import.meta.url), 'utf8');
  conferir(fala, [
    ['.conversa .mesa > .cena', deitada, 'position: absolute', 'inset: 0 0 0 58%', 'height: auto', 'max-height: 58cqw', 'background-position: 50% 0'],
    ['.conversa .mesa > .cena.cinema', deitada, 'background-position-x: 80%'],
    ['.conversa .mesa > .cena::before', deitada, 'background-position: 77% 0'],
    ['.conversa .mesa > .cena.viagem::before', deitada, 'background-position-y: 100%'],
    ['.conversa .balao', deitada, 'margin: 0 40% 0 0', 'padding-block: 1rem'],
    ['.conversa .balao h1', deitada, 'font-size: 1.65rem'],
    ['.conversa .balao-ponta', deitada, 'display: block', 'top: min(58%, 34cqw)', 'left: calc(100% - 2px)', 'transform: none']
  ]);
  // Quem carrega depois não pode devolver a altura fixa da cena, e o retrato ao gravar continua mais forte.
  assert.match(css, /\.charles-app \.conversa \.mesa > \.cena \{ position: absolute; inset: 0 0 0 58%/);
});

test('em janela baixa, a etapa de escrever encurta, e a transcrição só parece campo depois de “Editar texto”', () => {
  const baixa = '@media (max-height: 30rem)';
  conferir(fala, [
    ['.conversa .faixa-xadrez', baixa, 'padding-top: 1rem'],
    ['.conversa textarea', baixa, 'min-block-size: calc(2lh + 1em)'],
    ['.voz textarea', '', 'margin-block-start: .25rem'],
    ['.voz textarea:read-only', '', 'background: transparent', 'border-color: var(--line)']
  ]);
  // Estas regras têm o mesmo peso das gerais de voz.css e de pratica.css e só valem se vierem depois.
  const css = readFileSync(new URL('../public/voz.css', import.meta.url), 'utf8');
  assert.ok(css.lastIndexOf(baixa) > css.indexOf('.conversa .faixa-xadrez {'));
  assert.ok(css.lastIndexOf('.conversa textarea {') > css.indexOf('.voz textarea {'));
});

test('em janela baixa, quem grava fica com “Parar gravação” à vista, a tarefa e a dica', () => {
  const regras = lerRegras('voz.css');
  const baixa = '@media (max-height: 30rem)';
  const gravando = '.conversa:has(.voz-parar) ';
  const apoio = `${gravando}.faixa-xadrez h2,\n  ${gravando}:is(.guiada-turno > p, .dica-ensaio > p, .dica .fala-contexto)`;
  // Abaixo de 54rem vale a mesa do celular deitado, com o retrato no lugar da cena.
  assert.deepEqual(regras('main:has(.voz-parar)', baixa), ['max-inline-size: 53.9rem', 'margin-inline: auto']);
  assert.deepEqual(regras(`${gravando}.balao h1`, baixa), ['font-size: 1.25rem']);
  // O título reserva a altura do retrato para ele não cobrir a frase seguinte.
  assert.deepEqual(regras(`${gravando}.balao h1:has(+ p)`, baixa), ['min-block-size: 3.25rem', 'align-content: center']);
  assert.deepEqual(regras(`${gravando}.voz > p[role="status"]`, baixa), ['margin-block-end: .25rem']);
  assert.deepEqual(regras(apoio, baixa), ['display: none']);
  // Em pé e no computador, nenhuma dessas regras vale.
  for (const seletor of ['main:has(.voz-parar)', `${gravando}.balao h1`, `${gravando}.balao h1:has(+ p)`, `${gravando}.voz > p[role="status"]`, apoio]) {
    assert.deepEqual(regras(seletor), []);
  }
});

test('as folhas das telas só citam classes que alguma tela usa', () => {
  const ler = nome => readFileSync(new URL('../public/' + nome, import.meta.url), 'utf8');
  const telas = ['charles', 'plano-ui', 'perfil-ui', 'guiada', 'pratica', 'voz', 'retorno-oral', 'mesa-ui', 'sessao', 'pergunta']
    .map(nome => ler(nome + '.js')).join('') + ler('index.html');
  for (const folha of ['interface', 'navegacao', 'perfil', 'pratica', 'guiada', 'voz']) {
    const seletores = ler(folha + '.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}');
    const classes = new Set([...seletores.matchAll(/\.([a-z][\w-]*)/g)].map(([, classe]) => classe));
    assert.ok(classes.size > 5, folha);
    for (const classe of classes) assert.match(telas, new RegExp(`(?<![\\w-])${classe}(?![\\w-])`), `${folha}.css: .${classe}`);
  }
});

test('mensagem vazia não abre espaço na conversa', () => {
  conferir(fala, [
    ['.conversa .balao > * + :not(:empty),\n.dica > * + :not(:empty)', '', 'margin: .75rem 0 0']
  ]);
  conferir(guiada, [
    ['.guiada :where(.guiada-turno, .guiada-resposta, .guiada-opcoes, .guiada-resultado > section) > * + :not(:empty)', '',
      'margin-block-start: .65rem'],
    ['.guiada-apoios > :is(p, details[open])', '', 'flex-basis: 100%']
  ]);
});

// O navegador descarta esse trecho sem avisar, e a regra passa a valer só para os outros seletores da lista.
function pseudoElementosPresos(css) {
  const presos = [];
  for (const [, seletor] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g)) {
    const pilha = [];
    for (const [parte] of seletor.matchAll(/:(?:is|where|has|not)\(|\(|\)|::[\w-]+|:(?:before|after|first-line|first-letter)\b/g)) {
      if (parte === ')') pilha.pop();
      else if (parte.endsWith('(')) pilha.push(parte.length > 1);
      else if (pilha.includes(true)) presos.push(seletor.trim());
    }
  }
  return presos;
}

test('nenhuma folha prende um pseudo-elemento em lista que o navegador descarta', () => {
  for (const ruim of ['.a :is(.b, .c::before)', '.a:has(.b:not([hidden]), .c:after)', ':where(.a::marker)', '.a:not(:nth-child(2)::before)']) {
    assert.deepEqual(pseudoElementosPresos(`@media (width < 1rem) { ${ruim} { color: red; } }`), [ruim]);
  }
  assert.deepEqual(pseudoElementosPresos('/* :is(.a::before) */ :is(.a, .b:not(.c))::before, .d:after { color: red; }'), []);
  const folhas = readdirSync(new URL('../public/', import.meta.url)).filter(nome => nome.endsWith('.css'));
  assert.ok(folhas.includes('voz.css'));
  for (const folha of folhas) {
    assert.deepEqual(pseudoElementosPresos(readFileSync(new URL('../public/' + folha, import.meta.url), 'utf8')), [], folha);
  }
});

test('alternativas, escrita e ritmos têm altura para o toque', () => {
  conferir(guiada, [
    ['.guiada-escolhas', '', 'display: grid', 'gap: .75rem'],
    ['.guiada .guiada-escolhas > button', '', 'width: min(100%, 26rem)', 'min-height: 3.5rem'],
    ['.guiada .guiada-escrever', '', 'width: 100%', 'min-height: 3.5rem']
  ]);
  conferir(fala, [['.fala-ritmos > button', '', 'min-height: 3.5rem']]);
});

test('o grupo das alternativas recebe o foco sem contorno', () => {
  conferir(guiada, [['.guiada-escolhas:focus', '', 'outline: none']]);
});

// Entrada nova só entra nesta lista se a regra não alcançar o grupo das alternativas.
test('as folhas que a tela carrega só têm as declarações de contorno já conferidas', () => {
  const ler = nome => readFileSync(new URL('../public/' + nome, import.meta.url), 'utf8');
  const pagina = ler('index.html');
  const contar = (texto, expressao) => [...texto.matchAll(expressao)].length;
  const folhas = [...pagina.matchAll(/<link rel="stylesheet" href="([\w-]+\.css)">/g)].map(([, nome]) => nome);
  assert.ok(folhas.includes('guiada.css'));
  const estilos = [...folhas.map(nome => [nome, ler(nome)]),
    ...[...pagina.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(([, css]) => ['index.html', css])];
  // Folha ou bloco de estilo escrito de outra forma na página derruba o teste em vez de ficar fora do censo.
  assert.equal(contar(pagina, /stylesheet|<style\b/gi), estilos.length, 'a página tem estilo que o censo não lê');
  const contornos = [];
  for (const [folha, css] of estilos) {
    const limpo = css.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(limpo, /@import\b/i, `${folha}: @import traz folha que o censo não lê`);
    assert.doesNotMatch(limpo, /(?:^|[{};])\s*[^@{};\s][^{};]*\{[^{}]*\{/, `${folha}: bloco aninhado em regra de estilo`);
    const antes = contornos.length;
    // Só o bloco mais interno casa, então entram também as regras de dentro de `@media` e `@container`.
    for (const [, seletor, corpo] of limpo.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      for (const declaracao of corpo.split(';').map(item => item.trim())) {
        if (!/^(outline(-style|-width|-color)?|all)\s*:/i.test(declaracao)) continue;
        contornos.push([folha, seletor.trim().replace(/\s+/g, ' '), declaracao]);
      }
    }
    assert.equal(contar(limpo, /(?<=[{};\s])(?:outline(?:-style|-width|-color)?|all)\s*:/gi), contornos.length - antes,
      `${folha}: declaração de contorno fora do bloco mais interno`);
  }
  assert.deepEqual(contornos, [
    ['charles.css', 'a:focus-visible,button:focus-visible', 'outline:3px solid var(--rust)'],
    ['charles.css', 'h1:focus', 'outline:none'],
    ['interface.css', '.charles-app :is(button, a, input, select, textarea, summary, h2):focus-visible, .charles-app select:focus-visible + .plano-valor',
      'outline: 3px solid var(--rust, #923616)'],
    ['guiada.css', '.guiada-escolhas:focus', 'outline: none']
  ]);
});

test('ao gravar, os controles de escuta saem do balão, o aviso do gravador fica e a parada é vermelha', () => {
  conferir(fala, [
    ['.conversa:has(.voz-ativa) .balao :is(.onda, .fala-ritmos, .acoes, details, [role="status"]):not(.voz *)', '', 'display: none'],
    ['.voz .voz-parar', '', 'background: var(--red, #91332c)']
  ]);
});

test('ao gravar ou escrever no celular, o retrato substitui a cena sem cobrir o texto', () => {
  conferir(fala, [
    [`${recolhida} :is(.balao-ponta, .onda)`, celular, 'display: none'],
    [`${recolhida} .mesa > .cena::before`, celular, 'display: none'],
    [`${recolhida} .mesa > .cena`, celular, 'position: absolute', 'width: 4rem', 'height: 4rem', 'border-radius: 50%'],
    [`${recolhida} .balao`, celular, 'min-height: 6rem', 'margin: 0'],
    [`${recolhida} .balao :is(.fala-contexto, h1)`, celular, 'margin-inline-start: 4.75rem'],
    [`${recolhida} .mesa > .cena`, estreita, 'position: relative', 'inset: auto'],
    [`${recolhida} .balao :is(.fala-contexto, h1)`, estreita, 'margin-inline-start: 0']
  ]);
});

test('ao gravar, a linha do tempo fica junto do recado, e a janela baixa mantém a margem dela', () => {
  const comLinha = '.voz:has(.voz-tempo) > p[role="status"]:not(:empty)';
  conferir(fala, [
    [comLinha, '', 'margin-block-end: .1rem'],
    ['.voz-tempo', '', 'justify-self: stretch', 'margin: 0', 'font-variant-numeric: tabular-nums', 'font-weight: 800']
  ]);
  // A regra nova vence a geral do recado e, com o mesmo peso da de janela baixa, tem de vir antes dela.
  const css = readFileSync(new URL('../public/voz.css', import.meta.url), 'utf8');
  assert.ok(css.indexOf(comLinha) > css.indexOf('.voz > p[role="status"]:not(:empty)'));
  assert.ok(css.indexOf(comLinha) < css.indexOf('@media'));
});

test('os passos do microfone bloqueado saem numerados e espaçados, e a regra fica na voz', () => {
  const regras = [
    ['.voz ol', 'margin-block: .5rem', 'padding-inline-start: 1.5rem'],
    ['.voz li + li', 'margin-block-start: .25rem'],
    ['.voz li::marker', 'font-weight: 800']
  ];
  const css = readFileSync(new URL('../public/voz.css', import.meta.url), 'utf8');
  for (const [seletor, ...declaracoes] of regras) {
    assert.deepEqual(fala(seletor), declaracoes, seletor);
    assert.ok(css.indexOf(seletor + ' {') < css.indexOf('@media'), `${seletor} vem antes do @media`);
  }
});

test('o recado trazido para a tela guarda distância da borda', () => {
  conferir(fala, [['.voz > p[role="status"]:not(:empty)', '', 'scroll-margin-block: 1rem']]);
});

test('com letra ampliada, os ritmos e os ícones empilham sem partir palavras', () => {
  conferir(fala, [
    ['.fala-ritmos', '', 'grid-template-columns: minmax(0, 3fr) minmax(min-content, 2fr)', 'overflow-wrap: break-word'],
    ['.fala-ritmos', estreita, 'grid-template-columns: minmax(0, 1fr)'],
    ['.conversa button:has(.icone)', estreita, 'flex-direction: column']
  ]);
});

test('no computador, gravar e escrever ficam lado a lado e o resultado usa duas colunas', () => {
  conferir(fala, [['.conversa .voz .principal', '', 'width: 100%'],
    ['.conversa .voz .principal', larga, 'width: auto', 'min-width: 16rem']]);
  conferir(guiada, [
    ['.guiada-resposta', larga, 'display: flex', 'justify-content: center'],
    ['.guiada-opcoes', larga, 'display: contents'],
    ['.guiada .guiada-escrever', larga, 'width: auto'],
    ['.guiada-resposta > :not(.guiada-voz, .guiada-opcoes),\n  .guiada-voz:has(.voz-ativa),\n  .guiada-opcoes > :not(.guiada-escrever)', larga, 'flex-basis: 100%'],
    ['.guiada-resultado', larga, 'display: grid', 'grid-template-columns: repeat(2, minmax(0, 1fr))'],
    ['.guiada-resultado > :not(section)', larga, 'grid-column: 1 / -1']
  ]);
});

test('o gravador que já oferece a escrita esconde o segundo botão de escrever', () => {
  conferir(guiada, [['.guiada-resposta:has(.voz-escrever) .guiada-escrever', '', 'display: none']]);
});

test('o bloco de responder ocupa a largura da voz, separado por um fio, e para em 26rem no computador', () => {
  conferir(fala, [
    ['.voz-responder', '', 'display: grid', 'gap: .5rem', 'width: 100%', 'margin-block-start: .25rem', 'padding-block-start: 1rem',
      'border-block-start: 1px solid var(--line)'],
    ['.voz-responder > :is(h3, p)', '', 'margin: 0'],
    ['.voz-responder > h3', '', 'color: var(--ink)', 'font-size: 1.3rem', 'font-weight: 730', 'letter-spacing: -.04em'],
    ['.voz-responder > .apoio', '', 'width: 100%', 'margin-block-start: .25rem'],
    ['.voz-responder', larga, 'max-inline-size: 26rem']
  ]);
  assert.ok(!fala('.voz-responder').some(declaracao => declaracao.startsWith('max-inline-size')));
});

test('a onda para quando a pessoa pede menos movimento e os ícones da fala existem', () => {
  assert.ok(fala('.onda-ativa').some(declaracao => declaracao.startsWith('animation: onda ')));
  const base = readFileSync(new URL('../public/charles.css', import.meta.url), 'utf8');
  assert.match(base, /@media \(prefers-reduced-motion:reduce\)\{\*,\*:before,\*:after\{[^}]*animation:none!important/);
  const icones = readFileSync(new URL('../public/img/icones.svg', import.meta.url), 'utf8');
  const usados = ['guiada', 'pratica', 'voz', 'retorno-oral'].flatMap(nome => [...readFileSync(new URL(`../public/${nome}.js`, import.meta.url), 'utf8')
    .matchAll(/'(ondas|tartaruga|conversa|traducao|marcador|lapis|pausa|parar|microfone|caderno)'/g)].map(([, icone]) => icone));
  assert.ok(usados.length > 10);
  for (const icone of [...usados, 'onda', 'ponta']) assert.ok(icones.includes(`id="${icone}"`), icone);
});
