import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const amostras = ['aceito', 'bilingue', 'confirmo', 'hotel', 'quinta', 'treze', 'trinta'];
const estaticos = ['ensaio.html', 'piloto/ensaio.js', 'verificar.html', 'verificar.js',
  ...amostras.map(nome => 'piloto/amostras/' + nome + '.mp3')];
const entradaIntegrada = `<!doctype html>
<html lang="pt-BR">
<head>
  <title>Teacher Charles</title>
  <link rel="stylesheet" href="charles.css">
  <script src="conversas.js" defer></script>
  <script src="plano.js" defer></script>
  <script type="module" src="entrada-teste.js"></script>
</head>
<body class="charles-app">
  <header>Navegação</header>
  <main id="app" hidden></main>
</body>
</html>
`;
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
  const publico = join(copia, 'public');
  const index = join(publico, 'index.html');
  if (readFileSync(index, 'utf8').includes('<script src="app.js" defer></script>')) {
    writeFileSync(index, entradaIntegrada);
    writeFileSync(join(publico, 'entrada-teste.js'), 'export {};');
  }
  const migracoes = join(raiz, 'drizzle');
  if (existsSync(migracoes)) cpSync(migracoes, join(copia, 'drizzle'), { recursive: true });
  return {
    copia, temporarios,
    executar(script, path = process.env.PATH) {
      const execucao = spawnSync('bash', [script], {
        cwd: copia, env: { PATH: path, TMPDIR: temporarios }, encoding: 'utf8', timeout: 15_000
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

test('o mesmo empacotador inclui apenas os arquivos de ensaio e verificação', t => {
  const { copia, temporarios, executar } = fixture(t);
  const normal = executar('scripts/build.sh');
  assert.equal(normal.status, 0, normal.stderr);
  const dist = join(copia, 'dist');
  const pacoteNormal = arquivos(dist);
  const fontePublica = arquivos(join(copia, 'public'));
  writeFileSync(join(copia, 'test/piloto/amostras/extra.mp3'), 'Amostra fora da lista');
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
    assert.equal(tipo, nome.endsWith('.mp3') ? 'audio/mpeg' : nome.endsWith('.html')
      ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8');
    const conteudo = Buffer.from(base64, 'base64');
    if (nome === 'ensaio.html') {
      const html = conteudo.toString('utf8');
      const original = fontePublica['index.html'].toString('utf8');
      const scripts = [...original.matchAll(/<script (?:src="([^"]+)" defer|type="module" src="([^"]+)")><\/script>/g)]
        .map(([, classico, modulo]) => [classico ?? modulo, classico ? 'classic' : 'module']);
      assert.deepEqual([...html.matchAll(/<script[^>]*>/gi)].map(([tag]) => tag),
        ['<script src="/piloto/ensaio.js" defer>']);
      assert.deepEqual([...html.matchAll(/<span data-src="\/([^"]+)" data-tipo="([^"]+)"><\/span>/g)]
        .map(([, ...referencia]) => referencia), scripts);
      assert.match(html, /<\/aside>[\s\S]*<main id="app" hidden><\/main>/);
      assert.deepEqual([...html.matchAll(/<option value="([a-z]+)">([^<]+)<\/option>/g)]
        .map(([, valor, rotulo]) => [valor, rotulo]), [
        ['aceito', 'Resposta curta'], ['aeroporto', 'Abertura do aeroporto'], ['confirmo', 'Escolha de assento'],
        ['hotel', 'Pedido no hotel com ruído'], ['bilingue', 'Tema em português e inglês'],
        ['treze', 'Ônibus 13'], ['trinta', 'Ônibus 30'], ['quinta', 'Passagem para quinta-feira'],
        ['silencio', 'Silêncio'], ['recusa', 'Recusa de gravação']
      ]);
      assert.equal(html.replace(/  <script src="\/piloto\/ensaio.js" defer><\/script>\n/, '')
        .replace(/\n  <aside aria-label="Ensaio do aplicativo"[\s\S]*?<\/template>/, ''),
        original.replace(/^[ \t]*<script[^>]*><\/script>\r?\n/gm, ''));
    } else {
      assert.deepEqual(conteudo, readFileSync(join(copia, 'test/piloto', nome.replace(/^piloto\//, ''))));
    }
    delete workerPiloto.estaticos['/' + nome];
  }
  assert.deepEqual(workerPiloto, workerNormal);
  const hash = buffer => createHash('sha256').update(buffer).digest('hex');
  assert.equal(hash(workerPiloto.fonte), hash(workerNormal.fonte));
  delete pacoteNormal['server/index.js'];
  delete pacotePiloto['server/index.js'];
  assert.deepEqual(pacotePiloto, pacoteNormal);
  assert.deepEqual(arquivos(join(copia, 'public')), fontePublica);
  assert.deepEqual(readdirSync(temporarios), []);
  assert.deepEqual(areasPublicacao(copia), []);
  assert.equal(executar('scripts/build.sh').status, 0);
  const workerDepois = separarWorker(readFileSync(join(dist, 'server/index.js')));
  assert.deepEqual(workerDepois, workerNormal);
});

test('copia migrações e manifesto sem incluir arquivos de ambiente na área de build', t => {
  const { copia, temporarios, executar } = fixture(t);
  mkdirSync(join(copia, 'drizzle'), { recursive: true });
  const sql = 'SELECT 42;\n';
  mkdirSync(join(copia, 'dist/.openai/drizzle'), { recursive: true });
  writeFileSync(join(copia, 'dist/.openai/drizzle/obsoleta.sql'), 'SELECT 0;\n');
  writeFileSync(join(copia, 'dist/.openai/anotacao.txt'), 'arquivo preservado');
  writeFileSync(join(copia, 'dist/nota.txt'), 'outro arquivo preservado');
  symlinkSync('nota.txt', join(copia, 'dist/atalho.txt'));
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
  assert.equal(existsSync(join(copia, 'dist/.openai/drizzle/obsoleta.sql')), false);
  assert.ok(existsSync(join(copia, 'dist/.openai/anotacao.txt')), 'o arquivo em .openai deve permanecer');
  assert.equal(readFileSync(join(copia, 'dist/.openai/anotacao.txt'), 'utf8'), 'arquivo preservado');
  assert.equal(readFileSync(join(copia, 'dist/nota.txt'), 'utf8'), 'outro arquivo preservado');
  assert.equal(lstatSync(join(copia, 'dist/atalho.txt')).isSymbolicLink(), true);
  assert.equal(readFileSync(join(copia, 'dist/atalho.txt'), 'utf8'), 'outro arquivo preservado');
  assert.deepEqual(
    readFileSync(join(copia, 'dist/.openai/hosting.json')),
    readFileSync(join(copia, '.openai/hosting.json'))
  );
  assert.deepEqual(readdirSync(temporarios), []);
  assert.deepEqual(areasPublicacao(copia), []);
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

test('remove as migrações obsoletas se o build atual não gerar migrações', t => {
  const { copia, executar } = fixture(t);
  const build = join(copia, 'scripts/build.sh');
  writeFileSync(build, readFileSync(build, 'utf8') + '\nrm -rf dist/.openai/drizzle\n');
  const migracoes = join(copia, 'dist/.openai/drizzle');
  mkdirSync(migracoes, { recursive: true });
  writeFileSync(join(migracoes, 'obsoleta.sql'), 'SELECT 0;\n');
  const piloto = executar('scripts/build-piloto.sh');
  assert.equal(piloto.status, 0, piloto.stderr);
  assert.equal(existsSync(migracoes), false);
  assert.ok(existsSync(join(copia, 'dist/server/index.js')));
});

for (const [destino, diretorio] of [
  ['dist', true], ['dist/.openai', true], ['dist/.openai/drizzle', true],
  ['dist/server', true], ['dist/server/index.js', false], ['dist/.openai/hosting.json', false]
]) {
  test('recusa o link simbólico de saída em ' + destino, t => {
    const { copia, executar, temporarios } = fixture(t);
    const protegido = join(copia, 'arquivo-do-usuario');
    const sentinela = diretorio ? join(protegido, 'anotacao.txt') : protegido;
    if (diretorio) mkdirSync(protegido);
    writeFileSync(sentinela, 'arquivo preservado');
    const link = join(copia, destino);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(protegido, link);
    const piloto = executar('scripts/build-piloto.sh');
    assert.equal(piloto.status, 1, piloto.stderr);
    assert.match(piloto.stderr, /link simbólico/);
    assert.equal(lstatSync(link).isSymbolicLink(), true);
    assert.equal(readFileSync(sentinela, 'utf8'), 'arquivo preservado');
    assert.deepEqual(readdirSync(temporarios), []);
  });
}

test('preserva um arquivo existente onde deveria haver um diretório de migrações', t => {
  const { copia, executar, temporarios } = fixture(t);
  const migracoes = join(copia, 'dist/.openai/drizzle');
  mkdirSync(dirname(migracoes), { recursive: true });
  writeFileSync(migracoes, 'arquivo preservado');
  const piloto = executar('scripts/build-piloto.sh');
  assert.equal(piloto.status, 1, piloto.stderr);
  assert.match(piloto.stderr, /diretório de migrações/);
  assert.equal(readFileSync(migracoes, 'utf8'), 'arquivo preservado');
  assert.deepEqual(readdirSync(temporarios), []);
});

function simularFalhaCopia(copia) {
  const executaveis = join(copia, 'bin');
  mkdirSync(executaveis);
  writeFileSync(join(executaveis, 'cp'), `#!/usr/bin/env bash
if [[ "$1" == '-R' && ( "$3" == 'dist/' || "$3" == .piloto-dist.*/novo/ ) ]]; then
  mkdir -p "$3/server" "$3/.openai/drizzle"
  /bin/cp "$2/server/index.js" "$3/server/index.js"
  printf 'manifesto incompleto\\n' > "$3/.openai/hosting.json"
  printf 'migração incompleta\\n' > "$3/.openai/drizzle/incompleta.sql"
  exit 8
fi
exec /bin/cp "$@"
`, { mode: 0o755 });
  return executaveis;
}

function pacoteAnterior(copia, executar) {
  const dist = join(copia, 'dist');
  assert.equal(executar('scripts/build.sh').status, 0);
  mkdirSync(join(dist, '.openai/drizzle'), { recursive: true });
  writeFileSync(join(dist, '.openai/drizzle/anterior.sql'), 'SELECT 0;\n');
  writeFileSync(join(dist, '.openai/hosting.json'), '{"versao":"anterior"}\n');
  writeFileSync(join(dist, 'nota.txt'), 'arquivo preservado');
  return arquivos(dist);
}

function areasPublicacao(copia) {
  return readdirSync(copia).filter(nome => nome.startsWith('.piloto-dist.'));
}

test('falha após copiar o worker preserva todos os arquivos do artefato anterior', t => {
  const { copia, temporarios, executar } = fixture(t);
  const anterior = pacoteAnterior(copia, executar);
  const executaveis = simularFalhaCopia(copia);
  const piloto = executar('scripts/build-piloto.sh', executaveis + ':' + process.env.PATH);
  assert.notEqual(piloto.status, 0, piloto.stderr);
  const atuais = arquivos(join(copia, 'dist'));
  assert.ok(atuais['server/index.js'].equals(anterior['server/index.js']), 'server/index.js foi alterado');
  assert.deepEqual(Object.keys(atuais), Object.keys(anterior));
  for (const [nome, conteudo] of Object.entries(anterior)) {
    assert.ok(atuais[nome].equals(conteudo), nome + ' foi alterado');
  }
  assert.deepEqual(readdirSync(temporarios), []);
  assert.deepEqual(areasPublicacao(copia), []);
});

test('falha na primeira cópia não publica um artefato incompleto', t => {
  const { copia, temporarios, executar } = fixture(t);
  const executaveis = simularFalhaCopia(copia);
  const piloto = executar('scripts/build-piloto.sh', executaveis + ':' + process.env.PATH);
  assert.notEqual(piloto.status, 0, piloto.stderr);
  assert.equal(existsSync(join(copia, 'dist')), false);
  assert.deepEqual(readdirSync(temporarios), []);
  assert.deepEqual(areasPublicacao(copia), []);
});

function simularFalhaMovimento(copia, movimentos) {
  const executaveis = join(copia, 'bin');
  mkdirSync(executaveis);
  writeFileSync(join(executaveis, 'node'), `#!/usr/bin/env bash
if [[ "$1" == '-e' ]]; then
  case "${'$'}{3##*/}:${'$'}{4##*/}" in
    ${movimentos.join('|')}) exit 8 ;;
  esac
fi
exec "${process.execPath}" "$@"
`, { mode: 0o755 });
  return executaveis + ':' + process.env.PATH;
}

test('falha ao guardar o artefato anterior mantém todos os arquivos publicados', t => {
  const { copia, executar } = fixture(t);
  const anterior = pacoteAnterior(copia, executar);
  const path = simularFalhaMovimento(copia, ['dist:anterior']);
  const piloto = executar('scripts/build-piloto.sh', path);
  assert.notEqual(piloto.status, 0, piloto.stderr);
  assert.deepEqual(arquivos(join(copia, 'dist')), anterior);
  assert.deepEqual(areasPublicacao(copia), []);
});

test('falha ao mover a primeira saída não deixa uma área de publicação', t => {
  const { copia, executar } = fixture(t);
  const path = simularFalhaMovimento(copia, ['novo:dist']);
  const piloto = executar('scripts/build-piloto.sh', path);
  assert.notEqual(piloto.status, 0, piloto.stderr);
  assert.equal(existsSync(join(copia, 'dist')), false);
  assert.deepEqual(areasPublicacao(copia), []);
});

for (const restauravel of [true, false]) {
  const cenario = restauravel ? 'restaura todo o artefato anterior' : 'mantém o backup se a restauração falhar';
  test('falha ao mover a nova saída ' + cenario, t => {
    const { copia, temporarios, executar } = fixture(t);
    const anterior = pacoteAnterior(copia, executar);
    const movimentos = restauravel ? ['novo:dist'] : ['novo:dist', 'anterior:dist'];
    const path = simularFalhaMovimento(copia, movimentos);
    const piloto = executar('scripts/build-piloto.sh', path);
    assert.notEqual(piloto.status, 0, piloto.stderr);
    assert.deepEqual(readdirSync(temporarios), []);
    if (restauravel) {
      assert.ok(existsSync(join(copia, 'dist')), 'a versão anterior deve voltar para dist');
      assert.deepEqual(arquivos(join(copia, 'dist')), anterior);
      assert.deepEqual(areasPublicacao(copia), []);
    } else {
      assert.equal(existsSync(join(copia, 'dist')), false);
      const [area] = areasPublicacao(copia);
      assert.ok(area, 'a cópia de segurança deve continuar disponível');
      assert.deepEqual(arquivos(join(copia, area, 'anterior')), anterior);
    }
  });
}

for (const [cenario, alterar] of [
  ['entrada antiga', html => html.replace('id="app" hidden', 'id="app"')],
  ['sem main', html => html.replace('<main id="app" hidden></main>', '')],
  ['sem head', html => html.replace('</head>', '')],
  ['sem corpo reconhecido', html => html.replace('class="charles-app"', '')],
  ['sem código clássico', html => html.replace(/^[ \t]*<script src=[^\n]+\n/gm, '')],
  ['sem módulo', html => html.replace(/^[ \t]*<script type="module"[^\n]+\n/m, '')],
  ['módulo antes do código clássico', html => html.replace(/(^[ \t]*<script src=[\s\S]+?)(^[ \t]*<script type="module"[^\n]+\n)/m, '$2$1')],
  ['script inesperado', html => html.replace('</head>', '  <script async src="extra.js"></script>\n</head>')],
  ['script ausente', html => html.replace('src="conversas.js"', 'src="ausente.js"')]
]) {
  test('não publica uma entrada inválida: ' + cenario, t => {
    const { copia, executar } = fixture(t);
    const index = join(copia, 'public/index.html');
    writeFileSync(index, alterar(readFileSync(index, 'utf8')));
    assert.notEqual(executar('scripts/build-piloto.sh').status, 0);
    assert.equal(existsSync(join(copia, 'dist')), false);
  });
}

for (const caminho of ['ensaio.js', ...amostras.map(nome => `amostras/${nome}.mp3`)]) {
  test('não substitui o build anterior se faltar ' + caminho, t => {
    const { copia, executar } = fixture(t);
    const anterior = pacoteAnterior(copia, executar);
    rmSync(join(copia, 'test/piloto', caminho));
    assert.notEqual(executar('scripts/build-piloto.sh').status, 0);
    assert.deepEqual(arquivos(join(copia, 'dist')), anterior);
  });
}

test('não substitui uma página ensaio preexistente em public', t => {
  const { copia, executar } = fixture(t);
  const existente = join(copia, 'public/ensaio.html');
  writeFileSync(existente, 'Página prévia');
  assert.notEqual(executar('scripts/build-piloto.sh').status, 0);
  assert.equal(readFileSync(existente, 'utf8'), 'Página prévia');
  assert.equal(existsSync(join(copia, 'dist')), false);
});

test('não sobrescreve uma área piloto preexistente em public', t => {
  const { copia, executar } = fixture(t);
  const existente = join(copia, 'public/piloto');
  mkdirSync(existente);
  writeFileSync(join(existente, 'ensaio.js'), 'Área prévia');
  assert.notEqual(executar('scripts/build-piloto.sh').status, 0);
  assert.equal(readFileSync(join(existente, 'ensaio.js'), 'utf8'), 'Área prévia');
  assert.equal(existsSync(join(copia, 'dist')), false);
});
