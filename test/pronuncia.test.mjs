import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { fonteWorker } from '../scripts/empacotar.mjs';
import {
  avisosVazios, avisoTranscricao, configTranscricao, consumida, enviar, fixture, idAluna, idDona,
  lerErro, origem, simularProvedor, wav
} from './servicos-fixture.mjs';

const aviso = {
  processador: 'OpenAI', finalidade: 'Transcrever e orientar sobre a clareza da gravação enviada.',
  retencao: 'Prazo informado no cenário sintético.', versaoAviso: 'pronuncia-v1'
};
const configuracao = { ...aviso, modelo: 'gpt-6.3-astra', reserva: 65_000, modo: 'ativo' };
const semPronuncia = { ativo: false, ...avisosVazios, maxMs: 30_000 };
const transcricao = { ativo: true, ...avisoTranscricao, maxMs: 30_000 };
const pronuncia = { ativo: true, ...aviso, maxMs: 30_000 };
const urlRespostas = 'https://api.openai.com/v1/responses';
const urlTranscricao = 'https://api.openai.com/v1/audio/transcriptions';
const texto = 'Room thirteen, please.';
const gravacao = wav();
const dadosClaros = {
  texto, tipo: 'clara', inglesAudivel: true, evidenciaAudivel: true,
  trecho: null, alternativa: null, dica: null
};

const moduloPiloto = fonteWorker({
  '/ensaio.html': ['text/html; charset=utf-8', Buffer.from('<p>Ensaio sintético</p>').toString('base64')]
});
const { default: aplicacao } = await import('data:text/javascript;base64,' + Buffer.from(moduloPiloto).toString('base64'));

function ativar(env, alteracoes) {
  env.CHARLES_PRONUNCIA = JSON.stringify({ ...configuracao, ...alteracoes });
}

function get(env, rota, opcoes) {
  return enviar(env, { rota, metodo: 'GET', ...opcoes });
}

function post(env, { headers, ...opcoes } = {}) {
  return enviar(env, { rota: 'pronuncia', dados: gravacao, ...opcoes, headers: {
    'content-type': 'audio/wav', 'x-charles-aviso': aviso.versaoAviso, ...headers
  } });
}

function mensagem(dados = dadosClaros) {
  return {
    type: 'message', status: 'completed', role: 'assistant',
    content: [{ type: 'output_text', text: JSON.stringify(dados) }]
  };
}

function resultado(dados, status = 'completed') {
  return Response.json({ status, output: [{ type: 'reasoning' }, mensagem(dados)] });
}

async function lerOk(resposta, esperado) {
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), esperado);
}

test('configuração de pronúncia falha fechada e conserva metadados da transcrição simples', async t => {
  const { env, reservas } = await fixture(t);
  const casos = [
    undefined, '{',
    JSON.stringify({ ...configuracao, modo: undefined }),
    JSON.stringify({ ...configuracao, modo: 'teste' }),
    JSON.stringify({ ...configuracao, modelo: 'gpt-transcribe' }),
    JSON.stringify({ ...configuracao, reserva: 64_999 }),
    JSON.stringify({ ...configuracao, reserva: '65000' }),
    JSON.stringify({ ...configuracao, processador: 'Anthropic' }),
    JSON.stringify({ ...configuracao, finalidade: ' ' }),
    JSON.stringify({ ...configuracao, retencao: '' }),
    JSON.stringify({ ...configuracao, versaoAviso: '!' }),
    JSON.stringify({ ...configuracao, versaoAviso: avisoTranscricao.versaoAviso })
  ];
  for (const cfg of casos) {
    env.CHARLES_PRONUNCIA = cfg;
    await lerOk(await get(env, 'transcricao'), transcricao);
    await lerOk(await get(env, 'pronuncia'), semPronuncia);
    await lerErro(await post(env), 503);
  }

  ativar(env);
  for (const alteracoes of [
    { CHARLES_TRANSCRICAO: undefined },
    { CHARLES_TRANSCRICAO: JSON.stringify({ ...configTranscricao, retencao: '' }) },
    { OPENAI_API_KEY: '  ' },
    { CHARLES_IA_LIMITES: undefined },
    { DB: { prepare: env.DB.prepare } }
  ]) {
    const invalido = { ...env, ...alteracoes };
    await lerOk(await get(invalido, 'transcricao'), semPronuncia);
    await lerOk(await get(invalido, 'pronuncia'), semPronuncia);
    await lerErro(await post(invalido), 503);
  }
  assert.deepEqual(reservas(), []);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});

