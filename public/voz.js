import { menuAberto, rotular, trazerParaVista } from './mesa-ui.js';
import { converterWav, maxMs } from './wav.js';

const lenta = 0.78;
const avisos = [
  ['Processador', 'processador'], ['Finalidade', 'finalidade'],
  ['Retenção', 'retencao'], ['Versão do aviso', 'versaoAviso']
];
const camposConsentimento = [
  ['Quem recebe o áudio', 'processador'], ['Para quê', 'finalidade'],
  ['Por quanto tempo pode guardar', 'retencao']
];
const textoValido = texto => typeof texto === 'string' && texto.trim().length > 0;
const avisoValido = aviso => aviso?.ativo === true && aviso.maxMs === maxMs &&
  avisos.every(([, campo]) => textoValido(aviso[campo]));
export const recadoAoOcultar = 'A gravação foi descartada ao ocultar a página.';
let som, ultimaDescricao = 0;

export function pararAudio() {
  som?.abort();
}

function novoSom() {
  pararAudio();
  som = new AbortController();
  return som.signal;
}

function reproduzir(arquivo, ritmo, signal) {
  return new Promise(resolve => {
    const audio = new Audio(arquivo);
    const parar = () => terminar(false);
    function terminar(concluiu) {
      if (!audio.onended) return;
      signal.removeEventListener('abort', parar);
      audio.onended = audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      resolve(concluiu);
    }
    signal.addEventListener('abort', parar, { once: true });
    audio.onended = () => terminar(true);
    audio.onerror = parar;
    audio.playbackRate = ritmo;
    audio.preservesPitch = true;
    try {
      audio.play().catch(parar);
    } catch {
      parar();
    }
  }).catch(() => false);
}

export async function falar({ en }, lento = false, arquivo = '') {
  const signal = novoSom();
  const ritmo = lento ? lenta : 1;
  const mp3 = /^\/audio\/(?:cenas\/[a-z0-9-]+|\d+)\.mp3$/.test(arquivo);
  if (mp3 && await reproduzir(arquivo, ritmo, signal)) return true;
  const sintetizador = globalThis.speechSynthesis;
  if (signal.aborted || !textoValido(en) || !sintetizador || !globalThis.SpeechSynthesisUtterance) return false;
  return new Promise(resolve => {
    let fala;
    const prazo = setTimeout(() => terminar(false), 1_200);
    function concluirEspera() {
      clearTimeout(prazo);
      sintetizador.removeEventListener('voiceschanged', tentar);
    }
    function parar() {
      terminar(false);
      if (fala) sintetizador.cancel();
    }
    function terminar(concluiu) {
      concluirEspera();
      if (fala) fala.onend = fala.onerror = null;
      signal.removeEventListener('abort', parar);
      resolve(concluiu);
    }
    function tentar() {
      try {
        const voz = sintetizador.getVoices().find(voz => voz.localService === true && /^en(?:-|$)/i.test(voz.lang));
        if (!voz) return;
        concluirEspera();
        fala = new SpeechSynthesisUtterance(en);
        Object.assign(fala, {
          lang: voz.lang, voice: voz, rate: ritmo,
          onend: () => terminar(true), onerror: () => terminar(false)
        });
        sintetizador.speak(fala);
      } catch {
        terminar(false);
      }
    }
    signal.addEventListener('abort', parar, { once: true });
    // As vozes podem ficar disponíveis enquanto o evento é registrado.
    sintetizador.addEventListener('voiceschanged', tentar);
    tentar();
  });
}

const campoPronunciaValido = (valor, limite) => typeof valor === 'string' &&
  valor.length <= limite && /[\p{L}\p{N}]/u.test(valor);

function observacaoValida(dados, texto) {
  if (dados?.tipo === 'clara') return { tipo: 'clara' };
  const trecho = dados?.trecho;
  if (!campoPronunciaValido(trecho, 120) || !texto.includes(trecho)) return;
  if (dados.tipo === 'duvida') {
    const { alternativa } = dados;
    const comparar = valor => valor.toLowerCase().replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '');
    if (campoPronunciaValido(alternativa, 80) && comparar(alternativa) !== comparar(trecho)) {
      return { tipo: 'duvida', trecho, alternativa };
    }
  }
  if (dados.tipo === 'dica' && campoPronunciaValido(dados.dica, 240)) {
    return { tipo: 'dica', trecho, dica: dados.dica };
  }
}

