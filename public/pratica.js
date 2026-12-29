import { avisoClareza, montarRetornoOral, preferirRetornoOral, reservarRotuloDaEscuta, validarRetornoOral } from './retorno-oral.js';

const limiteTema = 400;
const limiteFala = 600;
const respostasPorRodada = 6;
const camposAviso = ['processador', 'finalidade', 'retencao', 'versaoAviso'];
const camposFala = ['ingles', 'traducao', 'dica', 'exemplo', 'sentido'];
const indisponivel = 'A conversa livre está indisponível. Você pode praticar com os áudios.';
const descarte = 'O diálogo e os rascunhos desta prática serão descartados. Quer continuar?';

function textoValido(valor, limite) {
  return typeof valor === 'string' && valor.trim().length > 0 && valor.length <= limite;
}

export function livre(ctx, temaInicial = '') {
  const { raiz, conta, signal, habilidades, cenas } = ctx;
  const doc = raiz.ownerDocument;
  const janela = doc.defaultView;
  const vida = new AbortController();
  let aviso, pedido, operacao, gravador, campo, enviar, fala, cartao;
  let historico = [];
  const confirmados = () => ctx.confirmados ?? ctx.dados;
  let entrada = temaInicial || confirmados().tema || '';
  let atalho, falhou, resumoConfirmado;
  let fase = 'tema';
  let captura, escuta, versaoLida;
  let transcricao, observacaoOral, retornoOral;

  function criar(tag, texto = '', classe = '') {
    return Object.assign(doc.createElement(tag), { textContent: texto, className: classe });
  }
  const ingles = texto => Object.assign(criar('p', texto), { lang: 'en' });

  function botao(texto, acao, classe = 'simples') {
    const no = criar('button', texto, classe);
    no.type = 'button';
    no.onclick = () => {
      if (painel.contains(no)) return acao(no);
    };
    return no;
  }
  function detalhes(rotulo, ...conteudo) {
    const no = criar('details');
    no.append(criar('summary', rotulo), ...conteudo);
    return no;
  }

  const painel = criar('section', '', 'pratica');
  const titulo = criar('h1');
  titulo.tabIndex = -1;
  const conversa = criar('div');
  const editor = criar('section', '', 'papel pratica-editor');
  const avisoTexto = criar('div', '', 'pratica-aviso');
  const envio = criar('div', '', 'pratica-envio');
  const voz = criar('div');
  // Um novo uso do gravador invalida a transcrição anterior, mesmo se o campo ficar intacto.
  voz.addEventListener('click', () => {
    transcricao = null;
    if (escuta) pararEscuta();
  }, { capture: true, signal: vida.signal });
  const estado = criar('p');
  estado.setAttribute('role', 'status');
  const acoes = criar('div', '', 'acoes');
  const alternativas = criar('div', '', 'pratica-alternativas acoes');
  const revisao = criar('div');
  const privacidade = botao('Ler aviso', () => aviso || pedido ? bloquear() : conectar());
  painel.append(titulo, conversa, editor, estado, acoes, alternativas, revisao);
  const mensagem = texto => { estado.textContent = texto; };
  const temaSalvo = 'Tema guardado na sua conta.';

  function atualizar() {
    campo.readOnly = Boolean(pedido);
    enviar.setAttribute('aria-disabled', String(!aviso || Boolean(pedido)));
    privacidade.textContent = aviso || pedido ? 'Bloquear novos envios' : 'Ler aviso e tentar reconectar';
    destaque();
    avisoTexto.replaceChildren();
    alternativas.hidden = Boolean(aviso) && !falhou;
    if (aviso) {
      const dados = criar('dl');
      for (const [chave, rotulo] of [['processador', 'Destinatário'], ['finalidade', 'Finalidade'],
        ['retencao', 'Retenção'], ['versaoAviso', 'Versão do aviso']]) {
        dados.append(criar('dt', rotulo), criar('dd', aviso[chave]));
      }
      const termos = detalhes('Privacidade e versão do aviso', dados, criar('p', 'A voz do Charles é gerada no aparelho.'));
      if (fase === 'resposta') termos.append(criar('p', avisoClareza));
      termos.open = versaoLida !== aviso.versaoAviso;
      const contexto = resumoConfirmado ? 'o resumo da rodada anterior' : 'o tema';
      const partes = { tema: 'o tema', resposta: `${contexto}, esta resposta e as falas desta rodada`,
        resumo: 'só o resumo que você conferir' };
      avisoTexto.append(criar('p', `Ao confirmar, você envia ${partes[fase]} para ${aviso.processador}.`), termos);
    }
  }
  function destaque() {
    const escrito = Boolean(campo.value.trim()) || fase === 'resumo';
    enviar.className = escrito && aviso ? 'principal' : 'apoio';
    voz.className = escrito ? 'pratica-captura pratica-voz-secundaria' : 'pratica-captura';
  }
  function pararVoz() {
    captura?.abort();
    gravador?.();
    gravador = null;
    voz.replaceChildren();
  }
  function montarVoz() {
    pararVoz();
    if (!aviso || fase === 'resumo') return;
    captura = new AbortController();
    const sinal = captura.signal;
    gravador = ctx.montarVoz(voz, {
      conta, signal: sinal, copiarTexto: true, avisoTexto: 'Confira e coloque a transcrição no campo. Você decide quando enviá-la ao Charles.',
      rotulo: fase === 'tema' ? 'Dizer meu tema' : 'Gravar minha resposta',
      aceitarAnalise: fase === 'resposta',
      aoConfirmar(texto, modo, pronuncia) {
        if (sinal.aborted) return;
        preencher(texto);
        const observacao = fase === 'resposta' ? validarRetornoOral(texto, modo, pronuncia) : null;
        if (observacao) transcricao = { texto, observacao };
        if (!textoValido(texto, campo.maxLength)) mensagem(`Encurte o texto para até ${campo.maxLength} caracteres.`);
      },
      aoEscrever: () => { if (!sinal.aborted) campo.focus(); },
      aoExpirar: () => { if (!sinal.aborted) expirar(); }
    });
  }
  function cancelarPedido() {
    pedido?.abort();
    pedido = null;
  }
  function pararEscuta() {
    if (escuta) escuta.legenda.textContent = escuta.rotulo;
    escuta = null;
    ctx.pararAudio();
  }
  function bloquear() {
    transcricao = null;
    retornoOral?.ocultar?.();
    cancelarPedido();
    aviso = null;
    pararVoz();
    pararEscuta();
    atualizar();
    mensagem('Novos envios bloqueados. Você pode reler o aviso quando quiser.');
  }

  function limparDialogo() {
    limparRetornoOral();
    transcricao = null;
    cancelarPedido();
    pararVoz();
    pararEscuta();
    historico = [];
    operacao = fala = resumoConfirmado = null;
    atalho = undefined;
    entrada = campo.value = '';
  }
  function limparRetornoOral() {
    retornoOral?.remover();
    retornoOral = observacaoOral = null;
  }
  function desmontar() {
    if (vida.signal.aborted) return;
    vida.abort();
    limparDialogo();
    aviso = null;
    painel.replaceChildren();
    painel.remove();
  }
  function expirar() {
    desmontar();
    ctx.sessaoExpirada();
  }
  const requisitar = (url, signal, opcoes) =>
    janela.fetch(url, { signal, cache: 'no-store', redirect: 'error', ...opcoes });
  async function executar(acao, emCurso, erroRede) {
    const controle = new AbortController();
    pedido = controle;
    const prazo = AbortSignal.any([controle.signal, AbortSignal.timeout(25_000)]);
    atualizar();
    mensagem(emCurso);
    try {
      await acao(prazo, controle.signal);
    } catch {
      if (!controle.signal.aborted) mensagem(erroRede);
    } finally {
      if (pedido === controle) {
        pedido = null;
        atualizar();
        montarVoz();
      }
    }
  }
  function conectar() {
    versaoLida = null;
    return executar(async prazo => {
      const resposta = await requisitar('/api/pratica', prazo);
      prazo.throwIfAborted();
      if ([401, 403].includes(resposta.status)) return expirar();
      const dados = await resposta.json();
      prazo.throwIfAborted();
      aviso = resposta.ok && dados?.ativo === true && camposAviso.every(chave => textoValido(dados[chave], 500)) &&
        /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(dados.versaoAviso) ? dados : null;
      falhou = false;
      mensagem(aviso ? '' : indisponivel);
    }, 'Consultando o aviso…', 'Não consegui consultar o aviso. Tente reconectar ou pratique com os áudios.');
  }
  async function conferirConta(prazo, sinal) {
    try {
      const resposta = await requisitar('/api/conta', prazo);
      const dados = await resposta.json();
      prazo.throwIfAborted();
      if (resposta.ok && dados?.conta === conta) {
        aviso = null;
        return mensagem('Confira o aviso atualizado. Depois, confirme de novo o que quer enviar.');
      }
    } catch {
      // Uma conta que não pôde ser conferida não autoriza novo envio.
    }
    if (!sinal.aborted) expirar();
  }
  function enviarTexto() {
    if (!aviso || pedido) return;
    const texto = campo.value.trim();
    if (!textoValido(texto, campo.maxLength)) {
      mensagem(`Use de 1 a ${campo.maxLength} caracteres.`);
      return campo.focus();
    }
    if (fase === 'tema') entrada = texto;
    const respondendo = fase === 'resposta';
    const proximoTema = respondendo ? resumoConfirmado ?? entrada : texto;
    const turnos = respondendo ? [...historico, { papel: 'charles', texto: fala.ingles }, { papel: 'aluna', texto }] : [];
    const body = JSON.stringify({ tema: proximoTema, historico: turnos });
    const versao = aviso.versaoAviso;
    if (operacao?.body !== body || operacao.versao !== versao) {
      operacao = { body, versao, id: janela.crypto.randomUUID() };
    }
    if (operacao.recebida) return mensagem('Esse envio já foi recebido. Edite o texto ou comece outro tema.');
    retornoOral?.ocultar?.();
    pararVoz();
    pararEscuta();
    return executar(async (prazo, sinal) => {
      const resposta = await requisitar('/api/pratica', prazo, {
        method: 'POST', body, headers: {
          'Content-Type': 'application/json', 'Idempotency-Key': operacao.id,
          'X-Charles-Conta': conta, 'X-Charles-Aviso': versao
        }
      }).catch(erro => {
        if (!sinal.aborted) falhou = true;
        throw erro;
      });
      prazo.throwIfAborted();
      if (resposta.status === 401) return expirar();
      if (resposta.status === 403) return conferirConta(prazo, sinal);
      if (resposta.status === 409) {
        operacao.recebida = true;
        return mensagem('Esse envio já foi recebido. Edite o texto ou comece outro tema.');
      }
      if (!resposta.ok) {
        operacao = null;
        falhou = [429, 502, 504].includes(resposta.status);
        if (resposta.status === 503) aviso = null;
        const dados = await resposta.json().catch(() => null);
        prazo.throwIfAborted();
        return mensagem(dados?.erro || 'Não consegui responder agora. Você pode tentar de novo.');
      }
      const dados = await resposta.json();
      prazo.throwIfAborted();
      if (!camposFala.every(chave => textoValido(dados?.[chave], limiteFala))) throw new Error('Resposta incompleta');
      operacao = null;
      falhou = false;
      if (fase === 'resumo') {
        resumoConfirmado = texto;
        limparRetornoOral();
      }
      if (transcricao?.texto === texto) {
        observacaoOral = preferirRetornoOral(observacaoOral, transcricao.observacao);
      }
      transcricao = null;
      historico = turnos;
      fala = dados;
      versaoLida = versao;
      fase = turnos.length === respostasPorRodada * 2 ? 'resumo' : 'resposta';
      render();
      mensagem('');
      cartao.focus();
    }, 'Enviando…', 'A resposta não chegou. Você pode tentar o mesmo envio de novo.');
  }

  async function guardar(botao, dados, sucesso) {
    botao.disabled = true;
    const ok = await dados().catch(() => false);
    botao.disabled = false;
    const avisar = ok ? mensagem : ctx.avisar ?? mensagem;
    if (painel.contains(botao)) avisar(ok ? sucesso() : 'Ainda não foi salvo. Você pode tentar de novo.');
  }
  function guardarFrase(botao, { en, pt }) {
    if (!textoValido(en, limiteTema) || !textoValido(pt, limiteTema)) {
      return mensagem('Só é possível guardar frases de até 400 caracteres em cada idioma.');
    }
    return guardar(botao, () => ctx.guardar({ en, pt, origem: 'livre' }), () => 'Frase guardada.');
  }
  function guardarTema(botao) {
    const texto = fase === 'tema' ? campo.value.trim() : entrada;
    if (!textoValido(texto, limiteTema)) return mensagem('Escolha um tema de até 400 caracteres para guardar na conta.');
    return guardar(botao, () => ctx.salvar({ ...ctx.dados, tema: texto }),
      () => fase !== 'tema' || campo.value.trim() === texto ? temaSalvo : '');
  }
  function trocarTema() {
    if (!janela.confirm(descarte)) return;
    limparDialogo();
    versaoLida = null;
    fase = 'tema';
    render();
    montarVoz();
    campo.focus();
    mensagem('');
  }
  function guiada() {
    const id = ctx.sugerirHabilidade({
      tema: fase === 'tema' ? campo.value.trim() : resumoConfirmado ?? entrada,
      rascunho: fase === 'resposta' ? campo.value.trim() : '',
      ultimaResposta: historico.at(-1)?.texto ?? '',
      atalho
    });
    const candidatas = cenas.filter(cena => cena.habilidade === id);
    const cena = candidatas.length ? ctx.recomendar(confirmados(), candidatas).cena : null;
    ctx.ir(cena ? 'cena' : 'catalogo', cena?.id ?? id);
  }
  function preencher(texto, id) {
    if (pedido) return;
    transcricao = null;
    campo.value = texto;
    campo.oninput();
    if (fase === 'tema' && id) atalho = { texto, id };
    campo.focus();
  }
  function escolhas() {
    const ideias = criar('div', '', 'acoes');
    ideias.append(...habilidades.map(item => botao(item.titulo, () => preencher(item.descritor, item.id), 'apoio')));
    const frases = criar('div', '', 'acoes');
    for (const { en } of confirmados().frases ?? []) {
      frases.append(botao(en, controle => preencher(controle.textContent), 'apoio'));
      frases.lastChild.lang = 'en';
    }
    return detalhes('Ver outras ideias', criar('h3', 'Por habilidade'), ideias, criar('h3', 'Do seu caderno'),
      frases.childElementCount ? frases : criar('p', 'As frases que você guardar aparecem aqui.'));
  }
  function falaAtual() {
    const frase = { en: fala.ingles, pt: fala.traducao };
    const exemplo = { en: fala.exemplo, pt: fala.sentido };
    cartao = criar('p', fase === 'resumo' ? 'Onde a conversa parou' : 'Charles', 'pratica-orador');
    cartao.tabIndex = -1;
    const rotuloParar = 'Parar áudio';
    function ritmo(rotulo, lento) {
      const controle = botao('', async () => {
        if (escuta?.controle === controle) return pararEscuta();
        if (gravador?.pendente?.()) return mensagem('Conclua ou descarte a gravação para ouvir o Charles.');
        if (retornoOral?.bloquearEscuta?.('o Charles')) return;
        retornoOral?.parar?.();
        if (escuta) pararEscuta();
        mensagem('');
        const atual = escuta = { controle, legenda, rotulo };
        legenda.textContent = rotuloParar;
        const tocou = await ctx.falar(frase, lento).catch(() => false);
        if (escuta !== atual) return;
        legenda.textContent = rotulo;
        escuta = null;
        if (!tocou) mensagem('O áudio não tocou. Você pode ouvir de novo ou ler a fala.');
      }, 'apoio');
      const legenda = reservarRotuloDaEscuta(controle, rotulo, rotuloParar);
      return controle;
    }
    const controles = criar('div', '', 'acoes');
    const ritmos = criar('div', '', 'pratica-ritmos');
    ritmos.setAttribute('role', 'group');
    ritmos.setAttribute('aria-label', 'Ritmos de escuta');
    ritmos.append(ritmo('Ouvir', false), ritmo('Devagar', true));
    controles.append(ritmos, botao('Guardar frase', no => guardarFrase(no, frase)));
    conversa.replaceChildren(cartao, ingles(frase.en), controles, detalhes('Traduzir', criar('p', frase.pt)),
      detalhes('Ver exemplo', ingles(exemplo.en), criar('p', exemplo.pt), botao('Guardar exemplo', no => guardarFrase(no, exemplo))));
  }
  function render() {
    titulo.textContent = { tema: 'O que você quer praticar?', resposta: 'Prática livre', resumo: 'Conferir e continuar' }[fase];
    if (fala) falaAtual();
    else conversa.replaceChildren();
    const rotulos = { tema: ['Seu tema', 'Começar a conversa'],
      resposta: ['Sua resposta', 'Enviar resposta'],
      resumo: ['Resumo da rodada', 'Confirmar resumo e continuar'] };
    const [rotulo, acao] = rotulos[fase];
    campo = criar('textarea');
    campo.oninput = () => {
      transcricao = null;
      if (fase === 'tema') atalho = undefined;
      if (estado.textContent === temaSalvo) mensagem('');
      destaque();
    };
    campo.rows = fase === 'resumo' ? 6 : 3;
    campo.maxLength = fase === 'resposta' ? limiteFala : limiteTema;
    const legenda = criar('label', rotulo);
    legenda.append(campo);
    if (fase === 'tema') campo.value = entrada;
    if (fase === 'resumo') campo.value = ctx.sugerirResumo({
      contexto: resumoConfirmado ?? entrada, falas: historico, ultimaFala: fala.ingles
    });
    enviar = botao(acao, enviarTexto, 'principal');
    editor.replaceChildren();
    if (fase === 'tema') editor.append(criar('p', 'Você pode falar ou escrever em português ou inglês.'));
    if (fase === 'resposta') editor.append(criar('h2', 'Sua vez'), criar('p', fala.dica), criar('p', 'Responda em português ou inglês.'));
    if (fase === 'resumo') editor.append(criar('p', 'Revise o objetivo, o combinado e o que falta resolver. O diálogo será descartado ao sair.'));
    envio.replaceChildren(avisoTexto, enviar);
    editor.append(legenda, voz, envio);
    if (fase === 'tema') editor.append(escolhas());
    if (fase === 'resumo') editor.append(detalhes('Consultar falas da rodada', ...historico.map(({ papel, texto }) =>
      papel === 'charles' ? ingles(`Charles: ${texto}`) : criar('p', `Você: ${texto}`))));
    if (fase === 'resumo' && observacaoOral) retornoOral = montarRetornoOral(ctx, editor, observacaoOral, pararEscuta, 'h2');
    acoes.replaceChildren(botao(fase === 'tema' ? 'Pausar' : 'Encerrar', () => ctx.ir('inicio')));
    if (fase !== 'tema') acoes.append(botao('Mudar de assunto', trocarTema));
    acoes.append(privacidade);
    alternativas.replaceChildren(criar('p', 'Se você escolher guardar o tema, ele ficará na sua conta.'),
      botao('Guardar tema na conta', guardarTema, 'apoio'), botao('Praticar com os áudios', guiada, 'principal'),
      botao('Ver outras conversas', () => ctx.ir('catalogo')));
    revisao.replaceChildren();
    if (fase !== 'tema') {
      revisao.append(botao('Sugerir uma revisão', no => {
        const sugestao = botao('Abrir uma conversa guiada', guiada, 'apoio');
        no.replaceWith(criar('p', 'Você pode retomar a dúvida em uma conversa do seu plano.'), sugestao);
        sugestao.focus();
      }));
    }
    atualizar();
  }

  raiz.append(painel);
  render();
  titulo.focus();
  ctx.aoSair(() =>
    vida.signal.aborted || !(fala || campo.value.trim() || gravador?.pendente?.()) || janela.confirm(descarte));
  function ocultar() {
    if (pedido) mensagem('A solicitação foi interrompida. Você pode tentar de novo.');
    cancelarPedido();
    pararEscuta();
    atualizar();
    if (!gravador) montarVoz();
  }
  doc.addEventListener?.('visibilitychange', () => { if (doc.hidden) ocultar(); }, { signal: vida.signal });
  janela.addEventListener?.('pagehide', ocultar, { signal: vida.signal });
  signal.addEventListener('abort', desmontar, { once: true, signal: vida.signal });
  if (signal.aborted) desmontar();
  else conectar();
  return desmontar;
}