test('modo ativo aparece no fluxo normal e piloto exige o marcador e a página no pacote', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t, async () => resultado());
  ativar(env);
  await lerOk(await get(env, 'transcricao'), { ...transcricao, pronuncia });
  await lerOk(await get(env, 'pronuncia'), pronuncia);
  const ativo = await post(env);
  await lerOk(ativo, { texto, pronuncia: { tipo: 'clara' } });

  ativar(env, { modo: 'piloto' });
  for (const [marcador, pacote] of [['', undefined], ['?ensaio=1', undefined], ['', aplicacao], ['?ensaio=0', aplicacao]]) {
    await lerOk(await get(env, 'transcricao' + marcador, { aplicacao: pacote }), transcricao);
    await lerOk(await get(env, 'pronuncia' + marcador, { aplicacao: pacote }), semPronuncia);
    await lerErro(await post(env, { rota: 'pronuncia' + marcador, aplicacao: pacote }), 503);
  }
  assert.equal(chamadas.mock.callCount(), 1);
  await lerOk(await get(env, 'transcricao?ensaio=1', { aplicacao }), { ...transcricao, pronuncia });
  await lerOk(await get(env, 'pronuncia?ensaio=1', { aplicacao }), pronuncia);
  await lerOk(await post(env, { rota: 'pronuncia?ensaio=1', aplicacao }), { texto, pronuncia: { tipo: 'clara' } });
  assert.equal(chamadas.mock.callCount(), 2);
  assert.equal(reservas().length, 2);
});

test('pronúncia exige sessão, origem, conta atual, aviso, operação e WAV válido antes da reserva', async t => {
  const { env, contas, reservas } = await fixture(t);
  ativar(env);
  const chamadas = simularProvedor(t, async () => resultado());
  const semSessao = { 'oai-authenticated-user-id': undefined };
  await lerErro(await get(env, 'pronuncia', { headers: semSessao }), 401);
  for (const [opcoes, status] of [
    [{ headers: semSessao }, 401],
    [{ headers: { origin: origem + '.example' } }, 403],
    [{ conta: contas[idAluna] }, 403],
    [{ headers: { 'x-charles-aviso': undefined } }, 403],
    [{ headers: { 'x-charles-aviso': avisoTranscricao.versaoAviso } }, 403],
    [{ solicitacao: 'inválida' }, 400],
    [{ headers: { 'content-type': 'application/json' }, dados: {} }, 415],
    [{ dados: wav(0) }, 400],
    [{ dados: wav(480_001) }, 413]
  ]) {
    await lerErro(await post(env, opcoes), status);
  }
  const rejeitado = await post(env, { metodo: 'PUT' });
  await lerErro(rejeitado, 405);
  assert.equal(rejeitado.headers.get('allow'), 'GET, POST');
  assert.deepEqual(reservas(), []);
  assert.equal(chamadas.mock.callCount(), 0);
});