// A dúvida tem as mesmas palavras na conferência do gravador e na da prática livre.
export function montarDuvida(doc, pronuncia) {
  if (pronuncia?.tipo !== 'duvida') return;
  const criar = (tipo, textContent, dados) => Object.assign(doc.createElement(tipo), { textContent, ...dados });
  const citar = trecho => criar('q', trecho, { lang: 'en' });
  const pergunta = criar('p', '', { id: 'voz-duvida-' + ++ultimaDescricao });
  pergunta.append(criar('span', 'Entendi '), citar(pronuncia.trecho),
    criar('span', '. Você quis dizer '), citar(pronuncia.alternativa), criar('span', '?'));
  return pergunta;
}

// Com `semConferencia`, a transcrição vai direto a quem montou o gravador, que a mostra para conferir.
export function montarVoz(container, { conta, signal, aoConfirmar, aoEscrever, aoEnsaio, aoExpirar, aoVoltarAoInicio,
  rotulo = 'Gravar minha resposta', avisoTexto = '', copiarTexto = false,
  aceitarAnalise = true, somenteEnsaio = false, semConferencia = false, suaVez }) {
  const doc = container.ownerDocument;
  const vida = new AbortController();
  let vez, espera, gravacao, wav, chave;

  const criar = (tipo, texto = '') => Object.assign(doc.createElement(tipo), { textContent: texto });
  const painel = criar('section');
  painel.className = 'voz';
  const status = criar('p');
  status.setAttribute('role', 'status');
  const corpo = criar('div');
  painel.append(status, corpo);
  container.append(painel);

  function botao(texto, acao, classe = 'simples', icone) {
    const controle = criar('button', icone ? '' : texto);
    if (icone) rotular(controle, texto, icone);
    controle.type = 'button';
    controle.className = classe;
    controle.onclick = () => {
      if (container.contains(controle)) acao(controle);
    };
    return controle;
  }

  function mostrar(mensagem, elementos, foco = elementos.find(el => el.tagName === 'BUTTON'), comoFocar) {
    painel.className = vez ? 'voz voz-ativa' : 'voz';
    corpo.replaceChildren(...elementos);
    status.textContent = mensagem;
    foco?.focus(comoFocar);
  }

  function limpar() {
    if (vez) pararAudio();
    vez?.abort();
    vez = gravacao = wav = chave = null;
  }
  function inicio(mensagem = '', focar = true, extras = []) {
    const estavaPendente = Boolean(vez);
    limpar();
    const gravar = botao(rotulo, iniciar, 'principal', 'microfone');
    const alternativas = mensagem ? [gravar, ...extras, ...escrever()] : [gravar];
    mostrar(mensagem, alternativas, focar ? gravar : null);
    if (estavaPendente) aoVoltarAoInicio?.();
  }

  const descartar = (rotulo = 'Descartar e voltar') => botao(rotulo, () => inicio());
  const escrever = (rotulo = 'Prefiro escrever') => somenteEnsaio ? [] : [botao(rotulo, () => {
    inicio();
    aoEscrever();
  }, 'apoio voz-escrever', 'lapis')];
  const regravar = () => botao('Gravar de novo', iniciar, 'apoio', 'microfone');

  async function iniciar() {
    limpar();
    pararAudio();
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) {
      return inicio(somenteEnsaio ? 'Este navegador não permite gravar.'
        : 'Este navegador não permite gravar. Você pode escrever.');
    }
    vez = new AbortController();
    const sinal = vez.signal;
    espera = vez;
    mostrar('Aguardando acesso ao microfone…', [descartar('Cancelar'), ...escrever()]);
    try {
      const fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const trilhas = fluxo.getTracks();
      const desligar = () => trilhas.splice(0).forEach(trilha => trilha.stop());
      if (sinal.aborted) return desligar();
      espera = null;
      sinal.addEventListener('abort', desligar, { once: true });
      capturar(fluxo, desligar, sinal);
    } catch (erro) {
      if (sinal.aborted) return;
      if (['NotAllowedError', 'SecurityError'].includes(erro?.name)) {
        const instrucoes = Object.assign(criar('details'), { open: true });
        const passos = criar('ol');
        passos.append(...[
          'Toque nos três pontos, ao lado do endereço.',
          'Toque em Configurações e depois em Configurações do site.',
          'Toque em Microfone.',
          'Na lista de bloqueados, toque no endereço deste aplicativo e escolha Permitir.',
          `Volte para esta tela e toque em ${rotulo}.`
        ].map(passo => criar('li', passo)));
        instrucoes.append(criar('summary', 'Ver instruções'), passos, criar('p',
          'Se o próprio Chrome estiver sem acesso ao microfone, libere nas configurações do Android, em permissões do app Chrome.'));
        const mensagem = somenteEnsaio ? 'O microfone está bloqueado. Veja como liberar o acesso.'
          : 'O microfone está bloqueado. Você pode escrever ou ver como liberar o acesso.';
        const livre = !menuAberto(doc);
        inicio(mensagem, false, [instrucoes]);
        if (livre) {
          corpo.querySelector('button').focus({ preventScroll: true });
          // A conversa guiada devolve “Seguir a conversa” por um observador desta troca. A medida vem depois dele.
          await null;
          if (corpo.contains(instrucoes)) trazerParaVista(status, corpo.querySelector('.voz-escrever') ?? instrucoes);
        }
      } else inicio('Não consegui gravar. Confira o microfone e tente de novo.');
    }
  }

  function capturar(fluxo, desligar, sinal) {
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4']
      .find(tipo => MediaRecorder.isTypeSupported?.(tipo));
    const gravador = new MediaRecorder(fluxo, { mimeType });
    const partes = [];
    const tempo = criar('p');
    tempo.className = 'voz-tempo';
    tempo.setAttribute('role', 'timer');
    tempo.setAttribute('aria-live', 'off');
    let limite, contagem, partida, noLimite;

    function limparCaptura() {
      clearTimeout(limite);
      clearTimeout(contagem);
      gravador.ondataavailable = gravador.onstop = gravador.onerror = null;
      sinal.removeEventListener('abort', cancelar);
      desligar();
    }
    function cancelar() {
      limparCaptura();
      partes.length = 0;
      try {
        if (gravador.state !== 'inactive') gravador.stop();
      } catch { /* As trilhas já foram desligadas. */ }
    }

    const falhar = () => inicio('A gravação foi interrompida. Tente gravar de novo.');
    function parar() {
      clearTimeout(limite);
      clearTimeout(contagem);
      mostrar('Preparando a gravação…', [descartar('Cancelar'), ...escrever()]);
      try {
        if (gravador.state !== 'inactive') gravador.stop();
      } catch {
        falhar();
      } finally {
        desligar();
      }
    }

    // Rearma na virada de cada segundo. O valor é o tempo decorrido, e um disparo atrasado mostra o segundo certo.
    function contar() {
      const passado = performance.now() - partida;
      tempo.textContent = `0:${String(Math.min(30, Math.floor(passado / 1000))).padStart(2, '0')} de 0:30`;
      contagem = setTimeout(contar, Math.ceil(1000 - passado % 1000));
    }

    sinal.addEventListener('abort', cancelar, { once: true });
    gravador.ondataavailable = ({ data }) => {
      if (data.size) partes.push(data);
    };
    gravador.onerror = falhar;
    gravador.onstop = () => {
      limparCaptura();
      if (!partes.length) return inicio('A gravação ficou vazia. Tente falar por alguns segundos.');
      gravacao = new Blob(partes, { type: gravador.mimeType || partes[0].type });
      local(noLimite
        ? 'A gravação parou sozinha aos 30 segundos, o limite de cada resposta. Ela está só neste aparelho.' : '');
    };
    gravador.start();
    limite = setTimeout(() => {
      noLimite = true;
      parar();
    }, maxMs);
    partida = performance.now();
    contar();
    mostrar('Gravando no aparelho', [
      tempo,
      botao('Parar gravação', parar, 'principal voz-parar', 'parar'),
      descartar('Descartar gravação'),
      criar('p', 'Você pode se ouvir depois de parar. Ao sair desta tela ou ocultar a página, a gravação será descartada.'),
      ...escrever('Parar e escrever')
    ]);
  }

  function local(mensagem = '', podeTranscrever = true) {
    let escuta;
    const ouvir = botao('Ouvir minha gravação', async controle => {
      if (escuta) return pararAudio();
      escuta = novoSom();
      const url = URL.createObjectURL(gravacao);
      const legenda = controle.querySelector('span');
      legenda.textContent = 'Parar de ouvir';
      const terminou = await reproduzir(url, 1, escuta);
      URL.revokeObjectURL(url);
      if (!escuta.aborted && !terminou) status.textContent = 'Não consegui tocar a gravação. Você pode tentar de novo.';
      escuta = null;
      legenda.textContent = 'Ouvir minha gravação';
    }, 'principal', 'ondas');
    const ensaio = aoEnsaio ? [botao('Só praticar, sem enviar', () => {
      inicio();
      aoEnsaio();
    }, 'apoio')] : [];
    let estado = 'Gravação pronta.';
    const gravacaoLocal = criar('div');
    gravacaoLocal.className = 'voz-atalhos';
    // `suaVez` é o título da vez de responder ao Charles. Sem ele, a gravação tem outro destino.
    const responder = suaVez && podeTranscrever;
    gravacaoLocal.append(regravar(), descartar('Descartar'), ...responder ? [] : ensaio);
    const controles = [ouvir, gravacaoLocal];
    const verComo = botao('Ver como transcrever', () => transcrever(), 'apoio');
    if (responder) {
      const bloco = criar('div');
      bloco.className = 'voz-responder';
      bloco.append(criar('h3', 'Responder ao Charles'),
        criar('p', 'Para usar sua voz, confira antes como o áudio será enviado.'), verComo);
      controles.push(bloco, ...ensaio);
    }
    if (!somenteEnsaio) {
      estado = chave ? 'Já houve uma tentativa de envio deste áudio.' : 'A gravação está só neste aparelho.';
      if (podeTranscrever && !responder) controles.push(verComo);
      controles.push(...escrever());
    }
    mostrar(mensagem || estado, controles, ouvir, responder ? { preventScroll: true } : undefined);
    if (responder) trazerParaVista(suaVez, verComo);
  }

  function expirar() {
    inicio();
    aoExpirar();
  }

  async function conferirConta(pedido, sinal) {
    try {
      const resposta = await fetch('/api/conta', { signal: pedido, cache: 'no-store', redirect: 'error' });
      const dados = await resposta.json();
      pedido.throwIfAborted();
      if (resposta.ok && dados?.conta === conta) {
        return local('Confira o aviso atualizado e confirme de novo para transcrever.');
      }
    } catch {
      // Uma conta que não pôde ser conferida não autoriza novo envio.
    }
    if (!sinal.aborted) expirar();
  }

  async function transcrever(aviso, comAnalise = false) {
    pararAudio();
    const sinal = vez.signal;
    const pedido = AbortSignal.any([sinal, AbortSignal.timeout(maxMs)]);
    const andamento = aviso ? 'Transcrevendo…' : 'Consultando o aviso de transcrição…';
    mostrar(comAnalise ? 'Transcrevendo e conferindo a clareza…' : andamento, [descartar('Cancelar'), ...escrever()]);
    const rota = comAnalise ? '/api/pronuncia' : '/api/transcricao';
    const piloto = (!aviso || comAnalise) && doc.defaultView.location?.pathname === '/ensaio.html' &&
      doc.getElementById('piloto-estado')?.textContent === 'Ensaio com áudio sintético e progresso temporário.';
    const acao = comAnalise ? 'transcrever e conferir a clareza' : 'transcrever';
    try {
      const opcoes = { signal: pedido, cache: 'no-store', redirect: 'error' };
      if (aviso) {
        const convertido = wav ?? await converterWav(gravacao, pedido);
        pedido.throwIfAborted();
        wav = convertido;
        if (!wav) return local('O áudio ficou muito baixo. Tente falar mais perto do microfone.');
        chave ??= crypto.randomUUID();
        opcoes.method = 'POST';
        opcoes.headers = {
          'Content-Type': 'audio/wav', 'Idempotency-Key': chave,
          'X-Charles-Conta': conta, 'X-Charles-Aviso': aviso.versaoAviso
        };
        opcoes.body = wav;
      }
      const resposta = await fetch(piloto ? rota + '?ensaio=1' : rota, opcoes);
      pedido.throwIfAborted();
      if (aviso && resposta.status === 403) return conferirConta(pedido, sinal);
      if ([401, 403].includes(resposta.status)) return expirar();
      if (!resposta.ok) {
        if (!aviso || [429, 503].includes(resposta.status)) {
          const modalidade = comAnalise ? 'A transcrição com análise de clareza' : 'A transcrição';
          // Com a reserva consumida, a mesma chave só receberia 409.
          const consumida = resposta.headers?.get('X-Charles-Reserva') === 'consumida';
          const saida = consumida ? 'regravar' : 'tentar';
          return local(`${modalidade} está indisponível agora. Você pode ${saida} mais tarde ou escrever.`, !consumida);
        }
        const falha = comAnalise ? 'Não consegui transcrever e conferir a clareza nesta gravação.'
          : 'Não consegui transcrever esta gravação.';
        const mensagem = {
          409: 'Este envio já foi recebido.',
          422: 'A gravação não gerou texto.'
        }[resposta.status] ?? falha;
        return local(`${mensagem} Você pode regravar ou escrever.`, false);
      }
      const dados = await resposta.json();
      pedido.throwIfAborted();
      if (!aviso) return mostrarAviso(dados);
      if (!textoValido(dados?.texto)) return local('Não apareceu texto na transcrição. Você pode regravar ou escrever.', false);
      gravacao = wav = null;
      const texto = dados.texto.trim();
      const pronuncia = comAnalise ? observacaoValida(dados.pronuncia, texto) : undefined;
      if (!semConferencia) return conferir(texto, pronuncia);
      // A entrega encontra o gravador já no início, sem gravação pendente.
      inicio('', false);
      aoConfirmar(texto, 'fala', pronuncia);
    } catch {
      if (sinal.aborted) return;
      if (!aviso) return local('Não consegui consultar o aviso. Você pode tentar de novo ou escrever.');
      local(chave ? 'Não consegui confirmar o envio. Você pode tentar de novo com a mesma gravação.'
        : `Não consegui ${acao} agora. Você pode tentar de novo, regravar ou escrever.`);
    }
  }

  function detalhesAviso(aviso, campos = avisos) {
    const detalhes = criar('dl');
    for (const [rotulo, campo] of campos) {
      detalhes.append(criar('dt', rotulo), criar('dd', aviso[campo]));
    }
    return detalhes;
  }

  function mostrarEscolha(aviso, analise, comAnalise, livre = true) {
    const opcao = comAnalise ? {
      dados: analise, titulo: 'Transcrever e conferir a clareza',
      envio: 'Enviar áudio para transcrever e conferir a clareza', alternativa: 'Quero só transcrever'
    } : {
      dados: aviso, titulo: 'Só transcrever',
      envio: 'Enviar áudio só para transcrever', alternativa: 'Quero conferir a clareza'
    };
    const titulo = Object.assign(criar('h2', opcao.titulo), { tabIndex: -1 });
    const atalhos = criar('div');
    atalhos.className = 'voz-atalhos';
    atalhos.append(botao(opcao.alternativa, () => mostrarEscolha(aviso, analise, !comAnalise), 'apoio'),
      botao('Voltar à gravação', () => local()));

    const detalhes = detalhesAviso(opcao.dados, camposConsentimento);
    detalhes.id = 'voz-aviso-' + ++ultimaDescricao;
    const enviar = botao(opcao.envio, () => transcrever(opcao.dados, comAnalise), 'principal voz-envio');
    enviar.setAttribute('aria-describedby', detalhes.id);
    const versao = criar('details');
    versao.append(criar('summary', 'Versão do aviso'), criar('p', opcao.dados.versaoAviso));
    mostrar('Confira como o áudio será usado antes de enviar.', [
      titulo, atalhos, detalhes, enviar, versao, descartar(), ...escrever()
    ], livre ? titulo : null, { preventScroll: true });
    if (livre) trazerParaVista(titulo, enviar);
  }

  function mostrarAviso(aviso) {
    if (!textoValido(conta) || !avisoValido(aviso)) {
      return local('A transcrição está indisponível. Você pode continuar por escrito ou se ouvir.');
    }
    const analise = aviso.pronuncia;
    // Só a chegada do aviso respeita o Menu aberto, lido antes de a tela trocar. Os atalhos sempre pedem foco e rolagem.
    const livre = !menuAberto(doc);
    if (aceitarAnalise && avisoValido(analise) && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(analise.versaoAviso) &&
        analise.versaoAviso !== aviso.versaoAviso) {
      return mostrarEscolha(aviso, analise, true, livre);
    }
    const cancelar = botao('Voltar à gravação', () => local());
    mostrar('Confira como o áudio será usado antes de enviar.', [
      detalhesAviso(aviso), botao('Enviar áudio para transcrever', () => transcrever(aviso), 'principal'),
      cancelar, descartar(), ...escrever()
    ], livre ? cancelar : null, { preventScroll: true });
    if (livre) trazerParaVista(status, cancelar);
  }

  function conferir(texto, pronuncia) {
    const resposta = Object.assign(criar('textarea'), { value: texto, readOnly: true });
    const campo = criar('label', copiarTexto ? 'Sua transcrição' : 'Sua resposta');
    campo.append(resposta);
    let pergunta = montarDuvida(doc, pronuncia);
    const observacoes = pergunta ? [pergunta] : [];
    const duvida = Boolean(pergunta);
    if (duvida) resposta.setAttribute('aria-describedby', pergunta.id);
    let editada = false;
    const editar = botao('Editar texto', controle => {
      resposta.readOnly = false;
      controle.remove();
      resposta.focus();
    }, 'apoio');
    const confirmar = botao(copiarTexto ? 'Usar este texto' : 'Confirmar resposta', () => {
      const frase = resposta.value.trim();
      if (!frase) return;
      inicio();
      const modo = editada || frase !== texto ? 'editada' : 'fala';
      if (modo === 'fala' && pronuncia && !duvida) return aoConfirmar(frase, modo, pronuncia);
      aoConfirmar(frase, modo);
    }, 'principal');
    resposta.oninput = () => {
      if (pergunta) {
        pergunta.remove();
        resposta.removeAttribute('aria-describedby');
        pergunta = null;
      }
      editada = true;
      confirmar.disabled = !resposta.value.trim();
    };
    const ajustes = criar('div');
    ajustes.className = 'voz-atalhos';
    ajustes.append(editar, regravar());
    mostrar(avisoTexto || 'Se o texto estiver diferente do que você disse, toque em “Editar texto”.', [
      ...observacoes, campo, confirmar, ajustes, descartar(), ...escrever()
    ], resposta);
    resposta.scrollIntoView?.({ block: 'center' });
  }

  function desmontar() {
    if (vida.signal.aborted) return;
    vida.abort();
    corpo.replaceChildren();
    painel.remove();
    limpar();
  }
  const aoOcultar = () => {
    if (vez) inicio(recadoAoOcultar, false);
  };
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) aoOcultar();
  }, { signal: vida.signal });
  doc.defaultView.addEventListener('pagehide', aoOcultar, { signal: vida.signal });
  signal?.addEventListener('abort', desmontar, { signal: vida.signal });
  inicio('', false);
  if (signal?.aborted) desmontar();
  desmontar.pendente = () => Boolean(vez);
  // Até a permissão do microfone chegar, a tentativa existe e ainda não há áudio.
  desmontar.esperando = () => Boolean(vez) && vez === espera;
  desmontar.gravando = () => Boolean(corpo.querySelector('.voz-parar'));
  desmontar.gravar = iniciar;
  desmontar.avisar = mensagem => inicio(mensagem, false);
  return desmontar;
}
