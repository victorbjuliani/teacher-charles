import { orientacoesGuiadas } from './apoio.js';
import { montarRetornoOral, preferirRetornoOral, validarRetornoOral } from './retorno-oral.js';
import { inserirOnda, menuAberto, montarMesa, rotular, trazerParaVista } from './mesa-ui.js';
import { exemploDaEtapa } from './exemplos.js';
import { recusaDaFrase } from './regras-conta.js';
import {
  iniciarGuiada, transitarGuiada, pausaDaVersao, salvarPendenciaGuiada, registrarGuiada
} from './guiada-evidencia.js';

const notasEscuta = {
  primeira: 'Você entendeu na primeira escuta.',
  repetida: 'Você entendeu após ouvir de novo ou devagar.',
  texto: 'Você identificou a informação com ajuda do texto.',
  praticar: 'A escuta ficou sem acerto confirmado.',
  falha: 'O áudio falhou. A escuta ficou sem avaliação.',
  pendente: 'A escuta ficou sem avaliação.'
};
const notasConversa = {
  escrita: 'Você confirmou o combinado por escrito.',
  fala: 'Você confirmou o combinado em voz alta.',
  editada: 'Você confirmou o combinado com uma transcrição que editou.'
};
const saida = {
  titulo: 'Sair desta resposta?', frase: 'O rascunho e a gravação desta resposta serão descartados.',
  manter: 'Continuar respondendo', descartar: 'Sair e descartar'
};
const descartarGravacao = { titulo: 'Pausar agora?', frase: 'A gravação será descartada.', descartar: 'Pausar e descartar' };
const ensaioFeito = 'Você praticou em voz alta e nada foi enviado. Pode gravar de novo ou seguir a conversa.';
const naoSalvo = {
  conversa: 'Ainda não foi salvo. Para salvar o que você fez, toque em Pausar e escolha “Sair e continuar depois”.',
  pausa: 'Ainda não foi salvo. Toque em “Sair e continuar depois” para salvar.'
};
const naoReconhecida = 'Não consegui reconhecer essa resposta. Tente de novo.';
const data = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });

