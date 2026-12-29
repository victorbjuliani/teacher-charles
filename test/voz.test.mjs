import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { falar, montarVoz, pararAudio } from '../public/voz.js';
import { converterWav } from '../public/wav.js';

const frase = 'Could I have an aisle seat?';
const arquivo = '/audio/cenas/aeroporto-abertura.mp3';
const vozInglesa = { localService: true, lang: 'en-GB' };
const assunto = 'O processador de texto recebe a frase confirmada.';
const aviso = {
  ativo: true, processador: 'Processador de teste', finalidade: 'Transcrever a fala de teste',
  retencao: 'Até um dia', versaoAviso: 'aviso-de-teste-1', maxMs: 30_000
};

class Elemento {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
    this.filhos = [];
    this.atributos = new Map();
  }
  set textContent(valor) { this.texto = valor; }
  get textContent() { return this.texto + this.filhos.map(el => el.textContent).join(''); }
  append(...filhos) {
    for (const filho of filhos) {
      filho.pai = this;
      this.filhos.push(filho);
    }
  }
  contains(alvo) { return this === alvo || this.filhos.some(el => el.contains(alvo)); }
  replaceChildren(...filhos) {
    for (const filho of this.filhos) filho.pai = null;
    this.filhos = [];
    this.append(...filhos);
  }
  remove() {
    this.pai.filhos = this.pai.filhos.filter(el => el !== this);
    this.pai = null;
  }
  setAttribute(nome, valor) { this.atributos.set(nome, valor); }
  focus() { this.ownerDocument.activeElement = this; }
  click() {
    if (!this.disabled) {
      this.focus();
      this.onclick?.();
    }
  }
  todos() { return [this, ...this.filhos.flatMap(el => el.todos())]; }
}

function substituir(t, alvo, nome, valor) {
  const anterior = Object.getOwnPropertyDescriptor(alvo, nome);
  Object.defineProperty(alvo, nome, { configurable: true, writable: true, value: valor });
  t.after(() => {
    if (anterior) Object.defineProperty(alvo, nome, anterior);
    else delete alvo[nome];
  });
}

async function resultado(promessa) {
  const valor = await Promise.race([promessa, setImmediate('áudio pendente')]);
  assert.equal(typeof valor, 'boolean', 'o áudio deve resolver no término ou na interrupção');
  return valor;
}

function pcm(...canais) {
  const ondas = canais.map(amostras => Float32Array.from(amostras));
  return { length: ondas[0].length, numberOfChannels: ondas.length, getChannelData: i => ondas[i] };
}

function resposta(dados, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => dados };
}

function pendente() {
  let resolver, rejeitar;
  const promise = new Promise((resolve, reject) => {
    resolver = resolve;
    rejeitar = reject;
  });
  return { promise, resolver, rejeitar };
}

function navegador(t, opcoes = {}) {
  const doc = Object.assign(new EventTarget(), { hidden: false, defaultView: new EventTarget() });
  doc.createElement = tag => new Elemento(tag, doc);
  const raiz = doc.createElement('main');
  const fora = doc.createElement('button');
  doc.activeElement = fora;
  const trilhas = [];
  const gravadores = [];
  const audios = [];
  const blobs = [];
  const revogados = [];
  const falas = [];
  const pedidos = [];
  const decodificacoes = [];
  const contextos = [];
  let permissoes = 0;
  const fluxo = () => {
    const trilha = { paradas: 0, stop() { this.paradas++; } };
    trilhas.push(trilha);
    return { getTracks: () => [trilha] };
  };
  const mediaDevices = {
    async getUserMedia(configuracao) {
      assert.deepEqual(configuracao, { audio: true });
      permissoes++;
      return opcoes.permissao ? opcoes.permissao(fluxo) : fluxo();
    }
  };

  substituir(t, globalThis, 'navigator', { mediaDevices: opcoes.semApi ? undefined : mediaDevices });
  substituir(t, globalThis, 'MediaRecorder', opcoes.semGravador ? undefined : class {
    static isTypeSupported(tipo) {
      return (opcoes.formatos ?? ['audio/webm;codecs=opus']).includes(tipo);
    }
    constructor(stream, { mimeType }) {
      if (opcoes.erroConstrutor) throw new Error('Falha ao abrir o gravador');
      this.fluxo = stream;
      this.mimeType = mimeType ?? '';
      this.state = 'inactive';
      this.paradas = 0;
      this.tentativas = 0;
      gravadores.push(this);
    }
    start() {
      if (opcoes.erroStart) throw new Error('Falha ao iniciar');
      this.state = 'recording';
    }
    stop() {
      this.tentativas++;
      if (opcoes.erroStop) throw new Error('Falha ao parar');
      assert.equal(this.state, 'recording', 'stop com gravador inativo');
      this.state = 'inactive';
      this.paradas++;
      if (!opcoes.paradaManual) queueMicrotask(() => this.finalizar());
    }
    finalizar() {
      this.ondataavailable?.({ data: new Blob([], { type: this.mimeType }) });
      if (!opcoes.vazio) {
        this.ondataavailable?.({ data: new Blob(['áudio sintético'], { type: this.mimeType || 'audio/webm' }) });
      }
      this.onstop?.();
    }
  });

  substituir(t, globalThis, 'Audio', class {
    constructor(src) {
      if (opcoes.erroCriarAudio) throw new Error('Elemento indisponível');
      this.src = src;
      this.arquivo = src;
      this.pausas = 0;
      this.recargas = 0;
      audios.push(this);
    }
    play() { return opcoes.tocar ? opcoes.tocar() : Promise.resolve(); }
    pause() { this.pausas++; }
    removeAttribute(nome) { delete this[nome]; }
    load() { this.recargas++; }
  });
  substituir(t, URL, 'createObjectURL', blob => {
    blobs.push(blob);
    return 'blob:teste-' + blobs.length;
  });
  substituir(t, URL, 'revokeObjectURL', url => revogados.push(url));
  const sintetizador = Object.assign(new EventTarget(), {
    cancelamentos: 0,
    getVoices: () => opcoes.vozes ?? [vozInglesa],
    speak: fala => {
      if (opcoes.erroSintese) throw new Error('Síntese falhou');
      falas.push(fala);
    },
    cancel() { this.cancelamentos++; }
  });
  substituir(t, globalThis, 'speechSynthesis', opcoes.semSintese ? undefined : sintetizador);
  substituir(t, globalThis, 'SpeechSynthesisUtterance', opcoes.semFala ? undefined : class {
    constructor(texto) {
      if (opcoes.erroNovaFala) throw new Error('Fala indisponível');
      this.text = texto;
    }
  });
  substituir(t, globalThis, 'OfflineAudioContext', class {
    constructor(...args) { contextos.push(args); }
    async decodeAudioData(bytes) {
      decodificacoes.push(Buffer.from(bytes));
      return opcoes.decoder ? opcoes.decoder(bytes) : pcm([.5, 0, -.5]);
    }
  });
  substituir(t, globalThis, 'fetch', async (destino, dados) => {
    pedidos.push({ destino, ...dados });
    return opcoes.fetch ? opcoes.fetch(dados) : resposta(dados.method ? { texto: frase } : aviso);
  });
  let chaves = 0;
  substituir(t, crypto, 'randomUUID', () => '00000000-0000-4000-a000-' + String(++chaves).padStart(12, '0'));

  const tela = {
    raiz, doc, fora, fluxo, trilhas, gravadores, audios, blobs, revogados, falas, sintetizador,
    pedidos, decodificacoes, contextos,
    get permissoes() { return permissoes; },
    buscar: (texto, tag = 'BUTTON') => raiz.todos().find(el => el.tagName === tag && el.textContent === texto),
    status: () => raiz.todos().find(el => el.atributos.get('role') === 'status').textContent,
    ocultar() {
      doc.hidden = true;
      doc.dispatchEvent(new Event('visibilitychange'));
    },
    mostrar() {
      doc.hidden = false;
      doc.dispatchEvent(new Event('visibilitychange'));
    }
  };
  tela.botao = texto => {
    const controle = tela.buscar(texto);
    assert.ok(controle, 'botão esperado: ' + texto);
    assert.equal(controle.type, 'button');
    return controle;
  };
  tela.clicar = async texto => {
    tela.botao(texto).click();
    await setImmediate();
  };
  t.after(pararAudio);
  return tela;
}

