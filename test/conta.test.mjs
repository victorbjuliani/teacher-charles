import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { before, test } from 'node:test';
import { criarPreview } from '../scripts/preview.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';

const origem = 'https://charles.example';
const dona = 'pessoa-local-1';
const aluna = 'pessoa-local-2';
const raiz = new URL('..', import.meta.url);
const pastaSql = fileURLToPath(new URL('../dist/.openai/drizzle/', import.meta.url));
let worker;

function uuid(n) {
  return '7fed0175-53e0-4856-99bc-' + n.toString(16).padStart(12, '0');
}

before(async () => {
  execFileSync('bash', ['scripts/build.sh'], { cwd: raiz });
  ({ default: worker } = await import('../dist/server/index.js'));
});

function fixture(t) {
  const { DB, sqlite } = abrirBancoLocal(pastaSql);
  t.after(() => sqlite.close());
  return { env: { DB, CHARLES_OWNER_ID: dona }, sqlite };
}

async function chamar(env, {
  id, rota = '/api/conta', metodo = 'GET', body, headers
} = {}) {
  const cfg = { method: metodo, headers: new Headers(headers) };
  if (id !== undefined) cfg.headers.set('oai-authenticated-user-id', id);
  if (body !== undefined) cfg.body = body;
  if (body instanceof ReadableStream) cfg.duplex = 'half';
  const resposta = await worker.fetch(new Request(origem + rota, cfg), env);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  return resposta;
}

async function ler(env, id) {
  const resposta = await chamar(env, { id });
  assert.equal(resposta.status, 200);
  return resposta.json();
}

async function escrever(env, id, dados, {
  metodo = 'PUT', body = JSON.stringify(dados), headers = {}
} = {}) {
  return chamar(env, { id, metodo, body, headers: {
    origin: origem, 'content-type': 'application/json; charset=utf-8', ...headers
  } });
}

async function status(resposta, esperado) {
  assert.equal(resposta.status, esperado);
  const dados = await resposta.json();
  assert.deepEqual(Object.keys(dados), ['erro']);
  assert.equal(typeof dados.erro, 'string');
  return dados;
}

const tentativa = {
  id: 'assento-janela', versao: 1, quando: 1798484400000, escuta: 'primeira',
  modo: 'escrita', resolveu: true, apoio: false, estrategia: true, copia: false, inedita: true
};
const dadosExemplo = {
  preferencias: { grande: true, interesse: 'transporte', ajuda: 'mais', boasVindas: true, voz: 'normal' },
  progresso: [tentativa, { id: 'outra-cena' }],
  pendentes: {
    'assento-janela': {
      versao: 1, etapa: 'virada', quando: 1798484400000, escuta: 'primeira', modo: 'fala',
      apoio: false, estrategia: true, copia: false, ouviu: 1, texto: false, acertou: true, inedita: false
    },
    'pendencia-legada': { etapa: 'abertura' }
  },
  frases: [{ id: 'frase-janela', en: 'Is a window seat available?', pt: 'Tem assento na janela?', origem: 'aeroporto' }],
  legado: {
    importado: true, ignorado: false,
    tentativas: [{ id: 'aeroporto', quando: 1798484400000, escuta: false, fala: 1, rever: 1798570800000, dias: 1 }]
  },
  tema: 'Quero praticar antes da viagem.'
};

test('empacota Worker ESM e preserva o manifesto de D1 e a migração', () => {
  const arquivo = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const manifestoFonte = JSON.parse(arquivo('../.openai/hosting.json'));
  const manifest = JSON.parse(arquivo('../dist/.openai/hosting.json'));
  assert.deepEqual(manifest, manifestoFonte);
  assert.equal(manifest.d1, 'DB');
  const remoto = spawnSync('git', ['config', '--local', '--get', 'remote.origin.url'], {
    cwd: raiz, encoding: 'utf8'
  });
  assert.ifError(remoto.error);
  assert.ok([0, 1].includes(remoto.status), 'Não foi possível ler o remoto Git.');
  const remotoPublico = /^(?:https?:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)victorbjuliani\/teacher-charles(?:\.git)?\/?$/i;
  if (process.env.GITHUB_REPOSITORY === 'victorbjuliani/teacher-charles' || remotoPublico.test(remoto.stdout.trim())) {
    assert.deepEqual(manifestoFonte, { d1: 'DB' });
    assert.deepEqual(manifest, { d1: 'DB' });
  }
  const diario = JSON.parse(arquivo('../dist/.openai/drizzle/meta/_journal.json'));
  assert.deepEqual(diario, JSON.parse(arquivo('../drizzle/meta/_journal.json')));
  assert.equal(diario.dialect, 'sqlite');
  for (const entrada of diario.entries) {
    const caminho = '/drizzle/' + entrada.tag + '.sql';
    assert.equal(arquivo('..' + caminho), arquivo('../dist/.openai' + caminho));
  }
  assert.deepEqual(diario.entries.map(entrada => entrada.tag), ['0000_contas', '0001_reservas_ia']);
  assert.equal(typeof worker.fetch, 'function');
});

