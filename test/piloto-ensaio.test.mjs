import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { montarVoz } from '../public/voz.js';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { fixture, idDona, inicio, modeloCharles, simularProvedor, wav } from './servicos-fixture.mjs';

const fonte = readFileSync(new URL('./piloto/ensaio.js', import.meta.url), 'utf8');
const origem = 'https://charles.example';
const conta = 'a'.repeat(64);
const outraConta = 'b'.repeat(64);
const perfil = id => Response.json({ conta: id, dona: true, revisao: 42, dados: {
  frases: [{ en: 'Original fixture' }], legado: { importado: true }
} });

async function abrir({ bloquear, faltar, audioFalha, rede } = {}) {
  const eventos = [], chamadas = [], contas = [];
  const entrada = { value: 'aceito', disabled: true };
  const estado = { textContent: 'Preparando' };
  const janela = new EventTarget();
  const visibilidade = new EventTarget();
  const fontes = ['/legado-ficticio.js', '/aplicacao-ficticia.js'];
  const referencias = fontes.map((src, i) => ({ dataset: { src, tipo: i ? 'module' : 'classic' } }));
  const fisico = () => assert.fail('Tentativa de acesso a dispositivo físico.');
  const armazenamento = () => assert.fail('Tentativa de acesso a armazenamento real.');
  const navegador = {
    mediaDevices: { getUserMedia: fisico, getDisplayMedia: fisico, enumerateDevices: fisico },
    getUserMedia: fisico, webkitGetUserMedia: fisico, mozGetUserMedia: fisico
  };
  if (bloquear) Object.defineProperty(navegador, 'mediaDevices', { configurable: false, writable: false });
  const contexto = createContext({
    AbortController, DOMException, Request, Response, URL,
    location: { origin: origem, href: origem + '/ensaio.html' },
    navigator: navegador, window: janela,
    SpeechRecognition: fisico, webkitSpeechRecognition: fisico, speechSynthesis: {},
    get localStorage() { armazenamento(); },
    get sessionStorage() { armazenamento(); },
    async fetch(recurso, opcoes) {
      chamadas.push([recurso, opcoes]);
      if (rede) return rede(recurso, opcoes);
      if (recurso === '/api/conta') {
        return contas.shift() ?? perfil(conta);
      }
      if (recurso.startsWith('/piloto/amostras/') || recurso === '/audio/8.mp3') {
        return new Response(Uint8Array.of(8, 16, 24), {
          status: audioFalha === 'arquivo' ? 404 : 200
        });
      }
      assert.fail('Chamada sem resposta simulada.');
    },
    AudioContext: class {
      sampleRate = 16_000;
      currentTime = 1;
      constructor() { eventos.push('abriu'); }
      async resume() {
        eventos.push('retomou');
        if (audioFalha === 'retomar') throw new Error('Falha ao retomar');
      }
      createBuffer(...parametros) {
        eventos.push(['silêncio', ...parametros]);
        return 'silêncio';
      }
      async decodeAudioData(bytes) {
        eventos.push(['decodificou', ...new Uint8Array(bytes)]);
        if (audioFalha === 'decodificar') throw new Error('Falha ao decodificar');
        return 'amostra';
      }
      createMediaStreamDestination() {
        class Trilha extends EventTarget {
          stop() { eventos.push('trilha parada'); }
        }
        const trilha = new Trilha();
        const destino = { stream: { getAudioTracks: () => [trilha], getTracks: () => [trilha] } };
        this.destino = destino;
        return destino;
      }
      createBufferSource() {
        const destino = this.destino;
        return {
          connect: entrada => assert.equal(entrada, destino),
          start(tempo) {
            eventos.push(['iniciou', this.buffer, tempo]);
            if (audioFalha === 'iniciar') throw new Error('Falha ao iniciar');
          },
          stop() {
            eventos.push('fonte parada');
            if (audioFalha === 'iniciar') throw new Error('A fonte não começou');
          },
          disconnect: () => eventos.push('desconectou')
        };
      }
      async close() { eventos.push('fechou'); }
    },
    document: {
      hidden: false,
      addEventListener: visibilidade.addEventListener.bind(visibilidade),
      getElementById: id => ({
        'piloto-entrada': entrada,
        'piloto-estado': estado,
        'piloto-scripts': { content: { children: referencias } }
      })[id],
      createElement: tipo => {
        assert.equal(tipo, 'script');
        return {};
      },
      head: { append(script) {
        eventos.push([script.src, script.type]);
        assert.equal(navegador.getUserMedia, undefined);
        assert.equal(navegador.mediaDevices.getDisplayMedia, undefined);
        assert.equal(entrada.disabled, true);
        queueMicrotask(faltar === script.src ? script.onerror : script.onload);
      } }
    }
  });
  runInContext(fonte, contexto);
  await setImmediate();
  return { eventos, chamadas, contas, entrada, estado, janela, visibilidade, contexto, navegador,
    getUserMedia: opcoes => navegador.mediaDevices.getUserMedia(opcoes),
    buscar: (...args) => runInContext('fetch', contexto)(...args)
  };
}

