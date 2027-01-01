import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { criarCiclo } from '../public/ciclo-pagina.js';
import { criarPergunta } from '../public/pergunta.js';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';
import { Alvo, Documento } from './support/tela-aceite.mjs';

const fonte = Buffer.from(fonteWorker({})).toString('base64');
const { default: worker } = await import('data:text/javascript;base64,' + fonte);
const textos = { titulo: 'Sair daqui?', frase: 'O rascunho será descartado.', manter: 'Ficar', descartar: 'Sair e descartar' };

function pagina() {
  const janela = Object.assign(new Alvo(), { scrollY: 0, scrollTo(_, topo) { this.scrollY = topo; } });
  const doc = new Documento('<html><body><details id="menu"><summary>Menu</summary><button>Ajuda</button></details>' +
    '<main id="app"><h1>Prática</h1><button>Encerrar</button></main></body></html>', janela);
  const [ajuda, encerrar] = doc.documentElement.querySelectorAll('button');
  const dialogos = () => doc.body.querySelectorAll('dialog');
  return { doc, ajuda, encerrar, dialogos, menu: doc.getElementById('menu'),
    botao: texto => doc.modal.querySelectorAll('button').find(no => no.textContent === texto) };
}

// A resposta sai junto do fechamento ou logo depois. Sem ela, o teste falha em vez de esperar.
async function responder(promessa) {
  const assentar = async () => {
    for (let i = 0; i < 5; i++) await setImmediate();
    return 'sem resposta';
  };
  return Promise.race([promessa, assentar()]);
}

function montar() {
  const tela = pagina();
  const titulos = [];
  return { ...tela, titulos, pergunta: criarPergunta(tela.doc, () => titulos.push(tela.dialogos().length)) };
}

test('a pergunta é um diálogo modal com nome, descrição e o botão verde em foco', async () => {
  const { doc, encerrar, botao, dialogos, pergunta, titulos } = montar();
  encerrar.focus();
  assert.equal(pergunta.aberta, false);
  const resposta = pergunta.perguntar(textos);
  assert.equal(pergunta.aberta, true);
  const { modal } = doc;
  assert.ok(modal, 'O diálogo abre como modal');
  assert.equal(modal.pai, doc.body, 'Fora da tela, que pode ser refeita com a pergunta aberta');
  assert.equal(modal.className, 'papel pergunta');
  assert.equal(doc.getElementById(modal.getAttribute('aria-labelledby'))?.textContent, textos.titulo);
  assert.equal(doc.getElementById(modal.getAttribute('aria-describedby'))?.textContent, textos.frase);
  assert.deepEqual(modal.children.map(no => [no.tag, no.className, no.type, no.textContent]), [
    ['h2', '', '', textos.titulo], ['p', '', '', textos.frase],
    ['button', 'principal', 'button', textos.manter], ['button', 'simples', 'button', textos.descartar]
  ]);
  assert.equal(doc.activeElement, botao(textos.manter));
  encerrar.focus();
  assert.equal(doc.activeElement, botao(textos.manter), 'O conteúdo de trás fica inerte');
  botao(textos.manter).click();
  assert.equal(modal.open, false, 'O diálogo se fecha antes de sair da página');
  assert.equal(await responder(resposta), false);
  assert.deepEqual([doc.activeElement, dialogos().length, pergunta.aberta, titulos.length], [encerrar, 0, false, 0]);
});

test('só o segundo botão descarta, e a pergunta seguinte não herda o fechamento da anterior', async () => {
  const { doc, botao, dialogos, pergunta } = montar();
  const sair = pergunta.perguntar(textos);
  botao(textos.descartar).click();
  // A pergunta nova abre antes do `close` da anterior.
  const outra = pergunta.perguntar({ ...textos, titulo: 'Outra' });
  assert.equal(await responder(sair), true);
  for (let i = 0; i < 3; i++) await setImmediate();
  assert.equal(dialogos().length, 1);
  assert.equal(doc.modal.querySelector('h2').textContent, 'Outra');
  pergunta.fechar();
  assert.equal(await responder(outra), false);
  assert.doesNotThrow(() => pergunta.fechar(), 'Sem pergunta aberta, fechar não faz nada');
});