test('rebuild remove migração antiga que só existe no artefato', t => {
  const nome = '9999_removida.sql';
  const antigo = join(pastaSql, nome);
  writeFileSync(antigo, 'CREATE TABLE removida (id INTEGER);', { flag: 'wx' });
  t.after(() => rmSync(antigo, { force: true }));
  execFileSync('bash', ['scripts/build.sh'], { cwd: raiz });
  assert.equal(readdirSync(pastaSql).includes(nome), false);
  const { sqlite } = abrirBancoLocal(pastaSql);
  t.after(() => sqlite.close());
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS total FROM charles_contas').get().total, 0);
  rmSync(pastaSql, { recursive: true });
  execFileSync('bash', ['scripts/build.sh'], { cwd: raiz });
  assert.ok(readdirSync(pastaSql).includes('0000_contas.sql'));
});

test('SQLite local lê apenas as migrações listadas e segue a ordem do journal', t => {
  const diretorio = mkdtempSync(join(tmpdir(), 'charles-migracoes-'));
  t.after(() => rmSync(diretorio, { recursive: true, force: true }));
  mkdirSync(join(diretorio, 'meta'));
  const caminhoJournal = join(diretorio, 'meta', '_journal.json');
  const journal = { dialect: 'sqlite', entries: [{ tag: '0002_cria' }, { tag: '0001_insere' }] };
  writeFileSync(caminhoJournal, JSON.stringify(journal));
  writeFileSync(join(diretorio, '0002_cria.sql'), 'CREATE TABLE exemplo (id INTEGER);');
  writeFileSync(join(diretorio, '0001_insere.sql'), 'INSERT INTO exemplo VALUES (7);');
  writeFileSync(join(diretorio, '0003_fora.sql'), 'INSERT INTO exemplo VALUES (8);');
  const { sqlite } = abrirBancoLocal(diretorio);
  t.after(() => sqlite.close());
  assert.deepEqual(sqlite.prepare('SELECT id FROM exemplo ORDER BY id').all().map(linha => linha.id), [7]);

  writeFileSync(caminhoJournal, JSON.stringify({ ...journal, dialect: 'postgresql' }));
  assert.throws(() => abrirBancoLocal(diretorio), /SQLite/);
});

test('exige identidade do Sites em conta, prática e qualquer outra rota API', async t => {
  const { env } = fixture(t);
  for (const rota of ['/api/conta', '/api/pratica', '/api', '/api/futura/subrota']) {
    await status(await chamar(env, { rota }), 401);
    await status(await chamar(env, { rota, id: 'dois, usuarios', headers: {
      'oai-authenticated-user-email': 'teste@example.com', 'x-user-id': dona
    } }), 401);
  }
  await status(await chamar(env, { headers: { 'oai-authenticated-user-email': 'teste@example.com' } }), 401);
  for (const id of ['', 'dois usuarios', 'id1,id2']) {
    await status(await chamar(env, { id }), 401);
  }
  await status(await chamar(env, { id: dona, rota: '/api/futura/subrota' }), 404);
  await status(await chamar(env, { id: dona, rota: '/api' }), 404);
  const pratica = await chamar(env, { id: aluna, rota: '/api/pratica' });
  assert.deepEqual(await pratica.json(), { ativo: false, processador: '', finalidade: '', retencao: '', versaoAviso: '' });
  const inicial = await ler(env, dona);
  assert.equal(inicial.dona, true);
  assert.equal((await ler(env, aluna)).dona, false);
  assert.equal((await ler({ DB: env.DB }, dona)).dona, false);
});

