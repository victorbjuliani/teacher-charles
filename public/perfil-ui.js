import { avisoClareza, reservarRotuloDaEscuta } from './retorno-oral.js';
import { exemploDaEtapa } from './exemplos.js';
import { ilustrar } from './mesa-ui.js';
import { cadernoCheio } from './regras-conta.js';

const limiteAoDesfazer = 'Você já guardou 128 frases, o limite da conta. Retire outra frase para restaurar esta.';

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

function pagina(ctx, nome) {
  const tela = ctx.raiz.ownerDocument.createElement('section');
  tela.className = 'perfil-pagina';
  const topo = elemento(tela, 'header', '', 'perfil-topo');
  ilustrar(topo, 'caderno');
  const abertura = elemento(topo, 'div');
  const titulo = elemento(abertura, 'h1', nome);
  const guia = elemento(abertura, 'p');
  titulo.tabIndex = -1;
  function montar() {
    ctx.raiz.replaceChildren(tela);
    titulo.focus();
    return () => tela.remove();
  }
  return { tela, titulo, guia, montar };
}

function convidar(tela, ctx) {
  const vazio = elemento(tela, 'div', '', 'perfil-vazio');
  botao(vazio, 'Escolher uma conversa', 'principal', () => ctx.ir('catalogo'));
  return vazio;
}

const rotuloParar = 'Parar áudio';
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
  const { tela, titulo, guia, montar } = pagina(ctx, 'Minhas frases');
  const doc = tela.ownerDocument;
  const controle = new AbortController();
  const { signal } = controle;
  const arquivos = catalogoDeAudio(ctx.cenas, ctx.falasLegadas);
  const titulos = new Map(ctx.cenas.map(cena => [cena.id, cena.titulo]));
  const vazio = convidar(tela, ctx);
  const lista = elemento(tela, 'ul', '', 'perfil-lista');
  const linhas = new Map();
  let som;
  let salvando = false;

  function parar() {
    if (!som) return;
    const anterior = som;
    som = undefined;
    anterior.legenda.textContent = anterior.rotulo;
    ctx.pararAudio();
  }

  async function ouvir(linha, botao, legenda, rotulo, lento) {
    const repetir = som?.botao === botao;
    parar();
    if (repetir) return;
    const { frase, estadoSom } = linha;
    estadoSom.textContent = '';
    const atual = { linha, botao, legenda, rotulo };
    som = atual;
    legenda.textContent = rotuloParar;
    const concluiu = await ctx.falar(frase, lento, arquivos.get(frase.en) ?? '').catch(() => false);
    if (som !== atual) return;
    som = undefined;
    legenda.textContent = rotulo;
    if (!concluiu) estadoSom.textContent = 'Áudio indisponível. Você pode ler a frase ou tentar de novo.';
  }

  function criarLinha(frase) {
    const item = elemento(lista, 'li', '', 'perfil-bloco');
    const conteudo = elemento(item, 'div', '', 'perfil-frase');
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
    function ritmo(rotulo, lento) {
      const controle = botao(audio, '', 'apoio', () => ouvir(linha, controle, legenda, rotulo, lento));
      const legenda = reservarRotuloDaEscuta(controle, rotulo, rotuloParar);
    }
    ritmo('Ouvir', false);
    ritmo('Devagar', true);
    const acoes = elemento(conteudo, 'div', '', 'acoes perfil-acoes');
    botao(acoes, 'Usar em uma conversa', 'simples', () => ctx.ir('livre', linha.frase.en));
    if (frase.pt) {
      const traduzir = botao(acoes, 'Mostrar tradução', 'simples', () => {
        traducao.hidden = !traducao.hidden;
        traduzir.textContent = traducao.hidden ? 'Mostrar tradução' : 'Ocultar tradução';
        traduzir.setAttribute('aria-expanded', String(!traducao.hidden));
      });
      traduzir.setAttribute('aria-expanded', 'false');
    }
    linha.retirar = botao(acoes, 'Retirar das frases', 'simples', () => alterar(linha, false));
    linha.estado = elemento(item, 'p', '', 'perfil-estado');
    linha.estado.setAttribute('role', 'status');
    linha.desfazer = botao(item, 'Desfazer', 'simples', () => alterar(linha, true));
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
      } else if (linha.estado.textContent === limiteAoDesfazer && !cadernoCheio(ctx.confirmados)) {
        linha.estado.className = 'perfil-estado';
        linha.estado.textContent = 'Frase retirada.';
      }
    }
    if (salvas.length && vazio.contains(doc.activeElement)) titulo.focus();
    vazio.hidden = Boolean(salvas.length);
    guia.textContent = salvas.length ? 'Ouça de novo ou leve uma frase para a próxima conversa.'
      : 'Durante uma conversa, toque em “Guardar frase” na fala que quiser encontrar aqui.';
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
      if (cadernoCheio(dados)) {
        estado.className = 'erro perfil-estado';
        estado.textContent = limiteAoDesfazer;
        linha.item.scrollIntoView({ block: 'nearest' });
        return;
      }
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

// O verde marca o que a pessoa conseguiu. O resto usa a tinta comum.
const conquistas = new Set(['primeira', 'repetida', 'texto']);
const destaque = chave => conquistas.has(chave) ? 'perfil-resultado' : '';

