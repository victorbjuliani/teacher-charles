import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as proximaTarefa } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { alvoDaRolagem, trazerParaVista } from '../public/mesa-ui.js';

test('a página se move o mínimo para o trecho caber, e o começo vence quando ele é maior que a janela', () => {
  const trecho = { inicio: 500, fim: 900, altura: 720, rolagem: 0 };
  for (const [caso, mudanca, esperado] of [
    ['o fim fica 12 px acima da borda de baixo', {}, 192],
    ['o trecho que já cabe não move a página', { fim: 700 }, 0],
    ['a folga embaixo decide no limite', { fim: 708 }, 0],
    ['um pixel depois do limite já desce', { fim: 709 }, 1],
    ['a página que passou do alvo fica onde está', { rolagem: 300 }, 300],
    ['a rolagem no meio do caminho desce até o alvo', { rolagem: 100 }, 192],
    ['o trecho maior que a janela para com o começo 8 px abaixo do topo', { fim: 2000 }, 492],
    ['a faixa de avisos desce o limite do começo', { fim: 2000, faixa: 46 }, 446],
    ['a faixa não muda o alvo de quem cabe abaixo dela', { faixa: 46 }, 192],
    ['o começo colado ao topo não pede rolagem negativa', { inicio: 4, fim: 2000, rolagem: -5 }, 0],
    ['a página abaixo do começo sobe até ele ficar 8 px abaixo do topo', { rolagem: 700 }, 492],
    ['a página abaixo do começo sobe até ele ficar 8 px abaixo da faixa', { rolagem: 700, faixa: 46 }, 446],
    ['um pixel abaixo do limite do começo já sobe', { rolagem: 493 }, 492],
    ['no limite do começo a página não se move', { rolagem: 492 }, 492],
    ['com o começo à vista e o fim cabendo a página não se move', { fim: 700, rolagem: 100 }, 100],
    ['o trecho maior que a janela sobe até o começo', { fim: 2000, rolagem: 1500 }, 492],
    ['a subida para no topo da página', { inicio: 4, fim: 300, rolagem: 200 }, 0]
  ]) assert.equal(alvoDaRolagem({ ...trecho, ...mudanca }), esperado, caso);
});

// As medidas do navegador são relativas à janela e mudam com a rolagem.
function pagina({ scrollY = 0, faixa } = {}) {
  const rolagens = [];
  const janela = { innerHeight: 720, scrollY, scrollTo(...alvo) { rolagens.push(alvo); } };
  const doc = { defaultView: janela, querySelector: seletor => seletor === '.avisos' && faixa !== undefined
    ? { getBoundingClientRect: () => ({ height: faixa }) } : null };
  const no = (topo, base) => ({ ownerDocument: doc,
    getBoundingClientRect: () => ({ top: topo - scrollY, bottom: base - scrollY }) });
  return { rolagens, no };
}

test('a rolagem mede o topo do começo, a base do fim, a janela e a faixa de avisos', () => {
  for (const [caso, opcoes, fim, esperado] of [
    ['do alto da página', {}, [860, 900], [[0, 192]]],
    ['com a página já rolada', { scrollY: 100 }, [860, 900], [[0, 192]]],
    ['com o começo como limite', {}, [1960, 2000], [[0, 492]]],
    ['com a página rolada e o começo como limite', { scrollY: 100 }, [1960, 2000], [[0, 492]]],
    ['com a faixa vazia', { faixa: 0 }, [1960, 2000], [[0, 492]]],
    ['com a faixa à vista', { faixa: 46.5 }, [1960, 2000], [[0, 445.5]]],
    ['quando já cabe', {}, [600, 640], []],
    ['quando a página está no alvo', { scrollY: 192 }, [860, 900], []],
    ['quando a página passou do mínimo e o começo está à vista', { scrollY: 300 }, [860, 900], []],
    ['com o começo acima da janela', { scrollY: 700 }, [860, 900], [[0, 492]]],
    ['com o começo atrás da faixa', { scrollY: 480, faixa: 46.5 }, [860, 900], [[0, 445.5]]]
  ]) {
    const { rolagens, no } = pagina(opcoes);
    trazerParaVista(no(500, 530), no(...fim));
    assert.deepEqual(rolagens, esperado, caso);
  }
});

test('a página não se move quando o começo não está desenhado', async t => {
  const zero = { getBoundingClientRect: () => ({ top: 0, bottom: 0 }) };
  for (const [caso, medida] of [
    ['sem geometria', { getBoundingClientRect: undefined }],
    ['fora do documento', { ...zero, isConnected: false }],
    ['escondido', { ...zero, isConnected: true, hidden: true }]
  ]) await t.test(caso, () => {
    const { rolagens, no } = pagina({ scrollY: 300, faixa: 46 });
    trazerParaVista({ ...no(500, 530), ...medida }, no(860, 900));
    assert.deepEqual(rolagens, []);
  });
});