test('exige a origem exata em toda escrita e distingue método e formato', async t => {
  const { env } = fixture(t);
  for (const [rota, metodo] of [['/api/conta', 'PUT'], ['/api/conta', 'DELETE'],
    ['/api/pratica', 'POST'], ['/api/futura', 'PATCH']]) {
    for (const headers of [{}, { origin: 'null' }, { origin: 'https://outra.example' }]) {
      await status(await chamar(env, { id: dona, rota, metodo, headers }), 403);
    }
  }
  await status(await chamar(env, { id: dona, rota: '/api/pratica', metodo: 'POST',
    headers: { origin: origem }
  }), 503);
  const naoPermitido = await chamar(env, { id: dona, metodo: 'POST', headers: { origin: origem } });
  assert.equal(naoPermitido.headers.get('allow'), 'GET, PUT, DELETE');
  await status(naoPermitido, 405);
  assert.equal((await chamar(env, { id: dona, metodo: 'HEAD' })).status, 405);

  for (const headers of [{}, { 'content-type': 'text/plain' }, { 'content-type': 'application/json-extra' }]) {
    await status(await chamar(env, { id: dona, metodo: 'PUT', headers: { origin: origem, ...headers } }), 415);
  }
});

test('valida envelope, UTF-8 e tamanho declarado ou lido do JSON', async t => {
  const { env } = fixture(t);
  const { conta } = await ler(env, dona);
  const valido = { conta, revisao: 0, operacao: uuid(1), dados: {} };
  const utf8Invalido = new TextEncoder().encode(JSON.stringify({ ...valido, dados: { tema: 'X' } }));
  utf8Invalido[utf8Invalido.indexOf(88)] = 255;
  for (const body of ['', '{', 'null', '[]', '{}', utf8Invalido,
    ...[
      { conta: 5 }, { conta: undefined }, { revisao: undefined }, { revisao: -1 },
      { revisao: 0.5 }, { revisao: Number.MAX_SAFE_INTEGER }, { revisao: '0' },
      { dados: undefined }, { dados: [] }, { operacao: 1 }, { operacao: [uuid(1)] }, { operacao: undefined },
      { operacao: 'op' }, { operacao: '7fed0175-53e0-0856-99bc-000000000001' },
      { operacao: '7fed0175-53e0-4856-19bc-000000000001' }, { outra: false }
    ].map(campos => JSON.stringify({ ...valido, ...campos }))
  ]) await status(await escrever(env, dona, valido, { body }), 400);
  const semCorpo = await status(await chamar(env, {
    id: dona, metodo: 'PUT', headers: { origin: origem, 'content-type': 'application/json' }
  }), 400);
  assert.match(semCorpo.erro, /Envie os dados/);
  await status(await escrever(env, dona, valido, { metodo: 'DELETE' }), 400);
  await status(await escrever(env, dona, valido, { headers: { 'content-length': '131073' } }), 413);
  const unicode = JSON.stringify({ ...valido, dados: { tema: 'á'.repeat(400) } });
  const limite = unicode.padEnd(131072 - 400);
  await status(await escrever(env, dona, valido, { body: limite + ' ' }), 413);
  let cancelou = false;
  const excesso = new ReadableStream({
    start: controle => controle.enqueue(new TextEncoder().encode(limite + ' ')),
    cancel: () => { cancelou = true; }
  });
  await status(await escrever(env, dona, valido, { body: excesso }), 413);
  assert.equal(cancelou, true);
  const blocos = new TextEncoder().encode(limite);
  const divisao = blocos.indexOf(195) + 1;
  const corpo = new ReadableStream({ start(controle) {
    controle.enqueue(blocos.subarray(0, divisao));
    controle.enqueue(blocos.subarray(divisao));
    controle.close();
  } });
  assert.equal((await escrever(env, dona, valido, { body: corpo })).status, 200);
  assert.equal((await ler(env, dona)).dados.tema.length, 400);
});

test('limita o JSON canônico em UTF-8 e permite reenviar a gravação no limite', async t => {
  const { env, sqlite } = fixture(t);
  const inicial = await ler(env, dona);
  const trecho = 'á'.repeat(400);
  const dados = {
    frases: Array.from({ length: 80 }, () => ({ en: trecho, pt: trecho })),
    progresso: Array.from({ length: 48 }, () => ({ quando: 1e15 })),
    tema: ''
  };
  const entrada = { conta: inicial.conta, revisao: inicial.revisao, operacao: uuid(24), dados };
  const limite = 128 * 1024;
  const bytesComMaiorRevisao = () => Buffer.byteLength(JSON.stringify({
    ...entrada, revisao: Number.MAX_SAFE_INTEGER - 1
  }));
  dados.tema = 'x'.repeat(limite - bytesComMaiorRevisao());
  assert.equal(bytesComMaiorRevisao(), limite);

  for (const excesso of [1, 32]) {
    const acima = { ...entrada, dados: { ...dados, tema: dados.tema + 'x'.repeat(excesso) } };
    const compacto = JSON.stringify(acima).replaceAll('1000000000000000', '1e15');
    assert.ok(Buffer.byteLength(compacto) < limite);
    await status(await escrever(env, dona, acima, { body: compacto }), 413);
  }
  assert.deepEqual(await ler(env, dona), inicial);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS total FROM charles_operacoes').get().total, 0);

  assert.equal((await escrever(env, dona, entrada)).status, 200);
  const salvo = await ler(env, dona);
  assert.deepEqual(salvo.dados, dados);
  assert.equal((await escrever(env, dona, {
    conta: salvo.conta, revisao: salvo.revisao, dados: salvo.dados, operacao: uuid(25)
  })).status, 200);
});