function montar(tela, opcoes = {}) {
  const eventos = [];
  const vida = new AbortController();
  const desmontar = montarVoz(tela.raiz, {
    conta: 'conta-sintetica', signal: vida.signal, avisoTexto: assunto,
    aoConfirmar: (...args) => eventos.push(args),
    aoEscrever: () => eventos.push(['escrever']),
    aoExpirar: () => eventos.push(['expirar']),
    aoEnsaio: () => eventos.push(['ensaio']),
    ...opcoes
  });
  return { eventos, vida, desmontar };
}

async function gravar(tela) {
  await tela.clicar('Gravar minha resposta');
  await tela.clicar('Parar gravação');
}

async function conferir(tela) {
  await gravar(tela);
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  return tela.raiz.todos().find(el => el.tagName === 'TEXTAREA');
}

test('MP3 toca nas duas velocidades e conclui só ao terminar', async t => {
  const tela = navegador(t);
  for (const [devagar, taxa] of [[false, 1], [true, .78]]) {
    let resolveu = false;
    const promessa = falar({ en: frase }, devagar, arquivo).then(resultado => {
      resolveu = true;
      return resultado;
    });
    const audio = tela.audios.at(-1);
    assert.equal(audio.src, arquivo);
    assert.equal(audio.playbackRate, taxa);
    assert.equal(audio.preservesPitch, true);
    await setImmediate();
    assert.equal(resolveu, false);
    audio.onended();
    assert.equal(await resultado(promessa), true);
    assert.equal(audio.pausas, 1);
    assert.equal(audio.recargas, 1);
    assert.equal(audio.src, undefined);
  }
  assert.deepEqual(tela.falas, []);
});

test('parar e substituir o MP3 impedem conclusão e fallback tardios', async t => {
  const toque = pendente();
  const tela = navegador(t, { tocar: () => toque.promise });
  const primeiro = falar({ en: frase }, false, arquivo);
  const atrasado = tela.audios[0].onended;
  const segundo = falar({ en: frase }, false, '/audio/0.mp3');
  assert.equal(tela.audios[0].pausas, 1);
  assert.equal(await resultado(primeiro), false);
  atrasado();
  assert.equal(tela.audios[0].pausas, 1);
  pararAudio();
  assert.equal(tela.audios[1].pausas, 1);
  toque.rejeitar(new Error('Play foi interrompido'));
  assert.equal(await resultado(segundo), false);
  assert.deepEqual(tela.falas, []);
});

test('síntese dinâmica seleciona voz inglesa local, respeita ritmo e espera o fim', async t => {
  const tela = navegador(t, { vozes: [
    { lang: 'en-GB', localService: false }, { lang: 'pt-BR', localService: true },
    { lang: 'eng', localService: true }, { lang: 'en', localService: 1 }, vozInglesa
  ] });
  let concluiu = false;
  const promessa = falar({ en: frase }, true).then(ok => {
    concluiu = true;
    return ok;
  });
  const [fala] = tela.falas;
  assert.equal(fala.voice, vozInglesa);
  assert.equal(fala.lang, 'en-GB');
  assert.equal(fala.text, frase);
  assert.equal(fala.rate, .78);
  await setImmediate();
  assert.equal(concluiu, false);
  fala.onend();
  assert.equal(await resultado(promessa), true);
  pararAudio();
  assert.equal(tela.sintetizador.cancelamentos, 0);
});

test('falta de voz local, APIs, erro ou texto vazio retorna falso', async t => {
  const esperados = [
    [{ semSintese: true }, frase], [{ semFala: true }, frase], [{ semFala: true, vozes: [] }, frase],
    [{ erroSintese: true }, frase],
    [{ erroNovaFala: true }, frase], [{}, '   '], [{}, undefined]
  ];
  for (const [opcoes, en] of esperados) await t.test(JSON.stringify(opcoes) + ' ' + String(en), async t => {
    const tela = navegador(t, opcoes);
    assert.equal(await resultado(falar({ en })), false);
    assert.deepEqual(tela.falas, []);
    assert.deepEqual(tela.audios, []);
  });
});

