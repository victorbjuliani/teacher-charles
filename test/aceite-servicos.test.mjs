import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { avisoPratica, avisoPronuncia, avisosVazios, avisoTranscricao, configurarFixture, configPronuncia, consumida, lerErro,
  modeloCharles, modeloPronuncia, wav } from './servicos-fixture.mjs';
import { empacotarParaAceite, segredo } from './support/artefato-aceite.mjs';

const urlAnalise = 'https://api.openai.com/v1/responses';
const urlTranscricao = 'https://api.openai.com/v1/audio/transcriptions';
const avisos = { pratica: avisoPratica, transcricao: avisoTranscricao, pronuncia: avisoPronuncia };
const analiseAtiva = { ativo: true, ...avisoPronuncia, maxMs: 30_000 };
const analiseInativa = { ativo: false, ...avisosVazios, maxMs: 30_000 };
const transcricaoAtiva = { ativo: true, ...avisoTranscricao, maxMs: 30_000 };
const paginasDePiloto = /^\/(?:ensaio\.html|verificar\.(?:html|js)|piloto\/.+)$/;

test('aceite dos serviços de voz e texto no pacote', { timeout: 120_000 }, async t => {
  const normal = await empacotarParaAceite(t);
  const piloto = await empacotarParaAceite(t, { piloto: true });

  function preparar(t, { pacote = normal, cotas, analise = {} } = {}) {
    const base = pacote.abrir(t, configurarFixture(cotas));
    if (analise) base.env.CHARLES_PRONUNCIA = JSON.stringify({ ...configPronuncia, ...analise });
    const respostas = {
      [urlAnalise]: () => modeloPronuncia('Room thirteen, please.'),
      [urlTranscricao]: () => Response.json({ text: 'Thank you.' }),
      'https://api.anthropic.com/v1/messages': () => modeloCharles()
    };
    const chamadas = [];
    t.mock.method(console, 'warn', () => {});
    t.mock.method(globalThis, 'fetch', async destino => {
      chamadas.push(destino);
      return respostas[destino]();
    });
    const contas = {};
    async function enviar(rota, { papel = 'dona', dono = papel, headers = {}, chave = randomUUID() } = {}) {
      contas[dono] ??= (await (await base.requisitar('/api/conta', { papel: dono })).json()).conta;
      const servico = rota.split('?')[0], texto = servico === 'pratica';
      return base.requisitar('/api/' + rota, { papel, method: 'POST', headers: {
        'Content-Type': texto ? 'application/json' : 'audio/wav', 'Idempotency-Key': chave,
        'X-Charles-Aviso': avisos[servico].versaoAviso, 'X-Charles-Conta': contas[dono], ...headers
      }, body: texto ? JSON.stringify({ tema: 'Quero marcar um café.', historico: [] }) : wav() });
    }
    const ler = async (rota, papel = 'dona') => (await base.requisitar('/api/' + rota, { papel })).json();
    const reservas = () => base.sqlite.prepare('SELECT servico, reserva FROM charles_reservas_ia ORDER BY reserva DESC').all();
    return { base, respostas, chamadas, enviar, ler, reservas };
  }

  await t.test('só o pacote de piloto traz as páginas de ensaio, e o restante é igual', async t => {
    const extras = Object.keys(piloto.estaticos).filter(caminho => !Object.hasOwn(normal.estaticos, caminho));
    assert.ok(extras.includes('/ensaio.html') && extras.includes('/verificar.html'));
    assert.deepEqual(extras.filter(caminho => !paginasDePiloto.test(caminho)), []);
    assert.deepEqual(Object.keys(normal.estaticos).filter(caminho => paginasDePiloto.test(caminho)), []);
    const { requisitar } = piloto.abrir(t), site = normal.abrir(t);
    for (const caminho of extras) {
      const resposta = await requisitar(caminho);
      assert.equal(resposta.status, 200, caminho);
      assert.equal(segredo.test(await resposta.text()), false, caminho);
      assert.equal((await site.requisitar(caminho)).status, 404, caminho);
    }
    for (const [caminho, arquivo] of Object.entries(normal.estaticos)) {
      assert.deepEqual(piloto.estaticos[caminho], arquivo, caminho);
    }
  });

  await t.test('a análise de clareza segue a configuração, o pacote e o endereço de ensaio', async t => {
    const casos = [
      ['sem configuração', { analise: null }, '', false],
      ['sem configuração, no ensaio', { analise: null, pacote: piloto }, '?ensaio=1', false],
      ['piloto no pacote normal', { analise: { modo: 'piloto' } }, '', false],
      ['piloto no pacote normal, com o marcador', { analise: { modo: 'piloto' } }, '?ensaio=1', false],
      ['piloto no pacote de piloto, fora do ensaio', { analise: { modo: 'piloto' }, pacote: piloto }, '', false],
      ['piloto no ensaio', { analise: { modo: 'piloto' }, pacote: piloto }, '?ensaio=1', true],
      ['ativo no pacote normal', {}, '', true],
      ['modo desconhecido', { analise: { modo: 'teste' } }, '', false],
      ['aviso igual ao da transcrição', { analise: { versaoAviso: avisoTranscricao.versaoAviso } }, '', false]
    ];
    for (const [nome, opcoes, marcador, ativa] of casos) await t.test(nome, async t => {
      const { chamadas, enviar, ler, reservas } = preparar(t, opcoes);
      assert.deepEqual(await ler('pronuncia' + marcador), ativa ? analiseAtiva : analiseInativa);
      assert.deepEqual(await ler('transcricao' + marcador),
        ativa ? { ...transcricaoAtiva, pronuncia: analiseAtiva } : transcricaoAtiva);
      const resposta = await enviar('pronuncia' + marcador);
      if (ativa) {
        assert.deepEqual(await resposta.json(), { texto: 'Room thirteen, please.', pronuncia: { tipo: 'clara' } });
      } else await lerErro(resposta, 503);
      assert.deepEqual(chamadas, ativa ? [urlAnalise] : []);
      assert.equal(reservas().length, ativa ? 1 : 0);
      assert.deepEqual(await (await enviar('transcricao')).json(), { texto: 'Thank you.' },
        'A transcrição simples continua sem a análise');
    });
  });

  await t.test('os três avisos são próprios e cada envio exige sessão, origem, conta e aviso atuais', async t => {
    const { base, chamadas, enviar, ler, reservas } = preparar(t);
    for (const [rota, aviso] of Object.entries(avisos)) {
      const lido = await ler(rota);
      assert.deepEqual([lido.processador, lido.finalidade, lido.versaoAviso],
        [aviso.processador, aviso.finalidade, aviso.versaoAviso]);
      assert.equal((await base.requisitar('/api/' + rota)).status, 401);
      await lerErro(await enviar(rota, { papel: '', dono: 'dona' }), 401);
      await lerErro(await enviar(rota, { papel: 'aluna', dono: 'dona' }), 403);
      await lerErro(await enviar(rota, { headers: { origin: 'https://outro.example' } }), 403);
      for (const outro of Object.keys(avisos).filter(nome => nome !== rota)) {
        await lerErro(await enviar(rota, { headers: { 'X-Charles-Aviso': avisos[outro].versaoAviso } }), 403);
      }
    }
    assert.equal(new Set(Object.values(avisos).map(({ versaoAviso }) => versaoAviso)).size, 3);
    assert.deepEqual([chamadas, reservas()], [[], []]);
  });

  await t.test('o teto soma os três serviços e as duas contas e continua depois de reiniciar', async t => {
    const { base, chamadas, enviar, reservas } = preparar(t, { cotas: { vitalicioGlobal: 199_500 } });
    const chave = randomUUID();
    assert.equal((await enviar('pratica')).status, 200);
    assert.equal((await enviar('pronuncia', { papel: 'aluna', chave })).status, 200);
    await lerErro(await enviar('pronuncia', { papel: 'aluna', chave }), 409);
    await lerErro(await enviar('pronuncia', { papel: 'aluna' }), 429);
    assert.equal((await enviar('transcricao')).status, 200);
    const gastas = [['pratica', 130_000], ['pronuncia', 65_000], ['transcricao', 4500]];
    base.usarWorker(await normal.reiniciar());
    for (const rota of Object.keys(avisos)) {
      for (const papel of ['dona', 'aluna']) await lerErro(await enviar(rota, { papel }), 429);
    }
    assert.deepEqual(reservas().map(({ servico, reserva }) => [servico, reserva]), gastas);
    assert.equal(chamadas.length, 3);
  });

  await t.test('uma falha da análise não repete o envio e deixa a transcrição e a conta funcionando', async t => {
    const { chamadas, enviar, ler, reservas, respostas } = preparar(t);
    for (const [status, esperado] of [[401, 503], [429, 429], [500, 502], [503, 503], [504, 504]]) {
      respostas[urlAnalise] = () => Response.json({ error: { message: 'segredo do provedor' } }, { status });
      await lerErro(await enviar('pronuncia'), esperado, consumida);
    }
    respostas[urlAnalise] = () => { throw new TypeError('Rede indisponível'); };
    await lerErro(await enviar('pronuncia'), 502, consumida);
    assert.equal(chamadas.length, 6);
    assert.equal(reservas().length, 6, 'Cada tentativa consome a própria reserva');
    assert.deepEqual(await (await enviar('transcricao')).json(), { texto: 'Thank you.' });
    assert.deepEqual((await ler('conta')).dados, {});
  });

  await t.test('retirar cada configuração desliga só o seu serviço, e sem chaves nada sai', async t => {
    const { base, chamadas, enviar, ler } = preparar(t);
    const ativos = async () => Object.fromEntries(await Promise.all(Object.keys(avisos)
      .map(async rota => [rota, (await ler(rota)).ativo])));
    assert.deepEqual(await ativos(), { pratica: true, transcricao: true, pronuncia: true });
    const { env } = base, completa = { ...env };
    const alternativas = { pratica: /conversas guiadas/i, transcricao: /escrever/, pronuncia: /transcrever a gravação ou escrever/ };
    for (const [variavel, restantes] of [
      ['CHARLES_PRONUNCIA', { pratica: true, transcricao: true, pronuncia: false }],
      ['CHARLES_TRANSCRICAO', { pratica: true, transcricao: false, pronuncia: false }],
      ['CHARLES_PRATICA', { pratica: false, transcricao: true, pronuncia: true }],
      ['OPENAI_API_KEY', { pratica: true, transcricao: false, pronuncia: false }],
      ['ANTHROPIC_API_KEY', { pratica: false, transcricao: true, pronuncia: true }],
      ['CHARLES_IA_LIMITES', { pratica: false, transcricao: false, pronuncia: false }]
    ]) {
      delete env[variavel];
      assert.deepEqual(await ativos(), restantes, variavel);
      for (const [rota, ativo] of Object.entries(restantes)) {
        if (!ativo) assert.match(await lerErro(await enviar(rota), 503), alternativas[rota], 'A recusa indica outra saída');
      }
      Object.assign(env, completa);
    }
    assert.deepEqual(chamadas, []);
    assert.equal((await ler('conta')).revisao, 0);
  });
});