test('rejeita chaves fora do esquema, formatos e limites internos', async t => {
  const { env } = fixture(t);
  const { conta } = await ler(env, dona);
  const criarMapa = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['cena-' + i, {}]));
  const varias = n => Array.from({ length: n }, () => ({}));
  const naoInt = { quando: 0.5 };
  const invalido = [
    { conversas: [] }, { audio: 'amostra' }, { 'arquivo-extra': true },
    { preferencias: null }, { preferencias: false }, { preferencias: [] }, { preferencias: { grande: 'sim' } },
    { preferencias: { interesse: 'x'.repeat(121) } }, { preferencias: { segredo: true } },
    { progresso: { length: 0 } }, { progresso: varias(513) }, { progresso: [null] },
    { progresso: [{ id: 42 }] }, { progresso: [naoInt] },
    { progresso: [{ versao: true }] }, { progresso: [{ versao: -1 }] },
    { progresso: [{ escuta: 'x'.repeat(49) }] }, { progresso: [{ conversa: [] }] },
    { pendentes: [] }, { pendentes: criarMapa(49) }, { pendentes: { '*': {} } },
    { pendentes: { constructor: {} } }, { pendentes: { prototype: {} } },
    { pendentes: { ['a'.repeat(121)]: {} } }, { pendentes: { 'cena-1': { texto: 'fala' } } },
    { pendentes: { 'cena-1': { ouviu: -1 } } }, { pendentes: { 'cena-1': { audio: [] } } },
    { frases: {} }, { frases: varias(129) }, { frases: [{ en: 'x'.repeat(401) }] },
    { frases: [{ en: 'data:audio/wav;base64,AAAA' }] }, { frases: [{ pt: 'blob:https://teste.invalid/1' }] },
    { frases: [{ turnos: [] }] }, { legado: [] }, { legado: { tentativas: varias(513) } },
    { legado: { tentativas: [{ escuta: 'primeira' }] } }, { legado: { conversas: [] } },
    { tema: [] }, { tema: 'x'.repeat(401) }
  ];
  for (const dados of invalido) {
    await status(await escrever(env, dona, { conta, dados, revisao: 0, operacao: uuid(2) }), 400);
  }
  const maximos = {
    preferencias: {}, progresso: varias(512), pendentes: criarMapa(48),
    frases: varias(128), legado: { tentativas: varias(512) }, tema: 'Data: terça-feira'
  };
  const gravacao = await escrever(env, dona, { conta, dados: maximos, revisao: 0, operacao: uuid(2) });
  assert.equal(gravacao.status, 200);
  assert.deepEqual((await gravacao.json()).dados, maximos);
});

