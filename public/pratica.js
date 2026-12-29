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
  let tema = '';
  let entrada = temaInicial || ctx.dados.tema || '';
  let habilidade = ctx.dados.preferencias?.interesse || '';
  let fase = 'tema';
  let captura, escuta, versaoLida;

  function criar(tag, texto = '', classe = '') {
    const no = doc.createElement(tag);
    no.textContent = texto;
    no.className = classe;
    return no;
  }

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
  const titulo = criar('h1', 'Prática livre');
  titulo.tabIndex = -1;
  const conversa = criar('div');
  const editor = criar('section', '', 'papel');
  const avisoTexto = criar('div');
  const voz = criar('div');
  const estado = criar('p');
  estado.setAttribute('role', 'status');
  const acoes = criar('div', '', 'acoes');
  const alternativas = criar('div');
  const revisao = criar('div');
  const privacidade = botao('Ler aviso', () => aviso || pedido ? bloquear() : conectar(), 'apoio');
  painel.append(titulo, conversa, editor, estado, acoes, alternativas, revisao);
  function mensagem(texto) {
    estado.textContent = texto;
  }

  function atualizar() {
    campo.readOnly = Boolean(pedido);
    enviar.setAttribute('aria-disabled', String(!aviso || Boolean(pedido)));
    privacidade.textContent = aviso || pedido ? 'Bloquear novos envios' : 'Ler aviso e tentar reconectar';
    destaque();
    avisoTexto.replaceChildren();
    if (aviso) {
      const dados = criar('dl');
      for (const [chave, rotulo] of [['processador', 'Destinatário'], ['finalidade', 'Finalidade'],
        ['retencao', 'Retenção'], ['versaoAviso', 'Versão do aviso']]) {
        dados.append(criar('dt', rotulo), criar('dd', aviso[chave]));
      }
      const termos = detalhes('Privacidade e versão do aviso', dados, criar('p',
        'A voz do Charles é gerada no aparelho. A gravação só sai dele se você escolher transcrever.'));
      termos.open = versaoLida !== aviso.versaoAviso;
      avisoTexto.append(criar('p', avisoDeEnvio()), termos);
    }
    alternativas.hidden = Boolean(aviso);
  }
  function destaque() {
    const escrito = Boolean(campo.value.trim()) || fase === 'resumo';
    enviar.className = escrito && aviso ? 'principal' : 'apoio';
    voz.className = escrito ? 'pratica-voz-secundaria' : '';
  }
  function avisoDeEnvio() {
    const texto = { tema: 'o tema', resposta: 'esta resposta e as falas desta rodada', resumo: 'só o resumo que você conferir' };
    return `Ao confirmar, você envia ${texto[fase]} para ${aviso.processador}.`;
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
    const campoAtual = campo;
    captura = new AbortController();
    const sinal = captura.signal;
    gravador = ctx.montarVoz(voz, {
      conta, signal: sinal, avisoTexto: 'Confira e coloque a transcrição no campo. Você decide quando enviá-la ao Charles.',
      rotulo: fase === 'tema' ? 'Dizer meu tema' : 'Gravar minha resposta',
      aoConfirmar(texto) {
        if (sinal.aborted) return;
        preencher(texto);
        if (!textoValido(texto, campo.maxLength)) mensagem(`Encurte o texto para até ${campo.maxLength} caracteres.`);
      },
      aoEscrever: () => { if (!sinal.aborted) campoAtual.focus(); },
      aoExpirar: () => { if (!sinal.aborted) expirar(); }
    });
  }
  function cancelarPedido() {
    pedido?.abort();
    pedido = null;
  }
  function pararEscuta() {
    escuta = null;
    ctx.pararAudio();
  }
  function bloquear() {
    cancelarPedido();
    aviso = null;
    pararVoz();
    pararEscuta();
    atualizar();
    mensagem('Novos envios bloqueados. Você pode reler o aviso quando quiser.');
  }

  function desmontar() {
    if (vida.signal.aborted) return;
    vida.abort();
    cancelarPedido();
    pararVoz();
    pararEscuta();
    historico = [];
    aviso = operacao = fala = null;
    entrada = tema = campo.value = '';
    painel.replaceChildren();
    painel.remove();
  }
  function expirar() {
    desmontar();
    ctx.sessaoExpirada();
  }
  function requisitar(url, signal, opcoes = {}) {
    return janela.fetch(url, { signal, cache: 'no-store', redirect: 'error', ...opcoes });
  }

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
    const proximoTema = respondendo ? tema : texto;
    const turnos = respondendo ? [...historico, { papel: 'charles', texto: fala.ingles }, { papel: 'aluna', texto }] : [];
    const body = JSON.stringify({ tema: proximoTema, historico: turnos });
    const versao = aviso.versaoAviso;
    if (operacao?.body !== body || operacao.versao !== versao) {
      operacao = { body, versao, id: janela.crypto.randomUUID() };
    }
    if (operacao.recebida) return mensagem('Esse envio já foi recebido. Edite o texto ou comece outro tema.');
    pararVoz();
    pararEscuta();
    return executar(async (prazo, sinal) => {
      const resposta = await requisitar('/api/pratica', prazo, {
        method: 'POST', body, headers: {
          'Content-Type': 'application/json', 'Idempotency-Key': operacao.id,
          'X-Charles-Conta': conta, 'X-Charles-Aviso': versao
        }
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
        if (resposta.status === 503) aviso = null;
        const dados = await resposta.json().catch(() => null);
        prazo.throwIfAborted();
        return mensagem(dados?.erro || 'Não consegui responder agora. Você pode tentar de novo.');
      }
      const dados = await resposta.json();
      prazo.throwIfAborted();
      if (!camposFala.every(chave => textoValido(dados?.[chave], limiteFala))) throw new Error('Resposta incompleta');
      operacao = null;
      tema = proximoTema;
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
    if (painel.contains(botao)) mensagem(ok ? sucesso : 'Ainda não foi salvo. Você pode tentar de novo.');
  }
  function guardarFrase(botao, { en, pt }) {
    if (!textoValido(en, limiteTema) || !textoValido(pt, limiteTema)) {
      return mensagem('Só é possível guardar frases de até 400 caracteres em cada idioma.');
    }
    return guardar(botao, () => ctx.guardar({ en, pt, origem: 'livre' }), 'Frase guardada.');
  }
  function guardarTema(botao) {
    const texto = fase === 'tema' ? campo.value.trim() : entrada;
    if (!textoValido(texto, limiteTema)) return mensagem('Escolha um tema de até 400 caracteres para guardar na conta.');
    return guardar(botao, () => ctx.salvar({ ...ctx.dados, tema: texto }), 'Tema guardado na sua conta.');
  }
  function trocarTema() {
    if (!janela.confirm(descarte)) return;
    cancelarPedido();
    pararEscuta();
    fala = operacao = null;
    historico = [];
    entrada = tema = '';
    versaoLida = null;
    fase = 'tema';
    render();
    montarVoz();
    campo.focus();
    mensagem('');
  }
  function guiada() {
    const preferidas = cenas.filter(cena => cena.habilidade === habilidade);
    const { cena } = ctx.recomendar(ctx.dados, preferidas.length ? preferidas : cenas);
    ctx.ir(cena ? 'cena' : 'catalogo', cena?.id);
  }
  function preencher(texto, interesse = habilidade) {
    if (pedido) return;
    habilidade = interesse;
    campo.value = texto;
    destaque();
    campo.focus();
  }
  function escolhas() {
    const ideias = criar('div', '', 'acoes');
    for (const item of habilidades) {
      ideias.append(botao(item.titulo, () => preencher(item.descritor, item.id), 'apoio'));
    }
    const frases = criar('div', '', 'acoes');
    for (const { en } of ctx.dados.frases ?? []) {
      frases.append(botao(en, controle => preencher(controle.textContent), 'apoio'));
      frases.lastChild.lang = 'en';
    }
    return detalhes('Ver outras ideias', criar('h3', 'Por habilidade'), ideias, criar('h3', 'Do seu caderno'),
      frases.childElementCount ? frases : criar('p', 'As frases que você guardar aparecem aqui.'));
  }
  function falaAtual() {
    const frase = { en: fala.ingles, pt: fala.traducao };
    const exemplo = { en: fala.exemplo, pt: fala.sentido };
    const ingles = criar('p', frase.en);
    ingles.lang = 'en';
    const modelo = criar('p', exemplo.en);
    modelo.lang = 'en';
    cartao = criar('h2', fase === 'resumo' ? 'Onde a conversa parou' : 'Charles');
    cartao.tabIndex = -1;
    const ouvir = lento => async () => {
      mensagem('');
      const atual = escuta = Symbol();
      if (!await ctx.falar(frase, lento) && escuta === atual) {
        mensagem('O áudio não tocou. Você pode ouvir de novo ou ler a fala.');
      }
    };
    const controles = criar('div', '', 'acoes');
    controles.append(botao('Ouvir', ouvir(false), 'apoio'), botao('Devagar', ouvir(true)), botao('Parar áudio', pararEscuta),
      botao('Guardar frase', no => guardarFrase(no, frase)));
    conversa.replaceChildren(cartao, ingles, controles, detalhes('Traduzir', criar('p', frase.pt)), criar('p', fala.dica),
      detalhes('Ver exemplo', modelo, criar('p', exemplo.pt), botao('Guardar exemplo', no => guardarFrase(no, exemplo))));
  }

  function render() {
    pararVoz();
    conversa.replaceChildren();
    if (fala) falaAtual();
    const rotulos = { tema: ['O que você quer praticar?', 'Seu tema', 'Começar a conversa'],
      resposta: ['Sua vez', 'Sua resposta', 'Enviar resposta'],
      resumo: ['Conferir e continuar', 'Resumo da rodada', 'Confirmar resumo e continuar'] };
    const [secao, rotulo, acao] = rotulos[fase];
    campo = criar('textarea');
    campo.oninput = destaque;
    campo.rows = 3;
    campo.maxLength = fase === 'resposta' ? limiteFala : limiteTema;
    const legenda = criar('label', rotulo);
    legenda.append(campo);
    if (fase === 'tema') campo.value = entrada;
    if (fase === 'resumo') {
      campo.value = `Objetivo: ${tema.slice(0, 125)}\nÚltimo ponto: ${historico.at(-1).texto.slice(0, 100)}\nFala do Charles: ${fala.ingles.slice(0, 125)}`;
    }
    enviar = botao(acao, enviarTexto, 'principal');
    editor.replaceChildren(criar('h2', secao), criar('p', fase === 'resumo'
      ? 'Revise o que quer levar para a próxima rodada. O diálogo será descartado ao sair.'
      : 'Você pode falar ou escrever em português ou inglês.'), legenda, avisoTexto, enviar, voz);
    if (fase === 'tema') editor.append(escolhas());
    acoes.replaceChildren(privacidade, botao(fase === 'tema' ? 'Pausar' : 'Encerrar', () => ctx.ir('inicio')));
    if (fase !== 'tema') acoes.append(botao('Mudar de assunto', trocarTema));
    alternativas.replaceChildren(criar('p', 'Se você escolher guardar o tema, ele ficará na sua conta.'),
      botao('Guardar tema na conta', guardarTema, 'apoio'), botao('Praticar com os áudios', guiada, 'principal'),
      botao('Ver outras conversas', () => ctx.ir('catalogo', habilidade)));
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
  ctx.aoSair(() => vida.signal.aborted || !(fala || campo.value.trim()) || janela.confirm(descarte));
  signal.addEventListener('abort', desmontar, { once: true, signal: vida.signal });
  if (signal.aborted) desmontar();
  else conectar();
  return desmontar;
}
