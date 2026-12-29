import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { converterWav, maxMs } from '../public/wav.js';
import { avisoTranscricao, enviar, fixture, lerErro, simularProvedor } from './servicos-fixture.mjs';

function pcm(...canais) {
  const ondas = canais.map(amostras => Float32Array.from(amostras));
  return { length: ondas[0].length, numberOfChannels: ondas.length, getChannelData: i => ondas[i] };
}

function simularDecodificador(t, decodificar) {
  const anterior = Object.getOwnPropertyDescriptor(globalThis, 'OfflineAudioContext');
  const contextos = [];
  const decodificacoes = [];
  Object.defineProperty(globalThis, 'OfflineAudioContext', { configurable: true, value: class {
    constructor(...args) {
      contextos.push(args);
    }

    async decodeAudioData(bytes) {
      decodificacoes.push(Buffer.from(bytes));
      return decodificar(bytes);
    }
  } });
  t.after(() => {
    if (anterior) Object.defineProperty(globalThis, 'OfflineAudioContext', anterior);
    else delete globalThis.OfflineAudioContext;
  });
  return { contextos, decodificacoes };
}

const converter = (audio = new Blob()) => converterWav(audio, new AbortController().signal);

test('codificação WAV PCM produz cabeçalho mono, 16 kHz, 16 bits e amostras LE', async t => {
  const { contextos, decodificacoes } = simularDecodificador(t,
    () => pcm([1, -1, .5, 1.3, -1.3], [0, -1, -.5, 1.3, -1.3]));
  const wav = await converter(new Blob(['teste']));
  assert.equal(wav.type, 'audio/wav');
  const bytes = Buffer.from(await wav.arrayBuffer());
  assert.deepEqual(contextos, [[1, 1, 16_000]]);
  assert.equal(decodificacoes[0].toString(), 'teste');
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt32LE(4), 46);
  assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(bytes.readUInt32LE(16), 16);
  assert.equal(bytes.readUInt16LE(20), 1);
  assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), 16_000);
  assert.equal(bytes.readUInt32LE(28), 32_000);
  assert.equal(bytes.readUInt16LE(32), 2);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.toString('ascii', 36, 40), 'data');
  assert.equal(bytes.readUInt32LE(40), 10);
  assert.deepEqual([44, 46, 48, 50, 52].map(i => bytes.readInt16LE(i)), [16_383, -32_768, 0, 32_767, -32_768]);
  assert.deepEqual(Buffer.from(await (await converter(new Blob(['teste']))).arrayBuffer()), bytes);
});

test('WAV nunca passa de 30 segundos e descarta as amostras após o limite', async t => {
  const longo = new Float32Array(480_016).fill(.02);
  longo[480_000] = .9;
  const { decodificacoes } = simularDecodificador(t, () => pcm(longo));
  const wav = await converter();
  assert.equal(maxMs, 30_000);
  assert.equal(wav.size, 960_044);
  const bytes = Buffer.from(await wav.arrayBuffer());
  assert.equal(bytes.readUInt32LE(40), 960_000);
  assert.equal(bytes.readInt16LE(960_042), 655);
  assert.equal(decodificacoes.length, 1);
});

test('WAV considera silêncio após baixar para mono', async t => {
  const casos = [
    ['canais em oposição', pcm([.5], [-.5])],
    ['zero quadros', pcm([])],
    ['volume abaixo do limiar', pcm([.009])]
  ];
  for (const [nome, ondas] of casos) await t.test(nome, async t => {
    simularDecodificador(t, () => ondas);
    assert.equal(await converter(), null);
  });
});

test('WAV mantém o áudio no limiar de silêncio', async t => {
  // A média de 0,25 em um de 25 canais e zero nos demais é exatamente 0,01.
  const canais = Array.from({ length: 25 }, (_, i) => [i === 0 ? .25 : 0]);
  simularDecodificador(t, () => pcm(...canais));
  const wav = await converter();
  assert.ok(wav instanceof Blob);
  assert.equal(Buffer.from(await wav.arrayBuffer()).readInt16LE(44), 327);
});

test('WAV preserva um pico negativo seguido por silêncio', async t => {
  simularDecodificador(t, () => pcm([-.015, 0]));
  const wav = await converter();
  assert.ok(wav instanceof Blob);
  const bytes = Buffer.from(await wav.arrayBuffer());
  assert.equal(bytes.readInt16LE(44), -491);
  assert.equal(bytes.readInt16LE(46), 0);
});

