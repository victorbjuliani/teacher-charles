import { inserirIcone, montarMesa } from './mesa-ui.js';

function elemento(pai, tag, texto = '', classe = '') {
  const no = pai.ownerDocument.createElement(tag);
  no.className = classe;
  no.textContent = texto;
  pai.append(no);
  return no;
}

function botao(pai, texto, classe, agir) {
  const no = elemento(pai, 'button', texto, classe);
  no.type = 'button';
  no.addEventListener('click', agir);
  return no;
}

function montar(ctx, tela, titulo, preventScroll = true) {
  ctx.raiz.replaceChildren(tela);
  titulo.tabIndex = -1;
  titulo.focus({ preventScroll });
  return () => tela.remove();
}

function pagina(ctx, classe = '') {
  const tela = ctx.raiz.ownerDocument.createElement('section');
  tela.className = 'plano-pagina ' + classe;
  return tela;
}

const objetos = { 'Dia a dia': 1, 'Viagens': 2, 'Outras conversas': 0 };

function ilustrar(pai, grupo) {
  const objeto = pai.ownerDocument.createElement('span');
  objeto.className = 'object object-' + objetos[grupo];
  objeto.setAttribute('aria-hidden', 'true');
  pai.prepend(objeto);
}

function tituloIlustrado(pai, tag, texto, grupo) {
  const titulo = elemento(pai, tag, texto, 'plano-ilustrado');
  ilustrar(titulo, grupo);
  return titulo;
}

export function inicio(ctx) {
  if (!ctx.confirmados.preferencias?.boasVindas) return preferencias(ctx, true);

  const { cena, motivo, retomar } = ctx.recomendar(ctx.confirmados, ctx.cenas);
  const tela = pagina(ctx, 'plano-inicio');
  const balao = montarMesa(tela, cena?.arte ?? 'charles');
  const titulo = elemento(balao, 'h1', cena?.titulo ?? 'Meu plano');
  elemento(balao, 'p', motivo);
  if (cena) {
    const acao = botao(balao, retomar ? 'Retomar a conversa' : 'Começar a conversa', 'principal', () => {
      ctx.ir('cena', cena.id);
    });
    inserirIcone(acao, 'ondas');
  }

  const atalhos = elemento(tela, 'section', '', 'plano-atalhos faixa-xadrez');
  elemento(atalhos, 'h2', 'Seu plano de conversas');
  const areas = elemento(atalhos, 'div', '', 'plano-areas');
  for (const nome of new Set(ctx.habilidades.map(item => item.grupo))) {
    const atalho = botao(areas, nome, 'plano-area', () => ctx.ir('catalogo', nome));
    ilustrar(atalho, nome);
  }
  const progresso = botao(atalhos, 'Meu progresso', 'simples plano-progresso', () => ctx.ir('progresso'));
  inserirIcone(progresso, 'caderno');
  return montar(ctx, tela, titulo);
}

export function catalogo(ctx, destino = '') {
  const habilidade = ctx.habilidades.find(item => item.id === destino);
  const tela = pagina(ctx, 'plano-catalogo');
  const titulo = habilidade
    ? tituloIlustrado(tela, 'h1', habilidade.titulo, habilidade.grupo)
    : elemento(tela, 'h1', 'O que você quer fazer?');
  let foco = titulo;
  if (habilidade) {
    elemento(tela, 'p', habilidade.descritor);
    const lista = elemento(tela, 'ul', '', 'plano-lista');
    for (const cena of ctx.cenas.filter(item => item.habilidade === habilidade.id)) {
      botao(elemento(lista, 'li'), cena.titulo, 'plano-escolha', () => ctx.ir('cena', cena.id));
    }
  } else {
    const grupos = Map.groupBy(ctx.habilidades, item => item.grupo);
    const areas = elemento(tela, 'div', '', 'plano-grupos');
    for (const [nome, itens] of grupos) {
      const grupo = elemento(areas, 'section', '', 'plano-grupo');
      const subtitulo = tituloIlustrado(grupo, 'h2', nome, nome);
      if (nome === destino) foco = subtitulo;
      const lista = elemento(grupo, 'ul', '', 'plano-lista');
      for (const item of itens) {
        botao(elemento(lista, 'li'), item.titulo, 'plano-escolha', () => ctx.ir('catalogo', item.id));
      }
    }
  }
  botao(tela, 'Voltar', 'simples', () => {
    if (habilidade) ctx.ir('catalogo', habilidade.grupo);
    else ctx.ir('inicio');
  });
  return montar(ctx, tela, foco, false);
}

