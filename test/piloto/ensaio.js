'use strict';

const entradaPiloto = document.getElementById('piloto-entrada');
const estadoPiloto = document.getElementById('piloto-estado');
const buscarPiloto = globalThis.fetch.bind(globalThis);
const amostrasPiloto = new Map([
  ['aeroporto', '/audio/8.mp3'],
  ['aceito', '/piloto/amostras/aceito.mp3'],
  ['confirmo', '/piloto/amostras/confirmo.mp3'],
  ['hotel', '/piloto/amostras/hotel.mp3'],
  ['bilingue', '/piloto/amostras/bilingue.mp3'],
  ['treze', '/piloto/amostras/treze.mp3'],
  ['trinta', '/piloto/amostras/trinta.mp3'],
  ['quinta', '/piloto/amostras/quinta.mp3']
]);

function fixarPiloto(alvo, nome, valor) {
  Object.defineProperty(alvo, nome, { value: valor, configurable: false, writable: false });
}

async function gravarPiloto({ audio, video } = {}) {
  const tipo = entradaPiloto.value;
  if (!audio || video) throw new DOMException('Apenas áudio sintético.', 'NotSupportedError');
  if (tipo === 'recusa') throw new DOMException('Gravação recusada no ensaio.', 'NotAllowedError');

  const controle = new AbortController();
  const { signal } = controle;
  const contexto = new AudioContext();
  let fonte, pararTrilha;
  function encerrar() {
    if (signal.aborted) return;
    controle.abort();
    pararTrilha?.();
    if (fonte) {
      try { fonte.stop(); } catch { /* A fonte pode falhar antes de começar. */ }
      fonte.disconnect();
    }
    void contexto.close();
  }
  window.addEventListener('pagehide', encerrar, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) encerrar();
  }, { signal });

  try {
    await contexto.resume();
    signal.throwIfAborted();
    let buffer;
    if (tipo === 'silencio') {
      buffer = contexto.createBuffer(1, 2 * contexto.sampleRate, contexto.sampleRate);
    } else {
      const caminho = amostrasPiloto.get(tipo);
      if (!caminho) throw new Error('Amostra desconhecida.');
      const resposta = await buscarPiloto(caminho, { signal, mode: 'same-origin', redirect: 'error' });
      if (!resposta.ok) throw new Error('Amostra indisponível.');
      buffer = await contexto.decodeAudioData(await resposta.arrayBuffer());
    }
    signal.throwIfAborted();
    const destino = contexto.createMediaStreamDestination();
    const [trilha] = destino.stream.getAudioTracks();
    pararTrilha = trilha.stop.bind(trilha);
    fixarPiloto(trilha, 'stop', encerrar);
    trilha.addEventListener('ended', encerrar, { signal });
    fonte = contexto.createBufferSource();
    fonte.buffer = buffer;
    fonte.connect(destino);
    fonte.start(contexto.currentTime + 0.2);
    return destino.stream;
  } catch (erro) {
    encerrar();
    throw erro;
  }
}

function contaPiloto() {
  let conta, encerrada = false, revisao = 0, dados = {};
  const erro = (status, mensagem) => Response.json({ erro: mensagem }, { status });
  const sessaoEncerrada = () => erro(403, 'A sessão do ensaio terminou. Recarregue a página.');
  const indisponivel = () => erro(503, 'Não foi possível conferir a conta do ensaio.');
  const estado = () => Response.json({ conta, dona: false, revisao, dados }, {
    headers: { 'Cache-Control': 'no-store' }
  });
  const objeto = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
  function encerrar() {
    encerrada = true;
    conta = undefined;
    dados = {};
  }

  async function conferir(signal) {
    try {
      const resposta = await buscarPiloto('/api/conta', {
        signal, cache: 'no-store', credentials: 'same-origin', mode: 'same-origin', redirect: 'error'
      });
      signal.throwIfAborted();
      if ([401, 403].includes(resposta.status)) {
        encerrar();
        return resposta;
      }
      if (resposta.status !== 200) return indisponivel();
      const { conta: atual } = await resposta.json();
      signal.throwIfAborted();
      if (typeof atual !== 'string' || !/^[0-9a-f]{64}$/.test(atual)) return indisponivel();
      if (encerrada || (conta !== undefined && atual !== conta)) {
        encerrar();
        return sessaoEncerrada();
      }
      conta = atual;
    } catch {
      signal.throwIfAborted();
      return indisponivel();
    }
  }

  return async function (recurso, opcoes) {
    const url = new URL(recurso instanceof Request ? recurso.url : recurso, location.href);
    if (url.origin !== location.origin || url.pathname !== '/api/conta') {
      return buscarPiloto(recurso, opcoes);
    }
    const pedido = new Request(recurso instanceof Request ? recurso : url, opcoes);
    const { method, signal } = pedido;
    if (method === 'GET') return await conferir(signal) ?? estado();
    if (method !== 'PUT' && method !== 'DELETE') return erro(405, 'Ação indisponível no ensaio.');

    let corpo;
    try {
      corpo = await pedido.json();
    } catch {
      signal.throwIfAborted();
      return erro(400, 'Dados do ensaio inválidos.');
    }
    if (!objeto(corpo) || typeof corpo.conta !== 'string' ||
        (method === 'PUT' && (!objeto(corpo.dados) || Object.hasOwn(corpo.dados, 'legado')))) {
      return erro(400, 'Dados do ensaio inválidos.');
    }
    const falha = await conferir(signal);
    if (falha) return falha;
    signal.throwIfAborted();
    if (corpo.conta !== conta) return sessaoEncerrada();
    if (corpo.revisao !== revisao) return erro(409, 'O progresso temporário mudou.');
    dados = method === 'PUT' ? corpo.dados : {};
    revisao++;
    return estado();
  };
}

async function iniciarPiloto() {
  fixarPiloto(navigator, 'mediaDevices', Object.freeze({ getUserMedia: gravarPiloto }));
  for (const nome of ['getUserMedia', 'webkitGetUserMedia', 'mozGetUserMedia']) {
    fixarPiloto(navigator, nome, undefined);
  }
  for (const nome of ['SpeechRecognition', 'webkitSpeechRecognition', 'localStorage', 'sessionStorage']) {
    fixarPiloto(globalThis, nome, undefined);
  }
  fixarPiloto(globalThis, 'fetch', contaPiloto());

  const referencias = document.getElementById('piloto-scripts').content.children;
  for (const referencia of referencias) {
    await new Promise((resolver, rejeitar) => {
      const script = document.createElement('script');
      script.type = referencia.dataset.tipo === 'module' ? 'module' : 'text/javascript';
      script.src = referencia.dataset.src;
      script.onload = resolver;
      script.onerror = rejeitar;
      document.head.append(script);
    });
  }
  estadoPiloto.textContent = 'Ensaio com áudio sintético e progresso temporário.';
  entradaPiloto.disabled = false;
}

void iniciarPiloto().catch(() => {
  estadoPiloto.textContent = 'O ensaio não pôde começar. Recarregue a página para tentar de novo.';
});
