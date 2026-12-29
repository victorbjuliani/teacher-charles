import { avisoClareza } from './retorno-oral.js';
import { exemploDaEtapa } from './exemplos.js';

function elemento(pai, tipo, texto = '', classe = '') {
  const no = pai.ownerDocument.createElement(tipo);
  no.textContent = texto;
  no.className = classe;
  pai.append(no);
  return no;
}

function botao(pai, texto, classe, agir) {
  const no = elemento(pai, 'button', texto, classe);
  no.type = 'button';
  no.addEventListener('click', agir);
  return no;
}

function pagina(ctx, nome, descricao) {
  const tela = ctx.raiz.ownerDocument.createElement('section');
  tela.className = 'perfil-pagina';
  const titulo = elemento(tela, 'h1', nome);
  titulo.tabIndex = -1;
  elemento(tela, 'p', descricao);
  function montar() {
    ctx.raiz.replaceChildren(tela);
    titulo.focus();
    return () => tela.remove();
  }
  return { tela, titulo, montar };
}

const etapas = ['abertura', 'virada', 'confirmacao', 'exemplo'];

function catalogoDeAudio(cenas, legadas = []) {
  const arquivos = new Map(legadas.map(([en], indice) => [en, '/audio/' + indice + '.mp3']));
  for (const cena of cenas) {
    for (const etapa of ['virada', 'confirmacao']) {
      const { frase, arquivo } = exemploDaEtapa(cena, etapa);
      if (frase) arquivos.set(frase.en, arquivo);
    }
    for (const etapa of etapas) {
      const en = cena[etapa]?.en;
      if (en) arquivos.set(en, '/audio/cenas/' + cena.id + '-' + etapa + '.mp3');
    }
  }
  return arquivos;
}

const chaveDaFrase = ({ id, en, pt, origem }) => JSON.stringify([id, en, pt, origem]);