test('instala os bloqueios antes do código clássico e do módulo, sem rede nem áudio', async () => {
  const f = await abrir();
  assert.deepEqual(f.eventos, [
    ['/legado-ficticio.js', 'text/javascript'],
    ['/aplicacao-ficticia.js', 'module']
  ]);
  assert.equal(f.entrada.disabled, false);
  assert.match(f.estado.textContent, /progresso temporário/);
  assert.deepEqual(f.chamadas, []);
  const bloqueios = runInContext(`[
    SpeechRecognition, webkitSpeechRecognition, localStorage, sessionStorage,
    navigator.getUserMedia, navigator.webkitGetUserMedia, navigator.mozGetUserMedia,
    navigator.mediaDevices.getDisplayMedia, navigator.mediaDevices.enumerateDevices
  ]`, f.contexto);
  assert.equal(bloqueios.length, 9);
  assert.ok(bloqueios.every(valor => valor === undefined));
  assert.ok(runInContext('speechSynthesis', f.contexto));
  assert.ok(Object.isFrozen(f.navegador.mediaDevices));
  assert.equal(Object.getOwnPropertyDescriptor(f.navegador, 'mediaDevices').configurable, false);
  assert.throws(() => runInContext('"use strict"; navigator.mediaDevices = {}', f.contexto),
    { name: 'TypeError' });
  assert.throws(() => runInContext('"use strict"; fetch = () => {}', f.contexto),
    { name: 'TypeError' });
});

test('falha na instalação deixa a aplicação inerte', async () => {
  const f = await abrir({ bloquear: true });
  assert.equal(f.entrada.disabled, true);
  assert.match(f.estado.textContent, /não pôde começar/);
  assert.deepEqual(f.eventos, []);
  assert.deepEqual(f.chamadas, []);
});

test('script indisponível não libera o próximo script nem a entrada de áudio', async () => {
  const f = await abrir({ faltar: '/legado-ficticio.js' });
  assert.equal(f.entrada.disabled, true);
  assert.match(f.estado.textContent, /não pôde começar/);
  assert.deepEqual(f.eventos, [['/legado-ficticio.js', 'text/javascript']]);
  assert.deepEqual(f.chamadas, []);
});

test('somente o clique de gravação seleciona o arquivo, sem saída audível nem POST', async () => {
  const f = await abrir();
  const sons = {
    aceito: '/piloto/amostras/aceito.mp3',
    aeroporto: '/audio/8.mp3',
    confirmo: '/piloto/amostras/confirmo.mp3',
    hotel: '/piloto/amostras/hotel.mp3',
    bilingue: '/piloto/amostras/bilingue.mp3',
    treze: '/piloto/amostras/treze.mp3',
    trinta: '/piloto/amostras/trinta.mp3',
    quinta: '/piloto/amostras/quinta.mp3'
  };
  // Falas de teste geradas localmente pelo PMO com Kokoro-82M v1.0.
  // Voz af_heart em aceito, confirmo e hotel. Voz pf_dora em bilingue.
  // Voz bf_emma em treze, trinta e quinta.
  for (const [entrada, caminho] of Object.entries(sons)) {
    f.entrada.value = entrada;
    await setImmediate();
    assert.equal(f.chamadas.length, 0);
    const captura = f.getUserMedia({ audio: true });
    f.entrada.value = 'recusa';
    const [trilha] = (await captura).getAudioTracks();
    const [[rota, opcoes]] = f.chamadas;
    assert.equal(rota, caminho);
    assert.equal(opcoes.mode, 'same-origin');
    assert.equal(opcoes.redirect, 'error');
    assert.equal(opcoes.method, undefined);
    trilha.stop();
    trilha.stop();
    assert.deepEqual(f.eventos.slice(-8), ['abriu', 'retomou', ['decodificou', 8, 16, 24],
      ['iniciou', 'amostra', 1.2], 'trilha parada', 'fonte parada', 'desconectou', 'fechou']);
    f.chamadas.length = 0;
  }
});

