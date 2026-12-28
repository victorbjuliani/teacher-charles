import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { professor } from '../worker/professor.js';

const origem = 'https://charles.example';
const url = origem + '/api/pratica';
const env = { ANTHROPIC_API_KEY: 'teste-local' };
const inicio = { tema: 'Quero marcar um café.', historico: [] };
const fala = {
  ingles: 'Are you free for coffee tomorrow?',
  traducao: 'Você está livre para um café amanhã?',
  dica: 'Use “How about” para sugerir outro dia.',
  exemplo: 'How about Friday?',
  sentido: 'Que tal sexta?'
};

function post(dados = inicio, headers = {}) {
  return new Request(url, {
    method: 'POST',
    headers: { origin: origem, 'content-type': 'application/json; charset=utf-8', ...headers },
    body: typeof dados === 'string' ? dados : JSON.stringify(dados)
  });
}

function modelo(dados = fala, motivo = 'end_turn') {
  return Response.json({
    stop_reason: motivo,
    content: [{ type: 'thinking' }, { type: 'text', text: JSON.stringify(dados) }]
  });
}

async function rejeita(resposta, status) {
  assert.equal(resposta.status, status);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  const dados = await resposta.json();
  assert.deepEqual(Object.keys(dados), ['erro']);
  assert.ok(dados.erro);
  assert.doesNotMatch(dados.erro, /teste-local|segredo/);
}

let chamadas;
beforeEach(t => {
  chamadas = t.mock.method(globalThis, 'fetch', async () => modelo());
});
afterEach(() => { chamadas = null; });

test('consulta de disponibilidade e falta de configuração não chamam o provedor', async () => {
  for (const config of [{}, { ANTHROPIC_API_KEY: ' ' }, env]) {
    const r = await professor(new Request(url), config);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await r.json(), { ativo: config === env });
  }
  await rejeita(await professor(post(), {}), 503);
  assert.equal(chamadas.mock.callCount(), 0);
});

test('envia o pedido inicial uma vez e devolve só os campos previstos', async () => {
  chamadas.mock.mockImplementation(async () => modelo({ ...fala, interno: 'segredo' }));
  const r = await professor(post(), env);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), fala);
  const [destino, config] = chamadas.mock.calls[0].arguments;
  assert.equal(destino, 'https://api.anthropic.com/v1/messages');
  assert.equal(config.headers['x-api-key'], env.ANTHROPIC_API_KEY);
  assert.equal(config.redirect, 'error');
  assert.doesNotMatch(config.body, /teste-local/);
  const body = JSON.parse(config.body);
  assert.equal(body.model, 'claude-sonnet-5-6');
  assert.deepEqual(body.messages, [{ role: 'user', content: inicio.tema }]);
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.deepEqual(body.output_config.format.schema.required, Object.keys(fala));
  assert.equal(body.output_config.format.schema.additionalProperties, false);
});

test('preserva os turnos e aceita substituir o modelo pelo ambiente', async () => {
  const historico = [
    { papel: 'aluna', texto: inicio.tema },
    { papel: 'charles', texto: fala.ingles },
    { papel: 'aluna', texto: fala.exemplo }
  ];
  const r = await professor(post({ ...inicio, historico }), { ...env, ANTHROPIC_MODEL: 'modelo-local' });
  assert.deepEqual(await r.json(), fala);
  const body = JSON.parse(chamadas.mock.calls[0].arguments[1].body);
  assert.equal(body.model, 'modelo-local');
  assert.deepEqual(body.messages, [
    { role: 'user', content: inicio.tema },
    { role: 'assistant', content: fala.ingles },
    { role: 'user', content: fala.exemplo }
  ]);
});

test('rejeita métodos, origens, tipos de conteúdo e tamanhos inválidos', async () => {
  const ausente = post();
  ausente.headers.delete('origin');
  for (const [req, status] of [
    [new Request(url, { method: 'PUT' }), 405],
    [ausente, 403],
    [post(inicio, { origin: 'https://charles.example.invalid' }), 403],
    [post(inicio, { 'content-type': 'text/plain' }), 415],
    [post(inicio, { 'content-length': '100000' }), 413],
    [post('á'.repeat(25_000)), 413],
    [post('{'), 400]
  ]) await rejeita(await professor(req, env), status);
  assert.equal(chamadas.mock.callCount(), 0);
});

test('limita o histórico e valida a última fala antes de chamar a API', async () => {
  const aluna = { papel: 'aluna', texto: 'a'.repeat(600) };
  const charles = { papel: 'charles', texto: 'Hi!' };
  const historico = Array.from({ length: 6 }, () => [charles, aluna]).flat();
  for (const dados of [
    null, {}, { tema: 'a' }, { ...inicio, tema: ' ' }, { ...inicio, tema: 'a'.repeat(401) },
    ...[[null], [charles], [aluna, ...historico], [{ papel: 'system', texto: 'oi' }],
      [{ ...aluna, texto: 42 }], [{ ...aluna, texto: '' }], [{ ...aluna, texto: aluna.texto + 'a' }]]
      .map(historico => ({ ...inicio, historico }))
  ]) await rejeita(await professor(post(dados), env), 400);
  assert.equal(chamadas.mock.callCount(), 0);
  assert.equal((await professor(post({ tema: 'a'.repeat(400), historico }), env)).status, 200);
});

test('filtra falhas do provedor, recusas e respostas incompletas', async () => {
  for (const [resultado, status] of [
    [new Response('segredo', { status: 401 }), 503],
    [new Response('segredo', { status: 429 }), 429],
    [new Response('segredo', { status: 500 }), 502],
    [new Response('segredo'), 502],
    [modelo(fala, 'refusal'), 422],
    [modelo(fala, 'max_tokens'), 502],
    [modelo({ ...fala, sentido: '' }), 502],
    [modelo({ ...fala, dica: 123 }), 502],
    [modelo({ ...fala, ingles: 'x'.repeat(601) }), 502]
  ]) {
    chamadas.mock.mockImplementationOnce(async () => resultado);
    await rejeita(await professor(post(), env), status);
  }
  chamadas.mock.mockImplementationOnce(async () => { throw new Error('segredo'); });
  await rejeita(await professor(post(), env), 502);
});

test('interrompe a chamada se o provedor demorar demais', async t => {
  t.mock.method(globalThis, 'setTimeout', fn => { queueMicrotask(fn); });
  chamadas.mock.mockImplementationOnce((_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  await rejeita(await professor(post(), env), 504);
});
