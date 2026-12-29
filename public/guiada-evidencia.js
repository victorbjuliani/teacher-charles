import { inedita as verificarInedita, registrar as registrarEvolucao } from './evolucao.js';

const etapas = ['abertura', 'virada', 'confirmacao'];
const modosDeResposta = ['fala', 'escrita', 'editada'];
const resultadosDeAudio = ['completo', 'interrompido', 'falha'];

function instante(quando) {
  if (!Number.isSafeInteger(quando) || quando < 0) {
    throw new TypeError('Informe o instante da conversa.');
  }
  return quando;
}

function escutaAberta(estado) {
  // O gabarito encerra a escuta como prática, com ou sem áudio disponível.
  return estado.etapa === 'abertura' && estado.acertou !== true &&
    !(estado.escuta === 'praticar' && estado.acertou === undefined) &&
    !(estado.escuta === 'falha' && estado.acertou === false);
}

function comEscolhaDeEscuta(estado) {
  return {
    ...estado,
    podeResponderEscuta: escutaAberta(estado) && estado.audio?.situacao !== 'tocando' &&
      estado.escutaDisponivel
  };
}

export function iniciarGuiada(dados, cena, { cenas, inedita = verificarInedita } = {}) {
  const salva = dados.pendentes?.[cena.id];
  const ponto = (salva?.versao ?? 1) === cena.versao ? salva : undefined;
  const etapa = ponto?.etapa ?? 'abertura';
  const texto = ponto?.texto === true;
  const acertou = ponto?.acertou;
  return comEscolhaDeEscuta({
    cena, etapa, texto, acertou,
    escuta: ponto?.escuta ?? 'pendente',
    ouviu: ponto?.ouviu ?? 0,
    modo: ponto?.modo ?? (etapa === 'abertura' ? undefined : 'ensaio'),
    inedita: ponto?.inedita ?? (!ponto && inedita(dados, cena, cenas)),
    apoio: ponto?.apoio === true,
    estrategia: ponto?.estrategia === true,
    copia: ponto?.copia === true,
    escutaDisponivel: false,
    ritmoOuvido: null,
    audio: null,
    ensaiou: false,
    ultimoModo: undefined,
    feedback: null,
    resultado: null,
    encerrada: false
  });
}

function iniciarAudio(estado, { etapa, token, lento }) {
  if (etapa !== estado.etapa || token == null) return estado;
  return {
    ...estado,
    ouviu: Math.min(Number.MAX_SAFE_INTEGER, estado.ouviu + Number(escutaAberta(estado))),
    audio: { token, lento: lento === true, situacao: 'tocando' }
  };
}

function terminarAudio(estado, { token, resultado }) {
  const { audio } = estado;
  if (audio?.situacao !== 'tocando' || audio.token !== token || !resultadosDeAudio.includes(resultado)) {
    return estado;
  }
  const seguinte = { ...estado, audio: { ...audio, situacao: resultado } };
  if (!escutaAberta(estado)) return seguinte;
  if (resultado === 'completo') {
    return {
      ...seguinte,
      escuta: estado.escuta === 'falha' ? 'pendente' : estado.escuta,
      ritmoOuvido: audio.lento ? 'lento' : 'normal',
      escutaDisponivel: true
    };
  }
  if (resultado === 'falha' && !estado.ritmoOuvido) return { ...seguinte, escuta: 'falha' };
  return seguinte;
}

function escolherEscuta(estado, opcao) {
  if (!estado.podeResponderEscuta || !Number.isInteger(opcao) ||
      opcao < 0 || opcao >= estado.cena.escuta.opcoes.length) return estado;
  const acertou = opcao === estado.cena.escuta.correta;
  let escuta = estado.escuta;
  if (escuta !== 'falha') {
    if (!acertou) escuta = 'praticar';
    else if (estado.texto) escuta = 'texto';
    else if (estado.ritmoOuvido === 'normal' && estado.ouviu === 1) {
      escuta = 'primeira';
    } else escuta = 'repetida';
  }
  return { ...estado, acertou, escuta, escutaDisponivel: false };
}

function pedirRepeticao(estado) {
  return {
    ...estado,
    estrategia: true,
    ouviu: escutaAberta(estado) ? Math.max(2, estado.ouviu) : estado.ouviu
  };
}

function lerFala(estado, ePista) {
  if (!escutaAberta(estado)) return estado;
  return { ...estado, texto: true, escutaDisponivel: !ePista || estado.escutaDisponivel };
}

