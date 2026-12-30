import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cenas as cenasDoProjeto } from '../public/cenas.js';
import { exemploDaEtapa as exemploDoProjeto } from '../public/exemplos.js';
import { avisoPratica, avisoTranscricao, configurarFixture, modeloCharles } from './servicos-fixture.mjs';
import { empacotarParaAceite, segredo } from './support/artefato-aceite.mjs';

// SHA-256 das gravações da versão anterior, de /audio/0.mp3 a /audio/26.mp3, como foram importadas.
const anteriores = [
  '740e3f260999726dfc0ebc7189818991f70ede515fe897f4f1a89a5fa01f2272',
  '76034c4b504089ef8c412cbf8187482e7c3fb389628ccfe771a0e4b61bf52fe9',
  '46359c1218b0a23dcd43c96d6f8e9013b648548ab936298185883b8a145de740',
  '8b0ce74a685bd94e2177a7b445405e35fa34dddc8d53b1d44aea06684d2b8c46',
  'cc730cb2edc8dfdc771f3d7ca1c22d58b5ae99ee4b2f2258f4159abaec80795e',
  'ab0542d65331560f46c89d0e0105cf5f96899aabc791081eb24d15e280e2bd88',
  '0febb7b77217a462a51f7fa8f7819a3caef38455e5ed483e522da34da9c8cc46',
  'a0bb2877c034a17f871b6368c39f55afea8546725fd5377f1018d95b0c3c7980',
  '44bbf83bde7971cbca8d5fe4bd230b53d34084d6aef46899c88a5bd333934084',
  '22c7bc6bd34fa405aae0fb587ca716687d9917538ac71c5ab6c4055b09289ec8',
  'e3c7640ef10120c80e49da216fdb5d716345c70015c95d29eef4ca63fcca8ed1',
  '792eff5fe53699cfe6223b870581da36dae9a41bc31fd2192ada2528d81b410b',
  '63931e1db4d7cdc4ec02a52da6d83fe875a3034518a5c6b260899716cbd6ea36',
  '60eabf6228a0a01f98d1931b90fb609e9e91cbac23c2936a65f239d6b81bb0be',
  '43d107ef712654f348a336d3c7c190c717ec881d464920659af02b6f3a0b1df6',
  'cfabd9028a51a6a98225a70803e43681a9175818793527fde78c4ef436e66895',
  '33977c92819c118a41fff516488c8f02045e92618f94d7cf0a14e24d16130e76',
  '5d578b5b697321f15173280b44b87a18fd3f9ca4fd1d49ad546e69c9db59c5b9',
  '301a0309322206fff25e3a925246ee98ac0f16e96b7f57952b03cec2d4810bcb',
  'ede186c6b1a72bdfa2d6583b6a58b555812f01fc1423821b1238661bdf54fdf2',
  '46b7b4ed786e69511882aee921a55dbd112f516d214d3bebd7becaf2170ec191',
  'c3802669c4967e99829e7df45d91f270a059547ef3054188c350246f482adfcd',
  '1c8a2ad570deb651a20c9508d062391af2e82f5e7adc5ff9deeec2cc49252f3a',
  '8f0cfb1ee3971c1bded40843e788f25a5be3df66d34ed55d0ffe9c7f57e71cb4',
  '0b3dd9d48a6c8e67aa7bdcdfb97693101dca8bb124ebf677684130302592887f',
  '51bae944fea551313601d22a6ca856c496d74c503799a00d04078222fd97578d',
  'c1cd6cd1c123da268737ee9c6ebb4ca10c8bd3b35e5bf8350b2a750db8c24567'
];

async function json(resposta, status = 200) {
  assert.equal(resposta.status, status);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  return resposta.json();
}