test('silêncio e desconexão encerram os recursos sem buscar amostra da rede', async () => {
  const f = await abrir();
  f.entrada.value = 'silencio';
  const [trilha] = (await f.getUserMedia({ audio: true })).getAudioTracks();
  trilha.dispatchEvent(new Event('ended'));
  assert.deepEqual(f.eventos.slice(-8), ['abriu', 'retomou', ['silêncio', 1, 32_000, 16_000],
    ['iniciou', 'silêncio', 1.2], 'trilha parada', 'fonte parada', 'desconectou', 'fechou']);
  f.janela.dispatchEvent(new Event('pagehide'));
  assert.equal(f.eventos.filter(evento => evento === 'fechou').length, 1);
  assert.deepEqual(f.chamadas, []);
});

test('pagehide corta uma trilha ativa', async () => {
  const f = await abrir();
  await f.getUserMedia({ audio: true });
  f.janela.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(f.eventos.slice(-4), ['trilha parada', 'fonte parada', 'desconectou', 'fechou']);
});

test('pagehide durante carregamento encerra a captura pendente', async () => {
  const carregando = Promise.withResolvers();
  const carregado = Promise.withResolvers();
  const f = await abrir({ rede: () => {
    carregando.resolve();
    return carregado.promise;
  } });
  const captura = f.getUserMedia({ audio: true });
  await carregando.promise;
  f.janela.dispatchEvent(new Event('pagehide'));
  carregado.resolve(new Response(Uint8Array.of(8)));
  await assert.rejects(captura, { name: 'AbortError' });
  assert.equal(f.eventos.includes('fechou'), true);
  assert.equal(f.eventos.some(evento => Array.isArray(evento) && evento[0] === 'iniciou'), false);
});

test('recusa, pedido de vídeo e pedido sem áudio jamais abrem contexto nem dispositivo', async () => {
  const f = await abrir();
  const antes = f.eventos.slice();
  f.entrada.value = 'recusa';
  await assert.rejects(f.getUserMedia({ audio: true }), { name: 'NotAllowedError' });
  f.entrada.value = 'aceito';
  await assert.rejects(f.getUserMedia({ audio: true, video: true }), { name: 'NotSupportedError' });
  await assert.rejects(f.getUserMedia(), { name: 'NotSupportedError' });
  assert.deepEqual(f.eventos, antes);
  assert.deepEqual(f.chamadas, []);
});

test('seleção desconhecida e falhas de áudio encerram o contexto sem fallback', async () => {
  for (const falha of ['amostra', 'retomar', 'arquivo', 'decodificar', 'iniciar']) {
    const f = await abrir({ audioFalha: falha });
    if (falha === 'amostra') f.entrada.value = 'desconhecido';
    await assert.rejects(f.getUserMedia({ audio: true }));
    assert.equal(f.eventos.at(-1), 'fechou');
    assert.equal(f.chamadas.length, ['amostra', 'retomar'].includes(falha) ? 0 : 1);
    if (falha === 'iniciar') assert.deepEqual(f.eventos.slice(-4),
      ['trilha parada', 'fonte parada', 'desconectou', 'fechou']);
  }
});

const gravar = (f, dados, revisao = 0, id = conta) => f.buscar('/api/conta', {
  method: 'PUT',
  body: JSON.stringify({ dados, revisao, conta: id, operacao: '94511a78-3f0e-44d0-87ea-d34af022ad75' })
});
const apagar = (f, revisao) => f.buscar(new Request(origem + '/api/conta', {
  method: 'DELETE',
  body: JSON.stringify({ revisao, conta, operacao: 'f6495d82-59f9-41bb-991f-72b1fb53644d' })
}));