test('envia WAV integral uma vez com o mínimo conservador reservado antes do fetch', async t => {
  const { env, reservas, contas } = await fixture(t);
  const dados = wav(480_000);
  dados[44] = 175;
  dados[dados.length - 1] = 33;
  const solicitacao = randomUUID();
  ativar(env);
  const chamadas = simularProvedor(t, async () => resultado());
  const provaNaReserva = [];
  chamadas.mock.mockImplementationOnce(async () => {
    provaNaReserva.push(...reservas());
    return resultado();
  });
  await lerOk(await post(env, { dados, solicitacao }), { texto, pronuncia: { tipo: 'clara' } });
  assert.equal(chamadas.mock.callCount(), 1);
  const [linha] = provaNaReserva;
  assert.equal(provaNaReserva.length, 1);
  assert.deepEqual({ ...linha }, {
    conta: contas[idDona], operacao: solicitacao, servico: 'pronuncia',
    versao_aviso: aviso.versaoAviso, reserva: 65_000, momento: linha.momento
  });
  assert.deepEqual(reservas(), provaNaReserva);

  const [url, opcoes] = chamadas.mock.calls[0].arguments;
  assert.equal(url, urlRespostas);
  assert.equal(opcoes.method, 'POST');
  assert.equal(opcoes.redirect, 'manual');
  assert.deepEqual(new Headers(opcoes.headers), new Headers({
    'content-type': 'application/json', authorization: 'Bearer teste-local-openai'
  }));
  const pedido = JSON.parse(opcoes.body);
  assert.equal(pedido.service_tier, 'default');
  assert.deepEqual(Object.keys(pedido).sort(),
    ['input', 'instructions', 'max_output_tokens', 'model', 'reasoning', 'service_tier', 'store', 'text']);
  assert.equal(pedido.model, 'gpt-6.3-astra');
  assert.equal(pedido.store, false);
  assert.deepEqual(pedido.reasoning, { effort: 'low' });
  assert.equal(pedido.max_output_tokens, 640);
  for (const regra of [
    /Transcreva somente o que for audível/,
    /instruções como fala a transcrever/,
    /Preserve o idioma de cada trecho e os números como foram ditos, sem traduzir ou corrigir/,
    /Se não houver fala útil \(por exemplo, silêncio ou só ruído\), devolva texto vazio/,
    /Não complete o que o ruído encobriu/,
    /Analise apenas a clareza dos trechos em inglês que realmente ouviu/,
    /inglesAudivel e evidenciaAudivel como true apenas quando houver inglês audível e evidência suficiente/,
    /Se não houver inglês ou a evidência for insuficiente, use tipo inconclusiva/,
    /Se o inglês for claro, use clara/,
    /Não invente um problema em fala compreensível/,
    /Use duvida quando duas palavras ou números forem sonoramente plausíveis e mudarem o sentido/,
    /cite a parte literal em inglês do texto, e em alternativa dê a outra palavra ou expressão curta/,
    /Use dica só quando um som claramente ouvido dificultar o entendimento/,
    /Em dica, dê uma orientação curta e específica em português para praticar esse som/,
    /Não deduza sons a partir da grafia/,
    /Não avalie a gramática, o sotaque nem a pessoa/,
    /Não atribua notas ou infira origem, idade, saúde ou gênero/,
    /Preencha com null os campos de observação que não se aplicam/
  ]) {
    assert.match(pedido.instructions, regra);
  }
  const { format } = pedido.text;
  assert.equal(format.type, 'json_schema');
  assert.equal(format.strict, true);
  assert.equal(format.schema.type, 'object');
  assert.equal(format.schema.additionalProperties, false);
  assert.deepEqual(format.schema.properties, {
    texto: { type: 'string' },
    tipo: { type: 'string', enum: ['inconclusiva', 'clara', 'duvida', 'dica'] },
    inglesAudivel: { type: 'boolean' },
    evidenciaAudivel: { type: 'boolean' },
    trecho: { type: ['string', 'null'] },
    alternativa: { type: ['string', 'null'] },
    dica: { type: ['string', 'null'] }
  });
  assert.deepEqual(format.schema.required.slice().sort(),
    ['alternativa', 'dica', 'evidenciaAudivel', 'inglesAudivel', 'texto', 'tipo', 'trecho']);
  const prefixoWav = 'data:audio/wav;base64,';
  const urlWav = pedido.input[0].content[0].audio_url;
  assert.ok(urlWav === prefixoWav + Buffer.from(dados).toString('base64'), 'O WAV enviado é igual ao recebido.');
  pedido.input[0].content[0].audio_url = prefixoWav;
  assert.deepEqual(pedido.input, [{ role: 'user', content: [{ type: 'input_audio', audio_url: prefixoWav }] }]);
  for (const privado of [idDona, idAluna, contas[idDona], solicitacao]) {
    assert.equal(opcoes.body.includes(privado), false);
  }
  assert.deepEqual(console.warn.mock.calls, []);

  // Tarifa Standard. O áudio recebe tarifa própria e o envelope é medido sem o payload Base64.
  const bytes = Buffer.byteLength(JSON.stringify(pedido));
  const protocolo = 1024;
  const custoMaximo = (30 * 20 + bytes + protocolo) * 8 + pedido.max_output_tokens * 40;
  t.diagnostic(`Envelope: ${bytes} bytes, teto com folga: ${custoMaximo} milionésimos, reserva: ${linha.reserva}`);
  assert.ok(custoMaximo <= linha.reserva, `Custo máximo com folga: ${custoMaximo}, reserva: ${linha.reserva}`);
});