function escolha(pai, nome, rotulo, opcoes, atual) {
  const label = elemento(pai, 'label', rotulo);
  const campo = elemento(label, 'select');
  campo.name = nome;
  for (const [valor, texto] of opcoes) elemento(campo, 'option', texto).value = valor;
  if (opcoes.some(([valor]) => valor === atual)) campo.value = atual;
  const escolhido = elemento(label, 'span', '', 'plano-valor');
  escolhido.setAttribute('aria-hidden', 'true');
  function mostrarEscolha() { escolhido.textContent = campo.selectedOptions[0].textContent; }
  campo.addEventListener('change', mostrarEscolha);
  mostrarEscolha();
  return campo;
}

export function ajustes(ctx) {
  return preferencias(ctx, false);
}

function preferencias(ctx, primeira) {
  const atual = ctx.confirmados.preferencias ?? {};
  const tela = pagina(ctx, 'plano-config');
  const balao = montarMesa(tela, 'cafe');
  const titulo = elemento(balao, 'h1', primeira ? 'Boas-vindas!' : 'Ajustes');
  if (primeira) elemento(balao, 'p', 'Sou o Charles. Vamos praticar inglês juntos, no seu ritmo.');
  const estadoSom = elemento(balao, 'p', '', 'plano-estado');
  estadoSom.setAttribute('role', 'status');
  let som;
  function pararSom() {
    som = undefined;
    ctx.pararAudio();
    rotuloSom.textContent = 'Testar o som';
  }
  const ouvir = botao(balao, '', primeira ? 'principal' : 'apoio', async () => {
    if (som) return pararSom();
    estadoSom.textContent = '';
    const teste = ctx.falar({ en: '', pt: '' }, false, '/audio/3.mp3').catch(() => false);
    som = teste;
    rotuloSom.textContent = 'Parar o som';
    const tocou = await teste;
    if (som !== teste) return;
    som = undefined;
    rotuloSom.textContent = 'Testar o som';
    estadoSom.textContent = tocou ? 'O teste terminou.' : 'O som não tocou. Você pode tentar de novo.';
  });
  inserirIcone(ouvir, 'ondas');
  const rotuloSom = elemento(ouvir, 'span', 'Testar o som');
  balao.insertBefore(ouvir, estadoSom);

  const papel = elemento(tela, 'div', '', 'plano-preferencias faixa-xadrez');
  const campos = elemento(papel, 'fieldset', '', 'plano-campos');
  const letra = escolha(campos, 'grande', 'Tamanho da letra', [['normal', 'Normal'], ['grande', 'Maior']],
    atual.grande ? 'grande' : 'normal');
  const raiz = tela.ownerDocument.documentElement;
  letra.addEventListener('change', () => raiz.classList.toggle('large', letra.value === 'grande'));
  const ajuda = escolha(campos, 'ajuda', 'Ajuda nas conversas',
    [['normal', 'Quando eu pedir'], ['mais', 'Mais ajuda'], ['menos', 'Menos ajuda']], atual.ajuda ?? 'normal');
  const interesse = escolha(campos, 'interesse', 'O que você quer praticar?',
    [['', 'Deixar para depois'], ...ctx.habilidades.map(item => [item.id, item.titulo])], atual.interesse ?? '');

  const estado = elemento(papel, 'p', '', 'plano-estado');
  estado.setAttribute('role', 'status');
  const acoes = elemento(papel, 'div', '', 'acoes');
  const ajudaTela = botao(acoes, 'Ajuda', 'simples', () => ctx.ir('ajuda'));
  let salvando = false;
  ctx.aoSair(() => !salvando);
  const salvar = botao(acoes, primeira ? 'Ir para meu plano' : 'Salvar e voltar ao plano', 'principal', async () => {
    if (salvando) return;
    salvando = true;
    salvar.setAttribute('aria-disabled', 'true');
    campos.disabled = ajudaTela.disabled = true;
    estado.textContent = 'Salvando suas escolhas…';
    const dados = ctx.dados;
    const prefs = { ...dados.preferencias, grande: letra.value === 'grande', ajuda: ajuda.value, boasVindas: true };
    if (interesse.value) prefs.interesse = interesse.value;
    else delete prefs.interesse;
    const ok = await ctx.salvar({ ...dados, preferencias: prefs }).catch(() => false);
    if (!tela.isConnected || ctx.signal.aborted) return;
    salvando = false;
    salvar.removeAttribute('aria-disabled');
    campos.disabled = ajudaTela.disabled = false;
    if (ok) ctx.ir('inicio');
    else estado.textContent = 'Não foi possível salvar suas escolhas. Tente de novo ou abra a Ajuda.';
  });
  acoes.insertBefore(salvar, ajudaTela);
  const desmontar = montar(ctx, tela, titulo);
  return () => {
    if (som) pararSom();
    raiz.classList.toggle('large', Boolean(ctx.confirmados.preferencias?.grande));
    desmontar();
  };
}