test('usa só a conta opaca e aplica PUT e DELETE apenas à memória do ensaio', async () => {
  const f = await abrir();
  const consultar = () => f.buscar('/api/conta').then(resposta => resposta.json());
  const vazio = { conta, dona: false, revisao: 0, dados: {} };
  assert.deepEqual(await consultar(), vazio);
  const dados = { preferencias: { grande: true } };
  const gravado = { ...vazio, revisao: 1, dados };
  assert.deepEqual(await (await gravar(f, dados)).json(), gravado);
  assert.deepEqual(await consultar(), gravado);
  assert.equal((await gravar(f, {}, 0)).status, 409);
  assert.equal((await gravar(f, {}, 1, outraConta)).status, 403);
  assert.deepEqual(await (await apagar(f, 1)).json(), { ...vazio, revisao: 2 });
  assert.deepEqual(await consultar(), { ...vazio, revisao: 2 });
  assert.equal(f.chamadas.length, 7);
  for (const [rota, opcoes] of f.chamadas) {
    assert.equal(rota, '/api/conta');
    assert.equal(opcoes.method, undefined);
    assert.equal(opcoes.body, undefined);
    assert.equal(opcoes.cache, 'no-store');
    assert.equal(opcoes.credentials, 'same-origin');
    assert.equal(opcoes.mode, 'same-origin');
    assert.equal(opcoes.redirect, 'error');
  }
  const depoisDeRecarregar = await abrir();
  assert.deepEqual(await (await depoisDeRecarregar.buscar('/api/conta')).json(), vazio);
});

test('expiração devolve o erro autêntico e encerra o progresso temporário', async () => {
  for (const status of [401, 403]) {
    const f = await abrir();
    assert.equal((await gravar(f, { preferencias: { grande: true } })).status, 200);
    const expirou = Response.json({ erro: 'Sessão sintética encerrada.' }, { status });
    f.contas.push(expirou);
    assert.equal(await f.buscar('/api/conta'), expirou);
    assert.equal((await apagar(f, 1)).status, 403);
    assert.equal((await f.buscar('/api/conta')).status, 403);
  }
});

test('troca de conta detectada antes de escrever encerra a sessão', async () => {
  const f = await abrir();
  assert.equal((await f.buscar('/api/conta')).status, 200);
  f.contas.push(perfil(outraConta));
  const falha = await gravar(f, { preferencias: { grande: true } });
  assert.equal(falha.status, 403);
  assert.match(await falha.text(), /sessão do ensaio terminou/);
  assert.equal((await f.buscar('/api/conta')).status, 403);
});

test('valida a resposta da conta e fecha a operação se a consulta falhar', async () => {
  const f = await abrir();
  for (const resposta of [new Response('Não é JSON'), Response.json({ conta: 'inválida' }),
    Response.json({ conta: [conta] }), Response.json({ conta }, { status: 201 }),
    Response.json({ dados: { perfil: 'Fixture privada' } }, { status: 503 })]) {
    f.contas.push(resposta);
    const falha = await gravar(f, { preferencias: { grande: true } });
    assert.equal(falha.status, 503);
    assert.doesNotMatch(await falha.text(), /Fixture privada/);
  }
  assert.deepEqual(await (await f.buscar('/api/conta')).json(), { conta, dona: false, revisao: 0, dados: {} });
});

test('a leitura consulta só a propriedade da conta e não expõe dados que vieram do servidor', async () => {
  const f = await abrir();
  f.contas.push({
    status: 200,
    json: () => ({
      conta,
      get dados() { assert.fail('A leitura acessou o perfil.'); },
      get dona() { assert.fail('A leitura acessou o papel da pessoa.'); },
      get revisao() { assert.fail('A leitura acessou a revisão real.'); }
    })
  });
  const resposta = await f.buscar('/api/conta');
  assert.equal(resposta.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await resposta.json(), { conta, dona: false, revisao: 0, dados: {} });
});

test('rejeita armazenamento legado, corpos inválidos e métodos fora do contrato sem rede', async () => {
  const f = await abrir();
  for (const dados of [{ legado: { importado: true } }, null, []]) {
    assert.equal((await gravar(f, dados)).status, 400);
  }
  for (const body of ['{', 'null', '[]', '{"dados":{}}']) {
    assert.equal((await f.buscar('/api/conta', { method: 'PUT', body })).status, 400);
  }
  assert.equal((await f.buscar('/api/conta', { method: 'POST' })).status, 405);
  assert.deepEqual(f.chamadas, []);
});

