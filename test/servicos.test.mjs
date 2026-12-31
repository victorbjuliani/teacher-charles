import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  avisoPratica, avisoTranscricao, avisosVazios, configPratica, configTranscricao, consumida, enviar,
  fixture, idAluna, idDona, inicio, lerErro, modeloCharles, simularProvedor, wav
} from './servicos-fixture.mjs';

const postarAudio = (env, opcoes) => enviar(env, { rota: 'transcricao', ...opcoes });
const chavesCota = ['diarioConta', 'diarioGlobal', 'vitalicioConta', 'vitalicioGlobal', 'porMinuto'];

test('GET fornece metadados públicos versionados e não aciona reserva ou provedor', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  const pratica = await enviar(env, { metodo: 'GET' });
  const audio = await postarAudio(env, { metodo: 'GET' });
  assert.deepEqual(await pratica.json(), { ativo: true, ...avisoPratica });
  assert.deepEqual(await audio.json(), { ativo: true, ...avisoTranscricao, maxMs: 30_000 });
  assert.deepEqual(reservas(), []);
  assert.equal(chamadas.mock.callCount(), 0);
});

test('ambos ficam desligados sem autorização, credenciais, cotas, metadados ou D1', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  const semBinding = [{ DB: undefined }, { DB: { batch() {} } }, { DB: { prepare() {} } }];
  const cotas = JSON.parse(env.CHARLES_IA_LIMITES);
  const limitesInvalidos = [
    undefined, '{', 'null', ...chavesCota.flatMap(chave => [undefined, null, -1, 0, '10', 1.5, 9e19]
      .map(valor => JSON.stringify({ ...cotas, [chave]: valor }))),
    ...chavesCota.slice(0, -1).map(chave => JSON.stringify({ ...cotas, [chave]: 2_000_001 })),
    JSON.stringify({ ...cotas, porMinuto: 61 })
  ].map(CHARLES_IA_LIMITES => ({ CHARLES_IA_LIMITES }));

  for (const [rota, aviso, config, variavel, credencial] of [
    ['pratica', avisosVazios, configPratica, 'CHARLES_PRATICA', 'ANTHROPIC_API_KEY'],
    ['transcricao', { ...avisosVazios, maxMs: 30_000 }, configTranscricao, 'CHARLES_TRANSCRICAO', 'OPENAI_API_KEY']
  ]) {
    const invalidos = [
      { [credencial]: undefined }, { [credencial]: ' ' }, { [credencial]: 43 },
      ...[undefined, 'null', '{'].map(valor => ({ [variavel]: valor })),
      ...Object.entries({
        modelo: [undefined, 'modelo-sem-tarifa'],
        reserva: [undefined, 0, config.reserva - 1, config.reserva + 0.5, 2_000_001, String(config.reserva)],
        processador: [undefined, '', 'Processador incorreto'],
        finalidade: [undefined, 1, ' ', 'a'.repeat(501)],
        retencao: [undefined, 1, ' ', 'a'.repeat(501)],
        versaoAviso: [undefined, '', 1, '.v1', 'v 1', 'v'.repeat(65)]
      }).flatMap(([chave, valores]) => valores.map(valor => ({
        [variavel]: JSON.stringify({ ...config, [chave]: valor })
      })))
    ];
    for (const substituicao of [...invalidos, ...limitesInvalidos, ...semBinding]) {
      const envRuim = { ...env, contas: env.contas, ...substituicao };
      const get = await enviar(envRuim, { metodo: 'GET', rota });
      assert.deepEqual(await get.json(), { ativo: false, ...aviso }, JSON.stringify(substituicao));
      await lerErro(await enviar(envRuim, { rota }), 503);
    }
  }
  assert.equal(chamadas.mock.callCount(), 0);
  assert.deepEqual(reservas(), []);
});