test('Esc e o pedido de fechar sem `cancel` mantêm a tela, e o toque no fundo não fecha', async () => {
  for (const comCancel of [true, false]) {
    const { doc, encerrar, botao, dialogos, pergunta } = montar();
    encerrar.focus();
    const resposta = pergunta.perguntar(textos);
    doc.modal.click();
    await setImmediate();
    assert.equal(dialogos().length, 1);
    botao(textos.descartar).focus();
    doc.pedirFechamento({ comCancel });
    assert.equal(await responder(resposta), false);
    assert.deepEqual([doc.activeElement, dialogos().length, pergunta.aberta], [encerrar, 0, false]);
  }
});

test('uma pergunta por vez: o segundo pedido é recusado e o primeiro continua valendo', async () => {
  const { doc, botao, dialogos, pergunta } = montar();
  const primeira = pergunta.perguntar(textos);
  assert.equal(await responder(pergunta.perguntar({ ...textos, titulo: 'Outra' })), false);
  assert.equal(dialogos().length, 1);
  assert.equal(doc.modal.querySelector('h2').textContent, textos.titulo);
  botao(textos.descartar).click();
  assert.equal(await responder(primeira), true);
});

test('o foco vai ao botão Menu quando o item se fechou e ao título quando quem abriu saiu da tela', async () => {
  const { doc, ajuda, encerrar, menu, botao, pergunta, titulos } = montar();
  menu.open = true;
  ajuda.focus();
  let resposta = pergunta.perguntar(textos);
  menu.open = false;
  botao(textos.manter).click();
  await responder(resposta);
  assert.equal(doc.activeElement, menu.firstElementChild);
  assert.equal(titulos.length, 0);

  encerrar.focus();
  resposta = pergunta.perguntar(textos);
  encerrar.remove();
  botao(textos.manter).click();
  await responder(resposta);
  assert.deepEqual(titulos, [0], 'O título só recebe o foco sem o diálogo na página');
});

async function noCiclo(t) {
  const { DB, sqlite } = abrirBancoLocal(fileURLToPath(new URL('../drizzle/', import.meta.url)));
  t.after(() => sqlite.close());
  let pessoa = 'dona-sintetica', sessao, estado;
  t.mock.method(globalThis, 'fetch', async (url, opcoes) => {
    const headers = new Headers(opcoes.headers);
    headers.set('origin', 'https://charles.example');
    headers.set('oai-authenticated-user-id', pessoa);
    return worker.fetch(new Request('https://charles.example' + url, { ...opcoes, headers }),
      { DB, CHARLES_OWNER_ID: 'dona-sintetica' });
  });
  const base = pagina();
  const { doc } = base;
  const raiz = doc.getElementById('app');
  const falas = [], contextos = {}, voltas = [];
  const tela = nome => (ctx, _, conta) => {
    sessao = conta;
    contextos[nome] = ctx;
    const botao = Object.assign(doc.createElement('button'), { textContent: 'Encerrar' });
    raiz.append(Object.assign(doc.createElement('h1'), { textContent: nome }), botao);
    return () => {};
  };
  const ciclo = criarCiclo({
    raiz, telas: { inicio: tela('inicio'), livre: tela('livre'), ajuda: tela('ajuda') }, servicos: {},
    exibir: novo => { estado = novo; }, aoNavegar() {},
    audio: { pararAudio() {}, async falar(...args) { falas.push(args); return true; }, montarVoz() {} }
  });
  t.after(() => sessao?.fechar());
  await ciclo.iniciar();
  ciclo.ir('livre');
  const ctx = contextos.livre;
  ctx.aoSair(() => ctx.perguntar(textos));
  ctx.aoVoltar(() => { voltas.push(doc.modais.length); return true; });
  return {
    ...base, ciclo, ctx, contextos, falas, voltas, raiz, trocarPessoa() { pessoa = 'aluna-sintetica'; },
    encerrar: () => raiz.querySelector('button'),
    get titulo() { return raiz.querySelector('h1')?.textContent; },
    get estado() { return estado; }
  };
}

test('a saída espera a pergunta, e só ela decide se a página muda', async t => {
  const f = await noCiclo(t);
  const ficar = f.ciclo.ir('ajuda');
  assert.equal(f.titulo, 'livre');
  f.botao(textos.manter).click();
  assert.equal(await responder(ficar), false);
  assert.equal(f.titulo, 'livre');
  const sair = f.ciclo.ir('ajuda');
  f.botao(textos.descartar).click();
  assert.equal(await responder(sair), true);
  assert.equal(f.titulo, 'ajuda');
  assert.equal(await responder(f.ctx.perguntar(textos)), false, 'A página que saiu não pergunta mais');
  assert.equal(f.dialogos().length, 0);
});