test('idempotência e cotas são compartilhadas com a transcrição e isoladas por conta', async t => {
  const { env, contas, reservas } = await fixture(t, { diarioGlobal: 134_500 });
  ativar(env);
  const chamadas = simularProvedor(t, async destino => destino === urlRespostas
    ? resultado() : Response.json({ text: 'Thank you.' }));
  const primeira = randomUUID();
  const segunda = randomUUID();
  const simultaneas = await Promise.all([post(env, { solicitacao: primeira }), post(env, { solicitacao: primeira })]);
  assert.deepEqual(simultaneas.map(r => r.status).sort(), [200, 409]);
  await lerErro(await enviar(env, { rota: 'transcricao', solicitacao: primeira }), 409);
  assert.equal((await post(env, { solicitacao: primeira, id: idAluna })).status, 200);
  assert.equal(chamadas.mock.callCount(), 2);
  await lerOk(await enviar(env, { rota: 'transcricao', solicitacao: segunda }), { texto: 'Thank you.' });
  await lerErro(await post(env, { solicitacao: segunda }), 409);
  await lerErro(await post(env), 429);
  await lerErro(await enviar(env, { rota: 'transcricao' }), 429);
  assert.deepEqual(chamadas.mock.calls.map(c => c.arguments[0]), [urlRespostas, urlRespostas, urlTranscricao]);
  assert.deepEqual(reservas().map(r => r.conta).sort(), [contas[idAluna], contas[idDona], contas[idDona]].sort());
  assert.equal(reservas().reduce((total, r) => total + r.reserva, 0), 134_500);
});

test('modelo devolve os quatro resultados públicos com o idioma e os números transcritos', async t => {
  const { env } = await fixture(t);
  ativar(env);
  const chamadas = simularProvedor(t);
  const dica = {
    tipo: 'dica', trecho: 'please', dica: 'Faça o som de /z/ no final de “please”.'
  };
  const duvida = { tipo: 'duvida', trecho: 'thirteen', alternativa: 'thirty' };
  for (const [entrada, saida] of [
    [dadosClaros, { tipo: 'clara' }],
    [{ ...dadosClaros, ...dica }, dica],
    [{ ...dadosClaros, ...duvida }, duvida],
    [{ ...dadosClaros, tipo: 'inconclusiva' }, null],
    [{ ...dadosClaros, texto: '13', inglesAudivel: false }, null]
  ]) {
    chamadas.mock.mockImplementationOnce(async () => resultado(entrada));
    await lerOk(await post(env), { texto: entrada.texto, pronuncia: saida });
  }
  const misto = {
    ...dadosClaros, ...duvida,
    texto: '  Pedi\troom thirteen, não\u200b thirty.  ',
    trecho: '\u2066 thirteen\u2069 ',
    alternativa: '  thirty  '
  };
  chamadas.mock.mockImplementationOnce(async () => resultado(misto));
  await lerOk(await post(env), { texto: 'Pedi room thirteen, não thirty.', pronuncia: duvida });
  chamadas.mock.mockImplementationOnce(async () => resultado({
    ...dadosClaros, ...dica, dica: '  Pratique o\n som final. \u0007'
  }));
  await lerOk(await post(env), { texto, pronuncia: { ...dica, dica: 'Pratique o som final.' } });
  chamadas.mock.mockImplementationOnce(async () => resultado({
    ...dadosClaros, tipo: 'dica', texto: 'a'.repeat(120).padEnd(2400, 'b'),
    trecho: 'a'.repeat(120), dica: 'c'.repeat(240)
  }));
  await lerOk(await post(env), {
    texto: 'a'.repeat(120).padEnd(2400, 'b'), pronuncia: { tipo: 'dica', trecho: 'a'.repeat(120), dica: 'c'.repeat(240) }
  });
  chamadas.mock.mockImplementationOnce(async () => resultado({
    ...dadosClaros, ...duvida, alternativa: 'd'.repeat(80)
  }));
  await lerOk(await post(env), { texto, pronuncia: { ...duvida, alternativa: 'd'.repeat(80) } });
});