test('exige sessão, origem, conta atual, chave UUID e aviso desta ação nas duas rotas', async t => {
  const { env, contas, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  for (const rota of ['pratica', 'transcricao']) {
    for (const [opcoes, status] of [
      [{ metodo: 'GET', id: null }, 401],
      [{ id: null, conta: contas[idDona] }, 401],
      [{ id: 'dois, usuarios', conta: contas[idDona] }, 401],
      [{ metodo: 'PUT' }, 405],
      [{ metodo: 'HEAD' }, 405],
      [{ headers: { origin: undefined } }, 403],
      [{ headers: { origin: 'null' } }, 403],
      [{ headers: { origin: 'https://outra.example' } }, 403],
      [{ id: idAluna, conta: contas[idDona] }, 403],
      [{ conta: null }, 403],
      [{ headers: { 'x-charles-aviso': undefined } }, 403],
      [{ headers: { 'x-charles-aviso': 'versao-antiga' } }, 403],
      [{ headers: { 'idempotency-key': undefined } }, 400],
      [{ solicitacao: 'malformada' }, 400]
    ]) {
      const r = await enviar(env, { ...opcoes, rota });
      await lerErro(r, status);
      if (status === 405) assert.equal(r.headers.get('allow'), 'GET, POST');
    }
  }
  assert.equal(chamadas.mock.callCount(), 0);
  assert.deepEqual(reservas(), []);
});

test('só envia WAV e modelo ao endpoint oficial, com a reserva visível antes do fetch', async t => {
  const { env, contas, reservas } = await fixture(t);
  const audio = wav(480_000);
  const operacao = randomUUID();
  const chamadas = simularProvedor(t, async (destino, config) => {
    const [linha] = reservas();
    assert.deepEqual(Object.keys(linha), ['conta', 'operacao', 'servico', 'versao_aviso', 'reserva', 'momento']);
    assert.equal(linha.reserva, 4500);
    assert.equal(linha.conta, contas[idDona]);
    assert.equal(linha.operacao, operacao);
    assert.equal(linha.servico, 'transcricao');
    assert.equal(linha.versao_aviso, avisoTranscricao.versaoAviso);
    assert.ok(Number.isInteger(linha.momento));
    assert.equal(destino, 'https://api.openai.com/v1/audio/transcriptions');
    assert.deepEqual(config.headers, { Authorization: 'Bearer ' + env.OPENAI_API_KEY });
    assert.equal(config.redirect, 'manual');
    assert.equal(config.method, 'POST');
    assert.deepEqual([...config.body.keys()], ['model', 'file']);
    assert.equal(config.body.get('model'), 'gpt-transcribe');
    const arquivo = config.body.get('file');
    assert.equal(arquivo.type, 'audio/wav');
    assert.equal(arquivo.name, 'gravacao.wav');
    assert.deepEqual(new Uint8Array(await arquivo.arrayBuffer()), audio);
    return Response.json({ text: '  Thank you.  ', interno: 'segredo' });
  });
  const r = await postarAudio(env, { dados: audio, solicitacao: operacao });
  assert.deepEqual(await r.json(), { texto: 'Thank you.' });
  assert.equal(chamadas.mock.callCount(), 1);
  assert.equal(reservas().length, 1);
});

test('a fixture bloqueia o fetch quando uma transcrição válida não tem resposta simulada', async t => {
  const rede = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Rede desabilitada no teste.');
  });
  t.mock.method(console, 'warn', () => {});
  const { env } = await fixture(t);
  await lerErro(await postarAudio(env), 502, consumida);
  assert.equal(rede.mock.callCount(), 0);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
  await assert.rejects(globalThis.fetch.mock.calls[0].result, /simulada explícita/);
});