function mostrarGabarito(estado) {
  if (!escutaAberta(estado)) return estado;
  if (estado.escuta === 'falha') return { ...estado, acertou: false, escutaDisponivel: false };
  return { ...estado, acertou: undefined, escuta: 'praticar', escutaDisponivel: false };
}

function modoAcumulado(anterior, atual) {
  if (anterior === 'ensaio') return anterior;
  return modosDeResposta[Math.max(modosDeResposta.indexOf(anterior), modosDeResposta.indexOf(atual))];
}

function concluir(estado, quando, resolveu) {
  const { cena: { id, versao }, escuta, apoio, copia, estrategia, inedita } = estado;
  const modo = resolveu ? estado.modo : modoAcumulado(estado.modo, estado.ultimoModo) ?? 'ensaio';
  return {
    ...estado,
    audio: null,
    escutaDisponivel: false,
    encerrada: true,
    feedback: resolveu ? estado.feedback : null,
    resultado: { id, versao, quando: instante(quando), escuta, modo, resolveu, apoio, copia, estrategia, inedita }
  };
}

function proximaEtapa(estado, quando) {
  const etapa = etapas[etapas.indexOf(estado.etapa) + 1];
  if (etapa) return { ...estado, etapa, audio: null };
  return concluir(estado, quando, estado.modo !== 'ensaio');
}

function responder(estado, evento, avaliar) {
  const { etapa, texto, modo, quando } = evento;
  if (!modosDeResposta.includes(modo) ||
      typeof texto !== 'string' || !texto.trim()) return estado;
  const feedback = avaliar(estado.cena, etapa, texto);
  const seguinte = {
    ...estado,
    ultimoModo: modo,
    feedback: { estado: feedback.estado, feedback: feedback.feedback },
    estrategia: estado.estrategia || feedback.estrategia === true,
    copia: estado.copia || feedback.copia === true
  };
  if (feedback.estado === 'repetir') return pedirRepeticao(seguinte);
  if (feedback.estado !== 'avancar') return seguinte;
  return proximaEtapa({ ...seguinte, modo: modoAcumulado(estado.modo, modo) }, quando);
}

function processar(estado, evento, avaliar) {
  switch (evento.tipo) {
    case 'audio-iniciar': return iniciarAudio(estado, evento);
    case 'audio-terminar': return terminarAudio(estado, evento);
    case 'escuta': return escolherEscuta(estado, evento.opcao);
    case 'repetir': return pedirRepeticao(estado);
    case 'traducao':
    case 'texto':
    case 'pista': return lerFala(estado, evento.tipo === 'pista');
    case 'exemplo': return mostrarGabarito({ ...estado, apoio: true });
    case 'gabarito': return mostrarGabarito(estado);
    case 'ensaio': return { ...estado, ensaiou: true };
    case 'responder': return responder(estado, evento, avaliar);
    case 'praticar': return proximaEtapa({ ...estado, modo: 'ensaio', feedback: null }, evento.quando);
    case 'encerrar': return concluir(estado, evento.quando, false);
    default: return estado;
  }
}

export function transitarGuiada(estado, evento, { avaliar } = {}) {
  if (estado.encerrada) return estado;
  if (['responder', 'praticar'].includes(evento.tipo) && evento.etapa !== estado.etapa) return estado;
  const seguinte = processar(estado, evento, avaliar);
  return seguinte === estado ? estado : comEscolhaDeEscuta(seguinte);
}

export function salvarPendenciaGuiada(dados, estado, quando) {
  if (estado.encerrada) return dados;
  const { cena: { id, versao }, etapa, escuta, apoio, estrategia, copia, ouviu, texto, inedita, modo, acertou } = estado;
  instante(quando);
  const anterior = dados.pendentes?.[id];
  if (!anterior && Object.keys(dados.pendentes ?? {}).length >= 48) {
    throw new RangeError('Sua conta chegou ao limite de conversas pausadas.');
  }
  const versaoAnterior = anterior?.versao ?? 1;
  if (anterior && (versaoAnterior > versao || (versaoAnterior === versao && anterior.quando > quando))) return dados;
  const ponto = { versao, etapa, quando, escuta, apoio, estrategia, copia, ouviu, texto, inedita };
  if (modo !== undefined) ponto.modo = modo;
  if (acertou !== undefined) ponto.acertou = acertou;
  return { ...dados, pendentes: { ...dados.pendentes, [id]: ponto } };
}

export function registrarGuiada(dados, estado, { cenas, registrar = registrarEvolucao } = {}) {
  if (!estado.resultado) return dados;
  return registrar(dados, estado.cena, estado.resultado, cenas);
}