test('uma escrita cancelada antes da resposta da conta não altera o progresso', async () => {
  const controle = new AbortController();
  const f = await abrir({ rede: async () => {
    if (!controle.signal.aborted) controle.abort();
    return perfil(conta);
  } });
  const pedido = f.buscar('/api/conta', {
    method: 'PUT', signal: controle.signal,
    body: JSON.stringify({ conta, revisao: 0, dados: { preferencias: { grande: true } } })
  });
  await assert.rejects(pedido, { name: 'AbortError' });
  assert.deepEqual(await (await f.buscar('/api/conta')).json(), { conta, dona: false, revisao: 0, dados: {} });
});

test('encaminha consultas e envios explícitos aos serviços com os argumentos originais', async () => {
  const f = await abrir({ rede: () => new Response(null, { status: 204 }) });
  assert.deepEqual(f.chamadas, []);
  for (const caminho of ['/api/transcricao', '/api/pratica']) {
    const post = { method: 'POST', headers: { 'X-Charles-Conta': conta, 'X-Charles-Aviso': 'versao-real-do-stub' },
      body: 'corpo fornecido pelo aplicativo', redirect: 'error' };
    for (const opcoes of [undefined, post]) {
      assert.equal((await f.buscar(caminho, opcoes)).status, 204);
      const [rota, argumentos] = f.chamadas.at(-1);
      assert.equal(rota, caminho);
      assert.equal(argumentos, opcoes);
    }
  }
  const mesmaRotaOutraOrigem = new Request('https://outra.example/api/conta');
  assert.equal((await f.buscar(mesmaRotaOutraOrigem)).status, 204);
  assert.equal(f.chamadas.at(-1)[0], mesmaRotaOutraOrigem);
  assert.equal(f.chamadas.length, 5);
});

test('uma falha de rede na conta impede a escrita e mantém a recuperação disponível', async () => {
  let falhou = false;
  const f = await abrir({ rede: () => {
    if (!falhou) {
      falhou = true;
      throw new TypeError('Rede de teste indisponível');
    }
    return perfil(conta);
  } });
  assert.equal((await gravar(f, { preferencias: { grande: true } })).status, 503);
  assert.deepEqual(await (await f.buscar('/api/conta')).json(), { conta, dona: false, revisao: 0, dados: {} });
});

test('cancelar uma gravação antes da retomada evita que a amostra seja buscada', async () => {
  const f = await abrir();
  const captura = f.getUserMedia({ audio: true });
  f.janela.dispatchEvent(new Event('pagehide'));
  await assert.rejects(captura, { name: 'AbortError' });
  assert.deepEqual(f.chamadas, []);
});

