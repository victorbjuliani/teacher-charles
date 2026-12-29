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

function montar(ctx, tela, titulo) {
  ctx.raiz.replaceChildren(tela);
  titulo.tabIndex = -1;
  titulo.focus({ preventScroll: true });
  return () => tela.remove();
}

function pagina(ctx, classe = '') {
  const tela = ctx.raiz.ownerDocument.createElement('section');
  tela.className = 'plano-pagina ' + classe;
  return tela;
}

export function inicio(ctx) {
  if (!ctx.dados.preferencias?.boasVindas) return preferencias(ctx, true);

  const { cena, motivo, retomar } = ctx.recomendar(ctx.dados, ctx.cenas);
  const tela = pagina(ctx, 'plano-inicio');
  const destaque = elemento(tela, 'div', '', 'dupla plano-destaque');
  elemento(destaque, 'div', '', 'cena ' + (cena?.arte ?? 'charles'));
  const papel = elemento(destaque, 'div', '', 'papel');
  const titulo = elemento(papel, 'h1', cena?.titulo ?? 'Meu plano');
  elemento(papel, 'p', motivo);
  const acoes = elemento(papel, 'div', '', 'acoes');
  if (cena) {
    botao(acoes, retomar ? 'Retomar a conversa' : 'Começar a conversa', 'principal', () => {
      ctx.ir('cena', cena.id);
    });
  }
  botao(acoes, 'Escolher outra conversa', 'simples', () => ctx.ir('catalogo'));

  const atalhos = elemento(tela, 'div', '', 'plano-atalhos');
  const progresso = botao(atalhos, '', 'plano-progresso', () => ctx.ir('progresso'));
  const resumo = elemento(progresso, 'span');
  elemento(resumo, 'strong', 'Meu progresso');
  elemento(resumo, 'span', 'Veja o que já conseguiu fazer.');
  botao(atalhos, 'Ajustar som e letra', 'simples', () => ctx.ir('ajustes'));
  return montar(ctx, tela, titulo);
}

export function catalogo(ctx, habilidadeId = '') {
  const habilidade = ctx.habilidades.find(item => item.id === habilidadeId);
  const tela = pagina(ctx, 'plano-catalogo');
  const titulo = elemento(tela, 'h1', habilidade?.titulo ?? 'O que você quer fazer?');
  elemento(tela, 'p', habilidade?.descritor ?? 'Escolha uma habilidade para ver as conversas.');
  if (habilidade) {
    const lista = elemento(tela, 'ul', '', 'plano-lista');
    for (const cena of ctx.cenas.filter(item => item.habilidade === habilidade.id)) {
      botao(elemento(lista, 'li'), cena.titulo, 'plano-escolha', () => ctx.ir('cena', cena.id));
    }
  } else {
    const grupos = Map.groupBy(ctx.habilidades, item => item.grupo);
    const areas = elemento(tela, 'div', '', 'plano-grupos');
    for (const [nome, itens] of grupos) {
      const grupo = elemento(areas, 'section', '', 'papel plano-grupo');
      elemento(grupo, 'h2', nome);
      const lista = elemento(grupo, 'ul', '', 'plano-lista');
      for (const item of itens) {
        botao(elemento(lista, 'li'), item.titulo, 'plano-escolha', () => ctx.ir('catalogo', item.id));
      }
    }
  }
  botao(tela, 'Voltar', 'simples', () => ctx.ir(habilidade ? 'catalogo' : 'inicio'));
  return montar(ctx, tela, titulo);
}

function escolha(pai, nome, rotulo, opcoes, atual) {
  const label = elemento(pai, 'label', rotulo);
  const campo = elemento(label, 'select');
  campo.name = nome;
  for (const [valor, texto] of opcoes) elemento(campo, 'option', texto).value = valor;
  campo.value = atual;
  return campo;
}

export function ajustes(ctx) {
  return preferencias(ctx, false);
}

function preferencias(ctx, primeira) {
  const atual = ctx.dados.preferencias ?? {};
  const tela = pagina(ctx, 'dupla plano-config');
  elemento(tela, 'div', '', 'cena charles');
  const papel = elemento(tela, 'div', '', 'papel');
  const titulo = elemento(papel, 'h1', primeira ? 'Boas-vindas!' : 'Ajustes');
  elemento(papel, 'p', 'Você pode testar o som e escolher a letra e a ajuda que prefere.');
  const estadoSom = elemento(papel, 'p', '', 'plano-estado');
  estadoSom.setAttribute('role', 'status');
  let som;
  function pararSom() {
    som = undefined;
    ctx.pararAudio();
    ouvir.textContent = 'Testar o som';
  }
  const ouvir = botao(papel, 'Testar o som', 'apoio', async () => {
    if (som) return pararSom();
    estadoSom.textContent = '';
    const teste = ctx.falar({ en: '', pt: '' }, false, '/audio/3.mp3').catch(() => false);
    som = teste;
    ouvir.textContent = 'Parar o som';
    const tocou = await teste;
    if (som !== teste) return;
    som = undefined;
    ouvir.textContent = 'Testar o som';
    estadoSom.textContent = tocou ? 'O teste terminou.' : 'O som não tocou. Você pode tentar de novo.';
  });
  papel.insertBefore(ouvir, estadoSom);

  const campos = elemento(papel, 'fieldset', '', 'plano-campos');
  const letra = escolha(campos, 'grande', 'Tamanho da letra', [['normal', 'Normal'], ['grande', 'Maior']],
    atual.grande ? 'grande' : 'normal');
  const raiz = tela.ownerDocument.documentElement;
  letra.addEventListener('change', () => raiz.classList.toggle('large', letra.value === 'grande'));
  const ajuda = escolha(campos, 'ajuda', 'Ajuda nas conversas',
    [['normal', 'Quando eu pedir'], ['mais', 'Mais ajuda'], ['menos', 'Menos ajuda']], atual.ajuda ?? 'normal');
  const interesse = escolha(campos, 'interesse', 'O que você quer praticar?',
    [['', 'Deixar para depois'], ...ctx.habilidades.map(item => [item.id, item.titulo])], atual.interesse ?? '');
  const escolhido = elemento(interesse.parentElement, 'span', '', 'plano-interesse');
  escolhido.setAttribute('aria-hidden', 'true');
  function mostrarInteresse() {
    escolhido.textContent = ctx.habilidades.find(item => item.id === interesse.value)?.titulo ?? '';
  }
  interesse.addEventListener('change', mostrarInteresse);
  mostrarInteresse();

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
    raiz.classList.toggle('large', Boolean(ctx.dados.preferencias?.grande));
    desmontar();
  };
}
