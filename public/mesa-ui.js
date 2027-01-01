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

// Posições em px do documento. No mínimo, `fim` fica 12 px acima da borda de baixo. No teto, `inicio` fica 8 px abaixo da faixa de avisos.
// Entre os dois a página não se move. Se o trecho não cabe, vale o teto.
export function alvoDaRolagem({ inicio, fim, altura, rolagem, faixa = 0 }) {
  const teto = inicio - 8 - faixa, minimo = fim + 12 - altura;
  return Math.max(0, Math.min(teto, Math.max(rolagem, minimo)));
}

// O foco fora do Menu do cabeçalho o fecha. Com ele aberto, a tela não pede foco nem rolagem por conta própria.
export function menuAberto(documento) {
  return documento.getElementById?.('menu')?.open;
}

// Por faixa de avisos, onde a regra deixou o último começo na janela. Com `WeakRef`, a tela antiga pode sair da memória.
const ultimos = new WeakMap();

// A âncora de rolagem do navegador segura o começo no mesmo lugar da janela, e a faixa que cresce pode cobri-lo.
function conferirComeco(faixa, alturaDaFaixa, janela) {
  const ultimo = ultimos.get(faixa), comeco = ultimo.comeco.deref();
  // Se o começo saiu do lugar, a página fica como está. Fora do documento ou escondido, ele mede zero.
  const top = comeco?.getBoundingClientRect().top;
  if (!(Math.abs(top - ultimo.topo) <= 1)) return;
  const { innerHeight: altura, scrollY: rolagem } = janela;
  // Com `fim` em zero, a regra só sobe.
  const alvo = alvoDaRolagem({ inicio: top + rolagem, fim: 0, altura, rolagem, faixa: alturaDaFaixa });
  if (alvo === rolagem) return;
  janela.scrollTo(0, alvo);
  ultimo.topo = comeco.getBoundingClientRect().top;
}

// A faixa que some ou encolhe não move a página.
function observarFaixa(faixa, janela) {
  let altura = 0;
  new janela.ResizeObserver(() => {
    const antes = altura;
    altura = faixa.getBoundingClientRect().height;
    if (altura > antes) conferirComeco(faixa, altura, janela);
  }).observe(faixa);
}

// Move a página o mínimo para o trecho caber na janela. O foco que acompanha usa `preventScroll`.
// Se a faixa de avisos crescer depois e cobrir o começo, a página sobe até ele ficar abaixo dela.
export function trazerParaVista(inicio, fim) {
  const { top, bottom } = inicio.getBoundingClientRect?.() ?? {};
  // Fora do documento ou escondido, o começo mede zero. Sem tamanho, a página não se move.
  if (!(bottom > top)) return;
  const documento = inicio.ownerDocument, janela = documento.defaultView;
  const { innerHeight: altura, scrollY: rolagem } = janela;
  const faixa = documento.querySelector?.('.avisos');
  const alvo = alvoDaRolagem({
    inicio: top + rolagem,
    fim: fim.getBoundingClientRect().bottom + rolagem,
    altura, rolagem, faixa: faixa?.getBoundingClientRect().height
  });
  if (alvo !== rolagem) janela.scrollTo(0, alvo);
  if (!faixa || !janela.ResizeObserver) return;
  if (!ultimos.has(faixa)) observarFaixa(faixa, janela);
  // O navegador pode limitar a rolagem. Por isso a posição é lida depois dela.
  ultimos.set(faixa, { comeco: new WeakRef(inicio), topo: inicio.getBoundingClientRect().top });
}