// A página que rola e a faixa que muda de altura. Como no Chrome, a faixa que cresce empurra os nós e a âncora soma à rolagem
// os mesmos pixels, inteiros. `ancora` troca esses pixels, e `limite` é a maior rolagem da página.
function paginaViva({ scrollY = 0, altura = 640, faixa: inicial = 0, limite = Infinity, avisos = true, observa = true } = {}) {
  let alturaDaFaixa = inicial;
  const rolagens = [], observadores = [];
  const faixa = { getBoundingClientRect: () => ({ height: alturaDaFaixa }) };
  const janela = { innerHeight: altura, scrollY,
    scrollTo(x, y) { rolagens.push(dez(y)); janela.scrollY = Math.min(y, limite); } };
  if (observa) janela.ResizeObserver = class {
    constructor(aoMudar) { this.aoMudar = aoMudar; observadores.push(this); }
    observe(no) { this.no = no; }
  };
  const documento = { defaultView: janela, querySelector: seletor => seletor === '.avisos' && avisos ? faixa : null };
  const disparar = () => { for (const { no, aoMudar } of observadores) if (no === faixa) aoMudar(); };
  return {
    rolagens, observadores, disparar,
    // O documento fica fora da impressão do nó, para a falha de um teste não escrever a tela inteira.
    no: (topo, base) => Object.defineProperties({ getBoundingClientRect() {
      const desvio = alturaDaFaixa - inicial - janela.scrollY;
      return { top: topo + desvio, bottom: base + desvio };
    } }, { ownerDocument: { value: documento } }),
    rolar(y) { janela.scrollY = y; },
    mudarFaixa(nova, { ancora = Math.round(nova - alturaDaFaixa) } = {}) {
      limite += nova - alturaDaFaixa;
      alturaDaFaixa = nova;
      janela.scrollY += ancora;
      disparar();
    },
    lugar: no => [dez(janela.scrollY), dez(no.getBoundingClientRect().top)]
  };
}
const dez = valor => Math.round(valor * 10) / 10;
const fora = { getBoundingClientRect: () => ({ top: 0, bottom: 0 }) };

// A cena “Janela ou corredor?” em 320 × 640, com as medidas do Chrome. A regra leva a página de 7 a 278 e deixa a pergunta em 53.
function janelaOuCorredor() {
  const pagina = paginaViva({ scrollY: 7 });
  const pergunta = pagina.no(331, 394.4), alternativas = pagina.no(600, 906);
  trazerParaVista(pergunta, alternativas);
  pagina.disparar();
  assert.deepEqual(pagina.lugar(pergunta), [278, 53]);
  assert.deepEqual(pagina.rolagens.splice(0), [278]);
  return { ...pagina, pergunta, alternativas };
}

test('o aviso que nasce depois da regra e cobre o começo sobe a página até ele ficar 8 px abaixo da faixa', () => {
  const { pergunta, rolagens, mudarFaixa, lugar } = janelaOuCorredor();
  mudarFaixa(100.6);
  assert.deepEqual(rolagens, [323]);
  assert.deepEqual(lugar(pergunta), [323, 108.6]);
});

test('o aviso não move a página quando a pessoa já tirou o começo do lugar', () => {
  for (const y of [178, 270, 290, 600]) {
    const { rolagens, rolar, mudarFaixa } = janelaOuCorredor();
    rolar(y);
    mudarFaixa(100.6);
    assert.deepEqual(rolagens, [], `página em ${y}`);
  }
});

test('até 1 px de diferença o começo ainda conta como parado', () => {
  for (const [diferenca, esperado] of [[0.4, [322]], [-0.4, [322]], [1, [322]], [-1, [322]], [1.5, []], [-1.5, []]]) {
    const pagina = paginaViva({ scrollY: 278 });
    trazerParaVista(pagina.no(330, 394), pagina.no(600, 900));
    pagina.mudarFaixa(100, { ancora: 100 + diferenca });
    assert.deepEqual(pagina.rolagens, esperado, `diferença de ${diferenca}`);
  }
});

test('o aviso que encolhe ou some não move a página, nem o aviso menor que vem depois', () => {
  const { rolagens, mudarFaixa } = janelaOuCorredor();
  mudarFaixa(100.6);
  rolagens.length = 0;
  for (const altura of [46, 0, 20]) {
    mudarFaixa(altura);
    assert.deepEqual(rolagens, [], `faixa de ${altura}`);
  }
});

test('o aviso que encolhe ou fica igual não move a página nem com o começo ainda coberto', () => {
  const { pergunta, rolagens, rolar, mudarFaixa, disparar, lugar } = janelaOuCorredor();
  rolar(78);
  mudarFaixa(150);
  rolar(428);
  assert.deepEqual(lugar(pergunta), [428, 53]);
  disparar();
  mudarFaixa(100);
  assert.deepEqual(lugar(pergunta), [378, 53]);
  assert.deepEqual(rolagens, []);
  mudarFaixa(120);
  assert.deepEqual(rolagens, [323], 'o aviso que volta a crescer corrige');
});