test('recusa redirecionamento de provedor sem repassar o Location', async t => {
  const { env, reservas } = await fixture(t);
  const localizacao = 'https://outro-destino.example/resposta';
  const chamadas = simularProvedor(t, async () => new Response(null, {
    status: 307, headers: { Location: localizacao }
  }));
  for (const rota of ['pratica', 'transcricao']) {
    const resposta = await enviar(env, { rota });
    assert.equal(resposta.headers.get('location'), null);
    assert.equal(await lerErro(resposta, 502, consumida), 'Não consegui responder agora.');
  }
  assert.deepEqual(chamadas.mock.calls.map(({ arguments: [destino, config] }) => [destino, config.redirect]), [
    ['https://api.anthropic.com/v1/messages', 'manual'],
    ['https://api.openai.com/v1/audio/transcriptions', 'manual']
  ]);
  assert.equal(reservas().length, 2);
});

test('rejeita WAV inválido antes de reservar, inclusive tamanho incoerente e corpos em fluxo', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  for (const offset of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const audio = wav();
    audio[offset] ^= 1;
    await lerErro(await postarAudio(env, { dados: audio }), 400);
  }
  const impar = wav(1).slice(0, 45);
  const vistaImpar = new DataView(impar.buffer);
  vistaImpar.setUint32(4, impar.length - 8, true);
  vistaImpar.setUint32(40, 1, true);
  const grande = new Uint8Array(960_045);
  let cancelou = false;
  const fluxo = new ReadableStream({
    start(ctl) { ctl.enqueue(grande.subarray(0, 600_000)); ctl.enqueue(grande.subarray(600_000)); },
    cancel() { cancelou = true; }
  });
  for (const [opcoes, status] of [
    [{ dados: wav(0) }, 400],
    [{ dados: new Uint8Array(2) }, 400],
    [{ dados: impar }, 400],
    [{ dados: wav().subarray(0, wav().length - 2) }, 400],
    [{ dados: wav(480_001) }, 413],
    [{ corpo: fluxo }, 413],
    [{ headers: { 'content-length': '960045' } }, 413],
    [{ corpo: null }, 400],
    [{ headers: { 'content-type': 'audio/webm' } }, 415]
  ]) await lerErro(await postarAudio(env, opcoes), status);
  assert.equal(cancelou, true);
  await lerErro(await postarAudio(env, { corpo: new ReadableStream({
    start(ctl) { ctl.enqueue(grande); },
    cancel() { return Promise.reject(new Error('segredo')); }
  }) }), 413);
  assert.equal(chamadas.mock.callCount(), 0);
  assert.deepEqual(reservas(), []);
});

test('não duplica chave em concorrência nem com novo texto, outra modalidade ou outro dia', { timeout: 4000 }, async t => {
  const { env, reservas, avancar } = await fixture(t);
  const mudarHora = avancar(0);
  const comecou = Promise.withResolvers();
  const concluir = Promise.withResolvers();
  let chamadaInicial = true;
  const chamadas = simularProvedor(t, async () => {
    if (chamadaInicial) {
      chamadaInicial = false;
      comecou.resolve();
      await concluir.promise;
    }
    return modeloCharles();
  });
  const solicitacao = '4ef36191-223d-437e-b706-538ed920c340';
  const primeira = enviar(env, { solicitacao });
  await comecou.promise;
  try {
    assert.equal(reservas().length, 1);
    await lerErro(await enviar(env, { solicitacao: solicitacao.toUpperCase(),
      dados: { ...inicio, tema: 'Outro tema' } }), 409);
    await lerErro(await postarAudio(env, { solicitacao }), 409);
    mudarHora(86400);
    await lerErro(await enviar(env, { solicitacao }), 409);
  } finally {
    concluir.resolve();
  }
  assert.equal((await primeira).status, 200);
  assert.equal(chamadas.mock.callCount(), 1);
  assert.equal(reservas().length, 1);
});

