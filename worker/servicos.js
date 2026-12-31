const tetoVitalicioIA = 2_000_000; // Milionésimos de dólar.
const maxMsTranscricao = 30_000;
const taxaAmostragem = 16_000;
const bytesPorSegundo = taxaAmostragem * 2;
const cabecalhoWav = 44;
const maxWav = cabecalhoWav + maxMsTranscricao / 1000 * bytesPorSegundo;
const maxJsonProvedor = 64 * 1024;
const semAviso = { processador: '', finalidade: '', retencao: '', versaoAviso: '' };

class ErroServico extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

function inteiroServico(valor, minimo, maximo = tetoVitalicioIA) {
  return Number.isSafeInteger(valor) && valor >= minimo && valor <= maximo;
}

function textoServico(valor, limite) {
  return typeof valor === 'string' && valor.length <= limite && valor.trim().length > 0;
}

function configurarServico(env, servico) {
  try {
    const limites = JSON.parse(env.CHARLES_IA_LIMITES);
    const { diarioConta, diarioGlobal, vitalicioConta, vitalicioGlobal, porMinuto } = limites;
    if (![diarioConta, diarioGlobal, vitalicioConta, vitalicioGlobal].every(valor => inteiroServico(valor, 1)) ||
        !inteiroServico(porMinuto, 1, 60)) return null;

    const { modelo, reserva, processador, finalidade, retencao, versaoAviso, modo } = JSON.parse(env[servico.config]);
    const chave = env[servico.chave]?.trim();
    if (!chave || modelo !== servico.modelo || !inteiroServico(reserva, servico.reservaMinima) ||
        processador !== servico.processador || !textoServico(finalidade, 500) || !textoServico(retencao, 500) ||
        typeof versaoAviso !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(versaoAviso) ||
        typeof env.DB?.batch !== 'function' || typeof env.DB?.prepare !== 'function') return null;

    return {
      limites, chave, modelo, reserva, modo,
      aviso: { processador, finalidade: finalidade.trim(), retencao: retencao.trim(), versaoAviso }
    };
  } catch {
    return null;
  }
}

async function lerBytesServico(mensagem, limite) {
  if (Number(mensagem.headers.get('content-length')) > limite) throw new RangeError();
  const leitor = mensagem.body?.getReader();
  if (!leitor) throw new SyntaxError();
  const bytes = new Uint8Array(limite);
  let offset = 0;
  while (true) {
    const { done, value } = await leitor.read();
    if (done) return bytes.subarray(0, offset);
    if (offset + value.byteLength > limite) {
      leitor.cancel().catch(() => {});
      throw new RangeError();
    }
    bytes.set(value, offset);
    offset += value.byteLength;
  }
}

async function lerJsonServico(mensagem, limite) {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await lerBytesServico(mensagem, limite)));
}

function wavCanonico(bytes) {
  if (bytes.length <= cabecalhoWav || bytes.length % 2 !== 0) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = offset => view.getUint16(offset, true);
  const u32 = offset => view.getUint32(offset, true);
  return view.getUint32(0) === 0x52494646 && // RIFF
    u32(4) === bytes.length - 8 &&
    view.getUint32(8) === 0x57415645 && // WAVE
    view.getUint32(12) === 0x666d7420 && // fmt (com espaço)
    u32(16) === 16 && u16(20) === 1 && u16(22) === 1 &&
    u32(24) === taxaAmostragem && u32(28) === bytesPorSegundo &&
    u16(32) === 2 && u16(34) === 16 &&
    view.getUint32(36) === 0x64617461 && // data
    u32(40) === bytes.length - cabecalhoWav;
}

async function lerWavServico(request) {
  const bytes = await lerBytesServico(request, maxWav);
  if (!wavCanonico(bytes)) throw new ErroServico(400, 'Não consegui ler a gravação. Grave de novo ou escreva.');
  return bytes;
}

async function prepararTranscricao(request, { chave, modelo }) {
  const bytes = await lerWavServico(request);
  const body = new FormData();
  body.set('model', modelo);
  body.set('file', new Blob([bytes], { type: 'audio/wav' }), 'gravacao.wav');
  return { body, headers: { Authorization: 'Bearer ' + chave } };
}

