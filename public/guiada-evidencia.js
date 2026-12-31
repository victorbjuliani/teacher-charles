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
  return estado.etapa === 'abertura' && estado.acertou !== true && !estado.gabaritoVisto;
}

function comEscolhaDeEscuta(estado) {
  return {
    ...estado,
    podeResponderEscuta: escutaAberta(estado) && estado.audio?.situacao !== 'tocando' &&
      estado.escutaDisponivel
  };
}

export function pausaDaVersao(dados, { id, versao }) {
  const salva = dados.pendentes?.[id];
  return (salva?.versao ?? 1) === versao ? salva : undefined;
}

export function iniciarGuiada(dados, cena, { cenas, inedita = verificarInedita } = {}) {
  const ponto = pausaDaVersao(dados, cena);
  const etapa = ponto?.etapa ?? 'abertura';
  const texto = ponto?.texto === true;
  const acertoSalvo = ponto?.acertou;
  const escutaSalva = ponto?.escuta ?? 'pendente';
  // O schema da conta guarda o gabarito nas combinações já usadas pela guiada.
  const gabaritoVisto = (escutaSalva === 'praticar' && acertoSalvo === undefined) ||
    (escutaSalva === 'falha' && acertoSalvo === false);
  // Pendente com erro representa uma retentativa aberta depois de falha no áudio.
  const escuta = escutaSalva === 'pendente' && acertoSalvo === false ? 'falha' : escutaSalva;
  return comEscolhaDeEscuta({
    cena, etapa, texto, escuta, gabaritoVisto,
    acertou: gabaritoVisto ? undefined : acertoSalvo,
    ouviu: ponto?.ouviu ?? 0,
    modo: ponto?.modo ?? (etapa === 'abertura' ? undefined : 'ensaio'),
    inedita: ponto?.inedita ?? (!ponto && inedita(dados, cena, cenas)),
    apoio: ponto?.apoio === true,
    estrategia: ponto?.estrategia === true,
    copia: ponto?.copia === true,
    escutaDisponivel: false,
    ritmoOuvido: null,
    audio: null,
    ensaiou: ponto?.ensaiou === true,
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
    // A pausa pode ocorrer antes de o tocador informar o desfecho.
    ouviu: Math.min(Number.MAX_SAFE_INTEGER, estado.ouviu + Number(escutaAberta(estado))),
    audio: { token, lento: lento === true, situacao: 'tocando', ouviuAntes: estado.ouviu }
  };
}

function terminarAudio(estado, { token, resultado }) {
  const { audio } = estado;
  if (audio?.situacao !== 'tocando' || audio.token !== token || !resultadosDeAudio.includes(resultado)) {
    return estado;
  }
  const seguinte = {
    ...estado,
    ouviu: resultado === 'falha' ? audio.ouviuAntes : estado.ouviu,
    audio: { ...audio, situacao: resultado }
  };
  if (!escutaAberta(estado)) return seguinte;
  if (resultado === 'completo') {
    let escuta = estado.escuta;
    if (escuta === 'falha') escuta = estado.acertou === false ? 'praticar' : 'pendente';
    return {
      ...seguinte,
      escuta,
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
  const seguinte = { ...estado, estrategia: true };
  if (!escutaAberta(estado)) return seguinte;

  const { audio } = estado;
  return {
    ...seguinte,
    ouviu: Math.max(2, estado.ouviu),
    // O pedido continua valendo mesmo se a reprodução em curso falhar.
    audio: audio?.situacao === 'tocando' ? { ...audio, ouviuAntes: Math.max(2, audio.ouviuAntes) } : audio
  };
}

function lerFala(estado, ePista) {
  if (!escutaAberta(estado)) return estado;
  return { ...estado, texto: true, escutaDisponivel: !ePista || estado.escutaDisponivel };
}

function mostrarGabarito(estado) {
  if (!escutaAberta(estado)) return estado;
  return {
    ...estado,
    acertou: undefined,
    escuta: estado.escuta === 'falha' ? 'falha' : 'praticar',
    gabaritoVisto: true,
    escutaDisponivel: false
  };
}

function modoAcumulado(anterior, atual) {
  if (anterior === 'ensaio') return anterior;
  return modosDeResposta[Math.max(modosDeResposta.indexOf(anterior), modosDeResposta.indexOf(atual))];
}

function concluir(estado, quando, resolveu) {
  const { cena: { id, versao }, escuta, apoio, copia, estrategia, inedita } = estado;
  const modo = resolveu ? estado.modo : modoAcumulado(estado.modo, estado.ultimoModo) ?? 'ensaio';
  const resultado = { id, versao, quando: instante(quando), escuta, modo, resolveu, apoio, copia, estrategia, inedita };
  if (modo === 'ensaio') resultado.ensaiou = estado.ensaiou;
  return {
    ...estado,
    audio: null,
    escutaDisponivel: false,
    encerrada: true,
    feedback: resolveu ? estado.feedback : null,
    resultado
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
  const {
    cena: { id, versao }, etapa, escuta, apoio, estrategia, copia, ouviu, texto, inedita, modo, acertou, gabaritoVisto, ensaiou
  } = estado;
  instante(quando);
  const anterior = dados.pendentes?.[id];
  if (!anterior && Object.keys(dados.pendentes ?? {}).length >= 48) {
    throw new RangeError('Sua conta chegou ao limite de conversas pausadas.');
  }
  const versaoAnterior = anterior?.versao ?? 1;
  if (anterior && (versaoAnterior > versao || (versaoAnterior === versao && anterior.quando > quando))) return dados;
  const escutaSalva = escuta === 'falha' && acertou === false ? 'pendente' : escuta;
  const acertoSalvo = escuta === 'falha' && gabaritoVisto ? false : acertou;
  const ponto = { versao, etapa, quando, escuta: escutaSalva, apoio, estrategia, copia, ouviu, texto, inedita };
  if (modo !== undefined) ponto.modo = modo;
  if (acertoSalvo !== undefined) ponto.acertou = acertoSalvo;
  if (ensaiou) ponto.ensaiou = true;
  const snapshot = { ...dados, pendentes: { ...dados.pendentes, [id]: ponto } };
  // Use a mesma reserva para o envelope PUT de public/evolucao.js.
  const envelope = { conta: '0'.repeat(64), revisao: Number.MAX_SAFE_INTEGER, operacao: '0'.repeat(36), dados: snapshot };
  if (new TextEncoder().encode(JSON.stringify(envelope)).byteLength > 128 * 1024) {
    throw new RangeError('Sua conta chegou ao limite de armazenamento. A pausa ainda não foi salva.');
  }
  return snapshot;
}

export function registrarGuiada(dados, estado, { cenas, registrar = registrarEvolucao, relogio = 0 } = {}) {
  const { cena, resultado } = estado;
  if (!resultado) return dados;
  const pausa = pausaDaVersao(dados, cena);
  if (!(pausa?.quando > resultado.quando && pausa.quando <= relogio)) return registrar(dados, cena, resultado, cenas);
  // A pausa é desta tentativa, mas o relógio do aparelho está atrás dela.
  const base = { ...dados, pendentes: { ...dados.pendentes, [cena.id]: { ...pausa, quando: resultado.quando } } };
  const novos = registrar(base, cena, resultado, cenas);
  return novos === base ? dados : novos;
}
