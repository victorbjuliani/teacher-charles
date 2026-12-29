const svgNS = 'http://www.w3.org/2000/svg';

export function inserirIcone(pai, nome) {
  const svg = pai.ownerDocument.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'icone');
  svg.setAttribute('aria-hidden', 'true');
  const uso = pai.ownerDocument.createElementNS(svgNS, 'use');
  uso.setAttribute('href', 'img/icones.svg#' + nome);
  svg.append(uso);
  pai.prepend(svg);
  return svg;
}

const objetos = { 'Dia a dia': 1, 'Viagens': 2, 'Outras conversas': 0, caderno: 3 };

export function ilustrar(pai, nome) {
  const objeto = pai.ownerDocument.createElement('span');
  objeto.className = 'object object-' + objetos[nome];
  objeto.setAttribute('aria-hidden', 'true');
  pai.prepend(objeto);
}

// O rótulo fica em um span para trocar de texto sem apagar o ícone.
export function rotular(controle, texto, nome) {
  const legenda = controle.ownerDocument.createElement('span');
  legenda.textContent = texto;
  controle.append(legenda);
  inserirIcone(controle, nome);
  return legenda;
}

export function inserirOnda(pai) {
  const onda = inserirIcone(pai, 'onda');
  onda.setAttribute('class', 'icone onda');
  pai.append(onda);
  return onda;
}

export function montarMesa(pai, arte) {
  const documento = pai.ownerDocument;
  const mesa = documento.createElement('div');
  const cena = documento.createElement('div');
  const balao = documento.createElement('div');
  mesa.className = 'mesa';
  cena.className = 'cena ' + arte;
  balao.className = 'balao';
  inserirIcone(balao, 'ponta').setAttribute('class', 'balao-ponta');
  mesa.append(cena, balao);
  pai.append(mesa);
  return balao;
}
