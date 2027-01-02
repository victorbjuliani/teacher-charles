import { avisoClareza, montarRetornoOral, preferirRetornoOral, validarRetornoOral } from './retorno-oral.js';
import { alvoDaRolagem, inserirOnda, menuAberto, montarMesa, rotular, trazerParaVista } from './mesa-ui.js';
import { recusaDaFrase, textoRecusado, trechoRecusado } from './regras-conta.js';
import { montarDuvida, recadoAoOcultar } from './voz.js';

const limiteTema = 400;
const limiteFala = 600;
const respostasPorRodada = 6;
const camposAviso = ['processador', 'finalidade', 'retencao', 'versaoAviso'];
const camposFala = ['ingles', 'traducao', 'dica', 'exemplo', 'sentido'];
const indisponivel = 'A conversa livre está indisponível. Você pode praticar com os áudios.';
const bloqueio = 'Novos envios bloqueados. Você pode reler o aviso quando quiser.';
const descarte = 'O diálogo e os rascunhos desta prática serão descartados.';
const perguntas = {
  sair: { titulo: 'Sair da conversa?', frase: descarte, manter: 'Continuar a conversa', descartar: 'Sair e descartar' },
  mudar: { titulo: 'Mudar de assunto?', frase: descarte, manter: 'Manter este assunto', descartar: 'Mudar e descartar' },
  pausar: { titulo: 'Pausar agora?', frase: 'A gravação será descartada.', descartar: 'Pausar e descartar' }
};
const ideias = [
  { objeto: 1, lugar: 'No café', nome: 'Combinar um horário', id: 'combinar',
    tema: 'Quero combinar um horário para tomar café com uma amiga.' },
  { objeto: 2, lugar: 'No hotel', nome: 'Trocar de quarto', id: 'reservas',
    tema: 'Quero trocar para um quarto mais silencioso no hotel.' },
  { objeto: 0, lugar: 'No cinema', nome: 'Falar do filme', id: 'conversar',
    tema: 'Quero conversar sobre um filme que vi no cinema.' }
];
// O café recebe os temas sem cena própria, como o hotel.
const artes = [['cinema', /\b(cinemas?|filmes?|movies?|films?)\b/i], ['viagem', /\b(aeroportos?|airports?|voos?|flights?)\b/i]];
const arteDoTema = tema => artes.find(([, assunto]) => assunto.test(tema))?.[0] ?? 'cafe';

function textoValido(valor, limite) {
  return typeof valor === 'string' && valor.trim().length > 0 && valor.length <= limite;
}