test('o Worker real mantém perfil, avisos, consentimento e cotas com provedores simulados', async t => {
  const { env, contas, reservas } = await fixture(t);
  const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(fonteWorker({})).toString('base64'));
  const requisitar = (caminho, opcoes) => {
    const headers = new Headers(opcoes?.headers);
    headers.set('oai-authenticated-user-id', idDona);
    if (opcoes?.method) headers.set('origin', origem);
    return worker.fetch(new Request(new URL(caminho, origem), { ...opcoes, headers }), env);
  };
  const id = contas[idDona];
  const dadosOriginais = { tema: 'Tema da conta sintética', legado: { ignorado: true } };
  const servidor = await requisitar('/api/conta', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conta: id, revisao: 0, operacao: randomUUID(), dados: dadosOriginais })
  });
  const original = { conta: id, dona: true, revisao: 1, dados: dadosOriginais };
  assert.deepEqual(await servidor.json(), original);
  const provedores = simularProvedor(t, destino => {
    if (destino === 'https://api.openai.com/v1/audio/transcriptions') {
      return Response.json({ text: 'Thank you.' });
    }
    assert.equal(destino, 'https://api.anthropic.com/v1/messages');
    return modeloCharles();
  });
  const f = await abrir({ rede: requisitar });

  assert.deepEqual(await (await f.buscar('/api/conta')).json(), { conta: id, dona: false, revisao: 0, dados: {} });
  assert.equal((await gravar(f, { tema: 'Tema do ensaio' }, 0, id)).status, 200);
  assert.deepEqual(await (await requisitar('/api/conta')).json(), original);

  const [transcricao, pratica] = await Promise.all(['/api/transcricao', '/api/pratica']
    .map(caminho => f.buscar(caminho).then(resposta => resposta.json())));
  assert.equal(transcricao.processador, 'OpenAI');
  assert.equal(pratica.processador, 'Anthropic');
  assert.equal(provedores.mock.callCount(), 0);
  assert.deepEqual(reservas(), []);

  const enviar = (nome, tipo, body, aviso) => f.buscar('/api/' + nome, {
    method: 'POST', body, headers: {
      'Content-Type': tipo, 'Idempotency-Key': randomUUID(),
      'X-Charles-Conta': id, 'X-Charles-Aviso': aviso
    }
  });
  assert.equal((await enviar('transcricao', 'audio/wav', wav(), 'aviso-antigo')).status, 403);
  assert.equal(provedores.mock.callCount(), 0);
  assert.deepEqual(await (await enviar('transcricao', 'audio/wav', wav(), transcricao.versaoAviso)).json(),
    { texto: 'Thank you.' });
  assert.equal((await enviar('pratica', 'application/json', JSON.stringify(inicio), pratica.versaoAviso)).status, 200);
  assert.equal(provedores.mock.callCount(), 2);
  assert.deepEqual(reservas().map(linha => ({ conta: linha.conta, reserva: linha.reserva, servico: linha.servico }))
    .sort((a, b) => a.reserva - b.reserva), [
    { conta: id, reserva: 4500, servico: 'transcricao' },
    { conta: id, reserva: 130000, servico: 'pratica' }
  ]);
  assert.deepEqual(await (await requisitar('/api/conta')).json(), original);
});