function respostaTranscricao(dados) {
  if (!textoServico(dados?.text, 2400)) {
    throw new ErroServico(422, 'Não encontrei uma resposta na gravação. Grave de novo ou escreva.');
  }
  return { texto: dados.text.trim() };
}

const servicoTranscricao = {
  nome: 'transcricao', config: 'CHARLES_TRANSCRICAO', chave: 'OPENAI_API_KEY',
  processador: 'OpenAI', modelo: 'gpt-transcribe', reservaMinima: 4500, // Até um minuto à tarifa de US$ 0,0045/min.
  tipo: 'audio/wav', destino: 'https://api.openai.com/v1/audio/transcriptions',
  preparar: prepararTranscricao, interpretar: respostaTranscricao,
  extra: { maxMs: maxMsTranscricao },
  indisponivel: 'A transcrição está indisponível. Você pode escrever sua resposta.'
};

// O D1 avalia todos os limites e grava a reserva no mesmo comando. A tabela é pequena pelo teto vitalício.
const inserirReservaIA = `
  WITH uso AS (
    SELECT
      COALESCE(SUM(reserva) FILTER (WHERE momento >= unixepoch('now', 'start of day')), 0) AS diario_global,
      COALESCE(SUM(reserva) FILTER (WHERE conta = ?1 AND momento >= unixepoch('now', 'start of day')), 0) AS diario_conta,
      COALESCE(SUM(reserva), 0) AS vitalicio_global,
      COALESCE(SUM(reserva) FILTER (WHERE conta = ?1), 0) AS vitalicio_conta,
      COUNT(*) FILTER (WHERE momento > unixepoch() - 60) AS chamadas
    FROM charles_reservas_ia
  )
  INSERT INTO charles_reservas_ia (conta, operacao, servico, versao_aviso, reserva, momento)
  SELECT ?1, ?2, ?3, ?4, ?5, unixepoch() FROM uso
  WHERE diario_global + ?5 <= ?6 AND diario_conta + ?5 <= ?7
    AND vitalicio_global + ?5 <= ?8 AND vitalicio_conta + ?5 <= ?9 AND chamadas < ?10
  ON CONFLICT(conta, operacao) DO NOTHING
  RETURNING 1 AS reservada
`;

async function reservarServico(db, conta, operacao, servico, { reserva, aviso, limites }) {
  const [insercao, duplicata] = await db.batch([
    db.prepare(inserirReservaIA).bind(
      conta, operacao, servico.nome, aviso.versaoAviso, reserva,
      limites.diarioGlobal, limites.diarioConta, limites.vitalicioGlobal, limites.vitalicioConta, limites.porMinuto
    ),
    db.prepare('SELECT 1 AS existente FROM charles_reservas_ia WHERE conta = ? AND operacao = ?').bind(conta, operacao)
  ]);
  if (!insercao.success || !duplicata.success) throw new Error('Falha ao confirmar a reserva.');
  if (insercao.results[0]?.reservada === 1) return;
  if (duplicata.results[0]?.existente === 1) {
    throw new ErroServico(409, 'Este envio já foi recebido.');
  }
  throw new ErroServico(429, 'O limite de envios foi atingido.');
}

const falhasProvedor = new Map([
  [401, ['credencial', 503]], [403, ['acesso_negado', 503]], [404, ['modelo_indisponivel', 503]],
  [402, ['faturamento', 503]], [408, ['timeout', 504]], [504, ['timeout', 504]],
  [503, ['indisponivel', 503]], [529, ['indisponivel', 503]],
  [429, ['limite_provedor', 429]]
]);

