import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { criarNavegador } from './support/tela-aceite.mjs';

// Uma aba vazia basta: aqui se prova a espera, não uma tela.
async function abaVazia(t, requisitar) {
  const pacote = { novaAba: () => ({ html: '<html><body></body></html>', classicos: [], entrada: 'data:text/javascript,' }) };
  const navegador = criarNavegador(t, { pacote, requisitar });
  await navegador.abrir();
  return navegador;
}

// O prazo vence num relógio do teste, que anda 100 ms por volta.
async function falhaDoPrazo(t, navegador, aCadaVolta = () => {}) {
  let agora = 0, andando = true;
  const relogio = t.mock.method(Date, 'now', () => agora);
  const voltas = (async () => {
    while (andando) {
      agora += 100;
      aCadaVolta();
      await setImmediate();
    }
  })();
  try {
    await navegador.aquietar();
  } catch (erro) {
    return { mensagem: erro.message, ultimo: navegador.pedidos.at(-1).url };
  } finally {
    andando = false;
    await voltas;
    relogio.mock.restore();
  }
  assert.fail('A espera terminou antes do prazo');
}

// Pedidos que só recebem resposta quando o teste manda.
function retidos() {
  const soltar = [];
  return {
    pedir: () => new Promise(resolve => soltar.push(resolve)),
    responder: () => { for (const resolve of soltar) resolve(new Response()); }
  };
}

test('o prazo diz o método e o caminho de cada pedido sem resposta', async t => {
  const servidor = retidos();
  const navegador = await abaVazia(t, servidor.pedir);
  const pedidos = [fetch('/api/conta'), fetch('/api/pratica', { method: 'POST' })];
  const { mensagem } = await falhaDoPrazo(t, navegador);
  servidor.responder();
  await Promise.all(pedidos);
  assert.equal(mensagem, 'A tela não ficou quieta. Pendentes: GET /api/conta, POST /api/pratica.');
});

for (const comRetido of [false, true]) {
  test(`quando não param de sair pedidos, o prazo diz isso e o último que saiu${comRetido ? ', com um retido' : ''}`,
    async t => {
      const servidor = retidos();
      const navegador = await abaVazia(t,
        destino => destino === '/api/pratica' ? servidor.pedir() : Promise.resolve(new Response()));
      const retido = comRetido && fetch('/api/pratica');
      let saidas = 0;
      const { mensagem, ultimo } = await falhaDoPrazo(t, navegador,
        () => { void fetch('/api/conta?saida=' + ++saidas, { method: 'PUT' }); });
      servidor.responder();
      await retido;
      assert.equal(mensagem, `A tela não ficou quieta. Não param de sair pedidos; o último foi PUT ${ultimo}.` +
        (comRetido ? ' Pendentes: GET /api/pratica.' : ''));
    });
}

test('pedidos que pararam de sair dois segundos antes do prazo não entram na mensagem', async t => {
  const servidor = retidos();
  const navegador = await abaVazia(t,
    destino => destino === '/api/pratica' ? servidor.pedir() : Promise.resolve(new Response()));
  const retido = fetch('/api/pratica');
  let saidas = 0;
  // Trinta voltas de 100 ms: a última saída fica a uns 2 s do prazo de 5 s.
  const { mensagem } = await falhaDoPrazo(t, navegador, () => {
    if (saidas === 30) return;
    saidas++;
    void fetch('/api/conta', { method: 'PUT' });
  });
  servidor.responder();
  await retido;
  assert.equal(navegador.enviados('/api/conta').length, 30);
  assert.equal(mensagem, 'A tela não ficou quieta. Pendentes: GET /api/pratica.');
});

test('a troca de aplicativo entregue como no navegador termina as microtarefas de um ouvinte antes do seguinte', async t => {
  const tela = await (await abaVazia(t, () => Promise.resolve(new Response()))).abrir();
  const { doc } = tela, janela = doc.defaultView;
  const passos = [];
  function ouvir(alvo, tipo) {
    const vida = new AbortController();
    alvo.addEventListener(tipo, async () => {
      passos.push('primeiro');
      for (let i = 0; i < 20; i++) await null;
      passos.push('continuação');
      vida.abort();
    });
    alvo.addEventListener(tipo, () => passos.push('segundo'));
    alvo.addEventListener(tipo, () => passos.push('captura'), { capture: true });
    alvo.addEventListener(tipo, () => passos.push('uma vez'), { once: true });
    alvo.addEventListener(tipo, () => passos.push('retirado'), { signal: vida.signal });
  }
  const todos = ['captura', 'primeiro', 'continuação', 'segundo'];

  ouvir(doc, 'visibilitychange');
  for (const [oculta, esperados] of [[true, [...todos, 'uma vez']], [false, todos]]) {
    doc.focado = doc.body;
    await tela.trocarDeAplicativo(oculta);
    assert.deepEqual(passos.splice(0), esperados);
    assert.deepEqual([doc.hidden, doc.focado], [oculta, oculta ? undefined : doc.body]);
  }
  tela.alternar(false);
  assert.deepEqual(passos.splice(0), ['captura', 'primeiro', 'segundo'], 'O `alternar` não espera entre os ouvintes');
  await setImmediate();
  passos.length = 0;

  const guardadas = [];
  janela.addEventListener('pageshow', ({ persisted }) => guardadas.push(persisted));
  ouvir(janela, 'pagehide');
  ouvir(janela, 'pageshow');
  for (const oculta of [true, false]) {
    doc.focado = doc.body;
    await tela.trocarDeAplicativo(oculta, true);
    assert.deepEqual(passos.splice(0), [...todos, 'uma vez']);
    assert.deepEqual([doc.hidden, doc.focado], [false, oculta ? undefined : doc.body]);
  }
  assert.deepEqual(guardadas, [true]);
});
