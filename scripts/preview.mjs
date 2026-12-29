import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { abrirBancoLocal } from '../test/support/sqlite-conta.mjs';

const endereco = '127.0.0.1';
const artefato = new URL('../dist/server/index.js', import.meta.url);
const migracoes = fileURLToPath(new URL('../dist/.openai/drizzle/', import.meta.url));
const dona = 'preview-dona';
const aluna = 'preview-aluna';

export async function criarPreview(porta = 4173, configuracao = {}) {
  const { default: worker } = await import(artefato);
  const { DB, sqlite } = abrirBancoLocal(migracoes);
  const papeis = new Map([['dona', dona], ['aluna', aluna]]);
  const usuarios = new Map();
  const repassar = new Set(['origin', 'content-type', 'content-length', 'range',
    'idempotency-key', 'x-charles-conta', 'x-charles-aviso']);
  const env = { ...configuracao, DB, CHARLES_OWNER_ID: dona };

  const server = createServer(async (entrada, saida) => {
    try {
      const host = endereco + ':' + server.address().port;
      if (entrada.headers.host !== host || !entrada.url.startsWith('/')) {
        saida.writeHead(400, { 'Cache-Control': 'no-store' }).end();
        return;
      }
      const url = new URL('http://' + host + entrada.url);
      const selecao = /^\/__preview\/conta\/(dona|aluna|sair)$/.exec(url.pathname);
      const sessao = /(?:^|;\s*)charles_preview=([^;]+)/.exec(entrada.headers.cookie)?.[1];
      if (entrada.method === 'GET' && selecao) {
        usuarios.delete(sessao);
        const papel = papeis.get(selecao[1]);
        const atributos = '; Path=/; HttpOnly; SameSite=Strict';
        let cookie = 'charles_preview=' + atributos + '; Max-Age=0';
        if (papel) {
          const novaSessao = randomUUID();
          usuarios.set(novaSessao, papel);
          cookie = 'charles_preview=' + novaSessao + atributos;
        }
        saida.writeHead(303, {
          'Cache-Control': 'no-store',
          'Location': '/',
          'Set-Cookie': cookie
        }).end();
        return;
      }
      const headers = new Headers(Object.fromEntries(
        Object.entries(entrada.headers).filter(([nome]) => repassar.has(nome))
      ));
      const usuario = usuarios.get(sessao);
      if (usuario) headers.set('oai-authenticated-user-id', usuario);

      const opcoes = { method: entrada.method, headers };
      if (!['GET', 'HEAD'].includes(entrada.method)) {
        opcoes.body = Readable.toWeb(Readable.from(entrada.iterator({ destroyOnReturn: false })));
        opcoes.duplex = 'half';
      }
      const resposta = await worker.fetch(new Request(url, opcoes), env);
      entrada.resume();
      const corpo = Buffer.from(await resposta.arrayBuffer());
      saida.writeHead(resposta.status, Object.fromEntries(resposta.headers)).end(corpo);
    } catch {
      saida.writeHead(500, { 'Cache-Control': 'no-store' }).end();
    }
  });

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(porta, endereco, resolve);
    });
  } catch (erro) {
    sqlite.close();
    throw erro;
  }
  server.once('close', () => sqlite.close());
  return { server, url: 'http://' + endereco + ':' + server.address().port };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  execFileSync('bash', [fileURLToPath(new URL('build.sh', import.meta.url))], { stdio: 'inherit' });
  const { url } = await criarPreview(Number(process.argv[2] ?? 4173));
  console.log('Preview local:', url);
  console.log('Conta de teste:', url + '/__preview/conta/dona', url + '/__preview/conta/aluna');
  console.log('Sair da conta:', url + '/__preview/conta/sair');
}
