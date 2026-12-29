import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { contaSintetica, consultas, resultados, temaSintetico } from './piloto/fixtures.mjs';

const script = readFileSync(new URL('./piloto/verificar.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('./piloto/verificar.html', import.meta.url), 'utf8');
const gravacao = new Uint8Array([7, 8, 9]);
const chaves = ['958e1a7b-066a-4e4a-9084-930aef22c732', '1d655776-59bc-4262-9d35-49e10f88c543'];
const consultasIniciais = Object.keys(consultas).sort();

function tela(id) {
  const trecho = html.match(new RegExp('<section id="' + id + '"[\\s\\S]+?</section>'))[0];
  const campos = {};
  for (const nome of ['processador', 'finalidade', 'retencao']) {
    assert.match(trecho, new RegExp('data-aviso="' + nome + '"'));
    campos['[data-aviso="' + nome + '"]'] = { textContent: '' };
  }
  const total = [...trecho.matchAll(/data-resultado[^>]+hidden/g)].length;
  const saidas = Array.from({ length: total }, () => ({ textContent: '', hidden: true }));
  const botao = {
    disabled: /<button[^>]+disabled/.test(trecho),
    addEventListener(evento, acao) {
      assert.equal(evento, 'click');
      this.disparar = acao;
    },
    clicar() {
      if (this.disabled) return;
      return this.disparar();
    }
  };
  const aviso = { hidden: /<dl hidden>/.test(trecho) };
  const estado = { textContent: trecho.match(/data-status>([^<]+)/)[1] };
  Object.assign(campos, { button: botao, dl: aviso, '[data-status]': estado });
  return {
    botao, aviso, estado, saidas, campos,
    querySelector: seletor => campos[seletor],
    querySelectorAll(seletor) {
      assert.equal(seletor, '[data-resultado]');
      return saidas;
    }
  };
}

async function iniciar({ substituir = {}, comprimento = 5, falhaDecodificar = false, esperar = true } = {}) {
  const telas = { transcricao: tela('transcricao'), pratica: tela('pratica') };
  const chamadas = [];
  const contextos = [];
  const eventosAudio = [];
  class AudioSimulado {
    constructor(canais, frames, taxa) {
      contextos.push([canais, frames, taxa]);
      this.destination = Symbol('destino');
    }
    async decodeAudioData(bytes) {
      assert.deepEqual(new Uint8Array(bytes), gravacao);
      eventosAudio.push('decodificou');
      if (falhaDecodificar) throw new Error('falha privada do decodificador');
      return { length: comprimento };
    }
    createBufferSource() {
      const destino = this.destination;
      return {
        connect(entrada) {
          assert.equal(entrada, destino);
          assert.equal(this.buffer.length, comprimento);
          eventosAudio.push('conectou');
        },
        start() {
          eventosAudio.push('iniciou');
        }
      };
    }
    async startRendering() {
      eventosAudio.push('renderizou');
      return {
        getChannelData(canal) {
          assert.equal(canal, 0);
          const amostras = new Float32Array(comprimento);
          amostras.set(Float32Array.from([-1.2, -0.5, 0, 0.5, 1.2]).subarray(0, comprimento));
          return amostras;
        }
      };
    }
  }
  let uuid = 0;
  let horario = 0;
  runInNewContext(script, {
    document: { getElementById: id => telas[id] },
    OfflineAudioContext: AudioSimulado,
    crypto: { randomUUID: () => chaves[uuid++] },
    performance: { now: () => (horario += 23) },
    async fetch(caminho, opcoes) {
      const metodo = opcoes.method ?? 'GET';
      chamadas.push({ caminho, metodo, opcoes });
      const chave = metodo + ' ' + caminho;
      if (Object.hasOwn(substituir, chave)) return substituir[chave]();
      if (metodo === 'GET' && Object.hasOwn(consultas, caminho)) return Response.json(consultas[caminho]);
      if (metodo === 'GET' && caminho === '/audio/8.mp3') return new Response(gravacao);
      if (metodo === 'POST' && Object.hasOwn(resultados, caminho)) return Response.json(resultados[caminho]);
      assert.fail('Requisição inesperada ' + chave);
    }
  });
  if (esperar) await setImmediate();
  return { ...telas, chamadas, contextos, eventosAudio };
}

function conferirEnvios(chamadas, tipo, conteudo, chave) {
  const caminho = '/api/' + tipo;
  const { opcoes } = chamadas.find(chamada => chamada.caminho === caminho && chamada.metodo === 'POST');
  const headers = new Headers(opcoes.headers);
  assert.equal(headers.get('content-type'), conteudo);
  assert.equal(headers.get('idempotency-key'), chave);
  assert.equal(headers.get('x-charles-conta'), contaSintetica);
  assert.equal(headers.get('x-charles-aviso'), consultas[caminho].versaoAviso);
  return opcoes.body;
}

test('só consulta a sessão e a disponibilidade, com avisos antes de habilitar os botões', async () => {
  const { transcricao, pratica, chamadas } = await iniciar();
  assert.deepEqual(chamadas.map(({ caminho }) => caminho).sort(), consultasIniciais);
  assert.ok(chamadas.every(({ metodo }) => metodo === 'GET'));
  assert.match(html, /gravação sintética/);
  assert.match(html, /tema fictício/);
  assert.match(html, /único envio/);
  for (const [id, modalidade] of Object.entries({ transcricao, pratica })) {
    assert.equal(modalidade.botao.disabled, false);
    assert.equal(modalidade.aviso.hidden, false);
    for (const campo of ['processador', 'finalidade', 'retencao']) {
      assert.equal(modalidade.campos['[data-aviso="' + campo + '"]'].textContent, consultas['/api/' + id][campo]);
    }
    assert.match(modalidade.estado.textContent, /Disponível/);
  }
});

test('aguarda a conta autenticada e descarta todo conteúdo da conta da interface', async () => {
  let responder;
  const lenta = new Promise(resolve => { responder = resolve; });
  const { pratica, transcricao, chamadas } = await iniciar({
    substituir: { 'GET /api/conta': () => lenta }
  });
  for (const modalidade of [pratica, transcricao]) {
    assert.equal(modalidade.botao.disabled, true);
    await modalidade.botao.clicar();
  }
  assert.deepEqual(chamadas.map(({ caminho }) => caminho).sort(), consultasIniciais);
  responder(Response.json(consultas['/api/conta']));
  await setImmediate();
  const texto = JSON.stringify([pratica, transcricao]);
  assert.equal(texto.includes(contaSintetica), false);
  assert.equal(texto.includes(consultas['/api/conta'].dados.teste), false);
});

test('o clique envia somente o material fixo e apresenta o resultado das duas APIs', async () => {
  const { chamadas, contextos, eventosAudio, transcricao, pratica } = await iniciar();
  await transcricao.botao.clicar();
  await pratica.botao.clicar();
  assert.deepEqual(chamadas.map(({ caminho, metodo }) => metodo + ' ' + caminho), [
    'GET /api/conta', 'GET /api/transcricao', 'GET /api/pratica', 'GET /audio/8.mp3',
    'POST /api/transcricao', 'POST /api/pratica'
  ]);
  for (const { opcoes } of chamadas) {
    assert.equal(opcoes.mode, 'same-origin');
    assert.equal(opcoes.redirect, 'error');
    assert.equal(opcoes.cache, 'no-store');
  }
  const wav = Buffer.from(new Uint8Array(conferirEnvios(chamadas, 'transcricao', 'audio/wav', chaves[0])));
  assert.equal(wav.length, 54);
  assert.equal(wav.toString('hex', 0, 44), '524946462e00000057415645666d74201000000001000100803e0000007d000002001000646174610a000000');
  const pcm = Array.from({ length: 5 }, (_, indice) => wav.readInt16LE(44 + indice * 2));
  assert.deepEqual(pcm, [-32768, -16384, 0, 16384, 32767]);
  assert.deepEqual(contextos, [[1, 1, 16_000], [1, 5, 16_000]]);
  assert.deepEqual(eventosAudio, ['decodificou', 'conectou', 'iniciou', 'renderizou']);

  const corpoPratica = conferirEnvios(chamadas, 'pratica', 'application/json', chaves[1]);
  assert.deepEqual(JSON.parse(corpoPratica), { tema: temaSintetico, historico: [] });
  for (const modalidade of [transcricao, pratica]) {
    assert.equal(modalidade.estado.textContent, 'Teste concluído. HTTP 200 em 23 ms.');
    assert.equal(modalidade.botao.disabled, true);
  }
  assert.deepEqual(transcricao.saidas, [{ hidden: false, textContent: 'An aisle seat, please.' }]);
  assert.deepEqual(pratica.saidas, [
    { hidden: false, textContent: resultados['/api/pratica'].ingles },
    { hidden: false, textContent: resultados['/api/pratica'].traducao }
  ]);
});

test('duplo clique durante a preparação do áudio e após a resposta mantém um POST por modalidade', async () => {
  let entregar;
  const pendente = new Promise(resolve => { entregar = resolve; });
  const { transcricao, pratica, chamadas } = await iniciar({
    substituir: { 'GET /audio/8.mp3': () => pendente }
  });
  const envio = transcricao.botao.clicar();
  assert.equal(transcricao.botao.disabled, true);
  assert.match(transcricao.estado.textContent, /andamento/);
  const duplicado = transcricao.botao.disparar();
  entregar(new Response(gravacao));
  await Promise.all([envio, duplicado]);
  await transcricao.botao.disparar();
  await pratica.botao.clicar();
  await pratica.botao.disparar();
  assert.equal(chamadas.filter(({ caminho }) => caminho === '/audio/8.mp3').length, 1);
  const posts = chamadas.filter(({ metodo }) => metodo === 'POST');
  assert.equal(posts.length, 2);
  conferirEnvios(chamadas, 'transcricao', 'audio/wav', chaves[0]);
  conferirEnvios(chamadas, 'pratica', 'application/json', chaves[1]);
});

const aviso = consultas['/api/transcricao'];
for (const [cenario, resposta] of [
  ['retorno HTTP de erro com aviso completo', () => Response.json(aviso, { status: 503 })],
  ['falha na consulta', () => Promise.reject(new Error('falha privada da consulta'))],
  ['JSON de aviso inválido', () => new Response('{')],
  ['aviso nulo', () => Response.json(null)],
  ['serviço desativado', () => Response.json({ ...aviso, ativo: false })],
  ['serviço com indicação inválida', () => Response.json({ ...aviso, ativo: 'true' })],
  ['processador ausente', () => Response.json({ ...aviso, processador: undefined })],
  ['finalidade com tipo inválido', () => Response.json({ ...aviso, finalidade: 42 })],
  ['retenção em branco', () => Response.json({ ...aviso, retencao: '   ' })],
  ['versão de aviso com tipo inválido', () => Response.json({ ...aviso, versaoAviso: 42 })],
  ['versão de aviso em branco', () => Response.json({ ...aviso, versaoAviso: '  ' })],
  ['versão de aviso com espaço', () => Response.json({ ...aviso, versaoAviso: 'versão incorreta' })],
  ['versão de aviso com 65 caracteres', () => Response.json({ ...aviso, versaoAviso: 'a'.repeat(65) })],
  ['versão de aviso iniciada por separador', () => Response.json({ ...aviso, versaoAviso: '-teste' })],
  ['limite com tipo inválido', () => Response.json({ ...aviso, maxMs: '30' })],
  ['limite fracionário', () => Response.json({ ...aviso, maxMs: 25.5 })],
  ['limite nulo', () => Response.json({ ...aviso, maxMs: 0 })],
  ['limite acima de 30 segundos', () => Response.json({ ...aviso, maxMs: 30_001 })]
]) {
  test('bloqueia a transcrição em caso de ' + cenario + ' e mantém a prática disponível', async () => {
    const { transcricao, pratica, chamadas } = await iniciar({
      substituir: { 'GET /api/transcricao': resposta }
    });
    assert.equal(transcricao.botao.disabled, true);
    assert.equal(transcricao.aviso.hidden, true);
    assert.match(transcricao.estado.textContent, /indisponível/);
    await transcricao.botao.clicar();
    await pratica.botao.clicar();
    assert.deepEqual(chamadas.filter(({ metodo }) => metodo === 'POST').map(({ caminho }) => caminho), ['/api/pratica']);
    assert.equal(chamadas.some(({ caminho }) => caminho === '/audio/8.mp3'), false);
    assert.match(pratica.estado.textContent, /concluído/);
  });
}

for (const [cenario, resposta] of [
  ['conta negada', () => Response.json({ conta: contaSintetica }, { status: 401 })],
  ['identificador ausente', () => Response.json({})],
  ['sessão nula', () => Response.json(null)],
  ['identificador em branco', () => Response.json({ conta: '   ' })]
]) {
  test('bloqueia os dois envios com ' + cenario, async () => {
    const { transcricao, pratica, chamadas } = await iniciar({
      substituir: { 'GET /api/conta': resposta }
    });
    for (const modalidade of [transcricao, pratica]) {
      assert.equal(modalidade.botao.disabled, true);
      assert.match(modalidade.estado.textContent, /indisponível/);
      await modalidade.botao.clicar();
    }
    assert.ok(chamadas.every(({ metodo }) => metodo === 'GET'));
  });
}

for (const [cenario, alternativas] of [
  ['MP3 indisponível', { substituir: { 'GET /audio/8.mp3': () => new Response(gravacao, { status: 404 }) } }],
  ['falha de decodificação', { falhaDecodificar: true }],
  ['áudio vazio', { comprimento: 0 }],
  ['áudio acima do limite do aviso', { comprimento: 17, substituir: {
    'GET /api/transcricao': () => Response.json({ ...aviso, maxMs: 1 })
  } }]
]) {
  test('não envia WAV se houver ' + cenario, async () => {
    const { transcricao, pratica, chamadas } = await iniciar(alternativas);
    await transcricao.botao.clicar();
    await pratica.botao.clicar();
    assert.equal(transcricao.estado.textContent, 'Falha no teste. Sem resposta HTTP do serviço em 23 ms.');
    assert.equal(transcricao.botao.disabled, true);
    assert.deepEqual(chamadas.filter(({ metodo }) => metodo === 'POST').map(({ caminho }) => caminho), ['/api/pratica']);
  });
}

test('envia áudio no limite e preserva a versão válida de 64 caracteres', async () => {
  const versaoAviso = 't' + '.a'.repeat(31) + '_';
  const { transcricao, chamadas } = await iniciar({
    comprimento: 16,
    substituir: { 'GET /api/transcricao': () => Response.json({ ...aviso, maxMs: 1, versaoAviso }) }
  });
  await transcricao.botao.clicar();
  const envio = chamadas.find(({ metodo }) => metodo === 'POST');
  assert.ok(envio, 'o áudio no limite deve produzir um POST');
  assert.equal(envio.opcoes.headers['X-Charles-Aviso'], versaoAviso);
  assert.equal(envio.opcoes.body.byteLength, 76);
  assert.match(transcricao.estado.textContent, /concluído/);
});

const fala = resultados['/api/pratica'];
for (const [cenario, resposta, texto] of [
  ['HTTP 202 com JSON completo', () => Response.json(fala, { status: 202 }), 'HTTP 202'],
  ['limite atingido com JSON válido', () => Response.json(fala, { status: 429 }), 'HTTP 429'],
  ['aviso desatualizado', () => Response.json({ erro: 'mensagem privada' }, { status: 403 }), 'HTTP 403'],
  ['rede indisponível', () => Promise.reject(new Error('mensagem privada')), 'Sem resposta HTTP'],
  ['JSON malformado', () => new Response('{ resposta privada'), 'HTTP 200'],
  ['resposta nula', () => Response.json(null), 'HTTP 200'],
  ['fala vazia', () => Response.json({ ...fala, ingles: '   ' }), 'HTTP 200'],
  ['tradução ausente', () => Response.json({ ...fala, traducao: undefined }), 'HTTP 200'],
  ['resposta incompleta', () => Response.json({ ...fala, sentido: undefined }), 'HTTP 200']
]) {
  test('a prática falha sem confirmação em caso de ' + cenario, async () => {
    const { transcricao, pratica, chamadas } = await iniciar({
      substituir: { 'POST /api/pratica': resposta }
    });
    await pratica.botao.clicar();
    await pratica.botao.disparar();
    await transcricao.botao.clicar();
    assert.equal(pratica.botao.disabled, true);
    assert.ok(pratica.saidas.every(saida => saida.hidden && saida.textContent === ''));
    assert.match(pratica.estado.textContent, new RegExp('Falha no teste.*' + texto + '.*23 ms'));
    assert.doesNotMatch(pratica.estado.textContent, /privada|concluído/);
    assert.equal(pratica.estado.textContent.includes('leia o aviso novamente'), texto === 'HTTP 403');
    assert.match(transcricao.estado.textContent, /concluído/);
    assert.equal(chamadas.filter(({ caminho, metodo }) => caminho === '/api/pratica' && metodo === 'POST').length, 1);
  });
}

test('confirma a transcrição somente com texto legível', async () => {
  for (const texto of [42, '', '   ']) {
    const { transcricao } = await iniciar({
      substituir: { 'POST /api/transcricao': () => Response.json({ texto }) }
    });
    await transcricao.botao.clicar();
    assert.equal(transcricao.estado.textContent, 'Falha no teste. HTTP 200 em 23 ms.');
    assert.deepEqual(transcricao.saidas, [{ hidden: true, textContent: '' }]);
  }
});

test('resultados da API e avisos aparecem literalmente como texto', async () => {
  const literal = '<b>conteúdo sintético</b>';
  const { pratica } = await iniciar({
    substituir: {
      'GET /api/pratica': () => Response.json({ ...consultas['/api/pratica'], finalidade: literal }),
      'POST /api/pratica': () => Response.json({ ...fala, ingles: ' ' + literal + ' ' })
    }
  });
  await pratica.botao.clicar();
  const finalidade = pratica.campos['[data-aviso="finalidade"]'];
  assert.equal(finalidade.textContent, literal);
  assert.equal(pratica.saidas[0].textContent, literal);
  assert.equal(finalidade.innerHTML, undefined);
  assert.equal(pratica.saidas[0].innerHTML, undefined);
});

const sessaoEncerrada = 'A sessão de teste foi encerrada. Abra a página novamente.';

for (const [primeiro, segundo] of [['transcricao', 'pratica'], ['pratica', 'transcricao']]) {
  for (const [status, cenario, respostaConta] of [
    [401, 'sessão expirada', Response.json({ conta: contaSintetica })],
    [403, 'troca de conta', Response.json({ conta: 'outra-conta-sintetica' })],
    [403, 'sessão sem confirmação', Response.json({ conta: contaSintetica }, { status: 401 })]
  ]) {
    test(primeiro + ' encerra os dois envios em caso de ' + cenario, async () => {
      let consultasConta = 0;
      const piloto = await iniciar({
        substituir: {
          'GET /api/conta': () => ++consultasConta === 1 ? Response.json(consultas['/api/conta']) : respostaConta,
          ['POST /api/' + primeiro]: () => Response.json({ erro: 'texto privado' }, { status })
        }
      });
      await piloto[primeiro].botao.clicar();
      assert.equal(consultasConta, status === 403 ? 2 : 1);
      assert.match(piloto[primeiro].estado.textContent, new RegExp('Falha no teste. HTTP ' + status));
      assert.ok(piloto[primeiro].estado.textContent.endsWith(sessaoEncerrada));
      assert.equal(piloto[segundo].estado.textContent, sessaoEncerrada);
      for (const id of [primeiro, segundo]) {
        assert.equal(piloto[id].botao.disabled, true);
        const estadoAoEncerrar = piloto[id].estado.textContent;
        await piloto[id].botao.disparar();
        assert.equal(piloto[id].estado.textContent, estadoAoEncerrar);
      }
      assert.deepEqual(piloto.chamadas.filter(({ metodo }) => metodo === 'POST').map(({ caminho }) => caminho),
        ['/api/' + primeiro]);
      assert.doesNotMatch(JSON.stringify([piloto[primeiro], piloto[segundo]]), /texto privado|outra-conta-sintetica/);
    });
  }

  test(primeiro + ' mantém a outra modalidade após HTTP 403 com a mesma conta', async () => {
    const piloto = await iniciar({
      substituir: { ['POST /api/' + primeiro]: () => new Response(null, { status: 403 }) }
    });
    await piloto[primeiro].botao.clicar();
    assert.equal(piloto[primeiro].botao.disabled, true);
    assert.match(piloto[primeiro].estado.textContent, /Falha no teste.*HTTP 403.*leia o aviso novamente/);
    assert.equal(piloto.chamadas.filter(({ caminho }) => caminho === '/api/conta').length, 2);
    assert.equal(piloto[segundo].botao.disabled, false);
    await piloto[segundo].botao.clicar();
    assert.match(piloto[segundo].estado.textContent, /Teste concluído. HTTP 200/);
  });
}

test('a transcrição que prepara o WAV aguarda a conferência de conta após HTTP 403', async () => {
  let entregarAudio;
  let entregarConta;
  let consultasConta = 0;
  const audio = new Promise(resolve => { entregarAudio = resolve; });
  const contaAtual = new Promise(resolve => { entregarConta = resolve; });
  const { transcricao, pratica, chamadas } = await iniciar({
    substituir: {
      'GET /audio/8.mp3': () => audio,
      'GET /api/conta': () => ++consultasConta === 1 ? Response.json(consultas['/api/conta']) : contaAtual,
      'POST /api/pratica': () => new Response(null, { status: 403 })
    }
  });
  const transcrever = transcricao.botao.clicar();
  const praticar = pratica.botao.clicar();
  await setImmediate();
  assert.equal(consultasConta, 2);
  entregarAudio(new Response(gravacao));
  await setImmediate();
  assert.deepEqual(chamadas.filter(({ metodo }) => metodo === 'POST').map(({ caminho }) => caminho), ['/api/pratica']);
  entregarConta(Response.json({ conta: 'outra-conta-sintetica' }));
  await Promise.all([praticar, transcrever]);
  assert.deepEqual(chamadas.filter(({ metodo }) => metodo === 'POST').map(({ caminho }) => caminho), ['/api/pratica']);
  assert.equal(transcricao.estado.textContent, sessaoEncerrada);
});

for (const cenario of ['disponível', 'indisponível']) {
  test('sessão encerrada impede reativação após consulta de aviso ' + cenario, async () => {
    let entregarAviso;
    const avisoPendente = new Promise(resolve => { entregarAviso = resolve; });
    const { transcricao, pratica } = await iniciar({
      substituir: {
        'GET /api/transcricao': () => avisoPendente,
        'POST /api/pratica': () => new Response(null, { status: 401 })
      }
    });
    await pratica.botao.clicar();
    entregarAviso(cenario === 'disponível' ? Response.json(aviso) : new Response(null, { status: 503 }));
    await setImmediate();
    assert.equal(transcricao.botao.disabled, true);
    assert.equal(transcricao.estado.textContent, sessaoEncerrada);
  });
}

test('ignora resposta HTTP 403 que chega após encerrar a sessão', async () => {
  let entregarResposta;
  const pendente = new Promise(resolve => { entregarResposta = resolve; });
  const { transcricao, pratica, chamadas } = await iniciar({
    substituir: {
      'POST /api/transcricao': () => pendente,
      'POST /api/pratica': () => new Response(null, { status: 401 })
    }
  });
  const transcrever = transcricao.botao.clicar();
  await setImmediate();
  assert.ok(chamadas.some(({ metodo, caminho }) => metodo === 'POST' && caminho === '/api/transcricao'));
  await pratica.botao.clicar();
  entregarResposta(new Response(null, { status: 403 }));
  await transcrever;
  assert.equal(chamadas.filter(({ caminho }) => caminho === '/api/conta').length, 1);
  assert.equal(transcricao.estado.textContent, sessaoEncerrada);
});

test('a sessão encerrada descarta a resposta que ainda estava sendo lida', async () => {
  let entregarDados;
  const dados = new Promise(resolve => { entregarDados = resolve; });
  let lendo = false;
  const { transcricao, pratica } = await iniciar({
    substituir: {
      'POST /api/transcricao': () => ({ status: 200, json() { lendo = true; return dados; } }),
      'POST /api/pratica': () => new Response(null, { status: 401 })
    }
  });
  const transcrever = transcricao.botao.clicar();
  await setImmediate();
  assert.equal(lendo, true);
  await pratica.botao.clicar();
  entregarDados(resultados['/api/transcricao']);
  await transcrever;
  assert.equal(transcricao.estado.textContent, sessaoEncerrada);
  assert.deepEqual(transcricao.saidas, [{ hidden: true, textContent: '' }]);
});

test('a sessão encerrada limpa o resultado exibido antes do HTTP 401', async () => {
  const { transcricao, pratica } = await iniciar({
    substituir: { 'POST /api/pratica': () => new Response(null, { status: 401 }) }
  });
  await transcricao.botao.clicar();
  assert.equal(transcricao.saidas[0].hidden, false);
  assert.notEqual(transcricao.saidas[0].textContent, '');
  await pratica.botao.clicar();
  assert.deepEqual(transcricao.saidas, [{ hidden: true, textContent: '' }]);
});
