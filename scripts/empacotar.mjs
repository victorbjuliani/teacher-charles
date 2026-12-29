import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';

// O Site executa um único módulo. Só a pasta pública é servida ao navegador.
const tipos = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.txt':'text/plain; charset=utf-8',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2'
};
export function fonteWorker(arquivos) {
  const partes = ['professor.js', 'conta.js', 'servicos.js', 'pronuncia.js', 'index.js']
    .map(nome => readFileSync(new URL('../worker/' + nome, import.meta.url), 'utf8'));
  return 'const arquivos = ' + JSON.stringify(arquivos) + ';\n' + partes.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arquivos = {};
  for (const entry of readdirSync('public', { recursive: true }).sort()) {
    const tipo = tipos[extname(entry)];
    if (tipo) arquivos['/' + entry] = [tipo, readFileSync('public/' + entry, 'base64')];
  }
  writeFileSync('dist/server/index.js', fonteWorker(arquivos));
  const destinoMigracoes = 'dist/.openai/drizzle';
  rmSync(destinoMigracoes, { recursive: true, force: true });
  cpSync('drizzle', destinoMigracoes, { recursive: true });
}