test('duas contas podem usar a mesma chave sem misturar reservas', async t => {
  const { env, contas, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  const solicitacao = randomUUID();
  const resultados = await Promise.all([idDona, idAluna].map(id => postarAudio(env, { id, solicitacao })));
  assert.deepEqual(resultados.map(r => r.status), [200, 200]);
  assert.deepEqual(reservas().map(r => r.conta).sort(), Object.values(contas).sort());
  assert.equal(chamadas.mock.callCount(), 2);
});

test('cota diária por conta é isolada, permite valor exato e reinicia às 00:00 UTC', async t => {
  const { env, reservas, avancar } = await fixture(t, { diarioConta: 4500 });
  simularProvedor(t);
  const mover = avancar(0);
  assert.equal((await postarAudio(env)).status, 200);
  await lerErro(await postarAudio(env), 429);
  assert.equal((await postarAudio(env, { id: idAluna })).status, 200);
  mover(86400);
  assert.equal((await postarAudio(env)).status, 200);
  assert.equal(reservas().length, 3);
});

test('cota diária global é comum às duas modalidades e às duas contas sob concorrência', async t => {
  const { env, reservas, avancar } = await fixture(t, { diarioGlobal: 134_500 });
  const mover = avancar(0);
  const chamadas = simularProvedor(t);
  const solicitacao = randomUUID();
  assert.equal((await enviar(env, { solicitacao })).status, 200);
  const concorrentes = await Promise.all([
    postarAudio(env, { id: idAluna }), postarAudio(env), postarAudio(env, { id: idAluna })
  ]);
  assert.deepEqual(concorrentes.map(r => r.status).sort(), [200, 429, 429]);
  assert.equal(chamadas.mock.callCount(), 2);
  assert.equal(reservas().reduce((soma, r) => soma + r.reserva, 0), 134_500);
  await lerErro(await postarAudio(env, { id: idAluna, solicitacao }), 429);
  mover(86400);
  assert.equal((await postarAudio(env)).status, 200);
});

test('cota vitalícia por conta não renova, mas permite que a outra conta use sua cota', async t => {
  const { env, reservas, avancar } = await fixture(t, { vitalicioConta: 4500 });
  const mover = avancar(0);
  simularProvedor(t);
  assert.equal((await postarAudio(env)).status, 200);
  mover(86400);
  await lerErro(await postarAudio(env), 429);
  assert.equal((await postarAudio(env, { id: idAluna })).status, 200);
  assert.equal(reservas().length, 2);
});

test('cota vitalícia global persiste entre dias, troca de versão do aviso e exclusão de dados', async t => {
  const { env, reservas, avancar } = await fixture(t, { vitalicioGlobal: 9000 });
  const mover = avancar(0);
  const chamadas = simularProvedor(t);
  assert.equal((await postarAudio(env)).status, 200);
  mover(86400);
  const versao = 'transcricao-v2';
  env.CHARLES_TRANSCRICAO = JSON.stringify({ ...configTranscricao, versaoAviso: versao });
  const options = { headers: { 'x-charles-aviso': versao } };
  assert.equal((await postarAudio(env, options)).status, 200);
  const r = await enviar(env, {
    rota: 'conta', metodo: 'DELETE',
    dados: { conta: env.contas[idDona], revisao: 0, operacao: randomUUID() }
  });
  assert.equal(r.status, 200);
  mover(86400);
  await lerErro(await postarAudio(env, { ...options, id: idAluna }), 429);
  assert.equal(chamadas.mock.callCount(), 2);
  assert.equal(reservas().reduce((soma, linha) => soma + linha.reserva, 0), 9000);
});

test('limita chamadas globais em janela móvel de 60 segundos', async t => {
  const { env, reservas, avancar } = await fixture(t, { porMinuto: 1 });
  const mover = avancar(0);
  const chamadas = simularProvedor(t);
  assert.equal((await postarAudio(env)).status, 200);
  mover(59);
  await lerErro(await enviar(env, { id: idAluna }), 429);
  mover(1);
  assert.equal((await enviar(env, { id: idAluna })).status, 200);
  assert.equal(chamadas.mock.callCount(), 2);
  assert.equal(reservas().length, 2);
});

test('falha do D1 ou resultado incerto bloqueia o provedor sem repetir a operação depois', async t => {
  const { env, sqlite, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  const batch = env.DB.batch.bind(env.DB);
  const solicitacao = randomUUID();
  for (const falha of [0, 1]) {
    env.DB.batch = async () => [0, 1].map(i => ({ success: i !== falha, results: [{ reservada: 1 }] }));
    await lerErro(await postarAudio(env, { solicitacao }), 503);
  }
  assert.deepEqual(reservas(), []);
  env.DB.batch = async args => { await batch(args); throw new Error('segredo'); };
  await lerErro(await postarAudio(env, { solicitacao }), 503);
  assert.equal(reservas().length, 1);
  env.DB.batch = batch;
  await lerErro(await postarAudio(env, { solicitacao }), 409);
  sqlite.exec('ALTER TABLE charles_reservas_ia RENAME TO reservas_arquivo');
  await lerErro(await postarAudio(env), 503);
  assert.equal(chamadas.mock.callCount(), 0);
});

test('migração exige metadados completos e impede a reutilização de operação por conta', async t => {
  const { sqlite } = await fixture(t);
  const gravar = sqlite.prepare('INSERT INTO charles_reservas_ia VALUES (?, ?, ?, ?, ?, ?)');
  const linha = ['conta-sintetica', randomUUID(), 'pratica', 'v1', 130_000, 1_798_503_000];
  for (let i = 0; i < linha.length; i++) {
    assert.throws(() => gravar.run(...linha.map((valor, k) => k === i ? null : valor)), /NOT NULL/);
  }
  gravar.run(...linha);
  assert.throws(() => gravar.run(...linha), /UNIQUE/);
  gravar.run('outra-conta', ...linha.slice(1));
});

test('registra apenas modalidade e classificação de falhas conhecidas dos provedores', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  const log = console.warn.mock;
  const faltaSaldo = 'Your credit balance is too low to access the Anthropic API. segredo';
  const casos = [
    ['pratica', 400, {}, 502, 'resposta_provedor'],
    ['pratica', 400, { message: faltaSaldo }, 503, 'saldo_insuficiente'],
    ['pratica', 402, { message: faltaSaldo }, 503, 'saldo_insuficiente'],
    ['pratica', 402, { message: [faltaSaldo] }, 503, 'faturamento'],
    ['pratica', 403, { message: faltaSaldo }, 503, 'acesso_negado'],
    ['transcricao', 400, { message: faltaSaldo }, 502, 'resposta_provedor'],
    ['pratica', 401, {}, 503, 'credencial'],
    ['pratica', 403, {}, 503, 'acesso_negado'],
    ['pratica', 404, {}, 503, 'modelo_indisponivel'],
    ['pratica', 402, {}, 503, 'faturamento'],
    ['pratica', 408, {}, 504, 'timeout'],
    ['pratica', 504, {}, 504, 'timeout'],
    ['pratica', 503, {}, 503, 'indisponivel'],
    ['pratica', 529, {}, 503, 'indisponivel'],
    ['pratica', 429, { code: 'credit_balance_exhausted' }, 429, 'limite_provedor'],
    ['transcricao', 429, { code: 'credit_balance_exhausted', type: 'insufficient_quota' }, 503, 'saldo_insuficiente'],
    ['transcricao', 429, { type: 'insufficient_quota' }, 503, 'cota_provedor'],
    ['transcricao', 429, {}, 429, 'limite_provedor'],
    ['transcricao', 500, { code: 'credit_balance_exhausted' }, 502, 'resposta_provedor']
  ];
  for (const [rota, status, erro, esperado, classe] of casos) {
    chamadas.mock.mockImplementationOnce(async () => Response.json({ error: {
      message: 'segredo', ...erro
    } }, { status }));
    await lerErro(await enviar(env, { rota }), esperado, consumida);
    assert.deepEqual(log.calls.at(-1).arguments, ['charles_ia', rota, classe]);
  }
  assert.equal(log.callCount(), casos.length);
  assert.equal(reservas().length, casos.length);
});

test('falhas de conexão e transcrições inválidas mantêm a reserva e não devolvem dados privados', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  for (const [resposta, status] of [
    [async () => { throw new Error('segredo'); }, 502],
    [async () => new Response('segredo', { status: 429 }), 429],
    [async () => new Response(null), 502],
    [async () => new Response('{"text":"Obrigado."}'.padEnd(65_537)), 502],
    [async () => Response.json({ text: 42 }), 422],
    [async () => Response.json({ text: null }), 422],
    [async () => Response.json({ text: ' ' }), 422],
    [async () => Response.json({ text: 'x'.repeat(2401) }), 422]
  ]) {
    const solicitacao = randomUUID();
    chamadas.mock.mockImplementationOnce(resposta);
    await lerErro(await postarAudio(env, { solicitacao }), status, consumida);
    await lerErro(await postarAudio(env, { solicitacao }), 409);
  }
  assert.equal(chamadas.mock.callCount(), reservas().length);
});

