import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { abrirBancoLocal } from './sqlite-conta.mjs';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const origem = 'https://charles.example';
const papeis = { dona: 'dona-sintetica', aluna: 'aluna-sintetica' };

export async function empacotarParaAceite(t) {
  const copia = mkdtempSync(join(tmpdir(), 'charles-aceite-'));
  t.after(() => rmSync(copia, { recursive: true, force: true }));
  for (const entrada of ['public', 'worker', 'drizzle', 'package.json', 'scripts/build.sh',
    'scripts/empacotar.mjs', '.openai/hosting.json']) {
    cpSync(join(raiz, entrada), join(copia, entrada), { recursive: true });
  }
  execFileSync('bash', ['scripts/build.sh'], {
    cwd: copia, env: { PATH: process.env.PATH }, timeout: 30_000
  });
  const dist = join(copia, 'dist');
  const entrada = join(dist, 'server/index.js');
  const { default: worker } = await import(pathToFileURL(entrada).href);
  const modulos = ['avaliar', 'cenas', 'evolucao', 'exemplos', 'guiada-evidencia', 'legado', 'sessao', 'wav'];
  for (const nome of modulos) {
    const resposta = await worker.fetch(new Request(origem + '/' + nome + '.js'), {});
    assert.equal(resposta.status, 200, nome);
    writeFileSync(join(copia, nome + '.js'), await resposta.text());
  }

  let reinicios = 0;
  return {
    dist,
    modulo: nome => import(pathToFileURL(join(copia, nome + '.js')).href),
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
        sqlite,
        usarWorker: outro => { atual = outro; },
        requisitar(caminho, { papel, ...opcoes } = {}) {
          const url = new URL(caminho, origem);
          assert.equal(url.origin, origem);
          const headers = new Headers(opcoes.headers);
          headers.set('origin', origem);
          if (papel) headers.set('oai-authenticated-user-id', papeis[papel]);
          return atual.fetch(new Request(url, { ...opcoes, headers }), env);
        }
      };
    }
  };
}