test('valida versões, etapas e categorias nos dados da conta', async t => {
  const { env } = fixture(t);
  const inicial = await ler(env, dona);
  const entrada = { conta: inicial.conta, revisao: inicial.revisao, operacao: uuid(26) };
  const versoesInvalidas = ['v1', -1, 0, 0.5, Number.MAX_SAFE_INTEGER + 1, true, null];
  const naoBooleanos = ['true', 0, 1, null, {}, []];
  const invalidos = [
    ['progresso.versao', versoesInvalidas, versao => ({ progresso: [{ versao }] })],
    ['progresso.escuta', ['outra'], escuta => ({ progresso: [{ escuta }] })],
    ['progresso.modo', ['texto'], modo => ({ progresso: [{ modo }] })],
    ['progresso.ensaiou', naoBooleanos, ensaiou => ({ progresso: [{ ensaiou }] })],
    ['pendentes.versao', versoesInvalidas, versao => ({ pendentes: { cena: { versao } } })],
    ['pendentes.etapa', ['imprevisto'], etapa => ({ pendentes: { cena: { etapa } } })],
    ['pendentes.escuta', ['outra'], escuta => ({ pendentes: { cena: { escuta } } })],
    ['pendentes.modo', ['escuta'], modo => ({ pendentes: { cena: { modo } } })],
    ['pendentes.ensaiou', naoBooleanos, ensaiou => ({ pendentes: { cena: { ensaiou } } })],
    ['preferencias.ajuda', ['dica'], ajuda => ({ preferencias: { ajuda } })],
    ['preferencias.interesse', ['Viagem'], interesse => ({ preferencias: { interesse } })]
  ];
  for (const [campo, valores, criarDados] of invalidos) {
    for (const valor of valores) {
      const resposta = await escrever(env, dona, { ...entrada, dados: criarDados(valor) });
      assert.equal(resposta.status, 400, `${campo} = ${JSON.stringify(valor)}`);
    }
  }
  assert.deepEqual(await ler(env, dona), inicial);

  const escutas = ['primeira', 'repetida', 'texto', 'praticar', 'falha', 'pendente'];
  const modos = ['fala', 'editada', 'escrita', 'ensaio'];
  const etapas = ['abertura', 'virada', 'confirmacao'];
  const ajudas = ['normal', 'mais', 'menos'];
  const interesses = ['combinar', 'comprar', 'transporte', 'reservas', 'problemas', 'conversar'];
  for (const [i, escuta] of escutas.entries()) {
    const modo = modos[i % modos.length];
    const versao = i === 0 ? Number.MAX_SAFE_INTEGER : 2;
    const dados = {
      progresso: [{ escuta, modo, versao, ensaiou: i % 2 === 0 }, {}],
      pendentes: { cena: { etapa: etapas[i % etapas.length], escuta, modo, versao, ensaiou: i % 2 !== 0 }, legada: {} },
      preferencias: { interesse: interesses[i], ajuda: ajudas[i % ajudas.length] }
    };
    const resposta = await escrever(env, dona, { ...entrada, revisao: i, operacao: uuid(30 + i), dados });
    assert.equal(resposta.status, 200);
    assert.deepEqual((await resposta.json()).dados, dados);
  }
});

test('isola snapshots, autorização do legado e troca de identidade', async t => {
  const { env, sqlite } = fixture(t);
  const uma = await ler(env, dona);
  const outra = await ler(env, aluna);
  assert.deepEqual(uma, { conta: uma.conta, dona: true, revisao: 0, dados: {} });
  assert.deepEqual(outra, { conta: outra.conta, dona: false, revisao: 0, dados: {} });
  assert.notEqual(uma.conta, outra.conta);
  assert.match(uma.conta, /^[0-9a-f]{64}$/);
  assert.notEqual(uma.conta, dona);
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM charles_contas').get().total, 0);
  const grava = { conta: uma.conta, dados: dadosExemplo, revisao: 0, operacao: uuid(3) };
  await status(await escrever(env, aluna, grava), 403);
  await status(await escrever(env, aluna, { conta: uma.conta, revisao: 0, operacao: uuid(3) }, {
    metodo: 'DELETE'
  }), 403);
  await status(await escrever(env, aluna, { ...grava, conta: outra.conta }), 403);
  const primeira = await escrever(env, dona, grava);
  assert.equal(primeira.status, 200);
  assert.deepEqual(await primeira.json(), { ...uma, revisao: 1, dados: dadosExemplo });
  assert.deepEqual(await ler(env, aluna), outra);
  const dadosOutra = { tema: 'Quero praticar um encontro.' };
  const segunda = await escrever(env, aluna, { ...grava, conta: outra.conta, dados: dadosOutra });
  assert.equal(segunda.status, 200);
  assert.deepEqual(await ler(env, aluna), { ...outra, revisao: 1, dados: dadosOutra });
  assert.deepEqual(await ler(env, dona), { ...uma, revisao: 1, dados: dadosExemplo });
  const { legado, ...dadosSemLegado } = dadosExemplo;
  assert.deepEqual(await ler({ ...env, CHARLES_OWNER_ID: aluna }, dona),
    { ...uma, dona: false, revisao: 1, dados: dadosSemLegado });
});