test('o gravador do app usa o marcador do piloto e só envia WAV ao confirmar a análise', async t => {
  const { env, contas, reservas } = await fixture(t);
  const aviso = {
    processador: 'OpenAI', finalidade: 'Conferir a clareza da fala de teste.',
    retencao: 'Prazo informado no teste.', versaoAviso: 'clareza-piloto'
  };
  const ambiente = { ...env, CHARLES_PRONUNCIA: JSON.stringify({
    ...aviso, modo: 'piloto', modelo: 'gpt-6.3-astra', reserva: 65_000
  }) };
  const artefato = fonteWorker({
    '/ensaio.html': ['text/html; charset=utf-8', Buffer.from('<main hidden></main>').toString('base64')]
  });
  const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(artefato).toString('base64'));
  const texto = 'Is this bus number thirteen?';
  const bytesAmostra = readFileSync(new URL('./piloto/amostras/treze.mp3', import.meta.url));
  const pedidos = [];
  const respostas = [];
  const f = await abrir({ rede: async (caminho, opcoes) => {
    if (caminho === '/piloto/amostras/treze.mp3') return new Response(bytesAmostra);
    const headers = new Headers(opcoes?.headers);
    headers.set('oai-authenticated-user-id', idDona);
    if (opcoes?.method === 'POST') headers.set('origin', origem);
    const pedido = new Request(new URL(caminho, origem), { ...opcoes, headers });
    pedidos.push(pedido);
    const resposta = worker.fetch(pedido, ambiente);
    respostas.push(resposta);
    return resposta;
  } });
  const chamadasIA = [];
  let falhaIA = 0;
  globalThis.fetch.mock.mockImplementation((destino, opcoes) => {
    if (destino.startsWith('/')) return f.buscar(destino, opcoes);
    assert.equal(destino, 'https://api.openai.com/v1/responses');
    chamadasIA.push(JSON.parse(opcoes.body));
    if (falhaIA) return Response.json({ error: {} }, { status: falhaIA });
    return Response.json({ status: 'completed', output: [{
      type: 'message', status: 'completed', role: 'assistant', content: [{
        type: 'output_text', text: JSON.stringify({
          texto, tipo: 'clara', inglesAudivel: true, evidenciaAudivel: true,
          trecho: null, alternativa: null, dica: null
        })
      }]
    }] });
  });
  t.mock.getter(globalThis, 'navigator', () => f.navegador);
  // O navegador de teste simula a codificação. A montagem de voz e o conversor WAV são do app.
  Object.defineProperties(globalThis, {
    MediaRecorder: { configurable: true, value: class {
      state = 'inactive';
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive';
        queueMicrotask(() => {
          this.ondataavailable?.({ data: new Blob(['captura de teste']) });
          this.onstop?.();
        });
      }
    } },
    OfflineAudioContext: { configurable: true, value: class {
      async decodeAudioData() {
        const quadros = new Float32Array(32_000).fill(0.25);
        return { numberOfChannels: 1, length: quadros.length, getChannelData: () => quadros };
      }
    } }
  });
  t.after(() => {
    delete globalThis.MediaRecorder;
    delete globalThis.OfflineAudioContext;
  });

  const doc = Object.assign(new EventTarget(), {
    defaultView: Object.assign(f.janela, { location: { pathname: '/ensaio.html' } }),
    getElementById: id => id === 'piloto-estado' ? f.estado : null,
    createElement: tag => Object.defineProperty({
      tagName: tag.toUpperCase(), filhos: [],
      append(...filhos) { this.filhos.push(...filhos); },
      prepend(...filhos) { this.filhos.unshift(...filhos); },
      replaceChildren(...filhos) { this.filhos = filhos; },
      todos() { return [this, ...this.filhos.flatMap(filho => filho.todos())]; },
      texto() { return this.todos().map(no => no.textContent ?? '').join(''); },
      contains(no) { return this.todos().includes(no); },
      setAttribute() {}, focus() {}, remove() {}
    }, 'ownerDocument', { value: doc }),
    createElementNS: (_, tag) => doc.createElement(tag)
  });
  const raiz = doc.createElement('main');
  const confirmadas = [];
  const { conta: contaAtiva } = await (await f.buscar('/api/conta')).json();
  assert.equal(contaAtiva, contas[idDona]);
  t.after(montarVoz(raiz, { conta: contaAtiva, aoConfirmar: (...args) => confirmadas.push(args) }));
  const clicar = async rotulo => {
    const botao = raiz.todos().find(no => no.tagName === 'BUTTON' && no.texto() === rotulo);
    assert.ok(botao, rotulo);
    botao.onclick();
    await setImmediate();
  };
  f.entrada.value = 'treze';
  await clicar('Gravar minha resposta');
  await clicar('Parar gravação');
  await clicar('Ver como transcrever');
  assert.deepEqual(f.chamadas.map(([caminho]) => caminho), [
    '/api/conta', '/piloto/amostras/treze.mp3', '/api/transcricao?ensaio=1'
  ]);
  assert.ok(pedidos.every(pedido => pedido.method === 'GET'));
  assert.deepEqual(reservas(), []);
  assert.deepEqual(chamadasIA, []);

  await clicar('Enviar áudio para transcrever e conferir a clareza');
  const post = pedidos.at(-1);
  assert.equal(post.url, origem + '/api/pronuncia?ensaio=1');
  assert.equal(post.method, 'POST');
  assert.equal(post.headers.get('X-Charles-Aviso'), aviso.versaoAviso);
  assert.equal(post.headers.get('X-Charles-Conta'), contaAtiva);
  assert.equal((await respostas.at(-1)).status, 200);
  await setImmediate();
  assert.equal(chamadasIA.length, 1);
  const [entradaIA] = chamadasIA[0].input;
  const { audio_url: audioUrl } = entradaIA.content[0];
  assert.deepEqual(chamadasIA[0].input, [{ role: 'user', content: [{ type: 'input_audio', audio_url: audioUrl }] }]);
  assert.match(audioUrl, /^data:audio\/wav;base64,/);
  const pcm = Buffer.from(audioUrl.split(',')[1], 'base64');
  assert.equal(pcm.readUInt32LE(24), 16_000);
  assert.equal(pcm.readUInt16LE(22), 1);
  assert.equal(pcm.readUInt32LE(40), 64_000);
  assert.equal(pcm.length, 64_044);
  assert.deepEqual(reservas().map(({ conta, servico, reserva }) => ({ conta, servico, reserva })), [
    { conta: contaAtiva, servico: 'pronuncia', reserva: 65_000 }
  ]);
  assert.deepEqual(confirmadas, []);
  await clicar('Confirmar resposta');
  assert.deepEqual(confirmadas, [[texto, 'fala', { tipo: 'clara' }]]);
  assert.equal(pedidos.filter(pedido => pedido.method === 'POST').length, 1);

  // Uma falha do provedor consome a reserva também no ensaio: só regravar permite outro envio.
  t.mock.method(console, 'warn', () => {});
  falhaIA = 503;
  await clicar('Gravar minha resposta');
  await clicar('Parar gravação');
  await clicar('Ver como transcrever');
  await clicar('Enviar áudio para transcrever e conferir a clareza');
  const recusa = await respostas.at(-1);
  assert.equal(recusa.status, 503);
  assert.equal(recusa.headers.get('X-Charles-Reserva'), 'consumida');
  await setImmediate();
  assert.ok(raiz.texto().includes(
    'A transcrição com análise de clareza está indisponível agora. Você pode regravar mais tarde ou escrever.'));
  assert.equal(raiz.texto().includes('Ver como transcrever'), false);
  assert.equal(reservas().length, 2);
  falhaIA = 0;
  await clicar('Gravar de novo');
  await clicar('Parar gravação');
  await clicar('Ver como transcrever');
  await clicar('Enviar áudio para transcrever e conferir a clareza');
  assert.equal((await respostas.at(-1)).status, 200);
  const chaves = pedidos.filter(pedido => pedido.method === 'POST').map(pedido => pedido.headers.get('Idempotency-Key'));
  assert.equal(new Set(chaves).size, 3);
  assert.equal(chaves.length, 3);
  assert.equal(reservas().length, 3);
});