test('o prazo do provedor cancela tanto o fetch quanto a leitura da resposta', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  let expirar;
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    assert.equal(ms, 20_000);
    expirar = fn;
    return 'timer-do-provedor';
  });
  const limpar = t.mock.method(globalThis, 'clearTimeout', id => assert.equal(id, 'timer-do-provedor'));

  const abortar = (signal, rejeitar) => {
    signal.addEventListener('abort', () => rejeitar(signal.reason), { once: true });
    queueMicrotask(expirar);
  };
  for (const mock of [
    async (_, { signal }) => new Promise((_, reject) => abortar(signal, reject)),
    async (_, { signal }) => new Response(new ReadableStream({ start(c) { abortar(signal, e => c.error(e)); } })),
    async (_, { signal }) => new Response(new ReadableStream({ start(c) { abortar(signal, e => c.error(e)); } }),
      { status: 429 })
  ]) {
    const solicitacao = randomUUID();
    chamadas.mock.mockImplementationOnce(mock);
    await lerErro(await postarAudio(env, { solicitacao }), 504, consumida);
    await lerErro(await postarAudio(env, { solicitacao }), 409);
    assert.deepEqual(console.warn.mock.calls.at(-1).arguments, ['charles_ia', 'transcricao', 'timeout']);
  }
  assert.equal(chamadas.mock.callCount(), 3);
  assert.equal(reservas().length, 3);
  assert.equal(limpar.mock.callCount(), 3);
});