test('aplica CAS concorrente e distingue retry exato, conflito e replay antigo', async t => {
  const { env, sqlite } = fixture(t);
  const { conta } = await ler(env, dona);
  const base = { conta, revisao: 0, operacao: uuid(16), dados: { preferencias: { voz: 'normal', grande: true } } };
  await status(await escrever(env, dona, { ...base, revisao: 1 }), 409);
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM charles_contas').get().total, 0);
  const outra = { ...base, operacao: uuid(17), dados: { tema: 'Outra escolha' } };
  const respostas = await Promise.all([escrever(env, dona, base), escrever(env, dona, outra)]);
  assert.deepEqual(respostas.map(r => r.status).sort(), [200, 409]);
  const ultimo = respostas[0].ok ? base : outra;
  assert.equal((await escrever(env, dona, ultimo)).status, 200);
  const variacao = { ...ultimo, operacao: ultimo.operacao.toUpperCase() };
  if (ultimo === base) variacao.dados = { preferencias: { grande: true, voz: 'normal' } };
  assert.equal((await escrever(env, dona, variacao)).status, 200);
  await status(await escrever(env, dona, { ...ultimo, dados: { tema: 'Outro conteúdo' } }), 409);
  await status(await escrever(env, dona, { ...ultimo, operacao: uuid(24) }), 409);
  await status(await escrever(env, dona, { ...ultimo, revisao: 1 }), 409);
  const apos = { ...outra, revisao: 1, operacao: uuid(18) };
  assert.equal((await escrever(env, dona, apos)).status, 200);
  await status(await escrever(env, dona, ultimo), 409);
  await status(await escrever(env, dona, { ...ultimo, revisao: 2 }), 409);
  const aFrente = { ...apos, revisao: 9, operacao: uuid(19) };
  await status(await escrever(env, dona, aFrente), 409);
  assert.deepEqual((await ler(env, dona)).dados, apos.dados);
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM charles_operacoes').get().total, 2);
});

test('exclui os dados, preserva a revisão e bloqueia pendências anteriores', async t => {
  const { env, sqlite } = fixture(t);
  const { conta } = await ler(env, dona);
  const antiga = { conta, revisao: 0, dados: dadosExemplo, operacao: uuid(5) };
  assert.equal((await escrever(env, dona, antiga)).status, 200);
  const excluir = { conta, revisao: 1, operacao: uuid(6) };
  const limpa = { conta, dona: true, revisao: 2, dados: {} };
  const antesDeExcluir = { ...antiga, revisao: 1, operacao: uuid(7) };
  for (const tentativa of [excluir, excluir]) {
    const resposta = await escrever(env, dona, tentativa, { metodo: 'DELETE' });
    assert.equal(resposta.status, 200);
    assert.deepEqual(await resposta.json(), limpa);
  }
  await status(await escrever(env, dona, antiga), 409);
  await status(await escrever(env, dona, antesDeExcluir), 409);
  await status(await escrever(env, dona, { ...excluir, dados: {} }), 409);
  await status(await escrever(env, dona, { ...excluir, revisao: 2 }, { metodo: 'DELETE' }), 409);
  assert.deepEqual(await ler(env, dona), limpa);
  assert.equal(sqlite.prepare('SELECT dados FROM charles_contas').get().dados, '{}');
  const nova = { conta, revisao: 2, dados: { tema: 'Nova escolha' }, operacao: uuid(8) };
  assert.equal((await escrever(env, dona, nova)).status, 200);
  await status(await escrever(env, dona, excluir, { metodo: 'DELETE' }), 409);
  assert.deepEqual((await ler(env, dona)).dados, nova.dados);
});

test('reverte falha no registro da operação e recupera resposta perdida após commit', async t => {
  const { env, sqlite } = fixture(t);
  const { conta } = await ler(env, dona);
  const entrada = { conta, revisao: 0, dados: { tema: 'Tema de teste' }, operacao: uuid(8) };
  sqlite.exec(`
    CREATE TRIGGER falha_local BEFORE INSERT ON charles_operacoes
    BEGIN SELECT RAISE(ABORT, 'diagnostico-local'); END;
  `);
  const erro = await status(await escrever(env, dona, entrada), 503);
  assert.doesNotMatch(erro.erro, /diagnostico-local/);
  assert.deepEqual(await ler(env, dona), { conta, dona: true, revisao: 0, dados: {} });
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM charles_contas').get().total, 0);
  sqlite.exec('DROP TRIGGER falha_local');

  const perdeuResposta = { ...env, DB: { ...env.DB, async batch(comandos) {
    await env.DB.batch(comandos);
    throw new Error('Resposta perdida após gravação confirmada.');
  } } };
  await status(await escrever(perdeuResposta, dona, entrada), 503);
  const repetir = await escrever(env, dona, entrada);
  assert.equal(repetir.status, 200);
  assert.deepEqual(await repetir.json(), { conta, dona: true, revisao: 1, dados: entrada.dados });
  assert.equal(sqlite.prepare('SELECT count(*) AS total FROM charles_operacoes').get().total, 1);
});