test('o primeiro clique aguarda voz inglesa local e resolve só ao terminar', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const vozes = [];
  const tela = navegador(t, { vozes });
  const atualizar = () => tela.sintetizador.dispatchEvent(new Event('voiceschanged'));
  atualizar();
  assert.deepEqual(tela.falas, []);
  const falas = falar({ en: frase }, true);
  let concluiu = false;
  falas.then(() => { concluiu = true; });
  vozes.push({ lang: 'en-GB', localService: false }, { lang: 'pt-BR', localService: true });
  atualizar();
  await setImmediate();
  assert.equal(concluiu, false);
  assert.deepEqual(tela.falas, []);
  vozes.push(vozInglesa);
  atualizar();
  atualizar();
  assert.equal(tela.falas.length, 1);
  const [fala] = tela.falas;
  assert.equal(fala.voice, vozInglesa);
  assert.equal(fala.rate, .78);
  t.mock.timers.tick(1_200);
  await setImmediate();
  assert.equal(concluiu, false);
  fala.onend();
  assert.equal(await resultado(falas), true);
});

test('a leitura após escutar voiceschanged cobre a carga na hora de assinar', async t => {
  const vozes = [];
  const tela = navegador(t, { vozes });
  const assinar = tela.sintetizador.addEventListener.bind(tela.sintetizador);
  tela.sintetizador.addEventListener = (...args) => {
    vozes.push(vozInglesa);
    tela.sintetizador.dispatchEvent(new Event('voiceschanged'));
    assinar(...args);
  };
  const promessa = falar({ en: frase });
  assert.equal(tela.falas.length, 1);
  tela.falas[0].onend();
  assert.equal(await resultado(promessa), true);
});

test('cancelar, substituir ou expirar a espera desliga a escuta sem sintetizar tarde', async t => {
  for (const fim of ['cancelar', 'substituir', 'gravar', 'expirar']) await t.test(fim, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const tela = navegador(t);
    const vozes = [{ lang: 'en-GB', localService: false }, { lang: 'pt-BR', localService: true }];
    let leituras = 0;
    tela.sintetizador.getVoices = () => {
      leituras++;
      return vozes;
    };
    let concluiu = false;
    const promessa = falar({ en: frase }).then(ok => {
      concluiu = true;
      return ok;
    });
    t.mock.timers.tick(1_199);
    await setImmediate();
    assert.equal(concluiu, false);
    assert.deepEqual(tela.falas, []);
    let sucessora;
    const fluxo = montar(tela);
    if (fim === 'cancelar') pararAudio();
    if (fim === 'substituir') sucessora = falar({ en: frase }, false, arquivo);
    if (fim === 'gravar') await tela.clicar('Gravar minha resposta');
    if (fim === 'expirar') t.mock.timers.tick(1);
    assert.equal(await resultado(promessa), false);
    const leiturasDuranteEspera = leituras;
    vozes.push(vozInglesa);
    tela.sintetizador.dispatchEvent(new Event('voiceschanged'));
    assert.equal(leituras, leiturasDuranteEspera);
    assert.deepEqual(tela.falas, []);
    assert.equal(tela.sintetizador.cancelamentos, 0);
    if (sucessora) {
      tela.audios[0].onended();
      assert.equal(await resultado(sucessora), true);
    }
    fluxo.desmontar();
  });
});

test('erro de MP3 recupera com síntese local sem pedir URLs externas', async t => {
  const tela = navegador(t);
  const recuperada = falar({ en: frase }, false, arquivo);
  tela.audios[0].onerror();
  await setImmediate();
  tela.falas[0].onend();
  assert.equal(await resultado(recuperada), true);

  const invalida = falar({ en: frase }, false, 'https://example.test/fala.mp3');
  assert.equal(tela.audios.length, 1);
  tela.falas[1].onerror();
  assert.equal(await resultado(invalida), false);
});

test('falha síncrona ou rejeição do player recupera sem exceção', async t => {
  for (const opcoes of [
    { erroCriarAudio: true },
    { tocar: () => { throw new Error('Falha do player'); } },
    { tocar: () => Promise.reject(new Error('Reproduzir falhou')) }
  ]) await t.test(Object.keys(opcoes)[0], async t => {
    const tela = navegador(t, { ...opcoes, semSintese: true });
    assert.equal(await resultado(falar({ en: frase }, false, arquivo)), false);
    if (tela.audios.length) assert.equal(tela.audios[0].pausas, 1);
  });
});

test('parar cancela a síntese imediatamente', async t => {
  const tela = navegador(t);
  const pendente = falar({ en: frase });
  pararAudio();
  assert.equal(tela.sintetizador.cancelamentos, 1);
  assert.equal(tela.falas[0].onend, null);
  assert.equal(await resultado(pendente), false);
});

test('montagem mantém foco e a escuta anterior; ensaio nunca envia', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tela = navegador(t);
  const fala = falar({ en: frase }, false, arquivo);
  const fluxo = montar(tela, { rotulo: 'Gravar outra fala' });
  assert.ok(tela.doc.activeElement === tela.fora, 'foco esperado');
  assert.equal(tela.audios[0].pausas, 0);
  assert.deepEqual(tela.gravadores, []);
  assert.deepEqual(tela.pedidos, []);
  await tela.clicar('Gravar outra fala');
  assert.equal(await resultado(fala), false);
  assert.equal(tela.status(), 'Gravando no aparelho');
  assert.ok(tela.doc.activeElement === tela.botao('Parar gravação'), 'foco esperado');
  assert.equal(tela.gravadores[0].mimeType, 'audio/webm;codecs=opus');
  assert.equal(tela.trilhas[0].paradas, 0);
  await tela.clicar('Parar gravação');
  assert.equal(tela.trilhas[0].paradas, 1);
  assert.equal(tela.gravadores[0].paradas, 1);
  assert.ok(tela.doc.activeElement === tela.botao('Ouvir minha gravação'), 'foco esperado');
  assert.deepEqual(tela.pedidos, []);
  assert.deepEqual(fluxo.eventos, []);
  const ouvir = tela.botao('Ouvir minha gravação');
  await tela.clicar('Ouvir minha gravação');
  assert.equal(tela.blobs[0].type, 'audio/webm;codecs=opus');
  assert.ok(tela.doc.activeElement === ouvir, 'foco esperado');
  assert.equal(tela.botao('Parar de ouvir'), ouvir);
  tela.audios[1].onended();
  await setImmediate();
  assert.equal(tela.botao('Ouvir minha gravação'), ouvir);
  assert.ok(tela.doc.activeElement === ouvir, 'foco esperado');
  assert.deepEqual(tela.revogados, ['blob:teste-1']);
  assert.equal(tela.status(), 'A gravação está só neste aparelho.');
  await tela.clicar('Concluir ensaio local');
  assert.deepEqual(fluxo.eventos, [['ensaio']]);
  assert.deepEqual(tela.pedidos, []);
  assert.ok(tela.doc.activeElement === tela.botao('Gravar outra fala'), 'foco esperado');
});