test('cancelamento antes e depois da reserva, durante e depois da leitura, nunca repete o envio', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  const antes = new AbortController();
  antes.abort();
  await lerErro(await postarAudio(env, { signal: antes.signal }), 499);
  assert.deepEqual(reservas(), []);

  const depois = new AbortController();
  const batch = env.DB.batch;
  env.DB.batch = async args => {
    const resultado = await batch(args);
    depois.abort();
    return resultado;
  };
  const solicitacao = randomUUID();
  await lerErro(await postarAudio(env, { solicitacao, signal: depois.signal }), 499, consumida);
  await lerErro(await postarAudio(env, { solicitacao }), 409);
  env.DB.batch = batch;
  assert.equal(reservas().length, 1);
  assert.equal(chamadas.mock.callCount(), 0);

  for (const concluir of [false, true]) {
    const durante = new AbortController();
    chamadas.mock.mockImplementationOnce(async (_, { signal }) => {
      durante.abort();
      if (!concluir) {
        assert.equal(signal.aborted, true);
        throw signal.reason;
      }
      return Response.json({ text: 'A resposta já foi lida.' });
    });
    const solicitacao = randomUUID();
    await lerErro(await postarAudio(env, { solicitacao, signal: durante.signal }), 499, consumida);
    await lerErro(await postarAudio(env, { solicitacao }), 409);
  }
  assert.equal(reservas().length, 3);
  assert.equal(chamadas.mock.callCount(), 2);
});

