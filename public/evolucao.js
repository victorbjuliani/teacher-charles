const escutas = ['primeira', 'repetida', 'texto', 'praticar', 'falha', 'pendente'];
const modos = ['fala', 'editada', 'escrita', 'ensaio'];
const proximosIntervalos = { 1: 3, 3: 7, 7: 14, 14: 14 };
const retomadas = {
  abertura: 'Volte à primeira resposta da conversa.',
  virada: 'Volte à mudança que apareceu na conversa.',
  confirmacao: 'Volte à confirmação do combinado.'
};
const praticarEscuta = 'Tente entender a informação principal antes de repetir ou ler.';
const praticarInteracao = 'Dê a informação principal e confirme o combinado antes de abrir o exemplo.';
const faltaContexto = 'Falta experimentar em outra situação.';
// Para quem já confirmou o combinado sem ajuda, mas não em voz alta.
const passarParaFala = {
  escrita: 'Com o combinado confirmado, na próxima revisão tente responder falando.',
  editada: 'Com o combinado confirmado, na próxima revisão tente falar sem editar a transcrição.'
};
const limiteEnvio = 128 * 1024;

function diaLocal(quando, intervalo = 0) {
  const data = new Date(quando);
  data.setDate(data.getDate() + intervalo);
  return data.setHours(0, 0, 0, 0);
}

function dataValida(quando) {
  return Number.isSafeInteger(quando) && quando >= 0 && Number.isFinite(diaLocal(quando, 14));
}

const familia = (cena, id = cena?.id) => cena?.familia ?? id;
const indiceDeCenas = cenas => new Map(cenas.map(cena => [cena.id, cena]));
const versaoDaFamilia = (nome, versao) => JSON.stringify([nome, versao]);

function vistaNoHistorico(progresso, cena, porId) {
  return progresso.some(item => item?.versao === cena.versao &&
    familia(porId.get(item.id), item.id) === familia(cena));
}

function pendenciaDaVersao(pendencia, versao) {
  if (pendencia == null) return false;
  const { versao: versaoSalva = 1 } = pendencia;
  return versaoSalva === versao;
}

function novaSituacao(dados, cena, porId) {
  return !Object.entries(dados?.pendentes ?? {}).some(([id, pendencia]) =>
    pendenciaDaVersao(pendencia, cena.versao) && familia(porId.get(id), id) === familia(cena)
  ) && !vistaNoHistorico(dados?.progresso ?? [], cena, porId);
}

export function inedita(dados, cena, cenas = [cena]) {
  return novaSituacao(dados, cena, indiceDeCenas(cenas));
}

function atualizarAgenda(agenda, independente, dia) {
  if (independente === null || (independente && agenda && dia < agenda.data)) return agenda;
  const intervalo = independente ? proximosIntervalos[agenda?.intervalo ?? 1] : 1;
  return { data: diaLocal(dia, intervalo), intervalo };
}

function classificarEscuta(item) {
  if (item.escuta === 'primeira') return true;
  if (['repetida', 'texto', 'praticar'].includes(item.escuta)) return false;
  return null;
}

function classificarInteracao(item) {
  if (item.escuta === 'falha' || !modos.includes(item.modo)) return null;
  return item.modo === 'fala' && item.resolveu === true && item.apoio === false && item.copia === false;
}

function apurar(dados, habilidade, porId, agora) {
  const registros = (dados?.progresso ?? []).filter(item =>
    habilidade === porId.get(item?.id)?.habilidade && dataValida(item?.quando) && item.quando <= agora
  ).sort((a, b) => a.quando - b.quando);

  let escuta = null;
  let interacao = null;
  let autonomia = false;
  const contextosComFala = new Set();
  const vistos = new Set();

  for (const item of registros) {
    const dia = diaLocal(item.quando);
    const contexto = familia(porId.get(item.id));
    const chave = versaoDaFamilia(contexto, item.versao);
    const fala = classificarInteracao(item);
    if (fala === true) {
      // Uma versão inédita da própria família continua sendo o mesmo contexto.
      if (item.inedita === true && !vistos.has(chave) &&
          contextosComFala.size > 0 && dia >= interacao.data && !contextosComFala.has(contexto)) {
        autonomia = true;
      }
      contextosComFala.add(contexto);
    }
    vistos.add(chave);
    escuta = atualizarAgenda(escuta, classificarEscuta(item), dia);
    interacao = atualizarAgenda(interacao, fala, dia);
  }

  return {
    escuta: escuta?.data ?? null, interacao: interacao?.data ?? null, autonomia,
    total: registros.length, ultima: registros.at(-1), contextosComFala
  };
}

function dataMaisProxima({ escuta, interacao }) {
  return Math.min(escuta ?? Infinity, interacao ?? Infinity);
}