test('ensaio é opcional, o áudio local para sem perder foco e pode ser repetido', async t => {
  const tela = navegador(t);
  montar(tela, { aoEnsaio: undefined });
  await gravar(tela);
  assert.equal(tela.buscar('Concluir ensaio local'), undefined);
  const botao = tela.botao('Ouvir minha gravação');
  botao.click();
  const parou = tela.botao('Parar de ouvir');
  assert.equal(parou, botao);
  parou.click();
  assert.equal(tela.audios.length, 1);
  assert.equal(tela.audios[0].pausas, 1);
  await setImmediate();
  assert.ok(tela.doc.activeElement === botao, 'foco esperado');
  await tela.clicar('Ouvir minha gravação');
  assert.equal(tela.audios.length, 2);
  tela.audios[1].onerror();
  await setImmediate();
  assert.match(tela.status(), /Não consegui tocar/);
  assert.deepEqual(tela.revogados, ['blob:teste-1', 'blob:teste-2']);
  await tela.clicar('Descartar');
  assert.deepEqual(tela.pedidos, []);
});

test('captura MP4 no iOS e usa o tipo do trecho se o navegador escolher o formato', async t => {
  for (const [formatos, mimeType, tipo] of [
    [['audio/mp4;codecs=mp4a.40.2'], 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4;codecs=mp4a.40.2'],
    [['audio/mp4'], 'audio/mp4', 'audio/mp4'], [[], '', 'audio/webm']
  ]) await t.test(tipo, async t => {
    const tela = navegador(t, { formatos });
    montar(tela);
    await gravar(tela);
    await tela.clicar('Ouvir minha gravação');
    assert.equal(tela.gravadores[0].mimeType, mimeType);
    assert.equal(tela.blobs[0].type, tipo);
    await tela.clicar('Descartar');
  });
});

test('o limite desliga o microfone e guarda a gravação local', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tela = navegador(t);
  montar(tela);
  await tela.clicar('Gravar minha resposta');
  t.mock.timers.tick(29_999);
  assert.equal(tela.trilhas[0].paradas, 0);
  t.mock.timers.tick(1);
  assert.equal(tela.trilhas[0].paradas, 1);
  await setImmediate();
  tela.botao('Ouvir minha gravação');
  assert.deepEqual(tela.pedidos, []);
});

test('pedido de microfone negado orienta e permite escrever; API ausente não pede acesso', async t => {
  for (const nome of ['NotAllowedError', 'SecurityError', 'NotFoundError', 'sem API', 'sem gravador']) {
    await t.test(nome, async t => {
      const tela = navegador(t, {
        permissao: () => Promise.reject(new DOMException('Falha sintética', nome)),
        semApi: nome === 'sem API', semGravador: nome === 'sem gravador'
      });
      const { eventos } = montar(tela);
      await tela.clicar('Gravar minha resposta');
      if (nome === 'NotAllowedError' || nome === 'SecurityError') {
        assert.match(tela.status(), /microfone está bloqueado/);
        assert.ok(tela.buscar('Ver instruções', 'SUMMARY'));
      } else if (nome === 'NotFoundError') {
        assert.match(tela.status(), /Não consegui gravar/);
      } else {
        assert.match(tela.status(), /navegador não permite gravar/);
        assert.equal(tela.permissoes, 0);
      }
      await tela.clicar('Prefiro escrever');
      assert.deepEqual(eventos, [['escrever']]);
      assert.deepEqual(tela.pedidos, []);
    });
  }
});

test('erro de construção ou início libera o microfone; vazios voltam à gravação', async t => {
  for (const opcoes of [{ erroConstrutor: true }, { erroStart: true }, { vazio: true }]) {
    await t.test(Object.keys(opcoes)[0], async t => {
      const tela = navegador(t, opcoes);
      montar(tela);
      await tela.clicar('Gravar minha resposta');
      if (opcoes.vazio) await tela.clicar('Parar gravação');
      assert.equal(tela.trilhas[0].paradas, 1);
      assert.match(tela.status(), opcoes.vazio ? /ficou vazia/ : /Não consegui gravar/);
      assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
      tela.botao('Prefiro escrever');
      tela.botao('Gravar minha resposta');
    });
  }
});

test('erro do gravador e tentativa de stop que falha deixam saída para escrita', async t => {
  await t.test('evento de erro', async t => {
    const tela = navegador(t);
    montar(tela);
    await tela.clicar('Gravar minha resposta');
    const [gravador] = tela.gravadores;
    gravador.onerror();
    assert.match(tela.status(), /interrompida/);
    assert.equal(tela.trilhas[0].paradas, 1);
    assert.equal(gravador.paradas, 1);
    gravador.finalizar();
    assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
    tela.botao('Prefiro escrever');
  });
  await t.test('stop lança', async t => {
    const tela = navegador(t, { erroStop: true });
    montar(tela);
    await tela.clicar('Gravar minha resposta');
    await tela.clicar('Parar gravação');
    assert.match(tela.status(), /interrompida/);
    assert.equal(tela.trilhas[0].paradas, 1);
    tela.botao('Prefiro escrever');
  });
});

test('escolher escrita durante a captura descarta sem emitir resposta', async t => {
  const tela = navegador(t);
  const { eventos } = montar(tela);
  await tela.clicar('Gravar minha resposta');
  await tela.clicar('Parar e escrever');
  assert.equal(tela.trilhas[0].paradas, 1);
  assert.deepEqual(eventos, [['escrever']]);
  assert.deepEqual(tela.pedidos, []);
  assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
  tela.botao('Gravar minha resposta');
});

test('toque duplo não abre duas permissões e a concessão tardia é devolvida', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const espera = pendente();
  const tela = navegador(t, { permissao: () => espera.promise });
  const { eventos } = montar(tela);
  const gravar = tela.botao('Gravar minha resposta');
  gravar.click();
  gravar.onclick();
  assert.equal(tela.permissoes, 1);
  await tela.clicar('Cancelar');
  espera.resolver(tela.fluxo());
  await setImmediate();
  assert.equal(tela.trilhas[0].paradas, 1);
  assert.deepEqual(tela.gravadores, []);
  assert.deepEqual(eventos, []);
  tela.botao('Gravar minha resposta');
});