test('sem mudança na faixa, e com a faixa que não cobre o começo, a página só se move pela regra', () => {
  for (const faixa of [0, 46]) {
    const pagina = paginaViva({ scrollY: 300, faixa });
    const comeco = pagina.no(500, 530);
    trazerParaVista(comeco, pagina.no(860, 900));
    assert.deepEqual(pagina.rolagens, [], 'o trecho já cabe');
    pagina.disparar();
    pagina.disparar();
    assert.deepEqual(pagina.rolagens, [], `primeira entrega com a faixa de ${faixa}`);
    pagina.mudarFaixa(faixa + 100);
    assert.deepEqual(pagina.rolagens, [], 'o começo continua à vista');
    assert.deepEqual(pagina.lugar(comeco), [400, 200]);
  }
});

test('depois de outra chamada da regra, só o trecho novo é conferido', () => {
  const novo = paginaViva();
  trazerParaVista(novo.no(300, 330), novo.no(900, 940));
  const segundo = novo.no(1500, 1530);
  trazerParaVista(segundo, novo.no(2400, 2440));
  assert.deepEqual(novo.rolagens.splice(0), [292, 1492]);
  novo.mudarFaixa(100);
  assert.deepEqual(novo.rolagens, [1492]);
  assert.deepEqual(novo.lugar(segundo), [1492, 108]);

  const antigo = paginaViva({ scrollY: 292 });
  const primeiro = antigo.no(300, 330);
  trazerParaVista(primeiro, antigo.no(400, 440));
  trazerParaVista(antigo.no(600, 630), antigo.no(700, 740));
  antigo.mudarFaixa(100);
  assert.deepEqual(antigo.lugar(primeiro), [392, 8], 'o primeiro trecho ficou atrás da faixa');
  assert.deepEqual(antigo.rolagens, []);
});

test('a regra que não moveu a página também guarda o começo', () => {
  const { rolagens, no, mudarFaixa, lugar } = paginaViva({ scrollY: 450 });
  const comeco = no(500, 530);
  trazerParaVista(comeco, no(600, 640));
  assert.deepEqual(rolagens, []);
  mudarFaixa(100);
  assert.deepEqual(rolagens, [492]);
  assert.deepEqual(lugar(comeco), [492, 108]);
});

test('cada vez que a faixa cresce e cobre o começo, a página corrige', () => {
  const { pergunta, rolagens, mudarFaixa, lugar } = janelaOuCorredor();
  for (const altura of [60, 100.6, 146.2]) {
    mudarFaixa(altura);
    assert.deepEqual(lugar(pergunta), [323, altura + 8]);
  }
  assert.deepEqual(rolagens, [323, 323, 323]);
});

test('a posição guardada é a de depois da rolagem, mesmo quando o navegador a limita', () => {
  const { rolagens, no, mudarFaixa, lugar } = paginaViva({ limite: 250 });
  const comeco = no(300, 330);
  trazerParaVista(comeco, no(900, 940));
  assert.deepEqual(rolagens.splice(0), [292]);
  assert.deepEqual(lugar(comeco), [250, 50]);
  mudarFaixa(100);
  assert.deepEqual(rolagens, [292]);
});

test('a página tem um observador só, na faixa de avisos', () => {
  const { observadores, no, mudarFaixa, rolagens } = paginaViva();
  for (const topo of [300, 700, 1500]) trazerParaVista(no(topo, topo + 30), no(topo + 900, topo + 940));
  assert.equal(observadores.length, 1);
  rolagens.length = 0;
  mudarFaixa(100);
  assert.deepEqual(rolagens, [1492]);
  trazerParaVista(no(300, 330), no(900, 940));
  assert.equal(observadores.length, 1);
});

test('o começo fora do documento ou escondido não move a página quando o aviso nasce', () => {
  const { pergunta, rolagens, mudarFaixa } = janelaOuCorredor();
  Object.assign(pergunta, fora);
  mudarFaixa(100.6);
  assert.deepEqual(rolagens, []);
});

test('o começo de uma tela que saiu da memória não é retido nem move a página', async () => {
  setFlagsFromString('--expose-gc');
  const limpar = runInNewContext('gc');
  const { rolagens, no, mudarFaixa } = paginaViva({ scrollY: 278 });
  const antigo = (() => {
    const comeco = no(331, 394);
    trazerParaVista(comeco, no(600, 900));
    return new WeakRef(comeco);
  })();
  await proximaTarefa();
  limpar();
  assert.equal(antigo.deref(), undefined);
  mudarFaixa(100);
  assert.deepEqual(rolagens, []);
});

test('sem `ResizeObserver` ou sem a faixa de avisos a regra funciona como antes', () => {
  for (const opcoes of [{ observa: false }, { avisos: false }]) {
    const { rolagens, observadores, no, mudarFaixa } = paginaViva(opcoes);
    trazerParaVista(no(331, 394), no(600, 906));
    mudarFaixa(100.6);
    assert.deepEqual(rolagens, [278], JSON.stringify(opcoes));
    assert.equal(observadores.length, 0);
  }
});

test('sem âncora de rolagem o começo desce com a faixa e a página não se move', () => {
  const { pergunta, rolagens, mudarFaixa, lugar } = janelaOuCorredor();
  mudarFaixa(100.6, { ancora: 0 });
  assert.deepEqual(rolagens, []);
  assert.deepEqual(lugar(pergunta), [278, 153.6]);
});
