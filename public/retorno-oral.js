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

export function montarRetornoOral(ctx, destino, observacao, pararOutroAudio) {
  const doc = destino.ownerDocument;
  const criar = (tag, texto = '', classe = '') =>
    Object.assign(doc.createElement(tag), { textContent: texto, className: classe });
  const painel = criar('section');
  painel.append(criar('h2', 'Clareza da fala'));
  destino.append(painel);

  if (observacao.tipo === 'clara') {
    painel.append(criar('p', 'Deu para entender sua resposta.'));
    return { remover: () => painel.remove() };
  }

  const vida = new AbortController();
  const { trecho, dica } = observacao;
  const mensagem = criar('p', '', 'erro');
  mensagem.setAttribute('role', 'status');
  const acoes = criar('div', '', 'acoes');
  const detalhes = criar('details');
  const resumo = criar('summary', 'Ensaiar no aparelho');
  const local = criar('div');
  let gravador, reproducao, avisoEnsaio;
  local.addEventListener('click', () => {
    if (ensaiando()) return;
    parar();
    pararOutroAudio();
  }, { capture: true, signal: vida.signal });
  local.addEventListener('click', () => {
    if (!ensaiando()) limparAvisoEnsaio();
  }, { signal: vida.signal });

  function parar() {
    if (!reproducao) return;
    reproducao.controle.textContent = reproducao.rotulo;
    reproducao = null;
    ctx.pararAudio();
  }
  function ensaiando() {
    return gravador?.pendente?.() === true;
  }
  function bloquearEscuta(alvo) {
    if (!ensaiando()) return false;
    avisoEnsaio = `Descarte a gravação ou feche o ensaio para ouvir ${alvo}.`;
    mensagem.textContent = avisoEnsaio;
    return true;
  }
  function limparAvisoEnsaio() {
    if (mensagem.textContent === avisoEnsaio) mensagem.textContent = '';
  }
  function fecharEnsaio() {
    detalhes.open = false;
    gravador?.();
    gravador = null;
    limparAvisoEnsaio();
  }
  function ocultar() {
    parar();
    fecharEnsaio();
  }
  function remover() {
    vida.abort();
    ocultar();
    painel.remove();
  }

  function botaoOuvir(rotulo, lento) {
    const controle = criar('button', rotulo, 'apoio');
    controle.type = 'button';
    controle.onclick = async () => {
      if (vida.signal.aborted) return;
      if (bloquearEscuta('o trecho')) return;
      if (reproducao?.controle === controle) return parar();
      parar();
      pararOutroAudio();
      mensagem.textContent = '';
      const atual = reproducao = { controle, rotulo };
      controle.textContent = 'Parar trecho';
      const concluiu = await ctx.falar({ en: trecho }, lento).catch(() => false);
      if (reproducao !== atual) return;
      reproducao = null;
      controle.textContent = rotulo;
      if (!concluiu) mensagem.textContent = 'O áudio do trecho não tocou. Você pode ler a dica.';
    };
    return controle;
  }
  resumo.onclick = evento => {
    evento.preventDefault();
    if (vida.signal.aborted) return;
    if (detalhes.open) return fecharEnsaio();
    parar();
    pararOutroAudio();
    detalhes.open = true;
    gravador = ctx.montarVoz(local, {
      conta: ctx.conta, signal: vida.signal, somenteEnsaio: true, rotulo: 'Gravar meu ensaio'
    });
  };

  acoes.append(botaoOuvir('Ouvir trecho', false), botaoOuvir('Ouvir trecho devagar', true));
  detalhes.append(resumo, criar('p', 'Se quiser, grave para se ouvir. O ensaio fica neste aparelho.'), local);
  painel.append(Object.assign(criar('p', trecho), { lang: 'en' }), criar('p', dica), acoes, mensagem, detalhes);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) ocultar(); }, { signal: vida.signal });
  doc.defaultView.addEventListener('pagehide', ocultar, { signal: vida.signal });
  return { parar, bloquearEscuta, ocultar, remover };
}
