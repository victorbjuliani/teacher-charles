import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';

// O Site executa um único módulo. Só a pasta pública é servida ao navegador.
const tipos = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.txt':'text/plain; charset=utf-8',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2'
};
const arquivos = {};
for (const entry of readdirSync('public', { recursive:true }).sort()) {
  const tipo = tipos[extname(entry)];
  if (tipo) arquivos['/'+entry] = [tipo,readFileSync('public/'+entry, 'base64')];
}
const fonte = ['worker/professor.js', 'worker/conta.js', 'worker/index.js'].map(path=>readFileSync(path,'utf8')).join('\n');
writeFileSync('dist/server/index.js', 'const arquivos = '+JSON.stringify(arquivos)+';\n'+fonte);
const destinoMigracoes = 'dist/.openai/drizzle';
rmSync(destinoMigracoes, { recursive: true, force: true });
cpSync('drizzle', destinoMigracoes, { recursive: true });
