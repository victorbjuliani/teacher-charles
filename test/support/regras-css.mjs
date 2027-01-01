import { readFileSync } from 'node:fs';

// Lista as regras de um arquivo, na ordem em que estão, como [consulta, seletor, declarações].
// A consulta vazia é a das regras que valem sempre. Consultas aninhadas viram uma só, da de fora para a de dentro.
export function listarRegras(nome) {
  const css = readFileSync(new URL('../../public/' + nome, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const regras = [];
  const abertas = [];
  let consulta = '';
  for (const [, abertura, seletor, corpo] of css.matchAll(/(@[^{}]+)\{|([^{}]+)\{([^{}]*)\}|\}/g)) {
    if (abertura) {
      abertas.push(abertura.trim());
      consulta = abertas.join(' ');
    } else if (seletor) {
      const declaracoes = corpo.split(';').map(item => item.trim().replace(/\s+/g, ' ')).filter(Boolean);
      regras.push([consulta, seletor.trim(), declaracoes]);
    } else {
      abertas.pop();
      consulta = abertas.join(' ');
    }
  }
  return regras;
}

// Devolve as declarações de um seletor, escrito sem o prefixo .charles-app, nas regras de uma consulta.
export function lerRegras(nome) {
  const regras = listarRegras(nome);
  return (seletor, noContexto = '') => regras
    .filter(([consulta, outro]) => consulta === noContexto && outro.replaceAll('.charles-app ', '') === seletor)
    .flatMap(([, , declaracoes]) => declaracoes);
}