export function frases(ctx) {
  const { tela, titulo, montar } = pagina(ctx, 'Minhas frases', 'Ouça suas frases ou use uma delas em outra conversa.');
  const doc = tela.ownerDocument;
  const controle = new AbortController();
  const { signal } = controle;
  const arquivos = catalogoDeAudio(ctx.cenas, ctx.falasLegadas);
  const titulos = new Map(ctx.cenas.map(cena => [cena.id, cena.titulo]));
  const vazio = elemento(tela, 'div', '', 'papel perfil-bloco');
  elemento(vazio, 'p', 'Durante uma conversa, toque em “Guardar frase” na fala que quiser encontrar aqui.');
  botao(vazio, 'Escolher uma conversa', 'principal', () => ctx.ir('catalogo'));
  const lista = elemento(tela, 'ul', '', 'perfil-lista');
  const linhas = new Map();
  let som;
  let salvando = false;

  function parar() {
    if (!som) return;
    const anterior = som;
    som = undefined;
    anterior.botao.textContent = anterior.rotulo;
    ctx.pararAudio();
  }

  async function ouvir(linha, botao, rotulo, lento) {
    const repetir = som?.botao === botao;
    parar();
    if (repetir) return;
    const { frase, estadoSom } = linha;
    estadoSom.textContent = '';
    const atual = { linha, botao, rotulo };
    som = atual;
    botao.textContent = 'Parar áudio';
    const concluiu = await ctx.falar(frase, lento, arquivos.get(frase.en) ?? '').catch(() => false);
    if (som !== atual) return;
    som = undefined;
    botao.textContent = rotulo;
    if (!concluiu) estadoSom.textContent = 'Áudio indisponível. Você pode ler a frase ou tentar de novo.';
  }

  function criarLinha(frase) {
    const item = elemento(lista, 'li', '', 'papel perfil-bloco');
    const conteudo = elemento(item, 'div', '', 'perfil-conteudo');
    const origem = titulos.get(frase.origem);
    if (origem) elemento(conteudo, 'p', origem, 'perfil-origem');
    const ingles = elemento(conteudo, 'h2', frase.en, 'perfil-ingles');
    ingles.lang = 'en';
    const traducao = elemento(conteudo, 'p', frase.pt);
    traducao.hidden = true;
    const estadoSom = elemento(conteudo, 'p', '', 'erro perfil-estado');
    estadoSom.setAttribute('role', 'status');
    const audio = elemento(conteudo, 'div', '', 'acoes perfil-audio');
    const linha = { frase, item, conteudo, estadoSom };
    const normal = botao(audio, 'Ouvir', 'apoio', () => ouvir(linha, normal, 'Ouvir', false));
    const lento = botao(audio, 'Devagar', 'apoio', () => ouvir(linha, lento, 'Devagar', true));
    if (frase.pt) {
      const traduzir = botao(conteudo, 'Mostrar tradução', 'simples', () => {
        traducao.hidden = !traducao.hidden;
        traduzir.textContent = traducao.hidden ? 'Mostrar tradução' : 'Ocultar tradução';
        traduzir.setAttribute('aria-expanded', String(!traducao.hidden));
      });
      traduzir.setAttribute('aria-expanded', 'false');
    }
    botao(conteudo, 'Usar em uma conversa', 'principal', () => ctx.ir('livre', linha.frase.en));
    linha.retirar = botao(conteudo, 'Retirar das frases', 'simples', () => alterar(linha, false));
    linha.estado = elemento(item, 'p', '', 'perfil-estado');
    linha.estado.setAttribute('role', 'status');
    linha.desfazer = botao(item, 'Desfazer', 'apoio', () => alterar(linha, true));
    linha.desfazer.hidden = true;
    return linha;
  }

  function atualizarControles() {
    const bloqueado = String(salvando);
    for (const linha of linhas.values()) {
      linha.retirar.setAttribute('aria-disabled', bloqueado);
      linha.desfazer.setAttribute('aria-disabled', bloqueado);
    }
  }

  function confirmar() {
    const salvas = (ctx.confirmados.frases ?? []).filter(frase => frase.en);
    const chaves = new Set();
    for (const frase of salvas) {
      const chave = chaveDaFrase(frase);
      chaves.add(chave);
      if (!linhas.has(chave)) linhas.set(chave, criarLinha(frase));
    }
    for (const [chave, linha] of linhas) {
      const presente = chaves.has(chave);
      if (!presente && som?.linha === linha) parar();
      if (linha.pedido?.restaurar === presente) {
        linha.pedido = undefined;
        linha.desfazivel = !presente;
        linha.estado.className = 'perfil-estado';
        linha.estado.textContent = presente ? 'Frase restaurada.' : 'Frase retirada.';
        const manterFoco = linha.item.contains(doc.activeElement);
        linha.conteudo.hidden = !presente;
        linha.desfazer.hidden = presente;
        if (manterFoco) (presente ? linha.retirar : linha.desfazer).focus();
      } else if (!presente && !linha.desfazivel) {
        if (linha.item.contains(doc.activeElement)) titulo.focus();
        linha.item.remove();
        linhas.delete(chave);
      }
    }
    if (salvas.length && vazio.contains(doc.activeElement)) titulo.focus();
    vazio.hidden = Boolean(salvas.length);
    atualizarControles();
  }

  async function alterar(linha, restaurar) {
    if (salvando || signal.aborted) return;
    const { frase, estado } = linha;
    const chave = chaveDaFrase(frase);
    const mesmaFrase = salva => chaveDaFrase(salva) === chave;
    const dados = ctx.dados;
    const salvas = dados.frases ?? [];
    let novas = salvas;
    if (!restaurar) {
      novas = salvas.filter(salva => !mesmaFrase(salva));
    } else if (!salvas.some(mesmaFrase)) {
      novas = salvas.slice();
      const ordem = [...linhas.keys()];
      const anteriores = new Set(ordem.slice(0, ordem.indexOf(chave)));
      const indice = salvas.findLastIndex(salva => anteriores.has(chaveDaFrase(salva)));
      novas.splice(indice + 1, 0, frase);
    }
    const pedido = { restaurar };
    linha.pedido = pedido;
    salvando = true;
    estado.className = 'perfil-estado';
    estado.textContent = 'Salvando…';
    atualizarControles();
    const salvo = await ctx.salvar({ ...dados, frases: novas }).catch(() => false);
    if (signal.aborted) return;
    salvando = false;
    if (salvo) return confirmar();
    if (linha.pedido === pedido) {
      estado.className = 'erro perfil-estado';
      estado.textContent = 'Ainda não foi salvo.';
    }
    atualizarControles();
  }

  confirmar();
  const retirarTela = montar();
  ctx.aoConfirmarDados?.(() => {
    if (!signal.aborted) confirmar();
  });
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) parar();
  }, { signal });

  function desmontar() {
    controle.abort();
    parar();
    retirarTela();
    ctx.signal.removeEventListener('abort', desmontar);
  }

  ctx.signal.addEventListener('abort', desmontar, { once: true });
  return desmontar;
}