function orientacao(estado, esgotou, agora) {
  if (!estado.total) return 'Comece por uma conversa desta habilidade.';
  if (esgotou && !estado.autonomia) return faltaContexto + ' Continue praticando em uma conversa conhecida.';
  if (estado.ultima.modo === 'ensaio') {
    const resultado = estado.ultima.ensaiou === false ? 'A conversa ficou sem confirmação.' : 'Você praticou em voz alta.';
    return resultado + ' Tente confirmar uma resposta em outra conversa.';
  }
  if (classificarEscuta(estado.ultima) === true && classificarInteracao(estado.ultima) === true) {
    return 'Na próxima revisão, tente de novo entender de primeira e confirmar o combinado.';
  }
  if (estado.escuta !== null && estado.escuta <= (estado.interacao ?? Infinity)) return praticarEscuta;
  if (estado.contextosComFala.size > 0 && !estado.autonomia && estado.interacao > agora) {
    return 'Na revisão, tente confirmar o combinado em outra situação.';
  }
  const { modo, resolveu, apoio, copia } = estado.ultima;
  if (Object.hasOwn(passarParaFala, modo) && resolveu === true && apoio === false && copia === false) {
    return passarParaFala[modo];
  }
  return praticarInteracao;
}

export function resumir(dados, cenas, habilidadeId, agora = Date.now()) {
  const porId = indiceDeCenas(cenas);
  const estado = apurar(dados, habilidadeId, porId, agora);
  const { escuta, interacao, autonomia, total } = estado;
  const esgotou = !cenas.some(cena => cena.habilidade === habilidadeId &&
    !estado.contextosComFala.has(familia(cena)) && novaSituacao(dados, cena, porId));
  const dica = orientacao(estado, esgotou, agora);
  return { escuta, interacao, autonomia, orientacao: dica, total };
}

// A última conversa concluída, há quantos dias ela foi e em quantos chega a revisão dela, ou nada.
export function lembrar(dados, cenas, agora = Date.now()) {
  const porId = indiceDeCenas(cenas);
  // Conversa feita só em ensaio também conta; a #131 pode mudar isso neste filtro.
  const ultima = (dados?.progresso ?? []).filter(item =>
    porId.has(item?.id) && dataValida(item.quando) && item.quando <= agora
  ).sort((a, b) => b.quando - a.quando)[0];
  if (!ultima) return null;

  const hoje = diaLocal(agora);
  // Arredonda porque há dias de 23 h e de 25 h.
  const diasEntre = (de, ate) => Math.round((ate - de) / 86400000);
  const passados = diasEntre(diaLocal(ultima.quando), hoje);
  const revisoes = new Map(Array.from(new Set(cenas.map(cena => cena.habilidade)), id =>
    [id, dataMaisProxima(apurar(dados, id, porId, agora))]));
  const { titulo, habilidade } = porId.get(ultima.id);
  const revisao = revisoes.get(habilidade);
  // Só anuncia a revisão por vir: sem data ela vale Infinity, e outra habilidade não pode estar devida.
  const porVir = Number.isFinite(revisao) && [...revisoes.values()].every(data => data > hoje);
  if (!porVir && passados > 1) return null;
  return { titulo, passados, faltam: porVir ? diasEntre(hoje, revisao) : null };
}

function recomendarRevisao(grupo, hoje) {
  const { estado, novas, cenas } = grupo;
  const faltaEscuta = estado.escuta !== null && estado.escuta <= hoje;
  const faltaInteracao = estado.interacao !== null && estado.interacao <= hoje;
  let cena = cenas.find(cena => cena.id === estado.ultima.id);
  let motivo = faltaEscuta ? 'Já chegou o dia de revisar a escuta. ' + praticarEscuta :
    'Já chegou o dia de revisar a conversa.';
  if (faltaInteracao) motivo += ' ' + praticarInteracao;
  const outrosContextos = novas.filter(nova => !estado.contextosComFala.has(familia(nova)));

  if (faltaInteracao && estado.contextosComFala.size > 0) {
    const alternativa = outrosContextos.find(nova => nova.tipo === 'transferencia') ??
      outrosContextos.find(nova => nova.tipo === 'reserva') ?? outrosContextos[0];
    if (alternativa) {
      cena = alternativa;
      motivo = 'Já chegou o dia de revisar. Tente confirmar o combinado em outra situação.';
      if (faltaEscuta) motivo += ' ' + praticarEscuta;
    }
  }
  if (!outrosContextos.length && !estado.autonomia) motivo += ' ' + faltaContexto;
  return { cena, motivo, retomar: false };
}