test('preview usa loopback, ignora identidade enviada e mantém conta após reconectar', async t => {
  const { server, url } = await criarPreview(0);
  t.after(() => new Promise(resolve => server.close(resolve)));
  assert.equal(server.address().address, '127.0.0.1');
  async function requisicaoLocal(opcoes) {
    return new Promise((resolve, reject) => {
      const requisicao = httpRequest(url, opcoes, resposta => {
        resposta.resume();
        resolve(resposta.statusCode);
      });
      requisicao.once('error', reject).end();
    });
  }
  assert.equal(await requisicaoLocal({ headers: { host: 'outro.example' } }), 400);
  assert.equal(await requisicaoLocal({ path: 'http://127.0.0.1/outro' }), 400);
  assert.equal(await requisicaoLocal({ method: 'TRACE' }), 500);
  await assert.rejects(criarPreview(server.address().port), { code: 'EADDRINUSE' });
  assert.equal((await fetch(url, { method: 'HEAD' })).status, 200);
  const audio = await fetch(url + '/audio/0.mp3', { headers: { range: 'bytes=0-9' } });
  assert.equal(audio.status, 206);
  assert.equal((await audio.arrayBuffer()).byteLength, 10);
  const site = await fetch(url);
  assert.equal(site.status, 200);
  assert.match(await site.text(), /Teacher Charles/);
  assert.equal((await fetch(url + '/drizzle/0000_contas.sql')).status, 404);
  assert.equal((await fetch(url + '/test/support/sqlite-conta.mjs')).status, 404);
  const contaUrl = url + '/api/conta';
  const headers = { 'oai-authenticated-user-id': 'preview-dona', 'x-forwarded-host': 'teste.example' };
  await status(await fetch(contaUrl, { headers }), 401);
  await status(await fetch(contaUrl, { headers: { cookie: 'charles_preview=dona' } }), 401);

  async function sessao(escolha, atual) {
    const resposta = await fetch(url + '/__preview/conta/' + escolha, {
      redirect: 'manual', headers: { cookie: atual ?? '' }
    });
    assert.equal(resposta.status, 303);
    const cookie = resposta.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    assert.equal(resposta.headers.get('location'), '/');
    if (escolha === 'sair') assert.match(cookie, /Max-Age=0/);
    return cookie.split(';')[0];
  }
  const cookieDona = await sessao('dona');
  const cookieAluna = await sessao('aluna');
  assert.equal((await fetch(url + '/__preview/conta/dona', { method: 'POST', redirect: 'manual' })).status, 405);
  assert.equal((await fetch(url + '/__preview/conta/outra', { redirect: 'manual' })).status, 404);
  const primeira = await (await fetch(contaUrl, { headers: { cookie: cookieDona } })).json();
  const segunda = await (await fetch(contaUrl, { headers: { ...headers, cookie: cookieAluna } })).json();
  assert.equal(primeira.dona, true);
  assert.equal(segunda.dona, false);
  assert.notEqual(primeira.conta, segunda.conta);
  const dados = { tema: 'Teste de continuidade' };
  const salvar = await fetch(contaUrl, {
    method: 'PUT', headers: { origin: url, 'content-type': 'application/json', cookie: cookieDona },
    body: JSON.stringify({ conta: primeira.conta, revisao: 0, operacao: uuid(9), dados })
  });
  assert.equal(salvar.status, 200);
  await status(await fetch(contaUrl, { headers: { cookie: await sessao('sair', cookieDona) } }), 401);
  await status(await fetch(contaUrl, { headers: { cookie: cookieDona } }), 401);
  const retomada = await (await fetch(contaUrl, { headers: { cookie: await sessao('dona') } })).json();
  assert.deepEqual(retomada, { ...primeira, revisao: 1, dados });
  assert.deepEqual(await (await fetch(contaUrl, { headers: { cookie: cookieAluna } })).json(), segunda);
  const pratica = await fetch(url + '/api/pratica', { headers: { cookie: cookieAluna } });
  assert.deepEqual(await pratica.json(), { ativo: false, processador: '', finalidade: '', retencao: '', versaoAviso: '' });
});