test('desmontagem, sessão abortada e ocultação descartam gravação ou pedido pendente', async t => {
  for (const modo of ['desmontar', 'abortar', 'ocultar', 'sair da página']) {
    await t.test(modo, async t => {
      const tela = navegador(t, { paradaManual: true });
      const fluxo = montar(tela);
      await tela.clicar('Gravar minha resposta');
      const [captura] = tela.gravadores;
      if (modo === 'desmontar') fluxo.desmontar();
      if (modo === 'abortar') fluxo.vida.abort();
      if (modo === 'ocultar') tela.ocultar();
      if (modo === 'sair da página') tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
      assert.equal(tela.trilhas[0].paradas, 1);
      assert.equal(captura.paradas, 1);
      captura.finalizar();
      assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
      assert.deepEqual(tela.pedidos, []);
      if (modo === 'ocultar' || modo === 'sair da página') {
        assert.match(tela.status(), /descartada/);
        tela.mostrar();
        await tela.clicar('Gravar minha resposta');
        assert.equal(tela.gravadores.length, 2);
        fluxo.desmontar();
        assert.equal(tela.trilhas[1].paradas, 1);
      } else {
        assert.equal(tela.raiz.filhos.length, 0);
      }
    });
  }
});

test('mudança de visibilidade sem ocultar preserva a captura', async t => {
  const tela = navegador(t);
  const { desmontar } = montar(tela);
  await tela.clicar('Gravar minha resposta');
  tela.mostrar();
  assert.equal(tela.trilhas[0].paradas, 0);
  desmontar();
});

test('permissão rejeitada depois de descartar não volta a abrir a interface', async t => {
  const espera = pendente();
  const tela = navegador(t, { permissao: () => espera.promise });
  montar(tela);
  await tela.clicar('Gravar minha resposta');
  await tela.clicar('Cancelar');
  espera.rejeitar(new DOMException('Permissão cancelada', 'NotAllowedError'));
  await setImmediate();
  assert.equal(tela.status(), '');
  tela.botao('Gravar minha resposta');
});

test('espera do último trecho pode ser descartada, numa parada assíncrona', async t => {
  const tela = navegador(t, { paradaManual: true });
  montar(tela);
  await tela.clicar('Gravar minha resposta');
  await tela.clicar('Parar gravação');
  assert.equal(tela.trilhas[0].paradas, 1);
  await tela.clicar('Cancelar');
  tela.gravadores[0].finalizar();
  assert.equal(tela.gravadores[0].tentativas, 1);
  assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
  tela.botao('Gravar minha resposta');
});

test('a pendência acompanha a tentativa até confirmar ou voltar ao início', async t => {
  const permissao = pendente();
  const metadados = pendente();
  const transcricao = pendente();
  const tela = navegador(t, {
    paradaManual: true, permissao: () => permissao.promise,
    fetch: ({ method }) => method === 'POST' ? transcricao.promise : metadados.promise
  });
  const { desmontar, eventos } = montar(tela);
  assert.equal(desmontar.pendente(), false, 'tela inicial');
  await tela.clicar('Gravar minha resposta');
  assert.equal(desmontar.pendente(), true, 'espera da permissão');
  permissao.resolver(tela.fluxo());
  await setImmediate();
  assert.equal(desmontar.pendente(), true, 'captura');
  await tela.clicar('Parar gravação');
  assert.equal(desmontar.pendente(), true, 'espera do último trecho');
  tela.gravadores[0].finalizar();
  assert.equal(desmontar.pendente(), true, 'ensaio local');
  await tela.clicar('Ver como transcrever');
  assert.equal(desmontar.pendente(), true, 'consulta do aviso');
  metadados.resolver(resposta(aviso));
  await setImmediate();
  assert.equal(desmontar.pendente(), true, 'aviso');
  await tela.clicar('Enviar áudio para transcrever');
  assert.equal(desmontar.pendente(), true, 'espera da transcrição');
  transcricao.resolver(resposta({ texto: frase }));
  await setImmediate();
  assert.equal(desmontar.pendente(), true, 'conferência da transcrição');
  await tela.clicar('Enviar resposta');
  assert.equal(desmontar.pendente(), false, 'confirmação');
  assert.deepEqual(eventos, [[frase, 'fala']]);
  await tela.clicar('Gravar minha resposta');
  assert.equal(desmontar.pendente(), true);
  await tela.clicar('Descartar gravação');
  assert.equal(desmontar.pendente(), false, 'descarte');
});

test('ocultar, desmontar e expirar limpam a pendência sem confirmar', async t => {
  for (const fim of ['ocultar', 'desmontar', 'abortar', 'expirar']) await t.test(fim, async t => {
    const tela = navegador(t, fim === 'expirar' ? { fetch: () => resposta(null, 401) } : {});
    const fluxo = montar(tela);
    await gravar(tela);
    assert.equal(fluxo.desmontar.pendente(), true);
    if (fim === 'ocultar') tela.ocultar();
    if (fim === 'desmontar') fluxo.desmontar();
    if (fim === 'abortar') fluxo.vida.abort();
    if (fim === 'expirar') await tela.clicar('Ver como transcrever');
    assert.equal(fluxo.desmontar.pendente(), false);
    assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
    assert.deepEqual(fluxo.eventos, fim === 'expirar' ? [['expirar']] : []);
    if (fim === 'ocultar') {
      tela.mostrar();
      assert.equal(fluxo.desmontar.pendente(), false);
      tela.botao('Gravar minha resposta');
    }
  });
});