test('pedir a tela que já está aberta não pergunta nem remonta, e só vale para o mesmo conteúdo', async t => {
  const f = await noCiclo(t);
  const encerrar = f.encerrar();
  assert.equal(f.ciclo.ir('livre'), true);
  assert.equal(f.dialogos().length, 0);
  assert.ok(f.encerrar() === encerrar, 'A tela é a mesma');
  // O voltar do aparelho pede a rota sem registrar outra entrada no histórico.
  assert.equal(f.ciclo.ir('livre', undefined, false), true);
  assert.equal(f.dialogos().length, 0, 'O voltar não pergunta');
  assert.ok(f.encerrar() === encerrar, 'O voltar não remonta a tela');
  f.ctx.aoSair(() => false);
  assert.equal(f.ciclo.ir('livre'), true, 'Nem a tela que recusa a saída é consultada');
  assert.equal(f.ciclo.ir('livre', undefined, false), true, 'O voltar também não consulta a tela');
  assert.ok(f.encerrar() === encerrar);
  assert.equal(f.ciclo.ir('ajuda'), false);

  f.ctx.aoSair(() => f.ctx.perguntar(textos));
  const comFrase = f.ciclo.ir('livre', 'Could I have a quieter room?');
  assert.equal(f.ciclo.ir('livre'), false, 'Com a pergunta aberta, nenhuma navegação vale');
  f.botao(textos.descartar).click();
  assert.equal(await responder(comFrase), true);
  const daFrase = f.encerrar();
  assert.ok(daFrase !== encerrar, 'Outro conteúdo remonta a tela');

  f.contextos.livre.aoSair(() => f.contextos.livre.perguntar(textos));
  const semFrase = f.ciclo.ir('livre');
  assert.equal(f.dialogos().length, 1, 'A prática aberta por uma frase é outra rota');
  f.botao(textos.descartar).click();
  assert.equal(await responder(semFrase), true);
  assert.ok(f.encerrar() !== daFrase);
});

test('com a pergunta aberta, nenhum áudio começa, a página não muda e o voltar não muda de etapa', async t => {
  const f = await noCiclo(t);
  const resposta = f.ciclo.ir('ajuda');
  assert.equal(await f.ctx.falar({ en: 'Hi.' }), false);
  assert.equal(f.falas.length, 0);
  f.ctx.aoSair(() => true);
  assert.equal(f.ciclo.ir('ajuda'), false, 'Mesmo que a tela já não tenha o que perder');
  assert.equal(f.ciclo.voltar(), false);
  assert.deepEqual([f.titulo, f.dialogos().length, f.voltas], ['livre', 1, []]);
  f.botao(textos.manter).click();
  await responder(resposta);
  assert.equal(await f.ctx.falar({ en: 'Hi.' }), true);
  assert.equal(f.ciclo.voltar(), true);
  assert.deepEqual(f.voltas, [0]);
});

test('ocultar a página fecha a pergunta e guarda o foco de quem a abriu', async t => {
  const f = await noCiclo(t);
  f.encerrar().focus();
  const resposta = f.ciclo.ir('ajuda');
  f.ciclo.visibilidade(true);
  assert.equal(f.dialogos().length, 0);
  assert.equal(await responder(resposta), false);
  f.doc.focado = undefined;
  await f.ciclo.visibilidade(false);
  assert.deepEqual([f.titulo, f.doc.activeElement], ['livre', f.encerrar()]);
});

test('a sessão que termina fecha a pergunta, mesmo com a tela já vazia', async t => {
  for (const vazia of [false, true]) await t.test(vazia ? 'tela vazia' : 'tela montada', async t => {
    const f = await noCiclo(t);
    f.encerrar().focus();
    const resposta = f.ciclo.ir('ajuda');
    if (vazia) f.raiz.replaceChildren();
    f.ctx.sessaoExpirada();
    assert.equal(f.dialogos().length, 0);
    assert.equal(await responder(resposta), false);
    assert.deepEqual([f.estado.expirada, f.titulo], [true, undefined]);
  });
});