const escutas = {
  primeira: 'Entendeu de primeira.',
  repetida: 'Entendeu depois de ouvir de novo.',
  texto: 'Entendeu com ajuda do texto.',
  praticar: 'A escuta ficou sem acerto confirmado.',
  falha: 'O áudio falhou nesta tentativa.',
  pendente: 'Escuta ainda sem registro nesta tentativa.'
};

const modos = {
  fala: 'Confirmou a transcrição.',
  editada: 'Editou a transcrição.',
  escrita: 'Respondeu por escrito.',
  ensaio: 'Você praticou em voz alta.',
  semConfirmacao: 'A conversa ficou sem confirmação.'
};

const relativo = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
const diaLocal = data => Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()) / 86_400_000;

function revisao(quando, hoje) {
  if (quando === null) return 'Sem revisão marcada.';
  const dias = diaLocal(new Date(quando)) - hoje;
  return 'Rever ' + relativo.format(Math.max(0, dias), 'day') + '.';
}

function ultimasPorHabilidade(dados, cenas, agora) {
  const habilidades = new Map(cenas.map(cena => [cena.id, cena.habilidade]));
  const ultimas = new Map();
  for (const evidencia of dados.progresso ?? []) {
    const habilidade = habilidades.get(evidencia.id);
    const anterior = ultimas.get(habilidade);
    if (evidencia.quando <= agora && (!anterior || evidencia.quando >= anterior.quando)) {
      ultimas.set(habilidade, evidencia);
    }
  }
  return ultimas;
}

function atualizarEvidencias(conteudo, resumo, ultima, hoje) {
  conteudo.replaceChildren();
  const escuta = elemento(conteudo, 'section', '', 'perfil-evidencia');
  elemento(escuta, 'h3', 'Escuta');
  elemento(escuta, 'p', escutas[ultima?.escuta] ?? 'Escuta ainda sem registro.');
  elemento(escuta, 'p', revisao(resumo.escuta, hoje), 'perfil-revisao');
  const conversa = elemento(conteudo, 'section', '', 'perfil-evidencia');
  elemento(conversa, 'h3', 'Conversa');
  const modo = ultima?.modo === 'ensaio' && ultima.ensaiou === false ? 'semConfirmacao' : ultima?.modo;
  elemento(conversa, 'p', modos[modo] ?? 'Conversa ainda sem registro.');
  if (ultima?.modo && ultima.modo !== 'ensaio' && ultima.resolveu) {
    elemento(conversa, 'p', 'Resolveu a situação em inglês.');
  }
  if (ultima?.apoio || ultima?.copia) elemento(conversa, 'p', 'Usou apoio na resposta.');
  elemento(conversa, 'p', revisao(resumo.interacao, hoje), 'perfil-revisao');
  if (resumo.autonomia) elemento(conteudo, 'p', 'Resolveu em inglês e sem ajuda em situações diferentes.');
  const orientacao = ultima?.modo === 'ensaio'
    ? resumo.orientacao.replace(/^(Você praticou em voz alta|A conversa ficou sem confirmação)\.\s*/, '')
    : resumo.orientacao;
  if (orientacao) elemento(conteudo, 'p', orientacao);
}