test('ocultar a página corta a captura, voltar ao primeiro plano mantém a faixa disponível', async () => {
  const f = await abrir();
  await f.getUserMedia({ audio: true });
  f.visibilidade.dispatchEvent(new Event('visibilitychange'));
  assert.notEqual(f.eventos.at(-1), 'fechou');
  runInContext('document.hidden = true', f.contexto);
  f.visibilidade.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(f.eventos.slice(-4), ['trilha parada', 'fonte parada', 'desconectou', 'fechou']);
});

test('um erro de JSON de escrita preserva o cancelamento do solicitante', async () => {
  const f = await abrir();
  const controle = new AbortController();
  const resposta = f.buscar('/api/conta', { method: 'PUT', body: '{', signal: controle.signal });
  controle.abort();
  await assert.rejects(resposta, { name: 'AbortError' });
  assert.deepEqual(f.chamadas, []);
});

test('cancelar enquanto a conta é lida não associa a sessão à resposta descartada', async () => {
  const f = await abrir();
  const controle = new AbortController();
  f.contas.push({
    status: 200,
    async json() {
      controle.abort();
      return { conta };
    }
  });
  await assert.rejects(f.buscar('/api/conta', { signal: controle.signal }), { name: 'AbortError' });
  f.contas.push(perfil(outraConta));
  assert.deepEqual(await (await f.buscar('/api/conta')).json(), {
    conta: outraConta, dona: false, revisao: 0, dados: {}
  });
});

test('um cancelamento após confirmar a conta ainda impede a mudança de progresso', async () => {
  const f = await abrir();
  const controle = new AbortController();
  f.contas.push({
    status: 200,
    async json() {
      return {
        get conta() {
          queueMicrotask(() => controle.abort());
          return conta;
        }
      };
    }
  });
  const pedido = f.buscar('/api/conta', {
    method: 'PUT', signal: controle.signal,
    body: JSON.stringify({ conta, revisao: 0, dados: { preferencias: { grande: true } } })
  });
  await assert.rejects(pedido, { name: 'AbortError' });
  assert.deepEqual(await (await f.buscar('/api/conta')).json(), { conta, dona: false, revisao: 0, dados: {} });
});

test('cancelamento de resposta expirada mantém o cancelamento e não encerra outra sessão', async () => {
  const controle = new AbortController();
  const f = await abrir({ rede: () => {
    if (controle.signal.aborted) return perfil(conta);
    controle.abort();
    return Response.json({ erro: 'Resposta cancelada.' }, { status: 401 });
  } });
  await assert.rejects(f.buscar('/api/conta', { signal: controle.signal }), { name: 'AbortError' });
  assert.deepEqual(await (await f.buscar('/api/conta')).json(), { conta, dona: false, revisao: 0, dados: {} });
});