test('aviso antecede POST explícito e texto só sai após confirmação explícita', async t => {
  const tela = navegador(t);
  const { eventos } = montar(tela);
  await gravar(tela);
  assert.deepEqual(tela.pedidos, []);
  assert.deepEqual(eventos, []);
  await tela.clicar('Ver como transcrever');
  assert.equal(tela.pedidos.length, 1);
  assert.equal(tela.pedidos[0].destino, '/api/transcricao');
  assert.equal(tela.pedidos[0].method, undefined);
  assert.equal(tela.pedidos[0].body, undefined);
  assert.equal(tela.pedidos[0].cache, 'no-store');
  assert.ok(tela.buscar('Processador', 'DT'));
  assert.ok(tela.buscar(aviso.processador, 'DD'));
  assert.ok(tela.buscar(aviso.finalidade, 'DD'));
  assert.ok(tela.buscar(aviso.retencao, 'DD'));
  assert.ok(tela.buscar(aviso.versaoAviso, 'DD'));
  assert.ok(tela.doc.activeElement === tela.botao('Voltar à gravação'), 'foco esperado');
  assert.deepEqual(tela.decodificacoes, []);
  const enviarAudio = tela.botao('Enviar áudio para transcrever');
  enviarAudio.click();
  enviarAudio.onclick();
  await setImmediate();
  assert.equal(tela.pedidos.length, 2);
  const envio = tela.pedidos[1];
  assert.equal(envio.method, 'POST');
  assert.equal(envio.destino, '/api/transcricao');
  assert.equal(envio.redirect, 'error');
  assert.deepEqual(envio.headers, {
    'Content-Type': 'audio/wav', 'Idempotency-Key': '00000000-0000-4000-a000-000000000001',
    'X-Charles-Conta': 'conta-sintetica', 'X-Charles-Aviso': aviso.versaoAviso
  });
  assert.equal(envio.body.type, 'audio/wav');
  assert.equal(tela.decodificacoes[0].toString(), 'áudio sintético');
  assert.deepEqual(eventos, []);
  const campo = tela.doc.activeElement;
  assert.equal(campo.tagName, 'TEXTAREA');
  assert.equal(campo.value, frase);
  assert.equal(campo.readOnly, true);
  assert.equal(campo.pai.textContent, 'Sua resposta');
  assert.ok(tela.buscar(assunto, 'P'));
  const enviarTexto = tela.botao('Enviar resposta');
  enviarTexto.click();
  enviarTexto.onclick();
  assert.deepEqual(eventos, [[frase, 'fala']]);
  assert.equal(tela.pedidos.length, 2);
  tela.botao('Gravar minha resposta');
});

test('copiarTexto distingue a transcrição e entrega o texto para preencher a resposta', async t => {
  const tela = navegador(t);
  const respostaLivre = tela.doc.createElement('textarea');
  tela.raiz.append(respostaLivre);
  const eventos = [];
  const { desmontar } = montar(tela, {
    copiarTexto: true,
    aoConfirmar(texto, modo) {
      assert.equal(desmontar.pendente(), false);
      respostaLivre.value = texto;
      respostaLivre.focus();
      eventos.push(modo);
    }
  });
  await gravar(tela);
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  const transcricao = tela.doc.activeElement;
  assert.equal(transcricao.pai.textContent, 'Sua transcrição');
  assert.equal(tela.buscar('Enviar resposta'), undefined);
  assert.equal(respostaLivre.value, undefined);
  assert.deepEqual(eventos, []);
  await tela.clicar('Editar texto');
  transcricao.value = 'Could I have a window seat?';
  transcricao.oninput();
  await tela.clicar('Usar este texto');
  assert.equal(respostaLivre.value, transcricao.value);
  assert.equal(tela.doc.activeElement, respostaLivre);
  assert.deepEqual(eventos, ['editada']);
  assert.deepEqual(tela.pedidos.map(pedido => [pedido.destino, pedido.method]), [
    ['/api/transcricao', undefined], ['/api/transcricao', 'POST']
  ]);
});

test('aviso incompleto ou inválido só deixa ensaiar e escrever', async t => {
  for (const variacao of [
    null, { ativo: false }, { ativo: 'true' }, { maxMs: 60_000 }, { processador: '' },
    { finalidade: '   ' }, { retencao: null }, { versaoAviso: 1 }
  ]) await t.test(JSON.stringify(variacao), async t => {
    const tela = navegador(t, { fetch: () => resposta(variacao && { ...aviso, ...variacao }) });
    const { eventos } = montar(tela);
    await gravar(tela);
    await tela.clicar('Ver como transcrever');
    assert.match(tela.status(), /A transcrição está indisponível/);
    assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
    assert.equal(tela.pedidos.length, 1);
    assert.equal(tela.pedidos[0].method, undefined);
    tela.botao('Ouvir minha gravação');
    tela.botao('Prefiro escrever');
    await tela.clicar('Concluir ensaio local');
    assert.deepEqual(eventos, [['ensaio']]);
  });
});

test('conta ausente impede autorização para enviar a gravação', async t => {
  const tela = navegador(t);
  montar(tela, { conta: '' });
  await gravar(tela);
  await tela.clicar('Ver como transcrever');
  assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
  assert.equal(tela.pedidos.length, 1);
});

test('cancelar o aviso retorna à mesma gravação sem transmitir', async t => {
  const tela = navegador(t);
  montar(tela);
  await gravar(tela);
  await tela.clicar('Ver como transcrever');
  const envioAntigo = tela.botao('Enviar áudio para transcrever');
  await tela.clicar('Voltar à gravação');
  envioAntigo.onclick();
  await tela.clicar('Ouvir minha gravação');
  assert.match(await tela.blobs[0].text(), /sintético/);
  assert.equal(tela.pedidos.length, 1);
  assert.deepEqual(tela.decodificacoes, []);
  await tela.clicar('Descartar');
});

test('edição humana libera o campo, bloqueia vazio e preserva a marca ao reverter', async t => {
  const tela = navegador(t);
  const { eventos } = montar(tela, { avisoTexto: '' });
  const campo = await conferir(tela);
  assert.equal(tela.buscar(assunto, 'P'), undefined);
  await tela.clicar('Editar texto');
  assert.ok(tela.doc.activeElement === campo, 'foco esperado');
  assert.equal(campo.readOnly, false);
  assert.equal(tela.buscar('Editar texto'), undefined);
  campo.value = '  ';
  campo.oninput();
  const confirmar = tela.botao('Enviar resposta');
  assert.equal(confirmar.disabled, true);
  confirmar.onclick();
  assert.deepEqual(eventos, []);
  campo.value = ' ' + frase + ' ';
  campo.oninput();
  assert.equal(confirmar.disabled, false);
  await tela.clicar('Enviar resposta');
  assert.deepEqual(eventos, [[frase, 'editada']]);
});

test('edição envia o texto humano; regravar invalida a confirmação antiga', async t => {
  const tela = navegador(t);
  const { eventos } = montar(tela);
  let campo = await conferir(tela);
  const confirmarAntigo = tela.botao('Enviar resposta');
  await tela.clicar('Editar texto');
  campo.value = 'Could we sit near the front?';
  campo.oninput();
  await tela.clicar('Gravar de novo');
  confirmarAntigo.onclick();
  assert.deepEqual(eventos, []);
  await tela.clicar('Parar gravação');
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  campo = tela.doc.activeElement;
  assert.equal(campo.value, frase);
  await tela.clicar('Editar texto');
  campo.value = 'I prefer a window seat.';
  campo.oninput();
  await tela.clicar('Enviar resposta');
  assert.deepEqual(eventos, [['I prefer a window seat.', 'editada']]);
  assert.notEqual(tela.pedidos[1].headers['Idempotency-Key'], tela.pedidos[3].headers['Idempotency-Key']);
});