export function progresso(ctx) {
  const { tela, titulo, montar } = pagina(ctx, 'Meu progresso',
    'Veja o que você entendeu na escuta e o que conseguiu comunicar na conversa.');
  const cards = elemento(tela, 'div', '', 'perfil-lista');
  const vazio = elemento(cards, 'p', 'Quando concluir uma conversa do plano, você poderá acompanhar sua prática aqui.', 'papel');
  const secoes = ctx.habilidades.map(habilidade => {
    const card = elemento(cards, 'section', '', 'papel perfil-bloco');
    elemento(card, 'h2', habilidade.titulo);
    const conteudo = elemento(card, 'div', '', 'perfil-conteudo');
    botao(card, 'Praticar esta habilidade', 'simples', () => ctx.ir('catalogo', habilidade.id));
    return { id: habilidade.id, card, conteudo };
  });
  let anterior = null;
  function atualizar() {
    if (ctx.signal.aborted || !ctx.raiz.contains(tela)) return;
    const dados = ctx.confirmados;
    const registro = JSON.stringify(dados.progresso);
    if (registro === anterior) return;
    const agora = Date.now();
    const hoje = diaLocal(new Date(agora));
    const ultimas = ultimasPorHabilidade(dados, ctx.cenas, agora);
    for (const { id, card, conteudo } of secoes) {
      const resumo = ctx.resumir(dados, ctx.cenas, id, agora);
      if (resumo.total) atualizarEvidencias(conteudo, resumo, ultimas.get(id), hoje);
      else if (card.contains(tela.ownerDocument.activeElement)) titulo.focus();
      card.hidden = !resumo.total;
    }
    vazio.hidden = secoes.some(({ card }) => !card.hidden);
    anterior = registro;
  }

  botao(tela, 'Voltar ao meu plano', 'principal', () => ctx.ir('inicio'));
  const desmontar = montar();
  atualizar();
  ctx.aoConfirmarDados?.(atualizar);
  return desmontar;
}

export function ajuda(ctx) {
  const telaAjuda = pagina(ctx, 'Ajuda', 'Você pode praticar no seu ritmo e pedir apoio quando precisar.');
  const { tela } = telaAjuda;
  const guias = elemento(tela, 'div', '', 'perfil-lista');
  for (const [titulo, texto] of [
    ['Ouvir e repetir', 'Toque em “Ouvir” para escutar. Toque em “Devagar” para ouvir mais devagar. Se preferir, reveja o texto ou abra a tradução.'],
    ['Falar ou escrever', `Grave para ensaiar em voz alta ou pedir uma transcrição. ${avisoClareza} Confira o texto antes de usar. Você também pode escolher “Escrever”.`],
    ['Pedir apoio', 'Use a pista quando precisar de uma ideia. Se quiser ver como responder, abra o exemplo. Você pode repetir a conversa.'],
    ['Guardar uma frase', 'Toque em “Guardar frase” durante a conversa. Em “Frases”, você pode ouvir o que guardou ou usar a frase em outra conversa.']
  ]) {
    const bloco = elemento(guias, 'section', '', 'papel perfil-bloco');
    elemento(bloco, 'h2', titulo);
    elemento(bloco, 'p', texto);
  }
  const acoes = elemento(tela, 'div', '', 'acoes');
  botao(acoes, 'Ajustar som e letra', 'principal', () => ctx.ir('ajustes'));
  botao(acoes, 'Conta e privacidade', 'simples', () => ctx.ir('conta'));
  return telaAjuda.montar();
}