test('aceite do Worker empacotado e dos módulos que ele entrega', { timeout: 60_000 }, async t => {
  const saidasInesperadas = [];
  const bloquear = destino => {
    saidasInesperadas.push(String(destino));
    throw new Error('Saída de rede sem simulação.');
  };
  t.mock.method(globalThis, 'fetch', bloquear);
  t.after(() => assert.equal(saidasInesperadas.length, 0));
  const pacote = await empacotarParaAceite(t);
  const { cenas, habilidades } = await pacote.modulo('cenas');
  const { avaliar } = await pacote.modulo('avaliar');
  const { exemploDaEtapa } = await pacote.modulo('exemplos');

  await t.test('serve as referências do site e o acervo sem expor arquivos de operação', async t => {
    const { requisitar } = pacote.abrir(t);
    const publico = fileURLToPath(new URL('../public/', import.meta.url));
    const doProjeto = readdirSync(publico, { recursive: true, withFileTypes: true })
      .filter(item => item.isFile()).map(item => '/' + relative(publico, join(item.parentPath, item.name)));
    const caminhos = Object.keys(pacote.estaticos);
    assert.deepEqual(caminhos.toSorted(), doProjeto.toSorted());
    assert.equal(caminhos.filter(nome => /^\/audio\/cenas\/[\w-]+\.mp3$/.test(nome)).length, 144);
    assert.equal(caminhos.filter(nome => /^\/audio\/\d+\.mp3$/.test(nome)).length, anteriores.length);
    const servidos = new Set();
    const tipos = {
      html: 'text/html', js: 'text/javascript', css: 'text/css',
      svg: 'image/svg+xml', webp: 'image/webp', mp3: 'audio/mpeg', woff2: 'font/woff2'
    };
    const referencias = {
      html: /\b(?:src|href)="([^"]+)"/g,
      css: /\burl\(["']?([^"')]+)["']?\)/g,
      js: /\b(?:from\s+|import\s+)['"](\.\.?\/[^'"]+)['"]/g
    };
    const lerDoProjeto = caminho => readFileSync(join(publico, caminho === '/' ? 'index.html' : caminho));

    async function conferir(caminho) {
      if (servidos.has(caminho)) return;
      servidos.add(caminho);
      const extensao = caminho === '/' ? 'html' : caminho.split('.').at(-1);
      const resposta = await requisitar(caminho);
      assert.equal(resposta.status, 200, caminho);
      assert.equal(resposta.headers.get('content-type')?.split(';')[0], tipos[extensao], caminho);
      const bytes = Buffer.from(await resposta.arrayBuffer());
      assert.ok(bytes.length > 0, caminho);
      assert.ok(bytes.equals(lerDoProjeto(caminho)), caminho + ' difere do arquivo no projeto');
      const texto = bytes.toString();
      assert.equal(segredo.test(texto), false, caminho);
      if (!Object.hasOwn(referencias, extensao)) return;
      for (const [, referencia] of texto.matchAll(referencias[extensao])) {
        const url = new URL(referencia, 'https://charles.example' + caminho);
        assert.equal(url.origin, 'https://charles.example');
        await conferir(url.pathname);
      }
    }

    await conferir('/');
    for (const caminho of ['/charles.js', '/interface.css', '/fontes/fraunces.woff2',
      '/fontes/nunito.woff2', '/img/oculos.svg', '/img/icones.svg', '/img/objetos.webp',
      '/img/cafe-e-aeroporto.webp', '/img/cinema.webp', '/img/charles.webp', '/img/cafe-celular.webp',
      '/img/aeroporto-celular.webp', '/img/cinema-celular.webp', '/img/charles-celular.webp']) {
      assert.ok(servidos.has(caminho), caminho);
    }
    assert.equal(habilidades.length, 6);
    assert.equal(cenas.length, 24);
    assert.deepEqual(cenas, cenasDoProjeto);
    for (const cena of cenas) {
      const prefixo = '/audio/cenas/' + cena.id + '-';
      for (const etapa of ['abertura', 'virada', 'confirmacao']) {
        await conferir(prefixo + etapa + '.mp3');
        const { frase, arquivo } = exemploDaEtapa(cena, etapa);
        const parte = etapa === 'abertura' ? 'exemplo' : 'exemplo-' + etapa;
        const contexto = cena.id + '/' + etapa;
        assert.equal(arquivo, prefixo + parte + '.mp3', contexto);
        assert.deepEqual(frase, exemploDoProjeto(cena, etapa).frase, contexto);
        assert.equal(avaliar(cena, etapa, frase.en).estado, 'avancar', contexto + ' em inglês');
        assert.notEqual(avaliar(cena, etapa, frase.pt).estado, 'avancar', contexto + ' em português');
        await conferir(arquivo);
      }
    }
    for (const [n, sha256] of anteriores.entries()) {
      const arquivo = '/audio/' + n + '.mp3';
      await conferir(arquivo);
      assert.equal(createHash('sha256').update(lerDoProjeto(arquivo)).digest('hex'), sha256, arquivo + ' mudou');
    }
    const caminho = '/audio/cenas/cafe-exemplo-virada.mp3';
    const original = lerDoProjeto(caminho);
    const trecho = await requisitar(caminho, { headers: { range: 'bytes=32-63' } });
    assert.equal(trecho.status, 206);
    assert.equal(trecho.headers.get('content-range'), 'bytes 32-63/' + original.length);
    assert.deepEqual(Buffer.from(await trecho.arrayBuffer()), original.subarray(32, 64));
    const fora = await requisitar(caminho, { headers: { range: 'bytes=' + original.length + '-' } });
    assert.equal(fora.status, 416);
    assert.equal(fora.headers.get('content-range'), 'bytes */' + original.length);

    const arquivos = readdirSync(pacote.dist, { recursive: true, withFileTypes: true })
      .filter(item => item.isFile()).map(item => join(item.parentPath, item.name));
    for (const arquivo of arquivos) {
      const relativo = arquivo.slice(pacote.dist.length + 1);
      assert.match(relativo, /^(server\/index\.js|\.openai\/(hosting\.json|drizzle\/(?:\d+_[\w-]+\.sql|meta\/_journal\.json)))$/);
      assert.equal(segredo.test(readFileSync(arquivo, 'utf8')), false, relativo);
    }
    for (const caminho of ['/.env', '/.openai/hosting.json', '/drizzle/0000_contas.sql',
      '/worker/index.js', '/test/support/sqlite-conta.mjs', '/verificar.html', '/ensaio.html']) {
      assert.equal((await requisitar(caminho)).status, 404, caminho);
    }
  });

  await t.test('retoma a tarefa e a revisão por conta e mantém a exclusão após reiniciar o Worker', async t => {
    const base = pacote.abrir(t);
    const { abrirSessao } = await pacote.modulo('sessao');
    const { recomendar, resumir } = await pacote.modulo('evolucao');
    const { aplicarLegado, lerLegado } = await pacote.modulo('legado');
    const { iniciarGuiada, transitarGuiada, salvarPendenciaGuiada, registrarGuiada } =
      await pacote.modulo('guiada-evidencia');

    let papel = 'dona';
    let perderResposta = false;
    const gravacoes = [];
    t.mock.method(globalThis, 'fetch', async (caminho, opcoes) => {
      if (caminho !== '/api/conta') return bloquear(caminho);
      const resposta = await base.requisitar(caminho, { ...opcoes, papel });
      if (opcoes.method === 'PUT') gravacoes.push(opcoes.body);
      if (perderResposta && opcoes.method === 'PUT') {
        assert.equal(resposta.status, 200);
        perderResposta = false;
        throw new TypeError('Resposta de salvamento perdida.');
      }
      return resposta;
    });
    const erros = [];
    let expirou = 0;
    async function abrir() {
      const sessao = await abrirSessao({
        aoMudar() {}, aoErro: (...aviso) => erros.push(aviso), aoExpirar: () => { expirou++; }
      });
      t.after(() => sessao.fechar());
      return sessao;
    }
    const ler = papel => base.requisitar('/api/conta', { papel }).then(resposta => json(resposta));
    for (const rota of ['/api/conta', '/api/pratica', '/api/transcricao']) {
      await json(await base.requisitar(rota), 401);
    }

    const cena = cenas.find(({ id }) => id === 'aeroporto');
    const inicio = new Date(2027, 0, 10, 12).getTime();
    const dia = numero => new Date(2027, 0, numero).getTime();
    const responder = (estado, texto, quando = inicio) => transitarGuiada(estado,
      { tipo: 'responder', etapa: estado.etapa, texto, modo: 'fala', quando }, { avaliar });
    function ouvir(estado, token, resultado) {
      const tocando = transitarGuiada(estado, { tipo: 'audio-iniciar', etapa: estado.etapa, token });
      return transitarGuiada(tocando, { tipo: 'audio-terminar', token, resultado });
    }

    const primeira = await abrir();
    assert.equal(primeira.dona, true);
    assert.equal(primeira.podeReverLegado, true);
    const antigo = new Map([['charles.assunto', 'Tema antigo de teste']]);
    const legado = lerLegado({ getItem: chave => antigo.get(chave) ?? null }, [], primeira.dados);
    assert.equal(legado.length, 1);
    const acervo = aplicarLegado(primeira.dados, legado);
    const falhou = ouvir(iniciarGuiada(acervo, cena, { cenas }), 'som-1', 'falha');
    assert.equal(falhou.escuta, 'falha');
    assert.equal(falhou.podeResponderEscuta, false);
    const pediu = responder(falhou, 'Could you repeat that?');
    assert.equal(pediu.etapa, 'abertura');
    assert.equal(pediu.feedback.estado, 'repetir');
    const ouviu = ouvir(pediu, 'som-2', 'completo');
    const respondeu = transitarGuiada(ouviu, { tipo: 'escuta', opcao: 1 });
    assert.equal(respondeu.escuta, 'repetida');
    assert.equal(responder(respondeu, 'Could I have a different seat?').feedback.estado, 'alternativa');
    assert.equal(responder(respondeu, 'Corredor, por favor.').etapa, 'abertura');
    const modelo = responder(respondeu, 'Could I have an aisle seat?');
    assert.equal(modelo.copia, true);
    const avancou = responder(respondeu, 'Could I sit on the aisle instead?');
    assert.equal(avancou.etapa, 'virada');
    assert.equal(avancou.copia, false);
    const ensaiou = transitarGuiada(avancou, { tipo: 'ensaio' });
    const frase = { id: 'frase-sintetica', en: 'Could you say that again?', pt: 'Você pode repetir?', origem: 'aeroporto' };
    const pausa = salvarPendenciaGuiada({ ...acervo, frases: [frase] }, ensaiou, inicio);

    perderResposta = true;
    assert.equal(await primeira.salvar(pausa), false);
    assert.deepEqual(erros, [['Ainda não foi salvo.', true]]);
    assert.deepEqual(JSON.parse(primeira.exportar()), {});
    assert.equal(await primeira.repetir(), true);
    assert.equal(gravacoes.length, 2);
    assert.equal(gravacoes[0], gravacoes[1]);
    assert.equal((await ler('dona')).revisao, 1);

    papel = 'aluna';
    assert.equal(await primeira.conferir(), false);
    assert.equal(expirou, 1);
    assert.deepEqual(JSON.parse(primeira.exportar()), {});
    const aluna = await abrir();
    assert.notEqual(aluna.conta, (await ler('dona')).conta);
    assert.equal(aluna.dona, false);
    assert.deepEqual(aluna.dados, {});
    assert.equal(aluna.podeReverLegado, false);
    assert.equal(await aluna.salvar({ preferencias: { grande: true } }), true);
    aluna.fechar();

    papel = 'dona';
    const retorno = await abrir();
    assert.equal(retorno.podeReverLegado, false);
    const snapshot = JSON.parse(retorno.exportar());
    assert.equal(snapshot.pendentes.aeroporto.ensaiou, true);
    assert.deepEqual(snapshot.frases, [frase]);
    assert.equal(snapshot.tema, 'Tema antigo de teste');
    assert.doesNotMatch(JSON.stringify(snapshot), /som-[12]|Could I sit|Could you repeat that/);
    assert.equal(recomendar(snapshot, cenas, inicio).retomar, true);

    const retomada = iniciarGuiada(snapshot, cena, { cenas });
    assert.equal(retomada.etapa, 'virada');
    assert.equal(retomada.escuta, 'repetida');
    const confirmar = responder(retomada, 'Yes, that works for me.');
    assert.equal(confirmar.etapa, 'confirmacao');
    for (const texto of ['An aisle seat near the back.', 'An aisle seat.',
      'An aisle seat near the front or the back.']) {
      const incompleta = responder(confirmar, texto);
      assert.equal(incompleta.etapa, 'confirmacao', texto);
      assert.equal(incompleta.resultado, null, texto);
    }
    const concluida = responder(confirmar, 'I’ll take an aisle seat up front.');
    assert.equal(await retorno.salvar(registrarGuiada(snapshot, concluida, { cenas })), true);
    retorno.fechar();

    const outroDia = await abrir();
    const aposTarefa = JSON.parse(outroDia.exportar());
    assert.deepEqual(aposTarefa.pendentes, {});
    assert.deepEqual(aposTarefa.progresso, [{
      id: 'aeroporto', versao: 1, quando: inicio, escuta: 'repetida', modo: 'fala',
      resolveu: true, apoio: false, estrategia: true, copia: false, inedita: true
    }]);
    const resumo = resumir(aposTarefa, cenas, 'transporte', dia(13));
    assert.deepEqual([resumo.escuta, resumo.interacao, resumo.autonomia], [dia(11), dia(13), false]);

    const revisao = recomendar(aposTarefa, cenas, dia(13));
    assert.equal(revisao.cena.id, 'onibus-centro');
    const nova = ouvir(iniciarGuiada(aposTarefa, revisao.cena, { cenas }), 'som-3', 'completo');
    let etapa = transitarGuiada(nova, { tipo: 'escuta', opcao: 0 });
    for (const texto of ['I would like to go downtown.', 'I’ll catch the number eight.']) {
      etapa = responder(etapa, texto, dia(13));
    }
    assert.equal(etapa.etapa, 'confirmacao');
    const semDestino = responder(etapa, "I'll take the 8 bus.", dia(13));
    assert.equal(semDestino.etapa, 'confirmacao');
    assert.equal(semDestino.feedback.estado, 'esclarecer');
    assert.equal(semDestino.resultado, null);
    const comDestino = responder(semDestino, "I'll take the 8 bus downtown.", dia(13));
    assert.equal(comDestino.resultado?.resolveu, true);
    assert.equal(await outroDia.salvar(registrarGuiada(aposTarefa, comDestino, { cenas })), true);
    const revisada = resumir((await ler('dona')).dados, cenas, 'transporte', dia(13));
    assert.deepEqual([revisada.escuta, revisada.interacao, revisada.autonomia, revisada.total],
      [dia(16), dia(20), true, 2]);

    assert.equal(await outroDia.apagar(), true);
    outroDia.fechar();
    base.usarWorker(await pacote.reiniciar());
    const depois = await abrir();
    assert.deepEqual(JSON.parse(depois.exportar()), {});
    assert.equal(depois.podeReverLegado, false);
    assert.equal(antigo.get('charles.assunto'), 'Tema antigo de teste');
    assert.deepEqual((await ler('aluna')).dados, { preferencias: { grande: true } });
  });

  await t.test('confere os envios de áudio e conversa e bloqueia duplicata e cota compartilhada', async t => {
    const { requisitar, sqlite } = pacote.abrir(t, configurarFixture({ vitalicioGlobal: 399_000 }));
    const dona = (await json(await requisitar('/api/conta', { papel: 'dona' }))).conta;
    const aluna = (await json(await requisitar('/api/conta', { papel: 'aluna' }))).conta;
    const { converterWav } = await pacote.modulo('wav');
    t.mock.method(console, 'warn', () => {});
    const Audio = globalThis.OfflineAudioContext;
    globalThis.OfflineAudioContext = class {
      async decodeAudioData() {
        return { length: 4, numberOfChannels: 1, getChannelData: () => [0.2, -0.2, 0, 0.1] };
      }
    };
    t.after(() => {
      if (Audio === undefined) delete globalThis.OfflineAudioContext;
      else globalThis.OfflineAudioContext = Audio;
    });
    const audio = await converterWav(new Blob(['áudio de teste']), t.signal);
    const historico = Array.from({ length: 6 }, (_, n) => [
      { papel: 'charles', texto: 'Which day works for you?' },
      { papel: 'aluna', texto: 'Na sexta. And after lunch, please. ' + (n + 1) }
    ]).flat();
    const tema = 'Marcar um café depois do almoço.';
    const resumo = 'O café ficou para sexta. Falta propor o horário.';
    const atendidas = [];
    const chamadas = [
      ['https://api.openai.com/v1/audio/transcriptions', () => Response.json({ text: 'Friday, please.' })],
      ['https://api.openai.com/v1/audio/transcriptions', () => Response.json({ text: ' ' })],
      ['https://api.anthropic.com/v1/messages', () => modeloCharles()],
      ['https://api.anthropic.com/v1/messages', () => Response.json({}, { status: 402 })],
      ['https://api.anthropic.com/v1/messages', () => modeloCharles()]
    ];
    t.mock.method(globalThis, 'fetch', async (destino, opcoes) => {
      const proxima = chamadas[atendidas.length];
      if (!proxima || destino !== proxima[0]) return bloquear(destino);
      atendidas.push(opcoes);
      return proxima[1]();
    });
    const avisos = {
      transcricao: { ativo: true, ...avisoTranscricao, maxMs: 30_000 },
      pratica: { ativo: true, ...avisoPratica }
    };
    function enviar(rota, { papel = 'dona', conta = dona, aviso = avisos[rota].versaoAviso,
      chave = randomUUID(), dados = { tema, historico: [] } } = {}) {
      const voz = rota === 'transcricao';
      return requisitar('/api/' + rota, { papel, method: 'POST', headers: {
        'Content-Type': voz ? 'audio/wav' : 'application/json',
        'Idempotency-Key': chave, 'X-Charles-Aviso': aviso, 'X-Charles-Conta': conta
      }, body: voz ? audio : JSON.stringify(dados) });
    }

    for (const [rota, esperado] of Object.entries(avisos)) {
      assert.deepEqual(await json(await requisitar('/api/' + rota, { papel: 'dona' })), esperado);
      await json(await enviar(rota, { aviso: 'aviso-antigo' }), 403);
      await json(await enviar(rota, { papel: 'aluna' }), 403);
    }
    assert.equal(atendidas.length, 0);

    const chave = randomUUID();
    assert.deepEqual(await json(await enviar('transcricao', { chave })), { texto: 'Friday, please.' });
    await json(await enviar('transcricao', { chave }), 409);
    await json(await enviar('transcricao'), 422);
    assert.deepEqual(await atendidas[0].body.get('file').arrayBuffer(), await audio.arrayBuffer());

    const { ingles } = await json(await enviar('pratica', { dados: { tema, historico } }));
    assert.equal(ingles, 'Are you free for coffee tomorrow?');
    const falhou = await json(await enviar('pratica', { dados: { tema, historico } }), 503);
    assert.match(falhou.erro, /conversas guiadas/i);
    await json(await enviar('pratica', { dados: { tema: resumo, historico: [] } }));
    assert.deepEqual(JSON.parse(atendidas[2].body).messages.map(({ role }) => role),
      ['user', ...Array.from({ length: 6 }, () => ['assistant', 'user']).flat()]);
    assert.match(JSON.parse(atendidas[2].body).system, /Aceite português e inglês misturados/);
    assert.deepEqual(JSON.parse(atendidas[4].body).messages, [{ role: 'user', content: resumo }]);

    await json(await enviar('transcricao', { papel: 'aluna', conta: aluna }), 429);
    assert.equal(atendidas.length, 5);
    const reservas = sqlite.prepare('SELECT * FROM charles_reservas_ia').all();
    assert.equal(reservas.length, 5);
    assert.equal(reservas.reduce((total, { reserva }) => total + reserva, 0), 399_000);
    assert.doesNotMatch(JSON.stringify(reservas), /Friday|Which day|Marcar um café|Falta propor/);
    assert.deepEqual((await json(await requisitar('/api/conta', { papel: 'dona' }))).dados, {});

    const desligada = pacote.abrir(t);
    for (const rota of ['transcricao', 'pratica']) {
      const resposta = await desligada.requisitar('/api/' + rota, { papel: 'dona' });
      assert.equal((await json(resposta)).ativo, false);
    }
  });
});