test('falha HTTP ou rede permite recuperação com o mesmo WAV e a mesma chave', async t => {
  for (const erroRede of [false, true]) await t.test(erroRede ? 'rede' : 'HTTP', async t => {
    let uploads = 0;
    const tela = navegador(t, { fetch(dados) {
      if (!dados.method) return resposta(aviso);
      if (++uploads === 1) {
        if (erroRede) throw new TypeError('Falha sintética de rede');
        return resposta({ texto: 'Este erro não é uma resposta' }, 503);
      }
      return resposta({ texto: frase });
    } });
    const { eventos } = montar(tela);
    assert.equal(await conferir(tela), undefined);
    assert.match(tela.status(), /Não consegui transcrever/);
    tela.botao('Ouvir minha gravação');
    tela.botao('Prefiro escrever');
    await tela.clicar('Ver como transcrever');
    await tela.clicar('Enviar áudio para transcrever');
    assert.equal(tela.pedidos[1].body, tela.pedidos[3].body);
    assert.equal(tela.pedidos[1].headers['Idempotency-Key'], tela.pedidos[3].headers['Idempotency-Key']);
    assert.equal(tela.doc.activeElement.value, frase);
    assert.deepEqual(eventos, []);
  });
});

test('silêncio, mídia ilegível ou transcrição vazia não confirmam', async t => {
  for (const [nome, opcoes, mensagem, pedidos] of [
    ['silêncio', { decoder: () => pcm([-.005, .005]) }, /áudio ficou muito baixo/, 1],
    ['mídia ilegível', { decoder: () => Promise.reject(new Error('Contêiner inválido')) }, /Não consegui transcrever/, 1],
    ['texto vazio', { fetch: ({ method }) => resposta(method ? { texto: '  ' } : aviso) }, /Não apareceu texto/, 2],
    ['texto inválido', { fetch: ({ method }) => resposta(method ? { texto: 42 } : aviso) }, /Não apareceu texto/, 2],
    ['resposta sem objeto', { fetch: ({ method }) => resposta(method ? null : aviso) }, /Não apareceu texto/, 2]
  ]) await t.test(nome, async t => {
    const tela = navegador(t, opcoes);
    const { eventos } = montar(tela);
    assert.equal(await conferir(tela), undefined);
    assert.match(tela.status(), mensagem);
    assert.equal(tela.pedidos.length, pedidos);
    assert.equal(tela.buscar('Enviar resposta'), undefined);
    assert.deepEqual(eventos, []);
    tela.botao('Ouvir minha gravação');
    tela.botao('Prefiro escrever');
  });
});

test('resposta 401 ou 403 limpa e comunica expiração sem confirmar', async t => {
  for (const [codigo, naEtapa] of [[401, 'GET'], [403, 'POST']]) await t.test(naEtapa, async t => {
    const tela = navegador(t, { fetch: ({ method = 'GET' }) =>
      method === naEtapa ? resposta({ texto: frase }, codigo) : resposta(aviso) });
    const { eventos } = montar(tela);
    await gravar(tela);
    await tela.clicar('Ver como transcrever');
    if (naEtapa === 'POST') await tela.clicar('Enviar áudio para transcrever');
    assert.deepEqual(eventos, [['expirar']]);
    assert.equal(tela.buscar('Enviar resposta'), undefined);
    assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
    tela.botao('Gravar minha resposta');
  });
});

test('anular GET ou POST durante a espera ignora resposta tardia e não retoma envios', async t => {
  for (const modo of ['GET', 'POST', 'JSON', 'HTTP 401']) await t.test(modo, async t => {
    const espera = pendente();
    const tela = navegador(t, { fetch: ({ method }) => {
      if (modo === 'GET' || modo === 'HTTP 401') return espera.promise;
      if (!method) return resposta(aviso);
      return modo === 'POST' ? espera.promise : { ...resposta(null), json: () => espera.promise };
    } });
    const { eventos } = montar(tela);
    await gravar(tela);
    await tela.clicar('Ver como transcrever');
    if (modo === 'POST' || modo === 'JSON') await tela.clicar('Enviar áudio para transcrever');
    const pedido = tela.pedidos.at(-1);
    assert.equal(pedido.signal.aborted, false);
    await tela.clicar('Cancelar');
    assert.equal(pedido.signal.aborted, true);
    const dados = modo === 'GET' ? resposta(aviso) : modo === 'HTTP 401' ? resposta({}, 401)
      : modo === 'POST' ? resposta({ texto: frase }) : { texto: frase };
    espera.resolver(dados);
    await setImmediate();
    assert.equal(tela.status(), '');
    tela.botao('Gravar minha resposta');
    assert.equal(tela.buscar('Enviar resposta'), undefined);
    assert.deepEqual(eventos, []);
  });
});

test('ocultar durante conversão não envia áudio e a tentativa seguinte continua', async t => {
  const espera = pendente();
  const tela = navegador(t, { decoder: () => espera.promise });
  const { eventos } = montar(tela);
  await gravar(tela);
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  assert.equal(tela.decodificacoes.length, 1);
  tela.ocultar();
  espera.resolver(pcm([.2]));
  await setImmediate();
  assert.equal(tela.pedidos.length, 1);
  assert.deepEqual(eventos, []);
  tela.mostrar();
  await conferir(tela);
  assert.equal(tela.pedidos.length, 3);
});

test('prazo da requisição aborta rede lenta sem descartar opções locais', async t => {
  const tempo = new AbortController();
  const espera = pendente();
  const prazos = [];
  substituir(t, AbortSignal, 'timeout', ms => {
    prazos.push(ms);
    return tempo.signal;
  });
  const tela = navegador(t, { fetch: () => espera.promise });
  montar(tela);
  await gravar(tela);
  await tela.clicar('Ver como transcrever');
  assert.deepEqual(prazos, [30_000]);
  tempo.abort(new DOMException('Prazo expirou', 'TimeoutError'));
  assert.equal(tela.pedidos[0].signal.aborted, true);
  espera.resolver(resposta(aviso));
  await setImmediate();
  assert.match(tela.status(), /Não consegui transcrever/);
  tela.botao('Ouvir minha gravação');
  assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
});