async function iniciarPreview(t, argumentos) {
  const processo = spawn(process.execPath, ['scripts/preview.mjs', ...argumentos], {
    cwd: raiz,
    env: { PATH: process.env.PATH, ANTHROPIC_API_KEY: 'valor-sintetico' },
    stdio: ['ignore', 'pipe', 'ignore']
  });
  const saida = once(processo, 'exit');
  t.after(async () => {
    if (processo.exitCode === null && processo.signalCode === null) processo.kill();
    await saida;
  });
  return new Promise((resolve, reject) => {
    let log = '';
    processo.stdout.setEncoding('utf8');
    processo.stdout.on('data', trecho => {
      log += trecho;
      const link = /Preview local: (http:\/\/127\.0\.0\.1:\d+)\r?\n/.exec(log);
      if (link) resolve(link[1]);
    });
    processo.once('error', reject);
    processo.once('exit', codigo => reject(new Error('Preview encerrou com código ' + codigo)));
  });
}

test('comando de preview usa a porta padrão sem argumento', { timeout: 7000 }, async t => {
  assert.equal(await iniciarPreview(t, []), 'http://127.0.0.1:4173');
});

test('comando de preview escolhe porta livre com 0 e inicia sem provedores', { timeout: 7000 }, async t => {
  const url = await iniciarPreview(t, ['0']);
  assert.notEqual(new URL(url).port, '4173');
  const pagina = await fetch(url + '/');
  assert.equal(pagina.status, 200);
  assert.match(await pagina.text(), /Teacher Charles/);
  const entrar = await fetch(url + '/__preview/conta/aluna', { redirect: 'manual' });
  const cookie = entrar.headers.get('set-cookie').split(';')[0];
  const pratica = await fetch(url + '/api/pratica', { headers: { cookie } });
  assert.deepEqual(await pratica.json(), { ativo: false, processador: '', finalidade: '', retencao: '', versaoAviso: '' });
});

test('preview encaminha os cabeçalhos da ação ao Worker empacotado com D1 local', async t => {
  const versaoAviso = 'transcricao-teste';
  const { server, url } = await criarPreview(0, {
    OPENAI_API_KEY: 'chave-ficticia',
    CHARLES_IA_LIMITES: '{"diarioConta":4500,"diarioGlobal":4500,"vitalicioConta":4500,"vitalicioGlobal":4500,"porMinuto":1}',
    CHARLES_TRANSCRICAO: JSON.stringify({
      modelo: 'gpt-transcribe', reserva: 4500, processador: 'OpenAI',
      finalidade: 'Teste local de transcrição.', retencao: 'Teste local.', versaoAviso
    })
  });
  t.after(() => new Promise((resolve, reject) => server.close(erro => erro ? reject(erro) : resolve())));

  const requisicaoLocal = globalThis.fetch;
  const chamadasProvedor = [];
  t.mock.method(globalThis, 'fetch', async (destino, config) => {
    assert.equal(destino, 'https://api.openai.com/v1/audio/transcriptions');
    chamadasProvedor.push(config);
    return Response.json({ text: 'Thank you.' });
  });
  const entrar = await requisicaoLocal(url + '/__preview/conta/dona', { redirect: 'manual' });
  const cookie = entrar.headers.get('set-cookie').split(';')[0];
  const { conta } = await (await requisicaoLocal(url + '/api/conta', { headers: { cookie } })).json();

  const wav = Buffer.from('524946462600000057415645666d74201000000001000100803e0000007d00000200100064617461020000000000', 'hex');
  const headers = {
    cookie, origin: url, 'content-type': 'audio/wav', 'idempotency-key': uuid(300),
    'x-charles-conta': conta, 'x-charles-aviso': versaoAviso
  };
  const transcrever = (extras = {}) => requisicaoLocal(url + '/api/transcricao', {
    method: 'POST', headers: { ...headers, ...extras }, body: wav
  });
  for (const nome of ['x-charles-conta', 'x-charles-aviso']) {
    await status(await transcrever({ [nome]: 'nao-confere' }), 403);
  }
  const resposta = await transcrever();
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), { texto: 'Thank you.' });
  await status(await transcrever(), 409);
  assert.equal(chamadasProvedor.length, 1);
});

test('importar o empacotador não executa o build', () => {
  const modulo = new URL('../scripts/empacotar.mjs', import.meta.url).href;
  assert.doesNotThrow(() => execFileSync(process.execPath, [
    '--input-type=module', '-e', 'await import(' + JSON.stringify(modulo) + ')'
  ], { cwd: new URL('./', import.meta.url), stdio: 'pipe' }));
});
