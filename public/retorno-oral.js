import { inserirOnda, rotular } from './mesa-ui.js';

export const avisoClareza =
  'Se a opção estiver disponível, você pode enviar o áudio de uma resposta para transcrever e conferir a clareza da fala.';

function campoValido(campo, limite) {
  return typeof campo === 'string' && campo.length <= limite && /[\p{L}\p{N}]/u.test(campo);
}

export function validarRetornoOral(texto, modo, pronuncia) {
  if (modo !== 'fala' || typeof texto !== 'string' || !texto.trim()) return null;
  if (pronuncia?.tipo === 'clara') return { tipo: 'clara' };
  if (pronuncia?.tipo !== 'dica') return null;
  const { trecho, dica } = pronuncia;
  if (!campoValido(trecho, 120) || !texto.includes(trecho) || !campoValido(dica, 240)) return null;
  return { tipo: 'dica', trecho, dica };
}

export function preferirRetornoOral(atual, nova) {
  return atual?.tipo === 'dica' ? atual : nova ?? atual;
}

export function reservarRotuloDaEscuta(controle, ouvir, parar) {
  const legenda = controle.ownerDocument.createElement('span');
  legenda.textContent = ouvir;
  controle.append(legenda);
  controle.setAttribute('data-ouvir', ouvir);
  controle.setAttribute('data-parar', parar);
  return legenda;
}

// A escuta entra em `destino` e o ensaio em `destinoEnsaio`, para a tela separar os dois pelo xadrez.
export function montarRetornoOral(ctx, destino, observacao, pararOutroAudio, tagTitulo = 'h2', destinoEnsaio = destino) {
  const doc = destino.ownerDocument;
  const criar = (tag, texto = '', classe = '') =>
    Object.assign(doc.createElement(tag), { textContent: texto, className: classe });
  const painel = criar('section', '', 'dica');
  const clara = observacao.tipo === 'clara';
  const contexto = clara ? criar(tagTitulo, 'Clareza da fala') : criar('p', 'Clareza da fala', 'fala-contexto');
  contexto.id = 'clareza-da-fala';
  painel.setAttribute('aria-labelledby', contexto.id);
  painel.append(contexto);
  destino.append(painel);

  if (clara) {
    painel.append(criar('p', 'Deu para entender sua resposta.'));
    return { remover: () => painel.remove() };
  }

  const vida = new AbortController();
  const { trecho, dica } = observacao;
  const mensagem = criar('p', '', 'erro');
  mensagem.setAttribute('role', 'status');
  const ritmos = criar('div', '', 'fala-ritmos');
  ritmos.setAttribute('role', 'group');
  ritmos.setAttribute('aria-label', 'Escuta do trecho');
  const ensaio = criar('section', '', 'dica-ensaio');
  const local = criar('div');
  let gravador, reproducao, avisoEnsaio;
  local.addEventListener('click', () => {
    if (ensaiando()) return;
    parar();
    pararOutroAudio();
  }, { capture: true, signal: vida.signal });

  function animar(ativa) {
    onda.setAttribute('class', ativa ? 'icone onda onda-ativa' : 'icone onda');
  }
  function parar() {
    if (!reproducao) return;
    reproducao.legenda.textContent = reproducao.rotulo;
    reproducao = null;
    animar(false);
    ctx.pararAudio();
  }
  function ensaiando() {
    return gravador?.pendente?.() === true;
  }
  function bloquearEscuta(alvo) {
    if (!ensaiando()) return false;
    avisoEnsaio = `Descarte a gravação do ensaio para ouvir ${alvo}.`;
    mensagem.textContent = avisoEnsaio;
    return true;
  }
  function limparAvisoEnsaio() {
    if (mensagem.textContent === avisoEnsaio) mensagem.textContent = '';
  }
  function descartarEnsaio() {
    gravador?.();
    gravador = null;
    limparAvisoEnsaio();
  }
  function prepararEnsaio() {
    gravador = ctx.montarVoz(local, {
      conta: ctx.conta, signal: vida.signal, somenteEnsaio: true, rotulo: 'Gravar meu ensaio',
      aoVoltarAoInicio: limparAvisoEnsaio
    });
  }
  function ocultar() {
    parar();
    descartarEnsaio();
    prepararEnsaio();
  }
  function remover() {
    vida.abort();
    parar();
    descartarEnsaio();
    painel.remove();
    ensaio.remove();
  }

  function botaoOuvir(rotulo, icone, lento) {
    const controle = criar('button', '', 'apoio');
    const legenda = rotular(controle, rotulo, icone);
    controle.type = 'button';
    controle.onclick = async () => {
      if (vida.signal.aborted) return;
      if (bloquearEscuta('o trecho')) return;
      if (reproducao?.controle === controle) return parar();
      parar();
      pararOutroAudio();
      mensagem.textContent = '';
      const atual = reproducao = { controle, legenda, rotulo };
      legenda.textContent = 'Parar';
      animar(true);
      const concluiu = await ctx.falar({ en: trecho }, lento).catch(() => false);
      if (reproducao !== atual) return;
      reproducao = null;
      legenda.textContent = rotulo;
      animar(false);
      if (!concluiu) mensagem.textContent = 'O áudio do trecho não tocou. Você pode ler a dica.';
    };
    return controle;
  }

  painel.append(Object.assign(criar(tagTitulo, trecho, 'dica-trecho'), { lang: 'en' }), criar('p', dica));
  const onda = inserirOnda(painel);
  ritmos.append(botaoOuvir('Ouvir trecho', 'ondas', false), botaoOuvir('Devagar', 'tartaruga', true));
  painel.append(ritmos, mensagem);
  ensaio.append(criar('h2', 'Quer ensaiar?'), criar('p', 'Seu ensaio fica só neste aparelho.'), local);
  destinoEnsaio.append(ensaio);
  prepararEnsaio();
  // Ao ocultar a página, o gravador descarta o ensaio e deixa o recado. Refazer o gravador aqui apagaria esse recado.
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) parar(); }, { signal: vida.signal });
  doc.defaultView.addEventListener('pagehide', parar, { signal: vida.signal });
  return { parar, bloquearEscuta, ocultar, remover };
}
