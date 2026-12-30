import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { abrirBancoLocal } from './sqlite-conta.mjs';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
export const origem = 'https://charles.example';
export const segredo = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-ant-|sk-proj-|sk-svcacct-|sk-)[A-Za-z0-9_-]{24,}/;
const papeis = { dona: 'dona-sintetica', aluna: 'aluna-sintetica' };

// Baixa do Worker a página, os scripts que ela carrega e tudo o que eles importam.
async function baixarCliente(worker, pasta) {
  async function baixar(caminho) {
    const resposta = await worker.fetch(new Request(origem + caminho), {});
    assert.equal(resposta.status, 200, caminho + ' falta no pacote');
    return resposta.text();
  }
  const html = await baixar('/');
  const classicos = [...html.matchAll(/<script src="([^"]+)" defer>/g)].map(([, nome]) => nome);
  const [, entrada] = html.match(/<script type="module" src="([^"]+)">/);
  const baixados = new Set();
  async function seguir(nome) {
    if (baixados.has(nome)) return;
    baixados.add(nome);
    const fonte = await baixar('/' + nome);
    writeFileSync(join(pasta, nome), fonte);
    for (const [, outro] of fonte.matchAll(/\b(?:from|import)\s+['"]\.\/([^'"]+)['"]/g)) await seguir(outro);
  }
  mkdirSync(pasta);
  writeFileSync(join(pasta, 'package.json'), '{"type":"module"}');
  await seguir(entrada);
  return { html, entrada, classicos: await Promise.all(classicos.map(nome => baixar('/' + nome))) };
}

export async function empacotarParaAceite(t, { piloto = false } = {}) {
  const copia = mkdtempSync(join(tmpdir(), 'charles-aceite-'));
  t.after(() => rmSync(copia, { recursive: true, force: true }));
  const script = piloto ? 'scripts/build-piloto.sh' : 'scripts/build.sh';
  for (const entrada of ['public', 'worker', 'drizzle', 'package.json', 'scripts/build.sh',
    'scripts/empacotar.mjs', '.openai/hosting.json', ...piloto ? [script, 'test/piloto'] : []]) {
    cpSync(join(raiz, entrada), join(copia, entrada), { recursive: true });
  }
  execFileSync('bash', [script], { cwd: copia, env: { PATH: process.env.PATH }, timeout: 30_000 });
  const dist = join(copia, 'dist');
  const entrada = join(dist, 'server/index.js');
  const { default: worker } = await import(pathToFileURL(entrada).href);
  const pasta = join(copia, 'cliente');
  const cliente = await baixarCliente(worker, pasta);

  // A primeira linha do Worker traz os arquivos que ele serve.
  const [primeira] = readFileSync(entrada, 'utf8').split('\n', 1);
  const estaticos = JSON.parse(primeira.slice('const arquivos = '.length, -1));

  let reinicios = 0, abas = 0;
  return {
    dist, estaticos,
    modulo: nome => import(pathToFileURL(join(pasta, nome + '.js')).href),
    // Cada aba carrega os módulos de novo, como o navegador ao abrir a página.
    novaAba() {
      const aba = join(copia, 'aba-' + ++abas);
      cpSync(pasta, aba, { recursive: true });
      return { ...cliente, entrada: pathToFileURL(join(aba, cliente.entrada)).href };
    },
    async reiniciar() {
      const destino = join(copia, 'worker-' + ++reinicios + '.mjs');
      copyFileSync(entrada, destino);
      return (await import(pathToFileURL(destino).href)).default;
    },
    abrir(t, config = {}) {
      const { DB, sqlite } = abrirBancoLocal(join(dist, '.openai/drizzle'));
      t.after(() => sqlite.close());
      const env = { ...config, DB, CHARLES_OWNER_ID: papeis.dona };
      let atual = worker;
      return {
        sqlite, env,
        usarWorker: outro => { atual = outro; },
        requisitar(caminho, { papel, ...opcoes } = {}) {
          const url = new URL(caminho, origem);
          assert.equal(url.origin, origem);
          const headers = new Headers(opcoes.headers);
          if (!headers.has('origin')) headers.set('origin', origem);
          if (papel) headers.set('oai-authenticated-user-id', papeis[papel]);
          return atual.fetch(new Request(url, { ...opcoes, headers }), env);
        }
      };
    }
  };
}