async function falhaProvedor(resposta, servico, signal) {
  let falha = falhasProvedor.get(resposta.status) ?? ['resposta_provedor', 502];
  const erroCotaOpenAI = servico.chave === 'OPENAI_API_KEY' && resposta.status === 429;
  const erroPagamentoAnthropic = servico.nome === 'pratica' && [400, 402].includes(resposta.status);
  if (erroCotaOpenAI || erroPagamentoAnthropic) {
    const dados = await lerJsonServico(resposta, maxJsonProvedor).catch(() => null);
    signal.throwIfAborted();
    const erro = dados?.error;
    if (erroCotaOpenAI) {
      if (erro?.code === 'credit_balance_exhausted') falha = ['saldo_insuficiente', 503];
      else if (erro?.type === 'insufficient_quota') falha = ['cota_provedor', 503];
    } else if (typeof erro?.message === 'string' &&
        erro.message.startsWith('Your credit balance is too low to access the Anthropic API.')) {
      falha = ['saldo_insuficiente', 503];
    }
  }
  return registrarFalhaServico(servico, ...falha);
}

function registrarFalhaServico(servico, classe, status) {
  console.warn('charles_ia', servico.nome, classe);
  const mensagens = {
    429: 'O serviço atingiu o limite de envios.',
    503: servico.indisponivel,
    504: 'A resposta demorou demais.',
    502: 'Não consegui responder agora.'
  };
  return erroApi(status, mensagens[status]);
}

async function chamarProvedor(request, servico, opcoes) {
  const controle = new AbortController();
  const prazo = setTimeout(() => controle.abort(), 20_000);
  try {
    const signal = AbortSignal.any([request.signal, controle.signal]);
    signal.throwIfAborted();
    const resposta = await fetch(servico.destino, { ...opcoes, method: 'POST', signal, redirect: 'manual' });
    if (!resposta.ok) return await falhaProvedor(resposta, servico, signal);
    const dados = await lerJsonServico(resposta, maxJsonProvedor);
    signal.throwIfAborted();
    return Response.json(servico.interpretar(dados));
  } catch (erro) {
    if (controle.signal.aborted) return registrarFalhaServico(servico, 'timeout', 504);
    if (request.signal.aborted) return erroApi(499, 'Envio cancelado.');
    if (erro instanceof ErroServico) return erroApi(erro.status, erro.message);
    return registrarFalhaServico(servico, 'resposta_provedor', 502);
  } finally {
    clearTimeout(prazo);
  }
}

function metadadosServico(cfg, servico) {
  return cfg
    ? { ativo: true, ...cfg.aviso, ...servico.extra }
    : { ativo: false, ...semAviso, ...servico.extra };
}

async function apiServico(request, env, id, servico, cfg = configurarServico(env, servico)) {
  if (request.method === 'GET') return Response.json(metadadosServico(cfg, servico));
  if (request.method !== 'POST') return erroApi(405, 'Esta ação não está disponível.', { Allow: 'GET, POST' });
  if (!cfg) return erroApi(503, servico.indisponivel);

  const conta = await identificadorConta(id);
  if (request.headers.get('x-charles-conta') !== conta) {
    return erroApi(403, 'Abra sua conta atual para continuar.');
  }
  if (request.headers.get('x-charles-aviso') !== cfg.aviso.versaoAviso) {
    return erroApi(403, 'Leia o aviso e confirme antes de enviar.');
  }
  const chave = request.headers.get('idempotency-key') ?? '';
  if (!uuidConta.test(chave)) return erroApi(400, 'Confirme o envio antes de continuar.');
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== servico.tipo) {
    return erroApi(415, 'Não consegui ler o envio nesse formato.');
  }

  let opcoes;
  try {
    opcoes = await servico.preparar(request, cfg);
  } catch (erro) {
    if (erro instanceof ErroServico) return erroApi(erro.status, erro.message);
    if (erro instanceof RangeError) return erroApi(413, 'O envio excede o tamanho permitido.');
    return erroApi(400, 'Não consegui ler o envio.');
  }

  try {
    if (request.signal.aborted) return erroApi(499, 'Envio cancelado.');
    await reservarServico(env.DB, conta, chave.toLowerCase(), servico, cfg);
  } catch (erro) {
    if (erro instanceof ErroServico) return erroApi(erro.status, erro.message);
    throw erro;
  }

  const resposta = await chamarProvedor(request, servico, opcoes);
  // A reserva já existe: repetir a mesma chave só receberia 409. O cabeçalho avisa a tela.
  if (!resposta.ok) resposta.headers.set('X-Charles-Reserva', 'consumida');
  return resposta;
}
