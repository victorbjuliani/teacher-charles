import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consumida, enviar, fixture, historicoCompleto, inicio, lerErro, modeloCharles, fala, origem, simularProvedor } from './servicos-fixture.mjs';

test('envia somente tema e turnos necessários ao Sonnet 5.6 e retorna os cinco campos', async t => {
  const { env } = await fixture(t);
  const chamadas = simularProvedor(t, async () => modeloCharles({ ...fala, interno: 'segredo' }));
  const resposta = await enviar(env, { dados: { ...inicio, conta: 'privado' } });
  assert.deepEqual(await resposta.json(), fala);
  assert.equal(chamadas.mock.callCount(), 1);
  const [destino, config] = chamadas.mock.calls[0].arguments;
  assert.equal(destino, 'https://api.anthropic.com/v1/messages');
  assert.equal(config.headers['x-api-key'], env.ANTHROPIC_API_KEY);
  assert.equal(config.headers['Content-Type'], 'application/json');
  assert.equal(config.headers['anthropic-version'], '2026-10-21');
  assert.equal(config.method, 'POST');
  assert.equal(config.redirect, 'manual');
  assert.doesNotMatch(config.body, /privado|teste-local/);
  const body = JSON.parse(config.body);
  assert.equal(body.model, 'claude-sonnet-5-6');
  assert.equal(body.max_tokens, 1024);
  assert.deepEqual(body.messages, [{ role: 'user', content: inicio.tema }]);
  assert.equal(body.output_config.effort, 'low');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.deepEqual(body.output_config.format.schema.required, Object.keys(fala));
  assert.equal(body.output_config.format.schema.additionalProperties, false);
  assert.match(body.system, /tema for amplo, pergunte/);
  assert.match(body.system, /sentido de uma expressão, explique/);
  assert.match(body.system, /acompanhe mudanças de assunto/);
  assert.match(body.system, /seis respostas, mantenha a conversa aberta/);
});

test('mantém as 12 últimas falas alternadas e começa sempre pelo tema', async t => {
  const { env } = await fixture(t);
  const chamadas = simularProvedor(t);
  const resposta = await enviar(env, { dados: { tema: 'ã'.repeat(400), historico: historicoCompleto } });
  assert.equal(resposta.status, 200);
  const body = JSON.parse(chamadas.mock.calls[0].arguments[1].body);
  assert.deepEqual(body.messages, [
    { role: 'user', content: 'ã'.repeat(400) },
    ...Array.from({ length: 6 }, () => [
      { role: 'assistant', content: 'Hi!' }, { role: 'user', content: 'a'.repeat(600) }
    ]).flat()
  ]);
});

test('valida tema, alternância, limite e texto de cada turno antes de reservar', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  const [charles, aluna] = historicoCompleto;
  for (const dados of [
    null, {}, { tema: 'a' }, { ...inicio, tema: 42 }, { ...inicio, tema: '' },
    { ...inicio, tema: ' ' }, { ...inicio, tema: 'a'.repeat(401) },
    ...[[charles, aluna, charles], [aluna, charles, aluna], [charles, charles], [aluna, aluna],
      [charles, null], [...historicoCompleto, charles, aluna], [charles, { papel: 'system', texto: 'oi' }],
      [charles, { ...aluna, texto: 42 }], [charles, { ...aluna, texto: '' }],
      [charles, { ...aluna, texto: '  ' }], [charles, { ...aluna, texto: aluna.texto + 'a' }]
    ].map(historico => ({ ...inicio, historico }))
  ]) {
    await lerErro(await enviar(env, { dados }), 400);
  }
  const invalido = await enviar(env, { dados: { ...inicio, historico: { length: 0 } } });
  assert.match(await lerErro(invalido, 400), /Confira as falas/);
  const semTema = await enviar(env, { dados: null });
  assert.match(await lerErro(semTema, 400), /Conte em até 400/);
  assert.equal(chamadas.mock.callCount(), 0);
  assert.deepEqual(reservas(), []);
});

test('rejeita tipo, codificação e JSON inválido, inclusive corpo e saída serializada longos', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t);
  const controles = '\u0001'.repeat(600);
  const historicoPesado = historicoCompleto.map(turno => ({ ...turno, texto: controles + 'x' }));
  const historicoNoLimite = historicoPesado.map(turno => ({ ...turno, texto: turno.texto.slice(1) }));
  for (const [opcoes, status] of [
    [{ headers: { 'content-type': 'text/plain' } }, 415],
    [{ headers: { 'content-type': undefined } }, 415],
    [{ headers: { 'content-length': '49153' } }, 413],
    [{ dados: 'á'.repeat(24_577) }, 413],
    [{ dados: Buffer.concat([Buffer.from('{"tema":"'), Buffer.from([0xc0, 0xaf]),
      Buffer.from('","historico":[]}')]) }, 400],
    [{ dados: '{' }, 400],
    [{ corpo: null }, 400],
    [{ dados: { tema: 'm', historico: historicoPesado } }, 400],
    [{ dados: { tema: '\u0001'.repeat(400), historico: historicoNoLimite } }, 413],
    [{ dados: { tema: '\u0001'.repeat(400), historico: historicoCompleto.map(turno => ({
      ...turno, texto: '\u0001'.repeat(220) + '愛'.repeat(380)
    })) } }, 413],
    [{ headers: { origin: origem + '.invalido' } }, 403]
  ]) {
    await lerErro(await enviar(env, opcoes), status);
  }
  assert.equal(chamadas.mock.callCount(), 0);
  assert.deepEqual(reservas(), []);
});

test('descarta recusas e saídas incompletas da prática, sem mostrar a resposta do provedor', async t => {
  const { env } = await fixture(t);
  const chamadas = simularProvedor(t);
  for (const [resultado, status] of [
    [new Response('segredo'), 502],
    [modeloCharles(fala, 'refusal'), 422],
    [modeloCharles(fala, 'max_tokens'), 502],
    [modeloCharles(fala, 'schema_enforcement_failed'), 502],
    [modeloCharles({ ...fala, sentido: '' }), 502],
    [modeloCharles({ ...fala, dica: 123 }), 502],
    [modeloCharles({ ...fala, ingles: 'x'.repeat(601) }), 502]
  ]) {
    chamadas.mock.mockImplementationOnce(async () => resultado);
    await lerErro(await enviar(env), status, consumida);
  }
  chamadas.mock.mockImplementationOnce(async () => Response.json({
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: 'rascunho segredo' }, { type: 'text', text: JSON.stringify(fala) }]
  }));
  assert.deepEqual(await (await enviar(env)).json(), fala);
});