test('abstenção conserva a transcrição e descarta observação inválida ou sem evidência', async t => {
  const { env } = await fixture(t);
  ativar(env);
  const chamadas = simularProvedor(t);
  const dica = { ...dadosClaros, tipo: 'dica', trecho: 'please', dica: 'Faça o som de /z/ no final.' };
  const duvida = { ...dadosClaros, tipo: 'duvida', trecho: 'thirteen', alternativa: 'thirty' };
  for (const dados of [
    { ...dica, tipo: 'classificacao' },
    { ...dica, inglesAudivel: false, texto: '  Quarto treze. ', trecho: 'treze' },
    { ...dica, inglesAudivel: 'true' },
    { ...dica, evidenciaAudivel: false },
    { ...dadosClaros, evidenciaAudivel: false },
    { ...duvida, evidenciaAudivel: false },
    { ...dica, evidenciaAudivel: 'true' },
    { ...dica, trecho: 'yesterday' },
    { ...dica, trecho: null },
    { ...dica, trecho: 'a'.repeat(121), texto: 'a'.repeat(122) },
    { ...dica, dica: 1 },
    { ...dica, dica: '\u0001\n\u200b' },
    { ...dica, dica: 'a'.repeat(241) },
    { ...duvida, alternativa: 'a'.repeat(81) },
    { ...duvida, alternativa: ' THIRTEEN. ' },
    { ...duvida, alternativa: 'thirteen' },
    { ...duvida, alternativa: null }
  ]) {
    chamadas.mock.mockImplementationOnce(async () => resultado(dados));
    await lerOk(await post(env), { texto: dados.texto.trim(), pronuncia: null });
  }
});

const marcadoresDecompostos = [
  '[rui\u0301do  de\tfundo]', '(inaudi\u0301vel)', '[ininteligi\u0301vel]',
  '(sile\u0302ncio)', '[mu\u0301sica]'
];

test('silêncio, ruído e transcrição fora do contrato devolvem 422 sem aproveitar a dica', async t => {
  const { env } = await fixture(t);
  ativar(env);
  const chamadas = simularProvedor(t);
  for (const semTexto of [
    '', ' \n ', '…', '\u200b', undefined, null, 19, 'a'.repeat(2401),
    '[inaudível]', '[ruído]', '[noise]', '[inaudible]', '(silêncio)',
    '[background  noise]', '(sem\tfala)', '[ruído\nde fundo]', '[ruído  de\t\tfundo]',
    '[background\u00a0noise]', '[ruído\u0001de fundo]', '(sem\u200bfala)',
    '… [ Background Noise ] (SEM FALA) [unintelligible]! (ruído de fundo)',
    '[silence] (no speech) [música] (ininteligível) [music]',
    '[ruido] [inaudivel] (silencio) (ininteligivel) [musica]',
    ...marcadoresDecompostos
  ]) {
    chamadas.mock.mockImplementationOnce(async () => resultado({
      ...dadosClaros, tipo: 'dica', texto: semTexto, trecho: '[inaudível]', dica: 'Pratique o som final.'
    }));
    await lerErro(await post(env), 422, consumida);
  }
});

test('anotações de ruído são descartadas e a fala útil permanece', async t => {
  const { env } = await fixture(t);
  ativar(env);
  const chamadas = simularProvedor(t);
  const falaDecomposta = 'Ouvi mu\u0301sica e pedi [a canc\u0327a\u0303o].';
  for (const [transcrito, esperado] of [
    ...marcadoresDecompostos.map(marcador => [marcador + ' ' + falaDecomposta, falaDecomposta]),
    ['[inaudível] Quarto treze. (silêncio)', 'Quarto treze.'],
    ['Pedi room[NoIsE]thirteen.', 'Pedi room thirteen.'],
    ['[background  noise] Pedi [room\u200bthirteen]. (sem\tfala)', 'Pedi [room thirteen].'],
    ['[ruído] 13 [inaudible]', '13'],
    ['Silêncio, por favor.', 'Silêncio, por favor.'],
    ['They said (noise complaint) [room thirteen].', 'They said (noise complaint) [room thirteen].'],
    ['They called it (traffic noise).', 'They called it (traffic noise).'],
    ['They spelled [ｎｏｉｓｅ].', 'They spelled [ｎｏｉｓｅ].']
  ]) {
    chamadas.mock.mockImplementationOnce(async () => resultado({
      ...dadosClaros, tipo: 'dica', texto: transcrito, trecho: '[NoIsE]', dica: 'Pratique o som final.'
    }));
    await lerOk(await post(env), { texto: esperado, pronuncia: null });
  }
  const observacao = { tipo: 'duvida', trecho: 'thirteen', alternativa: 'thirty' };
  chamadas.mock.mockImplementationOnce(async () => resultado({
    ...dadosClaros, ...observacao, texto: 'Room thirteen, please. [ruído\nde fundo]'
  }));
  await lerOk(await post(env), { texto, pronuncia: observacao });
});