test('todo erro posterior à reserva leva o cabeçalho, e o reenvio da mesma chave recebe 409 sem ele', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  let expirar;
  t.mock.method(globalThis, 'setTimeout', fn => { expirar = fn; });
  t.mock.method(globalThis, 'clearTimeout', () => {});
  const remota = status => async () => Response.json({ error: {} }, { status });
  const ateAbortar = agir => async (_, { signal }) => new Promise((_, rejeitar) => {
    signal.addEventListener('abort', () => rejeitar(signal.reason), { once: true });
    agir();
  });
  const saida = new AbortController();
  const casos = [
    ['limite do provedor', 429, 'O serviço atingiu o limite de envios.', remota(429)],
    ['provedor indisponível', 503, 'A transcrição está indisponível. Você pode escrever sua resposta.', remota(503)],
    ['demora informada pelo provedor', 504, 'A resposta demorou demais.', remota(504)],
    ['prazo de 20 s', 504, 'A resposta demorou demais.', ateAbortar(() => expirar())],
    ['falha do provedor', 502, 'Não consegui responder agora.', remota(500)],
    ['gravação sem texto', 422, 'Não encontrei uma resposta na gravação. Grave de novo ou escreva.',
      async () => Response.json({ text: ' ' })],
    ['envio cancelado', 499, 'Envio cancelado.', ateAbortar(() => saida.abort()), saida.signal]
  ];
  for (const [i, [nome, status, recado, responder, signal]] of casos.entries()) await t.test(nome, async () => {
    const solicitacao = randomUUID();
    chamadas.mock.mockImplementationOnce(responder);
    assert.equal(await lerErro(await postarAudio(env, { solicitacao, signal }), status, consumida), recado);
    assert.equal(reservas().length, i + 1);
    await lerErro(await postarAudio(env, { solicitacao }), 409);
    assert.equal(reservas().length, i + 1);
    assert.equal(chamadas.mock.callCount(), i + 1);
  });
});

test('sucesso, recusa antes da reserva e reserva incerta não levam o cabeçalho', async t => {
  const { env, contas, reservas } = await fixture(t, { porMinuto: 1 });
  const chamadas = simularProvedor(t);
  const antes = new AbortController();
  antes.abort();
  for (const [opcoes, status] of [
    [{ metodo: 'PUT' }, 405],
    [{ conta: contas[idAluna] }, 403],
    [{ headers: { 'x-charles-aviso': 'versao-antiga' } }, 403],
    [{ solicitacao: 'malformada' }, 400],
    [{ dados: wav(0) }, 400],
    [{ headers: { 'content-type': 'audio/webm' } }, 415],
    [{ dados: wav(480_001) }, 413],
    [{ signal: antes.signal }, 499]
  ]) await lerErro(await postarAudio(env, opcoes), status);
  await lerErro(await postarAudio({ ...env, contas, CHARLES_TRANSCRICAO: undefined }), 503);
  assert.deepEqual(reservas(), []);

  const consulta = await postarAudio(env, { metodo: 'GET' });
  assert.equal(consulta.headers.get('x-charles-reserva'), null);
  const solicitacao = randomUUID();
  const aceito = await postarAudio(env, { solicitacao });
  assert.equal(aceito.status, 200);
  assert.equal(aceito.headers.get('x-charles-reserva'), null);
  assert.deepEqual(await aceito.json(), { texto: 'Thank you.' });
  await lerErro(await postarAudio(env, { solicitacao }), 409);
  await lerErro(await postarAudio(env), 429);
  env.DB.batch = async () => { throw new Error('segredo'); };
  await lerErro(await postarAudio(env), 503);
  assert.equal(reservas().length, 1);
  assert.equal(chamadas.mock.callCount(), 1);
});
