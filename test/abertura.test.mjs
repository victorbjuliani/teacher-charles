import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { empacotarParaAceite } from './support/artefato-aceite.mjs';
import { lerRegras } from './support/regras-css.mjs';

const vigia = readFileSync(new URL('../public/abertura.js', import.meta.url), 'utf8');

function abrirPagina() {
  const classes = new Set();
  const document = new EventTarget();
  document.documentElement = { classList: {
    contains: nome => classes.has(nome),
    add: nome => { classes.add(nome); }
  } };
  runInNewContext(vigia, { document });
  return { classes, avisar: tipo => document.dispatchEvent(new Event(tipo)) };
}

test('o vigia acusa a falha no DOMContentLoaded quando a entrada não marcou abriu', () => {
  const { classes, avisar } = abrirPagina();
  assert.deepEqual([...classes], []);
  avisar('readystatechange');
  assert.deepEqual([...classes], []);
  avisar('DOMContentLoaded');
  assert.deepEqual([...classes], ['falhou']);
});

test('o vigia não acusa falha quando a entrada marcou abriu', () => {
  const { classes, avisar } = abrirPagina();
  classes.add('abriu');
  avisar('DOMContentLoaded');
  assert.deepEqual([...classes], ['abriu']);
});

test('a página do pacote traz o vigia, o recado de falha e o estilo que o mostra sem script', async t => {
  const pacote = await empacotarParaAceite(t);
  const { requisitar } = pacote.abrir(t);
  const resposta = await requisitar('/');
  const html = await resposta.text();
  const cabeca = html.match(/<head>([\s\S]*)<\/head>/)[1];

  await t.test('o Worker serve o vigia como JavaScript e mantém a política de segurança', async () => {
    const arquivo = await requisitar('/abertura.js');
    assert.equal(arquivo.status, 200);
    assert.equal(arquivo.headers.get('content-type'), 'text/javascript; charset=utf-8');
    assert.equal(await arquivo.text(), vigia);
    assert.equal(resposta.headers.get('content-security-policy'),
      "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'");
  });

  await t.test('o vigia é o primeiro script, com defer, e nenhum script é embutido', () => {
    assert.deepEqual([...html.matchAll(/<script\b[\s\S]*?<\/script>/g)].map(([tag]) => tag), [
      '<script src="abertura.js" defer></script>',
      '<script src="conversas.js" defer></script>',
      '<script src="plano.js" defer></script>',
      '<script type="module" src="charles.js"></script>'
    ]);
  });

  await t.test('o recado fica em .avisos, logo depois da espera, com um link que recarrega sem script', () => {
    const trecho = html.match(/<div class="avisos">\s*(<p id="estado"[\s\S]*?<\/p>)\s*(<div id="abertura-falha">[\s\S]*?<\/div>)/);
    assert.ok(trecho, 'O recado precisa vir logo depois de #estado, dentro de .avisos');
    assert.equal(trecho[1], '<p id="estado" role="status">Aguarde um instante…</p>');
    assert.equal(trecho[2].replace(/>\s+</g, '><'), '<div id="abertura-falha">' +
      '<p class="erro" role="alert">Não foi possível abrir o Teacher Charles. Confira a internet e tente de novo.</p>' +
      '<a class="apoio" href="">Tentar de novo</a></div>');
  });

  await t.test('com o JavaScript desligado, o recado não aparece', () => {
    assert.ok(cabeca.includes('<noscript><style>#abertura-falha { display: none !important; }</style></noscript>'));
  });

  await t.test('o estilo embutido recolhe o recado e o mostra pela falha ou depois de 20 s', () => {
    const estilos = [...cabeca.replace(/<noscript>[\s\S]*?<\/noscript>/g, '').matchAll(/<style>([\s\S]*?)<\/style>/g)];
    assert.equal(estilos.length, 1);
    const regras = estilos[0][1].match(/[^{}]+\{(?:[^{}]|\{[^{}]*\})*\}/g).map(regra => regra.trim().replace(/\s+/g, ' '));
    assert.deepEqual(regras, [
      '#abertura-falha { visibility: hidden; height: 0; overflow: hidden; }',
      'html:not(.abriu) #abertura-falha { animation: abertura-falha 20s step-end forwards !important; }',
      'html:not(.abriu) #estado { animation: abertura-espera 20s step-end forwards !important; }',
      'html.falhou:not(.abriu) #abertura-falha { animation: none !important; visibility: visible; height: auto; overflow: visible; }',
      'html.falhou:not(.abriu) #estado { display: none; }',
      '@keyframes abertura-falha { to { visibility: visible; height: auto; overflow: visible; } }',
      '@keyframes abertura-espera { to { visibility: hidden; height: 0; padding: 0; overflow: hidden; } }',
      '#abertura-falha a { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; }'
    ]);
  });
});

test('o recado de falha usa o desenho do aviso da conta', () => {
  const regra = lerRegras('navegacao.css');
  for (const [seletor, ...declaracoes] of [
    ['html:not(.abriu) .avisos', 'max-height: none'],
    ['#abertura-falha', 'padding-inline: .5rem', 'text-align: center'],
    ['#abertura-falha::before', 'content: ""', 'display: block', 'width: min(10rem, 40vw, 34svh)', 'aspect-ratio: 1',
      'margin: 1.5rem auto .5rem', 'border-radius: 50%', 'background: #eedeca url(img/charles-celular.webp) 50% 25% / 224%'],
    ['#abertura-falha a', 'margin-bottom: .65rem']
  ]) assert.deepEqual(regra(seletor), declaracoes, seletor);
});