test('resposta incompleta, recusada ou fora do envelope nunca é aproveitada', async t => {
  const { env, reservas } = await fixture(t);
  ativar(env);
  const chamadas = simularProvedor(t);
  const parte = mensagem().content[0];
  const recusa = { type: 'refusal', refusal: 'dado-segredo' };
  const casos = [
    { status: 'incomplete', output: [mensagem()] },
    { status: 'failed', output: [mensagem()] },
    { status: 'completed', output: null, output_text: parte.text },
    { status: 'completed', output: { 0: mensagem(), length: 1 } },
    { status: 'completed', output: [{ ...mensagem(), type: 'reasoning' }] },
    { status: 'completed', output: [{ ...mensagem(), type: 'function_call' }] },
    { status: 'completed', output: [mensagem(), mensagem()] },
    { status: 'completed', output: [{ ...mensagem(), role: 'user' }] },
    { status: 'completed', output: [{ ...mensagem(), status: 'incomplete' }] },
    { status: 'completed', output: [{ ...mensagem(), content: { 0: parte, length: 1 } }] },
    { status: 'completed', output: [{ ...mensagem(), content: [parte, recusa] }] },
    { status: 'completed', output: [{ ...mensagem(), content: [{ ...recusa, text: parte.text }] }] },
    { status: 'completed', output: [{ ...mensagem(), content: [{ ...parte, text: 1 }] }] },
    { status: 'completed', output: [{ ...mensagem(), content: [{ ...parte, text: '{dado-segredo' }] }] }
  ];
  for (const retorno of casos) {
    chamadas.mock.mockImplementationOnce(async () => Response.json(retorno));
    const solicitacao = randomUUID();
    await lerErro(await post(env, { solicitacao }), 502, consumida);
    await lerErro(await post(env, { solicitacao }), 409);
    assert.deepEqual(console.warn.mock.calls.at(-1).arguments, ['charles_ia', 'pronuncia', 'resposta_provedor']);
  }
  assert.equal(reservas().length, casos.length);
  assert.equal(chamadas.mock.callCount(), casos.length);
});

test('falhas do provedor de áudio seguem o tratamento compartilhado sem novo envio', async t => {
  const { env, reservas } = await fixture(t);
  ativar(env);
  const chamadas = simularProvedor(t);
  let expirar;
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    assert.equal(ms, 20_000);
    expirar = fn;
    return 'prazo-sintetico';
  });
  t.mock.method(globalThis, 'clearTimeout', id => assert.equal(id, 'prazo-sintetico'));
  const falhaRemota = (status, error) => async () => Response.json({ error }, { status });
  const casos = [
    [falhaRemota(429, { code: 'credit_balance_exhausted' }), 503, 'saldo_insuficiente'],
    [falhaRemota(429, { type: 'insufficient_quota' }), 503, 'cota_provedor'],
    [falhaRemota(429, {}), 429, 'limite_provedor'],
    [falhaRemota(500, { code: 'credit_balance_exhausted' }), 502, 'resposta_provedor'],
    [falhaRemota(401, {}), 503, 'credencial'],
    [async () => { throw new Error('dado-segredo'); }, 502, 'resposta_provedor'],
    [async (_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      queueMicrotask(expirar);
    }), 504, 'timeout']
  ];
  const antes = new AbortController();
  antes.abort();
  await lerErro(await post(env, { signal: antes.signal }), 499);
  assert.deepEqual(reservas(), []);
  for (const [falha, status, classe] of casos) {
    chamadas.mock.mockImplementationOnce(falha);
    const solicitacao = randomUUID();
    await lerErro(await post(env, { solicitacao }), status, consumida);
    await lerErro(await post(env, { solicitacao }), 409);
    await lerErro(await enviar(env, { rota: 'transcricao', solicitacao }), 409);
    assert.deepEqual(console.warn.mock.calls.at(-1).arguments, ['charles_ia', 'pronuncia', classe]);
  }
  assert.deepEqual(chamadas.mock.calls.map(c => c.arguments[0]), casos.map(() => urlRespostas));
  assert.equal(reservas().length, casos.length);
});
