import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lerRegras } from './support/regras-css.mjs';

const fala = lerRegras('voz.css');
const guiada = lerRegras('guiada.css');
const celular = '@container charles (width < 54rem)';
const estreita = '@container charles (width < 18rem)';
const larga = '@container charles (min-width: 48rem)';
const deitada = '@media (max-height: 30rem) @container charles (30rem <= width < 54rem)';
const recolhida = '.conversa:has(.voz-ativa, .guiada-escrita:not([hidden]))';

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
    ['.conversa .balao > .acoes > .simples', celular, 'flex-direction: column'],
    ['.conversa .balao > .acoes > :is(.principal, .apoio)', celular, 'width: 100%']
  ]);
  assert.deepEqual(fala('.conversa .mesa > .cena'), []);
});

test('com o celular deitado, o balão fica ao lado do Charles', () => {
  const css = readFileSync(new URL('../public/voz.css', import.meta.url), 'utf8');
  conferir(fala, [
    ['.conversa .mesa > .cena', deitada, 'position: absolute', 'inset: 0 0 0 58%', 'height: auto'],
    ['.conversa .mesa > .cena::before', deitada, 'background-position: 77% 0'],
    ['.conversa .mesa > .cena.viagem::before', deitada, 'background-position-y: 100%'],
    ['.conversa .balao', deitada, 'margin: 0 40% 0 0', 'padding-block: 1rem'],
    ['.conversa .balao h1', deitada, 'font-size: 1.65rem'],
    ['.conversa .balao-ponta', deitada, 'display: block', 'left: calc(100% - 2px)', 'transform: none']
  ]);
  // Quem carrega depois não pode devolver a altura fixa da cena, e o retrato ao gravar continua mais forte.
  assert.match(css, /\.charles-app \.conversa \.mesa > \.cena \{ position: absolute; inset: 0 0 0 58%/);
});

test('mensagem vazia não abre espaço e o ensaio da prática livre fica fora do verde', () => {
  conferir(fala, [
    ['.conversa .balao > * + :not(:empty),\n.dica > * + :not(:empty)', '', 'margin: .75rem 0 0'],
    ['.pratica :is(.dica, .dica-ensaio)', '', 'margin-block-start: 1.25rem'],
    ['.pratica .dica-ensaio .voz .principal:not(.voz-parar)', '', 'background: var(--mint)', 'color: var(--ink)']
  ]);
  conferir(guiada, [
    ['.guiada :where(.guiada-turno, .guiada-resposta, .guiada-opcoes, .guiada-resultado > section) > * + :not(:empty)', '',
      'margin-block-start: .65rem'],
    ['.guiada-apoios > :is(p, details[open])', '', 'flex-basis: 100%']
  ]);
});

test('ao gravar, os controles de escuta saem do balão e a parada fica em vermelho', () => {
  conferir(fala, [
    ['.conversa:has(.voz-ativa) .balao :is(.onda, .fala-ritmos, .acoes, details, [role="status"])', '', 'display: none'],
    ['.voz .voz-parar', '', 'background: var(--red, #91332c)']
  ]);
});

test('ao gravar ou escrever no celular, o retrato substitui a cena sem cobrir o texto', () => {
  conferir(fala, [
    [`${recolhida} :is(.balao-ponta, .onda, .mesa > .cena::before)`, celular, 'display: none'],
    [`${recolhida} .mesa > .cena`, celular, 'position: absolute', 'width: 4rem', 'height: 4rem', 'border-radius: 50%'],
    [`${recolhida} .balao`, celular, 'min-height: 6rem', 'margin: 0'],
    [`${recolhida} .balao :is(.fala-contexto, h1)`, celular, 'margin-inline-start: 4.75rem'],
    [`${recolhida} .mesa > .cena`, estreita, 'position: relative', 'inset: auto'],
    [`${recolhida} .balao :is(.fala-contexto, h1)`, estreita, 'margin-inline-start: 0']
  ]);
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

test('a onda para quando a pessoa pede menos movimento e os ícones da fala existem', () => {
  assert.ok(fala('.onda-ativa').some(declaracao => declaracao.startsWith('animation: onda ')));
  const base = readFileSync(new URL('../public/charles.css', import.meta.url), 'utf8');
  assert.match(base, /@media \(prefers-reduced-motion:reduce\)\{\*,\*:before,\*:after\{[^}]*animation:none!important/);
  const icones = readFileSync(new URL('../public/img/icones.svg', import.meta.url), 'utf8');
  const usados = ['guiada', 'voz', 'retorno-oral'].flatMap(nome => [...readFileSync(new URL(`../public/${nome}.js`, import.meta.url), 'utf8')
    .matchAll(/'(ondas|tartaruga|conversa|traducao|marcador|lapis|pausa|parar|microfone|caderno)'/g)].map(([, icone]) => icone));
  assert.ok(usados.length > 10);
  for (const icone of [...usados, 'onda', 'ponta']) assert.ok(icones.includes(`id="${icone}"`), icone);
});