export function livre(ctx, temaInicial = '') {
  const { raiz, conta, signal, habilidades, cenas } = ctx;
  const doc = raiz.ownerDocument;
  const janela = doc.defaultView;
  const vida = new AbortController();
  let aviso, pedido, operacao, gravador, campo, legenda, enviar, fala, onda;
  let historico = [];
  const confirmados = () => ctx.confirmados ?? ctx.dados;
  let entrada = temaInicial || confirmados().tema || '';
  let atalho, falhou, resumoConfirmado;
  let fase = 'tema', etapa;
  let captura, escuta, versaoLida;
  let transcricao, observacaoOral, retornoOral;
  // Existe enquanto o campo tem a transcrição de uma resposta sem edição. Guarda a dúvida de clareza, o rascunho
  // escrito que a transcrição deixou de lado e se já houve tentativa de envio.
  let falada;
  // `trecho` vai do contexto da fala até a linha de “Escrever” na vez de responder, e do título até “Encerrar” no resumo.
  // Na conferência da fala, vai do título até “Enviar resposta”.
  // Nas outras etapas, fica vazio.
  let linhaMeios, trechoResumo, trecho;
  // Se “Sair da conversa?” está aberta, e a fase do recado que ainda não pôde vir à janela.
  // A espera 'consulta' é a do recado escrito por `ocultar`; 'resumo', a do envio que não avançou.
  let perguntando = false, recadoEmEspera = false;

  function criar(tag, texto = '', classe = '') {
    return Object.assign(doc.createElement(tag), { textContent: texto, className: classe });
  }
  const ingles = texto => Object.assign(criar('p', texto), { lang: 'en' });

  function botao(texto, acao, classe = 'simples', icone) {
    const no = criar('button', icone ? '' : texto, classe);
    if (icone) rotular(no, texto, icone);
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

  const painel = criar('section');
  const titulo = criar('h1');
  titulo.tabIndex = -1;
  const avisoTexto = criar('div', '', 'pratica-aviso');
  const envio = criar('div', '', 'pratica-envio');
  const voz = criar('div');
  const suaVez = criar('h2', 'Sua vez');
  // Um novo uso do gravador invalida a transcrição anterior, mesmo se o campo ficar intacto.
  voz.addEventListener('click', () => {
    transcricao = null;
    if (escuta) pararEscuta();
  }, { capture: true, signal: vida.signal });
  const estado = criar('p');
  // Sem gravador, o recado do descarte tem uma linha só dele. Até o anúncio na volta, nenhum outro recado a tira.
  const descarte = criar('p');
  let porAnunciar = false;
  const limite = criar('p', '', 'erro');
  limite.id = 'limite-do-texto';
  for (const no of [descarte, estado, limite]) no.setAttribute('role', 'status');
  const alternativas = criar('div', '', 'pratica-alternativas acoes');
  const audios = botao('Praticar com os áudios', guiada);
  // A vez de responder devolve o gravador à tela. Só depois dela ele grava, no mesmo toque.
  const regravar = botao('Gravar de novo', () => {
    descartarFala();
    ir('inicio');
    gravador.gravar();
  }, 'simples', 'microfone');
  const privacidade = botao('Ler aviso', () => aviso || pedido ? bloquear() : conectar());
  // O gravador ocupa a etapa, menos o que traz esta marca.
  const manterAoGravar = no => { no.setAttribute('data-ao-gravar', ''); return no; };
  manterAoGravar(privacidade);
  const mensagem = texto => {
    // Outro recado nesta linha encerra a espera do recado da consulta.
    if (recadoEmEspera === 'consulta') recadoEmEspera = false;
    estado.textContent = texto;
    if (porAnunciar) return;
    descarte.textContent = '';
    descarte.remove();
  };
  const temaSalvo = 'Tema guardado na sua conta.';

  // Consultar o aviso também usa `pedido`, mas só acontece sem aviso.
  const enviando = () => Boolean(aviso && pedido);
  function atualizar() {
    const consultando = aviso === undefined && Boolean(pedido);
    campo.readOnly = enviando();
    enviar.setAttribute('aria-disabled', String(!aviso || Boolean(pedido)));
    enviar.className = aviso ? 'principal' : 'apoio';
    regravar.hidden = !aviso;
    audios.className = aviso ? 'apoio' : 'principal';
    privacidade.textContent = aviso || pedido ? 'Bloquear novos envios' : 'Ler aviso e tentar reconectar';
    privacidade.className = aviso || pedido ? 'simples' : 'apoio';
    voz.hidden = !aviso && !consultando;
    avisoTexto.replaceChildren();
    alternativas.hidden = consultando || (Boolean(aviso) && !falhou);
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
      conta, signal: sinal, copiarTexto: true, semConferencia: fase === 'resposta',
      avisoTexto: fase === 'tema' ? 'Confira a transcrição. Na próxima etapa, você decide se quer enviá-la ao Charles.' : undefined,
      rotulo: fase === 'tema' ? 'Dizer meu tema' : 'Gravar minha resposta',
      aceitarAnalise: fase === 'resposta', suaVez: fase === 'resposta' ? suaVez : undefined,
      aoConfirmar(texto, modo, pronuncia) {
        if (sinal.aborted) return;
        if (fase === 'resposta') receber(texto, modo, pronuncia);
        else preencher(texto);
      },
      aoEscrever: () => { if (!sinal.aborted) ir('escrever'); },
      aoExpirar: () => { if (!sinal.aborted) expirar(); }
    });
  }
  function verTrecho() {
    if (trecho) trazerParaVista(...trecho);
  }
  // No resumo, o recado do envio que não avançou pode ficar fora da janela. Só a página anda:
  // o começo guardado por `trazerParaVista` continua sendo o do título.
  // A espera 'consulta' nasce em `ocultar` só nas etapas atendidas e acaba quando a etapa muda.
  function verRecado(espera = 'resumo') {
    if (espera === 'resumo' && (fase !== 'resumo' || etapa !== 'inicio') || menuAberto(doc)) return;
    const { top, bottom } = estado.getBoundingClientRect();
    // Com a tela escondida, o recado não tem tamanho. Nesse caso e com a pergunta de saída aberta, ele espera.
    if (perguntando || !(bottom > top)) {
      recadoEmEspera = espera;
      return;
    }
    const { innerHeight: altura, scrollY: rolagem } = janela;
    const faixa = doc.querySelector?.('.avisos')?.getBoundingClientRect().height;
    const alvo = alvoDaRolagem({ inicio: top + rolagem, fim: bottom + rolagem, altura, rolagem, faixa });
    if (alvo !== rolagem) janela.scrollTo(0, alvo);
  }
  function verRecadoEmEspera() {
    const espera = recadoEmEspera;
    if (!espera) return;
    recadoEmEspera = false;
    verRecado(espera);
  }
  const focar = no => no.focus(trecho ? { preventScroll: true } : undefined);
  function cancelarPedido() {
    pedido?.abort();
    pedido = null;
  }
  const animar = ativa => onda.setAttribute('class', ativa ? 'icone onda onda-ativa' : 'icone onda');
  function pararEscuta() {
    if (escuta) {
      escuta.legenda.textContent = escuta.rotulo;
      animar(false);
    }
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
    mensagem(bloqueio);
  }

  function limparDialogo() {
    limparRetornoOral();
    transcricao = falada = null;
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
    // O 503 retira `aviso` antes do fim do envio, então o próprio pedido diz se é um envio.
    const controle = Object.assign(new AbortController(), { envio: Boolean(aviso) });
    pedido = controle;
    const falaAnterior = fala;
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
        // A etapa foi medida sem o gravador, que só volta à linha agora.
        if (fala !== falaAnterior) verTrecho();
        // Medido depois de `atualizar`: no 503, o aviso sai da etapa e o recado sobe.
        else if (controle.envio) verRecado();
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
    const texto = textoPronto();
    if (!texto) return;
    if (fase === 'tema') entrada = texto;
    const respondendo = fase === 'resposta';
    const proximoTema = respondendo ? resumoConfirmado ?? entrada : texto;
    const turnos = respondendo ? [...historico, { papel: 'charles', texto: fala.ingles }, { papel: 'aluna', texto }] : [];
    const body = JSON.stringify({ tema: proximoTema, historico: turnos });
    const versao = aviso.versaoAviso;
    if (operacao?.body !== body || operacao.versao !== versao) {
      operacao = { body, versao, id: janela.crypto.randomUUID() };
    }
    if (operacao.recebida) {
      mensagem('Esse envio já foi recebido. Edite o texto ou comece outro tema.');
      return verRecado();
    }
    if (falada) falada.tentou = true;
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
      mensagem('');
      focar(render());
    }, 'Enviando…', 'A resposta não chegou. Você pode tentar o mesmo envio de novo.');
  }

  // O recado vale enquanto a pessoa estiver na mesma rodada, mesmo que já tenha mudado de etapa.
  async function guardar(botao, dados, sucesso) {
    const rodada = campo;
    botao.disabled = true;
    const ok = await dados().catch(() => false);
    botao.disabled = false;
    const avisar = ok ? mensagem : ctx.avisar ?? mensagem;
    if (campo === rodada && !vida.signal.aborted) avisar(ok ? sucesso() : 'Ainda não foi salvo. Você pode tentar de novo.');
  }
  function guardarFrase(botao, { en, pt }, recusar) {
    if (!textoValido(en, limiteTema) || !textoValido(pt, limiteTema)) {
      return mensagem('Só é possível guardar frases de até 400 caracteres em cada idioma.');
    }
    const recusa = recusaDaFrase(ctx.dados, { en, pt });
    if (recusa) return recusar(recusa);
    return guardar(botao, () => ctx.guardar({ en, pt, origem: 'livre' }), () => 'Frase guardada.');
  }
  function guardarTema(botao, recusar) {
    const texto = fase === 'tema' ? campo.value.trim() : entrada;
    if (!textoValido(texto, limiteTema)) return mensagem('Escolha um tema de até 400 caracteres para guardar na conta.');
    if (textoRecusado(texto)) return recusar(`${trechoRecusado} Mude esse trecho para guardar.`);
    return guardar(botao, () => ctx.salvar({ ...ctx.dados, tema: texto }),
      () => fase !== 'tema' || campo.value.trim() === texto ? temaSalvo : '');
  }
  // A recusa sai junto do botão. Sem recusa, o recado fica oculto e não ocupa lugar entre os controles.
  function comRecusa(rotulo, acao, ...estilo) {
    const recado = Object.assign(criar('p', '', 'erro'), { hidden: true });
    recado.setAttribute('role', 'status');
    const controle = botao(rotulo, no => {
      recado.hidden = true;
      return acao(no, texto => {
        Object.assign(recado, { hidden: false, textContent: texto });
        // No computador, o recado novo empurra o botão para cima. Os dois ficam à vista.
        for (const item of [no, recado]) item.scrollIntoView({ block: 'nearest' });
      });
    }, ...estilo);
    return [controle, recado];
  }
  // Depois da resposta, a tela pode ser outra ou já ter saído.
  const confirmar = async (no, textos) => await ctx.perguntar(textos) && painel.contains(no);
  async function trocarTema(no) {
    if (!await confirmar(no, perguntas.mudar)) return;
    limparDialogo();
    versaoLida = null;
    fase = 'tema';
    render().focus();
    montarVoz();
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
  function textoPronto(livre = true) {
    const texto = campo.value.trim();
    if (textoValido(texto, campo.maxLength)) return texto;
    limite.textContent = `Use de 1 a ${campo.maxLength} caracteres.`;
    if (livre) campo.focus();
  }
  function revisar(_, livre = true) {
    ir(textoValido(campo.value.trim(), campo.maxLength) ? 'conferir' : 'escrever', livre);
    textoPronto(livre);
  }
  function preencher(texto, id) {
    campo.value = texto;
    campo.oninput();
    if (id) atalho = { texto, id };
    revisar();
  }
  // A transcrição chega pela rede, sem toque. Com o Menu aberto, a tela troca sem mexer no foco nem na rolagem.
  function receber(texto, modo, pronuncia) {
    const livre = !menuAberto(doc);
    // Uma transcrição que ainda está no campo dá lugar à nova. Só o texto escrito fica de lado.
    const rascunho = falada ? falada.rascunho : campo.value;
    campo.value = texto;
    campo.oninput();
    const observacao = validarRetornoOral(texto, modo, pronuncia);
    if (observacao) transcricao = { texto, observacao };
    if (modo === 'fala') falada = { pronuncia, rascunho };
    revisar(null, livre);
  }
  function descartarFala() {
    campo.value = falada.rascunho;
    campo.oninput();
  }
  // Mudar de etapa interrompe o envio em curso, a escuta e a gravação pendente. O texto continua.
  function ir(destino, livre = true) {
    if (enviando()) cancelarPedido();
    pararEscuta();
    if (!gravador || gravador.pendente?.()) montarVoz();
    if (aviso) mensagem('');
    const foco = mostrar(destino, livre);
    if (livre) focar(foco);
  }

  function outrasIdeias() {
    const areas = criar('div', '', 'acoes');
    areas.append(...habilidades.map(item => botao(item.titulo, () => preencher(item.descritor, item.id), 'apoio')));
    const frases = criar('div', '', 'acoes');
    for (const { en } of confirmados().frases ?? []) {
      frases.append(botao(en, () => preencher(en), 'apoio'));
      frases.lastChild.lang = 'en';
    }
    return detalhes('Ver outras ideias', criar('h3', 'Por habilidade'), areas, criar('h3', 'Do seu caderno'),
      frases.childElementCount ? frases : criar('p', 'As frases que você guardar aparecem aqui.'));
  }
  function verExemplo() {
    const exemplo = { en: fala.exemplo, pt: fala.sentido };
    // “Ver exemplo” fica longe do recado da tela, então a recusa sai ao lado do botão.
    const recado = criar('p', '', 'erro');
    recado.setAttribute('role', 'status');
    const guardarExemplo = botao('Guardar exemplo', no => {
      recado.textContent = '';
      return guardarFrase(no, exemplo, texto => {
        recado.textContent = texto;
        recado.scrollIntoView({ block: 'nearest' });
      });
    });
    return detalhes('Ver exemplo', ingles(exemplo.en), criar('p', exemplo.pt), guardarExemplo, recado);
  }
  function nomear(texto, lang = 'pt-BR') {
    titulo.lang = lang;
    titulo.textContent = texto;
    titulo.removeAttribute('aria-describedby');
    return titulo;
  }
  function meios() {
    linhaMeios = criar('div', '', 'pratica-meios');
    linhaMeios.append(voz, botao('Escrever', () => ir('escrever'), 'apoio', 'lapis'));
    return linhaMeios;
  }
  // Um gravador que não informa a espera do microfone conta como áudio a perder.
  const temAudio = () => gravador?.pendente?.() && !gravador.esperando?.();
  const pausar = () => manterAoGravar(botao('Pausar', async no => {
    const manter = gravador?.gravando?.() ? 'Continuar gravando' : 'Voltar à gravação';
    if (temAudio()) {
      const antes = falada;
      const descartou = await ctx.perguntar({ ...perguntas.pausar, manter });
      // A transcrição desse áudio pode chegar com a pergunta aberta e trocar a tela. O descarte vale para ela.
      const chegou = falada && falada !== antes;
      if (!descartou || !(chegou || painel.contains(no))) return;
      if (chegou) descartarFala();
    }
    ir('pausa');
  }, 'simples', 'pausa'));
  const voltar = () => botao('Voltar', () => ir('inicio'));

  function falaDoCharles(balao, contexto) {
    const frase = { en: fala.ingles, pt: fala.traducao };
    const cartao = criar('p', contexto, 'fala-contexto');
    cartao.tabIndex = -1;
    function ritmo(rotulo, lento, icone) {
      const controle = botao('', async () => {
        if (escuta?.controle === controle) return pararEscuta();
        if (gravador?.pendente?.()) return mensagem('Conclua ou descarte a gravação para ouvir o Charles.');
        if (escuta) pararEscuta();
        mensagem('');
        const atual = escuta = { controle, legenda, rotulo };
        legenda.textContent = 'Parar';
        animar(true);
        const tocou = await ctx.falar(frase, lento).catch(() => false);
        if (escuta !== atual) return;
        legenda.textContent = rotulo;
        animar(false);
        escuta = null;
        if (!tocou) mensagem('O áudio não tocou. Você pode ouvir de novo ou ler a fala.');
      }, 'apoio');
      const legenda = rotular(controle, rotulo, icone);
      return controle;
    }
    const ritmos = criar('div', '', 'fala-ritmos');
    ritmos.setAttribute('role', 'group');
    ritmos.setAttribute('aria-label', 'Ritmos de escuta');
    ritmos.append(ritmo('Ouvir', false, 'ondas'), ritmo('Devagar', true, 'tartaruga'));
    const traducao = Object.assign(criar('p', frase.pt), { hidden: true });
    const traduzir = botao('Traduzir', () => {
      traducao.hidden = !traducao.hidden;
      traduzir.setAttribute('aria-expanded', String(!traducao.hidden));
    }, 'simples', 'traducao');
    traduzir.setAttribute('aria-expanded', 'false');
    const acoes = criar('div', '', 'acoes');
    const [guardarFala, recado] = comRecusa('Guardar frase', (no, recusar) => guardarFrase(no, frase, recusar),
      'simples', 'marcador');
    acoes.append(traduzir, guardarFala);
    balao.append(cartao, nomear(frase.en, 'en'));
    onda = inserirOnda(balao);
    balao.append(ritmos, acoes, recado, traducao);
    return cartao;
  }

  // Cada etapa preenche o balão e a seção depois do xadrez e devolve onde o foco começa.
  const etapas = {
    tema(balao, turno) {
      turno.className = 'faixa-xadrez plano-atalhos';
      balao.append(nomear('O que vamos praticar?'), criar('p', 'Me conte em português ou inglês. Eu começo a conversa.'), meios(),
        estado, alternativas);
      const areas = criar('div', '', 'plano-areas');
      for (const { objeto, lugar, nome, tema, id } of ideias) {
        const ideia = botao('', () => preencher(tema, id), 'plano-area');
        const figura = criar('span', '', `object object-${objeto}`);
        figura.setAttribute('aria-hidden', 'true');
        const rotulo = criar('span');
        rotulo.append(criar('strong', lugar), criar('small', nome));
        ideia.append(figura, rotulo);
        areas.append(ideia);
      }
      turno.append(criar('h2', 'Ideias para começar'), areas);
      if (campo.value.trim()) turno.append(botao('Retomar meu tema', revisar));
      turno.append(privacidade);
      return titulo;
    },
    resposta(balao, turno) {
      turno.append(estado, suaVez, criar('p', fala.dica), criar('p', 'Responda em português ou inglês.'),
        meios());
      if (campo.value.trim()) turno.append(botao('Retomar minha resposta', revisar));
      turno.append(pausar(), verExemplo(), alternativas, privacidade);
      return falaDoCharles(balao, ideias.find(({ tema }) => tema === entrada)?.lugar ?? 'Charles');
    },
    resumo(balao, turno) {
      const cartao = falaDoCharles(balao, 'Onde a conversa parou');
      const cabecalho = criar('h2', 'Conferir e continuar'), encerrar = botao('Encerrar', () => ctx.ir('inicio'));
      trechoResumo = [cabecalho, encerrar];
      turno.append(cabecalho, criar('p', 'Confira o resumo antes de continuar.'),
        legenda, limite, envio, estado, encerrar, detalhes('Consultar falas da rodada', ...historico.map(({ papel, texto }) =>
          papel === 'charles' ? ingles(`Charles: ${texto}`) : criar('p', `Você: ${texto}`))));
      if (observacaoOral?.tipo === 'dica') balao.append(botao('Ver dica para sua fala', () => ir('dica'), 'apoio', 'ondas'));
      else if (observacaoOral) retornoOral = montarRetornoOral(ctx, turno, observacaoOral);
      turno.append(pausar(), verExemplo(), alternativas, privacidade);
      return cartao;
    },
    escrever(balao, turno) {
      const tema = fase === 'tema';
      balao.append(nomear(tema ? 'O que vamos praticar?' : 'Como você respon\u00ADderia?'),
        tema ? criar('p', 'Escreva em português ou inglês.') : ingles(fala.ingles));
      turno.append(estado, legenda, limite, botao('Conferir antes de enviar', revisar, 'principal'), voltar(),
        tema ? outrasIdeias() : verExemplo(), privacidade);
      return campo;
    },
    conferir(balao, turno) {
      const texto = criar('blockquote', campo.value.trim());
      const editar = botao('Editar texto', () => ir('escrever'), 'apoio', 'lapis');
      if (!falada) {
        balao.append(nomear(fase === 'tema' ? 'É esse o tema?' : 'Vamos conferir?'));
        turno.append(texto, editar, envio, estado, voltar(), alternativas, privacidade);
        return titulo;
      }
      balao.append(nomear('Foi isso que você disse?'));
      const duvida = montarDuvida(doc, falada.pronuncia);
      if (duvida) {
        titulo.setAttribute('aria-describedby', duvida.id);
        turno.append(duvida);
      }
      const descartar = botao('Descartar e voltar', () => { descartarFala(); ir('inicio'); });
      turno.append(texto, editar, regravar, envio, estado, voltar(), descartar, alternativas, privacidade);
      return titulo;
    },
    pausa(balao, turno) {
      balao.append(nomear('Conversa em pausa'), criar('p', 'Você pode continuar daqui enquanto esta tela estiver aberta.'));
      turno.append(estado, botao('Retomar a conversa', () => ir('inicio'), 'principal'), botao('Mudar de assunto', trocarTema),
        botao('Sugerir uma revisão', no => {
          const sugestao = botao('Abrir uma conversa guiada', guiada, 'apoio');
          no.replaceWith(criar('p', 'Você pode retomar a dúvida em uma conversa do seu plano.'), sugestao);
          sugestao.focus();
        }), botao('Encerrar', () => ctx.ir('inicio')), privacidade);
      return titulo;
    },
    dica(balao, turno) {
      retornoOral = montarRetornoOral(ctx, balao, observacaoOral, pararEscuta, 'h1', turno);
      turno.append(estado, botao('Voltar à conversa', () => ir('inicio')), privacidade);
      const fraseDaDica = balao.querySelector('h1');
      fraseDaDica.tabIndex = -1;
      return fraseDaDica;
    }
  };
  function mostrar(passo, livre = true) {
    etapa = passo;
    // A espera da consulta acaba quando a etapa muda, mesmo que o texto do recado continue nela.
    if (recadoEmEspera === 'consulta') recadoEmEspera = false;
    retornoOral?.remover();
    retornoOral = null;
    limite.textContent = '';
    const convite = fase === 'tema' && passo === 'inicio';
    const folha = ['escrever', 'conferir', 'pausa'].includes(passo);
    painel.className = convite ? 'pratica conversa pratica-convite' : 'pratica conversa';
    painel.replaceChildren();
    alternativas.replaceChildren(...convite ? [] : [criar('p', 'Se você escolher guardar o tema, ele ficará na sua conta.'),
      ...comRecusa('Guardar tema na conta', guardarTema, 'apoio')], audios,
    botao('Ver outras conversas', () => ctx.ir('catalogo')));
    const balao = montarMesa(painel, convite ? 'cafe' : arteDoTema(fase === 'tema' ? campo.value : entrada));
    const turno = criar('section', '', folha ? 'faixa-xadrez pratica-editor pratica-folha' : 'faixa-xadrez pratica-editor');
    painel.append(turno);
    const foco = etapas[passo === 'inicio' ? fase : passo](balao, turno);
    // A linha do descarte só entra com ele. Vazia, ela ainda abriria espaço no convite e em volta de `estado`.
    if (porAnunciar || descarte.textContent) estado.replaceWith(descarte, estado);
    atualizar();
    trecho = passo === 'inicio' && fase === 'resposta' ? [foco, linhaMeios]
      : passo === 'inicio' && fase === 'resumo' ? trechoResumo
      : passo === 'conferir' && falada ? [titulo, enviar] : null;
    if (livre) {
      janela.scrollTo?.(0, 0);
      verTrecho();
    }
    return foco;
  }
  function render() {
    const [rotulo, acao] = { tema: ['Seu tema', 'Começar a conversa'], resposta: ['Sua resposta', 'Enviar resposta'],
      resumo: ['Resumo da rodada', 'Confirmar resumo e continuar'] }[fase];
    campo = criar('textarea');
    falada = null;
    campo.oninput = () => {
      transcricao = falada = null;
      limite.textContent = '';
      if (fase === 'tema') atalho = undefined;
      if (estado.textContent === temaSalvo) mensagem('');
    };
    campo.rows = fase === 'resumo' ? 6 : 3;
    campo.maxLength = fase === 'resposta' ? limiteFala : limiteTema;
    campo.setAttribute('aria-describedby', limite.id);
    legenda = criar('label', rotulo);
    legenda.append(campo);
    if (fase === 'tema') campo.value = entrada;
    if (fase === 'resumo') campo.value = ctx.sugerirResumo({
      contexto: resumoConfirmado ?? entrada, falas: historico, ultimaFala: fala.ingles
    });
    enviar = botao(acao, enviarTexto, 'principal');
    envio.replaceChildren(avisoTexto, enviar);
    return mostrar('inicio');
  }

  raiz.append(painel);
  render().focus();
  if (temaInicial) revisar();
  // O tema que já está na conta não se perde ao sair.
  const rascunho = () => campo.value.trim() && campo.value.trim() !== confirmados().tema?.trim();
  async function perguntarSaida() {
    perguntando = true;
    const saiu = await ctx.perguntar(perguntas.sair);
    perguntando = false;
    if (!saiu) verRecadoEmEspera();
    return saiu;
  }
  ctx.aoSair(() => vida.signal.aborted || !(fala || rascunho() || temAudio()) || perguntarSaida());
  // O voltar do aparelho segue o botão da tela. Na primeira etapa, quem decide é a navegação.
  ctx.aoVoltar(() => {
    if (etapa === 'inicio') return false;
    ir('inicio');
    titulo.focus();
    return true;
  });
  ctx.aoComecarNoAlto?.(verTrecho);
  ctx.aoReaparecer?.(verRecadoEmEspera);
  function ocultar() {
    pararEscuta();
    // Um envio confirmado já pode ter gasto a reserva. Ele segue com a página oculta, e `executar` conclui a tela.
    if (pedido?.envio) return;
    if (pedido) {
      mensagem('A solicitação foi interrompida. Você pode tentar de novo.');
      if (etapa === 'inicio' || fase === 'tema' && etapa === 'conferir') recadoEmEspera = 'consulta';
    }
    cancelarPedido();
    atualizar();
    if (!gravador) montarVoz();
    // Só aqui a transcrição sem edição e sem tentativa de envio é descartada com a página oculta.
    if (!falada || falada.tentou) return;
    descartarFala();
    // Com os envios bloqueados não há gravador, e o recado vai para a tela.
    porAnunciar = !gravador;
    ir('inicio');
    if (gravador) return gravador.avisar(recadoAoOcultar);
    mensagem('');
    const escrever = () => { descarte.textContent = aviso ? recadoAoOcultar : `${recadoAoOcultar} ${bloqueio}`; };
    escrever();
    // O leitor de tela só anuncia o que muda numa região já exposta. Na volta, e só nela, o recado sai e entra depois da tela.
    ctx.aoComecarNoAlto(() => {
      ctx.aoComecarNoAlto(verTrecho);
      verTrecho();
      descarte.textContent = '';
      setTimeout(() => {
        porAnunciar = false;
        escrever();
      }, 150);
    });
  }
  ctx.aoOcultar(ocultar, vida.signal);
  signal.addEventListener('abort', desmontar, { once: true, signal: vida.signal });
  if (signal.aborted) desmontar();
  else conectar();
  return desmontar;
}