export function recomendar(dados, cenas, agora = Date.now()) {
  const pendentes = dados?.pendentes ?? {};
  const retomar = cenas.filter(cena => Object.hasOwn(pendentes, cena.id) &&
    pendenciaDaVersao(pendentes[cena.id], cena.versao) &&
    Object.hasOwn(retomadas, pendentes[cena.id].etapa) && dataValida(pendentes[cena.id].quando)
  ).sort((a, b) => pendentes[b.id].quando - pendentes[a.id].quando)[0];
  if (retomar) return { cena: retomar, motivo: retomadas[pendentes[retomar.id].etapa], retomar: true };
  if (!cenas.length) return { cena: null, motivo: 'Nenhuma conversa está disponível agora.', retomar: false };

  const porId = indiceDeCenas(cenas);
  const hoje = diaLocal(agora);
  const grupos = Array.from(new Set(cenas.map(cena => cena.habilidade)), id => {
    const doGrupo = cenas.filter(cena => cena.habilidade === id);
    const estado = apurar(dados, id, porId, agora);
    return {
      id, cenas: doGrupo, estado, data: dataMaisProxima(estado),
      novas: doGrupo.filter(cena => novaSituacao(dados, cena, porId))
    };
  });

  const maisProximas = grupos.slice().sort((a, b) => a.data - b.data);
  if (maisProximas[0].data <= hoje) return recomendarRevisao(maisProximas[0], hoje);

  const interesse = dados?.preferencias?.interesse;
  const preferida = grupos.find(grupo => grupo.id === interesse);
  const novaDoInteresse = preferida?.novas.find(cena => cena.tipo === 'base' || cena.tipo === 'mudanca');
  if (novaDoInteresse) {
    return { cena: novaDoInteresse, motivo: 'Pratique uma habilidade que você escolheu.', retomar: false };
  }
  const inicio = grupos.find(grupo => !grupo.estado.total);
  if (inicio) {
    const cena = inicio.novas.find(nova => nova.tipo === 'base') ?? inicio.novas[0] ?? inicio.cenas[0];
    const motivo = cena.convite ?? 'Comece por esta conversa e tente confirmar o combinado.';
    return { cena, motivo, retomar: false };
  }

  const grupo = preferida ?? maisProximas[0];
  const { estado } = grupo;
  const cena = grupo.cenas.find(item => item.id === estado.ultima.id);
  let motivo = 'As revisões estão em dia. Se quiser praticar, tente confirmar o combinado de novo.';
  if (!estado.autonomia && !grupo.novas.some(nova => !estado.contextosComFala.has(familia(nova)))) {
    motivo += ' ' + faltaContexto;
  }
  return { cena, motivo, retomar: false };
}

export function registrar(dados, cena, evidencia, cenas = [cena]) {
  const progresso = dados?.progresso ?? [];
  const { quando, escuta, modo, apoio, copia, ensaiou } = evidencia;
  if (!dataValida(quando) || !escutas.includes(escuta) || !modos.includes(modo) ||
      typeof apoio !== 'boolean' || typeof copia !== 'boolean' ||
      (ensaiou !== undefined && typeof ensaiou !== 'boolean')) {
    throw new TypeError('Confira o resultado da conversa antes de salvar.');
  }

  const { id, versao } = cena;
  if (progresso.some(item => item.id === id && item.versao === versao && item.quando === quando)) return dados;
  if (progresso.length >= 512) {
    throw new RangeError('Seu histórico chegou ao limite. O resultado desta conversa ainda não foi salvo.');
  }

  const pendentes = { ...dados?.pendentes };
  const ponto = pendentes[id];
  const pendencia = Object.hasOwn(pendentes, id) && pendenciaDaVersao(ponto, versao) &&
    (ponto.quando ?? 0) <= quando ? ponto : null;
  const porId = indiceDeCenas(cenas);
  const jaVista = vistaNoHistorico(progresso, cena, porId);
  const registro = {
    id, versao, quando, escuta, modo,
    resolveu: evidencia.resolveu === true,
    apoio,
    estrategia: evidencia.estrategia === true,
    copia,
    inedita: !jaVista && (pendencia?.inedita ?? evidencia.inedita ?? !pendencia)
  };
  if (ensaiou !== undefined) registro.ensaiou = ensaiou;
  if (pendencia) delete pendentes[id];
  const resultado = { ...dados, progresso: [...progresso, registro], pendentes };
  // O limite do servidor inclui a conta opaca, o UUID e a maior revisão possível no PUT.
  const envelope = { conta: '0'.repeat(64), revisao: Number.MAX_SAFE_INTEGER, operacao: '0'.repeat(36), dados: resultado };
  if (new TextEncoder().encode(JSON.stringify(envelope)).byteLength > limiteEnvio) {
    throw new RangeError('Sua conta chegou ao limite de armazenamento. O resultado desta conversa ainda não foi salvo.');
  }
  return resultado;
}