test('WAV propaga erros de leitura e decodificação', async t => {
  const erroDecode = new DOMException('Mídia inválida', 'EncodingError');
  const erroLeitura = new Error('Leitura interrompida');
  const { decodificacoes } = simularDecodificador(t, () => { throw erroDecode; });
  await assert.rejects(converter({ arrayBuffer: () => Promise.reject(erroLeitura) }), erroLeitura);
  assert.equal(decodificacoes.length, 0);
  await assert.rejects(converter(new Blob(['mídia inválida'])), erroDecode);
  assert.equal(decodificacoes.length, 1);
});

test('WAV desiste antes de decodificar quando o cancelamento precede a leitura', async t => {
  const { decodificacoes } = simularDecodificador(t, () => pcm([.1]));
  await assert.rejects(converterWav(new Blob(['antes']), AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(decodificacoes.length, 0);
});

test('WAV desiste se o cancelamento ocorre durante a decodificação', async t => {
  const espera = Promise.withResolvers();
  const { decodificacoes } = simularDecodificador(t, () => espera.promise);
  const controle = new AbortController();
  const atrasado = converterWav(new Blob(['depois']), controle.signal);
  await setImmediate();
  assert.equal(decodificacoes.length, 1);
  controle.abort();
  espera.resolve(pcm([.1]));
  await assert.rejects(atrasado, { name: 'AbortError' });
});

function simularTom(t, quantidade) {
  const ciclo = [.5, 0, -.5, 0];
  simularDecodificador(t, () => pcm(Float32Array.from({ length: quantidade }, (_, i) => ciclo[i % ciclo.length])));
}

for (const [quadros, tamanho] of [[1600, 3244], [480_000, 960_044]]) {
  test(`Worker aceita WAV convertido de ${tamanho} bytes e reserva uma vez por envio`, async t => {
    const { env, reservas } = await fixture(t);
    simularTom(t, quadros);
    const wav = await converter();
    const dados = Buffer.from(await wav.arrayBuffer());
    assert.equal(dados.length, tamanho);
    assert.deepEqual([44, 46, 48, 50].map(i => dados.readInt16LE(i)), [16_383, 0, -16_384, 0]);

    const rota = 'transcricao';
    const solicitacao = randomUUID();
    const chamadas = simularProvedor(t, async (destino, config) => {
      assert.equal(destino, 'https://api.openai.com/v1/audio/transcriptions');
      const arquivo = config.body.get('file');
      assert.equal(arquivo.type, 'audio/wav');
      assert.deepEqual(Buffer.from(await arquivo.arrayBuffer()), dados);
      const [reserva] = reservas();
      assert.equal(reserva.operacao, solicitacao);
      assert.equal(reserva.servico, rota);
      assert.equal(reserva.versao_aviso, avisoTranscricao.versaoAviso);
      return Response.json({ text: 'Thank you.' });
    });

    const aviso = await enviar(env, { rota, metodo: 'GET' });
    assert.equal(aviso.status, 200);
    const metadados = await aviso.json();
    assert.deepEqual(metadados, { ativo: true, ...avisoTranscricao, maxMs });
    assert.equal(chamadas.mock.callCount(), 0);
    assert.deepEqual(reservas(), []);

    const opcoes = {
      rota, dados, solicitacao,
      headers: { 'content-type': wav.type, 'x-charles-aviso': metadados.versaoAviso }
    };
    const enviado = await enviar(env, opcoes);
    assert.equal(chamadas.mock.callCount(), 1);
    await chamadas.mock.calls[0].result;
    assert.equal(enviado.status, 200);
    assert.deepEqual(await enviado.json(), { texto: 'Thank you.' });
    await lerErro(await enviar(env, opcoes), 409);
    assert.equal(chamadas.mock.callCount(), 1);
    assert.equal(reservas().length, 1);
  });
}

test('Worker recusa formato inválido, excesso de tamanho, aviso desatualizado e cancelamento antes da reserva', async t => {
  const { env, reservas } = await fixture(t);
  const chamadas = simularProvedor(t, async () => assert.fail('O Worker acionou o provedor para um envio recusado.'));
  simularTom(t, 480_000);
  const dados = Buffer.from(await (await converter()).arrayBuffer());
  const invalido = Buffer.from(dados);
  invalido.writeUInt16LE(2, 22);
  const longo = Buffer.concat([dados, Buffer.alloc(2)]);
  longo.writeUInt32LE(longo.length - 8, 4);
  longo.writeUInt32LE(longo.length - 44, 40);

  const rota = 'transcricao';
  await lerErro(await enviar(env, { rota, dados: invalido }), 400);
  await lerErro(await enviar(env, { rota, dados: longo }), 413);
  await lerErro(await enviar(env, { rota, dados, headers: { 'x-charles-aviso': 'versao-antiga' } }), 403);
  await lerErro(await enviar(env, { rota, dados, signal: AbortSignal.abort() }), 499);
  assert.equal(chamadas.mock.callCount(), 0);
  assert.deepEqual(reservas(), []);
});
