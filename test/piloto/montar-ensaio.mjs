import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [publico] = process.argv.slice(2);
const entrada = await readFile(join(publico, 'index.html'), 'utf8');
const scripts = [];
const html = entrada.replace(
  /^[ \t]*<script (?:src="([\w-]+\.js)" defer|type="module" src="([\w-]+\.js)")><\/script>\r?\n/gm,
  (_, classico, modulo) => {
    scripts.push({ nome: classico ?? modulo, tipo: classico ? 'classic' : 'module' });
    return '';
  }
);
const ordem = scripts.map(({ tipo }) => tipo[0]).join('');
if (!/^c+m$/.test(ordem) || /<\/?script\b/i.test(html) ||
    !html.includes('<main id="app" hidden></main>') || !html.includes('</head>') ||
    !html.includes('<body class="charles-app">')) {
  throw new Error('O ensaio precisa da entrada integrada do Teacher Charles.');
}
await Promise.all(scripts.map(({ nome }) => readFile(join(publico, nome))));

const referencias = scripts.map(({ nome, tipo }) =>
  `<span data-src="/${nome}" data-tipo="${tipo}"></span>`).join('\n');
const painel = `
  <aside aria-label="Ensaio do aplicativo" style="padding:.5rem 1rem;text-align:center;border-bottom:1px solid">
    <span id="piloto-estado" role="status">Preparando o ensaio. Se demorar, recarregue a página.</span>
    <label>Entrada sintética
      <select id="piloto-entrada" style="min-height:44px;font:inherit" disabled>
        <option value="aceito">Resposta curta</option>
        <option value="aeroporto">Abertura do aeroporto</option>
        <option value="confirmo">Escolha de assento</option>
        <option value="hotel">Pedido no hotel com ruído</option>
        <option value="bilingue">Tema em português e inglês</option>
        <option value="treze">Ônibus 13</option>
        <option value="trinta">Ônibus 30</option>
        <option value="quinta">Passagem para quinta-feira</option>
        <option value="silencio">Silêncio</option>
        <option value="recusa">Recusa de gravação</option>
      </select>
    </label>
  </aside>
  <template id="piloto-scripts">
${referencias}
  </template>`;
await writeFile(join(publico, 'ensaio.html'), html
  .replace('</head>', '  <script src="/piloto/ensaio.js" defer></script>\n</head>')
  .replace('<body class="charles-app">', '$&' + painel), { flag: 'wx' });