export function guiada(ctx, cena) {
  const { raiz, cenas = [cena], avaliar, registrar, inedita, signal } = ctx;
  const doc = raiz.ownerDocument;
  const vida = new AbortController();
  const dadosConfirmados = ctx.confirmados;
  const preferencia = dadosConfirmados.preferencias?.ajuda ?? 'normal';
  const orientacoes = orientacoesGuiadas(dadosConfirmados, cena, cenas);
  let estado = iniciarGuiada(dadosConfirmados, cena, { cenas, inedita });
  // O instante da pausa só cresce, mesmo com o relógio do aparelho atrás. A fila pode ter uma pausa ainda sem ACK.
  let relogio = pausaDaVersao(ctx.dados, cena)?.quando ?? 0;
  let campo, editor, voz, opcoes, gravador, vez, tocador, resposta, escolha, podeInteragir;
  let acertou, nota, tarefa, erroAudio, prosseguir, ouvir, onda, previa, escreverResposta, fraseGuardada, cabecalho;
  let confirmado, salvando, pausando;
  let observacaoOral, retornoOral, rascunhoDaVoz;
  let passosComAviso = [], fecharDica, suaVez, seguir, reporConversa, pausar, falhaEmEspera;
  const criar = (tag, texto = '', classe = '') =>
    Object.assign(doc.createElement(tag), { textContent: texto, className: classe });
  const ingles = (tag, texto) => Object.assign(criar(tag, texto), { lang: 'en' });
  const painel = criar('section', '', 'guiada conversa');
  const aviso = status('erro');
  const observador = new doc.defaultView.MutationObserver(() => {
    atualizarOpcoes();
    // O recado fala da resposta anterior e não pode parecer falha da gravação nova.
    if (opcoes.hidden && nota.textContent.startsWith(naoReconhecida)) mostrarNota();
    const transcricao = voz.querySelector('textarea');
    if (transcricao) transcricao.lang = 'en';
  });
  function status(classe, texto) {
    const no = criar('p', texto, classe);
    no.setAttribute('role', 'status');
    return no;
  }
  function botao(texto, acao, classe = 'simples', icone) {
    const no = criar('button', icone ? '' : texto, classe);
    if (icone) rotular(no, texto, icone);
    no.type = 'button';
    no.onclick = () => { if (!pausando && painel.contains(no)) return acao(no); };
    return no;
  }
  function acoes(...botoes) {
    const linha = criar('div', '', 'acoes');
    linha.append(...botoes);
    return linha;
  }
  function mesa(titulo, ...conteudo) {
    painel.replaceChildren();
    const balao = montarMesa(painel, cena.arte);
    balao.append(criar('p', cena.papel, 'fala-contexto'), titulo, ...conteudo);
    return balao;
  }
  function aplicar(tipo, campos) {
    const proximo = transitarGuiada(estado, { tipo, ...campos }, { avaliar });
    if (proximo === estado) return false;
    estado = proximo;
    return true;
  }
  const mesmoResultado = (item, quando) => item.id === cena.id && item.versao === cena.versao && item.quando === quando;
  const pendenciaDaCena = dados => dados.pendentes?.[cena.id];
  // O servidor reordena os campos ao gravar.
  const assinatura = ponto => ponto && JSON.stringify(ponto, Object.keys(ponto).sort());
  const conteudo = ponto => assinatura({ ...ponto, quando: undefined });
  function novoPasso(dados, novos) {
    const ponto = pendenciaDaCena(novos);
    if (ponto === pendenciaDaCena(dados)) return;
    if (assinatura(ponto) !== assinatura(pendenciaDaCena(ctx.confirmados))) return ponto;
  }
  function conferir() {
    if (vida.signal.aborted) return;
    const salvo = assinatura(pendenciaDaCena(ctx.confirmados));
    if (passosComAviso.some(ponto => assinatura(ponto) === salvo)) {
      passosComAviso = [];
      aviso.textContent = '';
    }
    if (confirmado || !estado.encerrada ||
        !ctx.confirmados.progresso?.some(item => mesmoResultado(item, estado.resultado.quando))) return;
    confirmado = true;
    aviso.textContent = '';
    mostrarResultado();
  }
  async function salvar() {
    const escrita = Symbol();
    salvando = escrita;
    aviso.textContent = '';
    try {
      const dados = ctx.dados;
      const novos = estado.encerrada
        ? registrarGuiada(dados, estado, { cenas, registrar, relogio })
        : salvarPendenciaGuiada(dados, estado, relogio = Math.max(Date.now(), relogio + 1));
      const ponto = novoPasso(dados, novos);
      const envio = ctx.salvar(novos);
      // No toque repetido, a fila reenvia o passo de um toque que já falhou: o mesmo conteúdo, com outro instante.
      // Ele só conta se ainda for o último da fila. Depois do `await`, o aplicativo pode estar escondido, e `ctx.dados`, vazio.
      const naFila = assinatura(pendenciaDaCena(ctx.dados));
      const repetido = passo => assinatura(passo) === naFila && conteudo(passo) === conteudo(ponto);
      const passos = ponto ? [...passosComAviso.filter(repetido), ponto] : [];
      const ok = await envio;
      if (vida.signal.aborted || salvando !== escrita) return;
      if (!ok) {
        passosComAviso = passos;
        aviso.textContent = estado.encerrada
          ? 'Ainda não foi salvo. Toque em Tentar salvar para concluir.'
          : naoSalvo[reporConversa ? 'pausa' : 'conversa'];
      }
      conferir();
      return ok;
    } catch (erro) {
      if (vida.signal.aborted || salvando !== escrita) return;
      passosComAviso = [];
      aviso.textContent = erro instanceof RangeError
        ? 'Sua conta chegou ao limite. Esta tentativa ainda está nesta tela.'
        : 'Não consegui salvar esta tentativa. Você pode tentar de novo.';
    } finally {
      if (salvando === escrita) salvando = null;
    }
  }
  function parar(atualizar = true) {
    if (!tocador) return;
    const { token, legenda, rotulo } = tocador;
    tocador = null;
    ctx.pararAudio();
    aplicar('audio-terminar', { token, resultado: 'interrompido' });
    legenda.textContent = rotulo;
    resposta.inert = false;
    if (atualizar) atualizarEscuta();
  }
  async function reproduzir(controle, parte, lento = false) {
    if (tocador?.botao === controle) return parar();
    if (gravador?.pendente()) return ctx.avisar('Conclua ou descarte a gravação para ouvir o Charles.');
    parar(false);
    const token = Symbol();
    const legenda = controle.querySelector('span');
    tocador = { token, botao: controle, legenda, rotulo: legenda.textContent };
    legenda.textContent = 'Parar';
    const falaDaCena = parte !== 'exemplo';
    if (falaDaCena) {
      resposta.inert = true;
      aplicar('audio-iniciar', { etapa: parte, token, lento });
      atualizarEscuta();
      if (parte === 'abertura') void salvar();
    }
    const { frase, arquivo } = falaDaCena
      ? { frase: cena[parte], arquivo: `/audio/cenas/${cena.id}-${parte}.mp3` }
      : exemploDaEtapa(cena, estado.etapa);
    const completo = await ctx.falar(frase, lento, arquivo).catch(() => false);
    if (tocador?.token !== token) return;
    legenda.textContent = falaDaCena && completo && !lento ? 'Ouvir novamente' : tocador.rotulo;
    tocador = null;
    if (falaDaCena) {
      resposta.inert = estado.encerrada;
      podeInteragir ||= completo;
      aplicar('audio-terminar', { token, resultado: completo ? 'completo' : 'falha' });
      erroAudio.textContent = completo ? '' : 'O áudio não tocou. Tente de novo ou leia a fala.';
      const semVez = resposta.hidden;
      atualizarEscuta();
      // A escuta inteira leva a pergunta e as alternativas para a janela.
      if (completo && parte === 'abertura' && !escolha.hidden && !menuAberto(doc)) {
        trazerParaVista(cabecalho, escolha);
        escolha.focus({ preventScroll: true });
      }
      // A escuta que faz a vez de responder aparecer traz de “Sua vez” a “Pausar”.
      if (semVez && !resposta.hidden && !menuAberto(doc)) {
        trazerParaVista(suaVez, pausar);
        suaVez.tabIndex = -1;
        suaVez.focus({ preventScroll: true });
      }
      if (parte === 'abertura') void salvar();
    } else if (!completo) ctx.avisar('O áudio do exemplo não tocou. Você pode ler a frase.');
  }
  async function guardar(fala, controle, recado = fraseGuardada) {
    if (controle.getAttribute('aria-disabled') === 'true') return;
    const recusa = recusaDaFrase(ctx.dados, fala);
    if (recusa) {
      recado.textContent = recusa;
      recado.scrollIntoView({ block: 'nearest' });
      return;
    }
    controle.setAttribute('aria-disabled', 'true');
    const daEtapa = fraseGuardada;
    const ok = await ctx.guardar({ ...fala, origem: cena.titulo }).catch(() => false);
    controle.setAttribute('aria-disabled', 'false');
    // Com a pausa aberta, a conversa está fora do painel e volta com o recado. A etapa que já passou não volta.
    if (!painel.contains(controle) && !(reporConversa && daEtapa === fraseGuardada)) return;
    if (ok) fraseGuardada.textContent = 'Frase guardada.';
    else ctx.avisar('A frase ainda não foi guardada.');
  }
  function orientar(pai, rotulo, { texto, antecipar }) {
    if (preferencia === 'mais' && antecipar) pai.append(criar('p', texto));
    else if (preferencia === 'normal') {
      const caixa = criar('details');
      caixa.append(criar('summary', rotulo), criar('p', texto));
      pai.append(caixa);
    }
  }
  function apoio(pai, rotulo, evento, preencher) {
    const caixa = criar('details');
    const resumo = criar('summary', rotulo);
    caixa.append(resumo);
    preencher(caixa);
    resumo.onclick = e => {
      e.preventDefault();
      caixa.open = !caixa.open;
      if (!caixa.open) parar();
      else if (aplicar(evento)) {
        atualizarEscuta();
        void salvar();
      }
    };
    pai.append(caixa);
  }
  function exemplo(pai) {
    const { frase } = exemploDaEtapa(cena, estado.etapa);
    apoio(pai, 'Ver exemplo de resposta', 'exemplo', caixa => {
      // O exemplo fica longe de `fraseGuardada`, então a recusa sai junto do botão.
      const recado = status('erro');
      caixa.append(ingles('p', frase.en), acoes(
        botao('Ouvir exemplo', no => reproduzir(no, 'exemplo'), 'apoio', 'ondas'),
        botao('Ouvir exemplo devagar', no => reproduzir(no, 'exemplo', true), 'apoio', 'tartaruga'),
        botao('Guardar frase', no => {
          recado.textContent = '';
          return guardar(frase, no, recado);
        }, 'simples', 'marcador')
      ), recado);
      apoio(caixa, 'Traduzir exemplo', 'exemplo', traduzir => traduzir.append(criar('p', frase.pt)));
    });
  }
  function atualizarEscuta() {
    onda.setAttribute('class', tocador ? 'icone onda onda-ativa' : 'icone onda');
    if (escolha) {
      escolha.hidden = !estado.podeResponderEscuta;
      acertou.textContent = tocador ? '' : ({
        true: 'Isso mesmo.',
        false: 'Ainda não. Ouça ou leia de novo para tentar outra vez.'
      }[estado.acertou] ?? '');
      prosseguir.hidden = estado.acertou === true || estado.gabaritoVisto;
      resposta.hidden = !prosseguir.hidden;
      previa.hidden = estado.podeResponderEscuta || !resposta.hidden;
    } else {
      resposta.hidden = !podeInteragir;
      previa.hidden = podeInteragir;
    }
    ouvir.className = resposta.hidden && !podeInteragir ? 'principal' : 'apoio';
  }
  function ler(controle, conteudo) {
    parar();
    conteudo.hidden = !conteudo.hidden;
    controle.setAttribute('aria-expanded', String(!conteudo.hidden));
    if (conteudo.hidden) return;
    podeInteragir = true;
    if (aplicar(conteudo.lang === 'en' ? 'texto' : 'traducao')) void salvar();
    atualizarEscuta();
  }
  function prepararEscuta(turno) {
    const { pergunta, opcoes: alternativas, correta } = cena.escuta;
    escolha = acoes(...alternativas.map((texto, opcao) => botao(texto, () => {
      if (aplicar('escuta', { opcao })) {
        atualizarEscuta();
        if (estado.acertou) focarResposta();
        else foco(ouvir);
        void salvar();
      }
    }, 'apoio')));
    escolha.className = 'guiada-escolhas';
    escolha.setAttribute('role', 'group');
    escolha.setAttribute('aria-label', pergunta);
    // Recebe o foco pelo código e fica fora da ordem do Tab.
    escolha.tabIndex = -1;
    const gabarito = Object.assign(criar('p', alternativas[correta]), { hidden: true });
    prosseguir = botao('Ver a resposta e seguir', () => {
      parar();
      aplicar('gabarito');
      gabarito.hidden = false;
      atualizarEscuta();
      focarResposta();
      void salvar();
    });
    turno.append(escolha, gabarito, prosseguir);
  }
  function pararVoz() {
    vez = null;
    observador.disconnect();
    gravador?.();
    gravador = null;
  }
  function montarVoz(etapa) {
    const atual = vez = Symbol();
    gravador = ctx.montarVoz(voz, {
      conta: ctx.conta, signal: vida.signal, suaVez,
      aoConfirmar: (texto, modo, pronuncia) => {
        if (vez === atual) responder(etapa, 'responder', { texto, modo }, pronuncia);
      },
      aoEscrever: () => { if (vez === atual) escrever(); },
      aoEnsaio: () => {
        if (vez !== atual) return;
        aplicar('ensaio');
        mostrarNota(ensaioFeito);
        trazerParaVista(suaVez, voz.querySelector('button'));
        seguir.querySelector('button').focus({ preventScroll: true });
      },
      aoExpirar: () => { if (vez === atual) { desmontar(); ctx.sessaoExpirada(); } }
    });
    observador.observe(voz, { childList: true, subtree: true });
    atualizarOpcoes();
  }
  function atualizarOpcoes() {
    opcoes.hidden = Boolean(gravador?.pendente());
    seguir.hidden = opcoes.hidden || nota.textContent !== ensaioFeito;
  }
  function escrever() {
    parar();
    fraseGuardada.textContent = '';
    escreverResposta.hidden = true;
    opcoes.hidden = editor.hidden = false;
    campo.focus();
  }
  function mostrarNota(texto = '') {
    nota.textContent = texto;
    tarefa.hidden = texto.includes(tarefa.textContent);
    atualizarOpcoes();
  }
  function responder(etapa, tipo, campos, pronuncia) {
    if (gravador?.pendente()) return;
    let quando = Date.now();
    const progresso = ctx.dados.progresso;
    while (progresso?.some(item => mesmoResultado(item, quando))) quando++;
    if (!aplicar(tipo, { etapa, quando, ...campos })) return;
    fraseGuardada.textContent = '';
    parar(false);
    if (estado.etapa !== etapa || estado.encerrada) {
      const nova = validarRetornoOral(campos?.texto, campos?.modo, pronuncia);
      observacaoOral = preferirRetornoOral(observacaoOral, nova);
      pararVoz();
      campo.value = '';
      if (estado.encerrada) {
        const tentar = botao('Tentar salvar', () => { if (!salvando) return salvar(); }, 'principal');
        mesa(painel.querySelector('h1'), criar('p', 'O resultado aguarda confirmação da sua conta.'),
          acoes(tentar, botao('Sair para meu plano', () => ctx.ir('inicio'))), aviso);
        tentar.focus();
      } else montar();
    } else if (estado.feedback.estado === 'repetir') {
      mostrarNota();
      ouvir.focus();
      void reproduzir(ouvir, etapa);
      if (etapa === 'abertura') return;
    } else {
      const esclarecer = estado.feedback.estado === 'esclarecer';
      if (esclarecer && (campos.modo === 'fala' || campos.modo === 'editada') &&
          (!campo.value || rascunhoDaVoz)) {
        campo.value = campos.texto;
        rascunhoDaVoz = true;
      }
      mostrarNota(esclarecer
        ? `${naoReconhecida} ${cena.tarefas[etapa]}`
        : estado.feedback.feedback);
      foco(nota);
    }
    void salvar();
  }
  function prepararResposta(etapa) {
    resposta = criar('section', '', 'guiada-resposta');
    suaVez = criar('h2', 'Sua vez');
    tarefa = criar('p', cena.tarefas[etapa]);
    nota = status();
    seguir = acoes(botao('Seguir a conversa', () => responder(etapa, 'praticar'), 'apoio'));
    voz = criar('div', '', 'guiada-voz');
    const campoRotulado = criar('label', 'Sua resposta em inglês');
    campo = Object.assign(ingles('textarea', ''), { rows: 3, maxLength: 600 });
    rascunhoDaVoz = false;
    campo.oninput = () => { rascunhoDaVoz = false; };
    campoRotulado.append(campo);
    editor = Object.assign(criar('div', '', 'guiada-escrita'), { hidden: true });
    editor.append(campoRotulado, botao('Responder', () => {
      if (campo.value.trim()) responder(etapa, 'responder', { texto: campo.value, modo: 'escrita' });
      else campo.focus();
    }, 'principal'));
    opcoes = criar('div', '', 'guiada-opcoes');
    escreverResposta = botao('Escrever', escrever, 'apoio guiada-escrever', 'lapis');
    const apoios = criar('div', '', 'guiada-apoios');
    const { texto, antecipar } = orientacoes.resposta;
    if (preferencia === 'mais' && antecipar) apoios.append(criar('p', texto));
    // Sem evento, abrir esta caixa não grava nada na conta.
    apoio(apoios, 'Ajuda para responder', null, ajuda => {
      if (preferencia === 'normal') ajuda.append(criar('p', texto));
      apoio(ajuda, 'Ver pista', 'pista', caixa => {
        const linha = criar('p');
        cena.pista.split(/“([^”]+)”/).forEach((parte, i) => linha.append(i % 2 ? ingles('span', parte) : parte));
        caixa.append(linha);
      });
      exemplo(ajuda);
    });
    opcoes.append(escreverResposta, editor, apoios);
    resposta.append(suaVez, tarefa, nota, seguir, voz, opcoes);
    mostrarNota(estado.feedback?.feedback);
  }
  function montar() {
    const { etapa } = estado, fala = cena[etapa];
    escolha = podeInteragir = null;
    const titulo = { abertura: cena.escuta.pergunta, virada: 'Mudança de planos', confirmacao: 'Confirme o combinado' };
    const balao = mesa(cabecalho = criar('h1', titulo[etapa]));
    onda = inserirOnda(balao);
    const texto = Object.assign(ingles('p', fala.en), { hidden: true });
    const traducao = Object.assign(criar('p', fala.pt), { hidden: true });
    ouvir = botao(etapa === 'abertura' ? 'Ouvir o Charles' : 'Ouvir', no => reproduzir(no, etapa), 'principal', 'ondas');
    const ritmo = criar('div', '', 'fala-ritmos');
    ritmo.append(ouvir, botao('Devagar', no => reproduzir(no, etapa, true), 'apoio', 'tartaruga'));
    ritmo.setAttribute('role', 'group');
    ritmo.setAttribute('aria-label', 'Ritmos de escuta');
    const ferramentas = [botao('Ver texto', no => ler(no, texto), 'simples', 'conversa'),
      botao('Traduzir', no => ler(no, traducao), 'simples', 'traducao')];
    for (const ferramenta of ferramentas) ferramenta.setAttribute('aria-expanded', 'false');
    ferramentas.push(botao('Guardar frase', no => {
      if (texto.hidden && !recusaDaFrase(ctx.dados, fala)) ler(ferramentas[0], texto);
      return guardar(fala, no);
    }, 'simples', 'marcador'));
    acertou = status();
    erroAudio = status('erro');
    fraseGuardada = status('guiada-frase');
    balao.append(ritmo, acertou, erroAudio, acoes(...ferramentas), texto, traducao, fraseGuardada);
    orientar(balao, 'Ajuda para ouvir', orientacoes.escuta);
    const turno = criar('div', '', 'guiada-turno faixa-xadrez');
    previa = criar('div');
    previa.append(criar('h2', 'Na sua vez'), criar('p', etapa === 'abertura' ? cena.objetivo : cena.tarefas[etapa]));
    turno.append(previa);
    if (etapa === 'abertura') prepararEscuta(turno);
    prepararResposta(etapa);
    turno.append(resposta, pausar = botao('Pausar', async controle => {
      if (temAudio()) {
        const manter = gravador.gravando?.() ? 'Continuar gravando' : 'Voltar à gravação';
        // Depois da pergunta, a tela pode já ter saído.
        if (!(await ctx.perguntar({ ...descartarGravacao, manter }) && painel.contains(controle))) return;
      }
      parar();
      // Sem gravação pendente, o recado do gravador fica para a volta.
      if (gravador.pendente()) {
        pararVoz();
        montarVoz(etapa);
      }
      mostrarPausa(etapa);
    }, 'simples guiada-pausar', 'pausa'));
    painel.append(turno, aviso);
    atualizarEscuta();
    montarVoz(etapa);
    if (escolha && !resposta.hidden) focarResposta();
    else foco(painel.querySelector('h1'));
  }
  function mostrarPausa(etapa) {
    // A conversa sai inteira e volta sem remontar, com o texto, os recados e a ajuda como estavam.
    const conversa = [...painel.children];
    painel.replaceChildren();
    painel.className = 'pratica conversa';
    reporConversa = () => {
      reporConversa = falhaEmEspera = null;
      painel.className = 'guiada conversa';
      painel.replaceChildren(...conversa);
      if (aviso.textContent === naoSalvo.pausa) aviso.textContent = naoSalvo.conversa;
    };
    if (aviso.textContent === naoSalvo.conversa) aviso.textContent = naoSalvo.pausa;
    const titulo = criar('h1', 'Conversa em pausa');
    montarMesa(painel, cena.arte).append(titulo,
      criar('p', 'Você pode retomar agora. Para continuar depois, toque em “Sair e continuar depois”.'));
    // A tela do resultado reaproveita o título da conversa, que volta ao painel antes do registro.
    const concluir = tipo => () => {
      reporConversa();
      responder(etapa, tipo);
    };
    const escolhas = [botao('Retomar a conversa', retomar, 'principal'),
      botao('Sair e continuar depois', () => sairDaPausa(escolhas))];
    if (!resposta.hidden) escolhas.push(botao('Pular esta resposta', concluir('praticar')),
      botao('Encerrar conversa', concluir('encerrar')));
    const turno = criar('section', '', 'faixa-xadrez pratica-editor pratica-folha');
    turno.append(aviso, ...escolhas);
    painel.append(turno);
    doc.defaultView.scrollTo?.(0, 0);
    foco(titulo);
  }
  async function sairDaPausa(escolhas) {
    // Da pergunta até a conta responder, nenhum botão da pausa age.
    pausando = true;
    if (await confirmarSaida()) {
      if (vida.signal.aborted) return;
      campo.value = '';
      for (const no of escolhas) no.setAttribute('aria-disabled', 'true');
      if (await salvar() && !vida.signal.aborted) ctx.ir('inicio');
      verFalha(escolhas[1]);
      for (const no of escolhas) no.setAttribute('aria-disabled', 'false');
    }
    pausando = false;
  }
  // Só o salvamento sem sucesso deixa recado. Ele e o botão vêm à janela, e o foco continua no botão.
  // Com o aplicativo escondido, o recado não tem tamanho. O botão fica guardado até a volta.
  function verFalha(sair) {
    falhaEmEspera = null;
    if (!aviso.textContent) return;
    const { top, bottom } = aviso.getBoundingClientRect?.() ?? {};
    if (!(bottom > top)) falhaEmEspera = sair;
    else if (!menuAberto(doc)) trazerParaVista(aviso, sair);
  }
  function retomar() {
    reporConversa();
    focarConversa();
  }
  function focarConversa() {
    if (resposta.hidden) {
      doc.defaultView.scrollTo?.(0, 0);
      foco(cabecalho);
    } else if (editor.hidden) focarResposta();
    else {
      campo.focus();
      campo.scrollIntoView({ block: 'center' });
    }
  }
  function focarResposta() {
    const titulo = resposta.querySelector('h2');
    foco(titulo);
    titulo.scrollIntoView?.({ block: 'center' });
  }
  function foco(no) {
    if (no.type !== 'button') no.tabIndex = -1;
    no.focus();
  }
  function mostrarResultado() {
    const resultado = estado.resultado;
    const resumo = ctx.resumir(ctx.confirmados, cenas, cena.habilidade, Math.max(Date.now(), resultado.quando));
    const mesmaData = resumo.escuta !== null && resumo.escuta === resumo.interacao;
    const temDica = observacaoOral?.tipo === 'dica';
    const voltar = botao('Voltar ao meu plano', () => ctx.ir('inicio'), temDica ? 'apoio' : 'principal');
    const balao = mesa(criar('h1', resultado.resolveu ? cena.desfecho : 'Fim da conversa'),
      criar('p', resumo.orientacao.replace(/^(Você praticou em voz alta|A conversa ficou sem confirmação)\. /, '')),
      acoes(...temDica ? [botao('Ver dica para sua fala', mostrarDica, 'principal', 'ondas')] : [], voltar));
    const turno = criar('div', '', 'guiada-turno guiada-resultado faixa-xadrez');
    for (const [titulo, dia, mensagem] of [
      ['Escuta', resumo.escuta, notasEscuta[resultado.escuta]],
      ['Conversa', resumo.interacao, resultado.resolveu ? notasConversa[resultado.modo]
        : estado.ensaiou ? 'Você praticou em voz alta.' : 'O combinado ficou sem confirmação.']
    ]) {
      const parte = criar('section');
      parte.append(criar('h2', titulo), criar('p', mensagem));
      if (!mesmaData) parte.append(criar('p', dia === null ? 'Sem revisão agendada.' : `Rever em ${data.format(dia)}.`));
      turno.append(parte);
    }
    if (mesmaData) turno.append(criar('p', `Rever escuta e conversa em ${data.format(resumo.escuta)}.`));
    if (resultado.estrategia) turno.append(criar('p', 'Você pediu esclarecimento ou conferiu uma informação.'));
    if (observacaoOral?.tipo === 'clara' && !estado.copia) montarRetornoOral(ctx, turno, observacaoOral);
    fraseGuardada = status('guiada-frase');
    exemplo(turno);
    turno.append(fraseGuardada, botao('Minhas frases', () => ctx.ir('frases'), 'simples', 'caderno'));
    painel.append(turno);
    foco(balao.querySelector('h1'));
  }
  function mostrarDica(controle) {
    parar();
    const resultado = [...painel.children];
    painel.replaceChildren();
    const balao = montarMesa(painel, cena.arte);
    const turno = criar('div', '', 'guiada-turno faixa-xadrez');
    retornoOral = montarRetornoOral(ctx, balao, observacaoOral, parar, 'h1', turno);
    fecharDica = () => {
      fecharDica = null;
      retornoOral.remover();
      painel.replaceChildren(...resultado);
    };
    turno.append(botao('Voltar ao resultado', () => {
      fecharDica();
      controle.focus();
    }));
    painel.append(turno);
    foco(balao.querySelector('h1'));
  }
  function desmontar() {
    if (vida.signal.aborted) return;
    vida.abort();
    reporConversa = null;
    retornoOral?.remover();
    observacaoOral = retornoOral = null;
    parar(false);
    pararVoz();
    if (campo) campo.value = '';
    painel.replaceChildren();
    painel.remove();
  }
  // Na espera do microfone ainda não há áudio a perder.
  const temAudio = () => gravador?.pendente() && !gravador.esperando?.();
  const confirmarSaida = () => !(campo?.value.trim() || temAudio()) || ctx.perguntar(saida).then(saiu => {
    // Na pausa, “Continuar respondendo” volta à resposta.
    if (!saiu && reporConversa) retomar();
    return saiu;
  });
  ctx.aoSair(confirmarSaida);
  ctx.aoVoltar(() => {
    if (reporConversa) {
      if (!pausando) retomar();
      return true;
    }
    if (!fecharDica) return false;
    fecharDica();
    foco(painel.querySelector('h1'));
    return true;
  });
  // A navegação põe a página no alto depois do voltar do aparelho. Com a conversa fora da tela, a chamada não muda nada.
  ctx.aoComecarNoAlto(focarConversa);
  ctx.aoConfirmarDados?.(conferir);
  // O ciclo só chama `conferir` depois deste aviso, e o recado de um passo que a conta já tem moveria a página.
  ctx.aoReaparecer?.(() => { if (falhaEmEspera) { conferir(); verFalha(falhaEmEspera); } });
  signal.addEventListener('abort', desmontar, { signal: vida.signal });
  // Ao ocultar a página, o gravador descarta a captura e deixa o recado. Refazê-lo aqui apagaria esse recado.
  ctx.aoOcultar(parar, vida.signal);
  if (signal.aborted) desmontar();
  else { raiz.append(painel); montar(); }
  return desmontar;
}