// A linha única de “Conversa”, como [texto, classe]. O ensaio vem antes de `resolveu`.
function resultadoDaConversa(ultima) {
  const semConfirmacao = ['A conversa ficou sem confirmação.', ''];
  if (!ultima?.modo) return ['Conversa ainda sem registro.', ''];
  if (ultima.modo === 'ensaio') {
    return ultima.ensaiou === false ? semConfirmacao : ['Você praticou em voz alta.', 'perfil-resultado'];
  }
  if (!ultima.resolveu) return semConfirmacao;
  const comApoio = ultima.apoio || ultima.copia ? ', com apoio' : '';
  return [`Resolveu a situação em inglês${comApoio}.`, 'perfil-resultado'];
}

const relativo = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
const diaLocal = data => Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()) / 86_400_000;

function revisao(quando, hoje) {
  if (quando === null) return 'Sem revisão marcada';
  const dias = diaLocal(new Date(quando)) - hoje;
  return 'Rever ' + relativo.format(Math.max(0, dias), 'day');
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

// A data divide a linha do nome, e abaixo há um resultado só.
function eixo(conteudo, nome, data, [texto, classe]) {
  const secao = elemento(conteudo, 'section', '', 'perfil-evidencia');
  const cabeca = elemento(secao, 'div', '', 'perfil-eixo');
  elemento(cabeca, 'h3', nome);
  elemento(cabeca, 'p', data, 'perfil-data');
  elemento(secao, 'p', texto, classe);
}

function atualizarEvidencias(conteudo, resumo, ultima, hoje) {
  conteudo.replaceChildren();
  eixo(conteudo, 'Escuta', revisao(resumo.escuta, hoje),
    [escutas[ultima?.escuta] ?? 'Escuta ainda sem registro.', destaque(ultima?.escuta)]);
  eixo(conteudo, 'Conversa', revisao(resumo.interacao, hoje), resultadoDaConversa(ultima));
  if (resumo.autonomia) {
    elemento(conteudo, 'p', 'Resolveu em inglês e sem ajuda em situações diferentes.', 'perfil-resultado');
  }
  const orientacao = ultima?.modo === 'ensaio'
    ? resumo.orientacao.replace(/^(Você praticou em voz alta|A conversa ficou sem confirmação)\.\s*/, '')
    : resumo.orientacao;
  if (orientacao) elemento(conteudo, 'p', orientacao);
}

export function progresso(ctx) {
  const { tela, titulo, guia, montar } = pagina(ctx, 'Meu progresso');
  const vazio = convidar(tela, ctx);
  const linhas = elemento(tela, 'div', '', 'perfil-lista');
  const secoes = ctx.habilidades.map(habilidade => {
    const linha = elemento(linhas, 'section', '', 'perfil-bloco perfil-linha');
    ilustrar(linha, habilidade.grupo);
    elemento(linha, 'h2', habilidade.titulo);
    elemento(linha, 'p', habilidade.descritor);
    const conteudo = elemento(linha, 'div', '', 'perfil-conteudo');
    const revisar = botao(linha, 'Revisar', 'apoio', () => ctx.ir('catalogo', habilidade.id));
    revisar.setAttribute('aria-label', 'Revisar: ' + habilidade.titulo);
    return { id: habilidade.id, linha, conteudo };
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
    for (const { id, linha, conteudo } of secoes) {
      const resumo = ctx.resumir(dados, ctx.cenas, id, agora);
      if (resumo.total) atualizarEvidencias(conteudo, resumo, ultimas.get(id), hoje);
      else if (linha.contains(tela.ownerDocument.activeElement)) titulo.focus();
      linha.hidden = !resumo.total;
    }
    const praticou = secoes.some(({ linha }) => !linha.hidden);
    if (praticou && vazio.contains(tela.ownerDocument.activeElement)) titulo.focus();
    vazio.hidden = praticou;
    guia.textContent = praticou ? 'Veja o que você entendeu, como foi a conversa e quando rever.'
      : 'Quando concluir uma conversa do plano, você vai ver aqui o que entendeu e como foi a conversa.';
    anterior = registro;
  }

  botao(tela, 'Voltar ao meu plano', 'simples', () => ctx.ir('inicio'));
  const desmontar = montar();
  atualizar();
  ctx.aoConfirmarDados?.(atualizar);
  return desmontar;
}

export function ajuda(ctx) {
  const telaAjuda = pagina(ctx, 'Ajuda');
  const { tela, guia } = telaAjuda;
  guia.textContent = 'Veja como ouvir, responder e guardar frases nas conversas.';
  const guias = elemento(tela, 'div', '', 'perfil-lista');
  for (const [titulo, texto] of [
    ['Ouvir e repetir', 'Use “Devagar” para escutar com mais calma. Você também pode ler a fala ou abrir a tradução.'],
    ['Falar ou escrever', `Você pode se ouvir no aparelho ou pedir uma transcrição. Confira o texto antes de usar. Para digitar na conversa guiada, toque em “Escrever”. ${avisoClareza}`],
    ['Pedir ajuda', 'Em “Ajuda para responder”, abra “Ver pista” para ter uma ideia. Em “Ver exemplo de resposta”, você pode ouvir uma resposta e praticar.'],
    ['Guardar uma frase', 'Toque em “Guardar frase” durante a conversa. Em “Frases”, você pode ouvir o que guardou ou usar a frase em outra conversa.']
  ]) {
    const bloco = elemento(guias, 'section', '', 'perfil-bloco');
    elemento(bloco, 'h2', titulo);
    elemento(bloco, 'p', texto);
  }
  const acoes = elemento(tela, 'div', '', 'acoes perfil-bloco');
  botao(acoes, 'Ajustar som e letra', 'principal', () => ctx.ir('ajustes'));
  botao(acoes, 'Conta e privacidade', 'simples', () => ctx.ir('conta'));
  return telaAjuda.montar();
}
