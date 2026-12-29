import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const estaticos = ['verificar.html', 'verificar.js'];
const entradas = ['public', 'worker', '.openai/hosting.json', 'scripts/build.sh', 'scripts/build-piloto.sh',
  'scripts/empacotar.mjs', 'test/piloto'];

function arquivos(diretorio) {
  return Object.fromEntries(readdirSync(diretorio, { recursive: true }).sort()
    .filter(nome => statSync(join(diretorio, nome)).isFile())
    .map(nome => [nome, readFileSync(join(diretorio, nome))]));
}

function fixture(t) {
  const copia = mkdtempSync(join(tmpdir(), 'teste-piloto-'));
  t.after(() => rmSync(copia, { recursive: true, force: true }));
  const temporarios = join(copia, 'temporarios');
  mkdirSync(temporarios);
  for (const entrada of entradas) {
    cpSync(join(raiz, entrada), join(copia, entrada), { recursive: true });
  }
  const migracoes = join(raiz, 'drizzle');
  if (existsSync(migracoes)) cpSync(migracoes, join(copia, 'drizzle'), { recursive: true });
  return {
    copia, temporarios,
    executar(script) {
      const execucao = spawnSync('bash', [script], {
        cwd: copia, env: { PATH: process.env.PATH, TMPDIR: temporarios }, encoding: 'utf8', timeout: 15_000
      });
      assert.ifError(execucao.error);
      return execucao;
    }
  };
}

function separarWorker(buffer) {
  const fonte = buffer.toString('utf8');
  const quebra = fonte.indexOf('\n');
  const dados = fonte.slice('const arquivos = '.length, quebra - 1);
  return { estaticos: JSON.parse(dados), fonte: fonte.slice(quebra + 1) };
}

test('o mesmo empacotador inclui somente os dois estáticos no build opcional', t => {
  const { copia, temporarios, executar } = fixture(t);
  const normal = executar('scripts/build.sh');
  assert.equal(normal.status, 0, normal.stderr);
  const dist = join(copia, 'dist');
  const pacoteNormal = arquivos(dist);
  const fontePublica = arquivos(join(copia, 'public'));
  const workerNormal = separarWorker(pacoteNormal['server/index.js']);
  assert.equal(workerNormal.estaticos['/audio/8.mp3'][0], 'audio/mpeg');
  for (const nome of estaticos) {
    assert.equal(Object.hasOwn(workerNormal.estaticos, '/' + nome), false);
  }
  rmSync(dist, { recursive: true });
  const piloto = executar('scripts/build-piloto.sh');
  assert.equal(piloto.status, 0, piloto.stderr);
  const pacotePiloto = arquivos(dist);
  const workerPiloto = separarWorker(pacotePiloto['server/index.js']);
  for (const nome of estaticos) {
    const [tipo, base64] = workerPiloto.estaticos['/' + nome];
    assert.match(tipo, /^text\/(html|javascript); charset=utf-8$/);
    assert.deepEqual(Buffer.from(base64, 'base64'), readFileSync(join(copia, 'test/piloto', nome)));
    delete workerPiloto.estaticos['/' + nome];
  }
  assert.deepEqual(workerPiloto, workerNormal);
  delete pacoteNormal['server/index.js'];
  delete pacotePiloto['server/index.js'];
  assert.deepEqual(pacotePiloto, pacoteNormal);
  assert.deepEqual(arquivos(join(copia, 'public')), fontePublica);
  assert.deepEqual(readdirSync(temporarios), []);
  assert.equal(executar('scripts/build.sh').status, 0);
  const workerDepois = separarWorker(readFileSync(join(dist, 'server/index.js')));
  assert.deepEqual(workerDepois, workerNormal);
});

test('copia migrações e manifesto sem incluir arquivos de ambiente na área de build', t => {
  const { copia, temporarios, executar } = fixture(t);
  mkdirSync(join(copia, 'drizzle'), { recursive: true });
  const sql = 'SELECT 42;\n';
  writeFileSync(join(copia, 'drizzle', 'teste.sql'), sql);
  writeFileSync(join(copia, '.env'), 'A=exemplo-sintetico\n');
  writeFileSync(join(copia, 'worker', '.dev.vars.test'), 'B=exemplo-sintetico\n');
  writeFileSync(join(copia, 'public', '.env.test'), 'C=exemplo-sintetico\n');
  mkdirSync(join(copia, 'public/.git'));
  mkdirSync(join(copia, 'worker/node_modules'));
  const build = join(copia, 'scripts/build.sh');
  const fonte = readFileSync(build, 'utf8');
  writeFileSync(build, fonte + `
test ! -e .env
test ! -e worker/.dev.vars.test
test ! -e public/.env.test
test ! -e public/.git
test ! -e worker/node_modules
mkdir -p dist/.openai/drizzle
cp drizzle/teste.sql dist/.openai/drizzle/teste.sql
`);
  const piloto = executar('scripts/build-piloto.sh');
  assert.equal(piloto.status, 0, piloto.stderr);
  assert.equal(readFileSync(join(copia, 'dist/.openai/drizzle/teste.sql'), 'utf8'), sql);
  assert.deepEqual(
    readFileSync(join(copia, 'dist/.openai/hosting.json')),
    readFileSync(join(copia, '.openai/hosting.json'))
  );
  assert.deepEqual(readdirSync(temporarios), []);
});

test('limpa a cópia isolada e preserva o artefato anterior se o build falhar', t => {
  const { copia, temporarios, executar } = fixture(t);
  assert.equal(executar('scripts/build.sh').status, 0);
  const dist = join(copia, 'dist');
  const artefato = arquivos(dist);
  writeFileSync(join(copia, 'scripts/build.sh'), '#!/usr/bin/env bash\nexit 9\n');
  assert.equal(executar('scripts/build-piloto.sh').status, 9);
  assert.deepEqual(arquivos(dist), artefato);
  assert.deepEqual(readdirSync(temporarios), []);
});

test('interrompe o build quando a cópia dos insumos falha', t => {
  const { copia, temporarios, executar } = fixture(t);
  rmSync(join(copia, 'worker'), { recursive: true });
  writeFileSync(join(copia, 'scripts/build.sh'), '#!/usr/bin/env bash\nexit 9\n');
  const piloto = executar('scripts/build-piloto.sh');
  assert.match(piloto.stderr, /worker/);
  assert.notEqual(piloto.status, 0);
  assert.notEqual(piloto.status, 9);
  assert.deepEqual(readdirSync(temporarios), []);
});