test('desmontar elimina os controles e a transcrição, inclusive com sinal já abortado', async t => {
  const tela = navegador(t);
  const { desmontar, eventos } = montar(tela);
  await conferir(tela);
  const antigo = tela.botao('Enviar resposta');
  const painel = tela.raiz.filhos[0];
  desmontar();
  desmontar();
  antigo.onclick();
  assert.deepEqual(eventos, []);
  assert.equal(painel.contains(antigo), false);
  const abortado = AbortSignal.abort();
  montar(tela, { signal: abortado });
  assert.equal(tela.raiz.filhos.length, 0);
});

test('codificação WAV PCM produz cabeçalho mono, 16 kHz, 16 bits e amostras LE', async t => {
  const tela = navegador(t, { decoder: () => pcm([1, -1, .5, 1.3, -1.3], [0, -1, -.5, 1.3, -1.3]) });
  const wav = await converterWav(new Blob(['teste']), new AbortController().signal);
  assert.equal(wav.type, 'audio/wav');
  const bytes = Buffer.from(await wav.arrayBuffer());
  assert.deepEqual(tela.contextos, [[1, 1, 16_000]]);
  assert.equal(tela.decodificacoes[0].toString(), 'teste');
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt32LE(4), 46);
  assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(bytes.readUInt32LE(16), 16);
  assert.equal(bytes.readUInt16LE(20), 1);
  assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), 16_000);
  assert.equal(bytes.readUInt32LE(28), 32_000);
  assert.equal(bytes.readUInt16LE(32), 2);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.toString('ascii', 36, 40), 'data');
  assert.equal(bytes.readUInt32LE(40), 10);
  assert.deepEqual([44, 46, 48, 50, 52].map(i => bytes.readInt16LE(i)), [16_383, -32_768, 0, 32_767, -32_768]);
});

test('WAV nunca passa de 30 segundos e considera silêncio após baixar para mono', async t => {
  const longo = new Float32Array(480_016).fill(.02);
  const tela = navegador(t, { decoder: () => pcm(longo) });
  const wav = await converterWav(new Blob(), new AbortController().signal);
  assert.equal(wav.size, 960_044);
  assert.equal(Buffer.from(await wav.arrayBuffer()).readUInt32LE(40), 960_000);
  assert.equal(tela.decodificacoes.length, 1);
  await t.test('canais em oposição e zero quadros', async t => {
    for (const ondas of [pcm([.5], [-.5]), pcm([])]) await t.test(String(ondas.length), async t => {
      navegador(t, { decoder: () => ondas });
      assert.equal(await converterWav(new Blob(), new AbortController().signal), null);
    });
  });
});

test('WAV desiste antes do decode ou depois de uma operação atrasada', async t => {
  const espera = pendente();
  const tela = navegador(t, { decoder: bytes => new TextDecoder().decode(bytes) === 'antes' ? pcm([.1]) : espera.promise });
  const sinal = new AbortController();
  const pronto = converterWav(new Blob(['antes']), AbortSignal.abort());
  await assert.rejects(pronto, { name: 'AbortError' });
  assert.equal(tela.decodificacoes.length, 0);
  const atrasado = converterWav(new Blob(['depois']), sinal.signal);
  await setImmediate();
  sinal.abort();
  espera.resolver(pcm([.1]));
  await assert.rejects(atrasado, { name: 'AbortError' });
});

test('a tentativa descartada desliga a escuta e o retorno da aba não restaura áudio', async t => {
  const tela = navegador(t);
  montar(tela);
  tela.ocultar();
  assert.equal(tela.status(), '');
  tela.mostrar();
  await gravar(tela);
  await tela.clicar('Ouvir minha gravação');
  assert.equal(tela.audios[0].pausas, 0);
  tela.ocultar();
  assert.equal(tela.audios[0].pausas, 1);
  await setImmediate();
  assert.match(tela.status(), /descartada/);
  assert.deepEqual(tela.revogados, ['blob:teste-1']);
  assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
  tela.mostrar();
  tela.botao('Gravar minha resposta');
});

test('se o microfone encerra antes do toque em parar, chega o último trecho sem nova parada', async t => {
  const tela = navegador(t, { paradaManual: true, erroStop: true });
  montar(tela);
  await tela.clicar('Gravar minha resposta');
  const [captura] = tela.gravadores;
  captura.state = 'inactive';
  await tela.clicar('Parar gravação');
  assert.match(tela.status(), /Preparando/);
  assert.equal(tela.trilhas[0].paradas, 1);
  captura.finalizar();
  tela.botao('Ouvir minha gravação');
});

test('cancelar o áudio WAV já convertido ainda impede iniciar o envio', async t => {
  const tela = navegador(t);
  montar(tela);
  await gravar(tela);
  await tela.clicar('Ver como transcrever');

  const nativo = AbortSignal.prototype.throwIfAborted;
  let verificacoes = 0;
  substituir(t, AbortSignal.prototype, 'throwIfAborted', function () {
    nativo.call(this);
    if (++verificacoes === 2) queueMicrotask(() => tela.botao('Cancelar').onclick());
  });
  await tela.clicar('Enviar áudio para transcrever');
  assert.equal(tela.pedidos.length, 1);
  assert.equal(tela.status(), '');
  tela.botao('Gravar minha resposta');
});

test('cancelar e parar removem toda ação de uma captura antiga', async t => {
  const tela = navegador(t, { paradaManual: true });
  montar(tela);
  for (const acao of ['Descartar gravação', 'Parar gravação']) {
    await tela.clicar('Gravar minha resposta');
    const captura = tela.gravadores.at(-1);
    await tela.clicar(acao);
    captura.finalizar();
    assert.equal(captura.onstop, null);
    assert.equal(captura.ondataavailable, null);
    assert.equal(captura.onerror, null);
  }
});

test('a parada manual e o descarte removem o temporizador da captura', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tela = navegador(t, { paradaManual: true });
  montar(tela);
  await tela.clicar('Gravar minha resposta');
  await tela.clicar('Parar gravação');
  const cancelar = tela.botao('Cancelar');
  t.mock.timers.tick(30_000);
  assert.ok(tela.botao('Cancelar') === cancelar, 'a espera não muda ao passar o limite');
  await tela.clicar('Cancelar');

  await tela.clicar('Gravar minha resposta');
  await tela.clicar('Descartar gravação');
  t.mock.timers.tick(30_000);
  assert.equal(tela.status(), '');
  tela.botao('Gravar minha resposta');
});
