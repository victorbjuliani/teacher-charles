import { readFileSync } from 'node:fs';

// Separa as declarações de um arquivo pela consulta em que estão. A chave vazia guarda as regras que valem sempre.
export function lerRegras(nome) {
  const css = readFileSync(new URL('../../public/' + nome, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const consultas = new Map([['', []]]);
  let consulta = '';
  for (const [, abertura, seletor, corpo] of css.matchAll(/(@[^{}]+)\{|([^{}]+)\{([^{}]*)\}|\}/g)) {
    if (abertura) {
      consulta = abertura.trim();
      if (!consultas.has(consulta)) consultas.set(consulta, []);
    } else if (seletor) {
      const declaracoes = corpo.split(';').map(item => item.trim().replace(/\s+/g, ' ')).filter(Boolean);
      consultas.get(consulta).push([seletor.trim().replaceAll('.charles-app ', ''), declaracoes]);
    } else {
      consulta = '';
    }
  }
  return (seletor, noContexto = '') => (consultas.get(noContexto) ?? [])
    .filter(([outro]) => outro === seletor).flatMap(([, declaracoes]) => declaracoes);
}
