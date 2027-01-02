import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { falar, montarVoz, pararAudio } from '../public/voz.js';
import { montarRetornoOral } from '../public/retorno-oral.js';
import { simularRelogio } from './support/relogio.mjs';

const frase = 'Could I have an aisle seat?';
const arquivo = '/audio/cenas/aeroporto-abertura.mp3';
const vozInglesa = { localService: true, lang: 'en-GB' };
const assunto = 'O processador de texto recebe a frase confirmada.';
const aviso = {
  ativo: true, processador: 'Processador de teste', finalidade: 'Transcrever a fala de teste',
  retencao: 'Até um dia', versaoAviso: 'aviso-de-teste-1', maxMs: 30_000
};

class Elemento extends EventTarget {
  constructor(tag, doc) {
    super();
    this.tagName = tag.toUpperCase();
    // Fora da impressão: uma comparação que falha percorreria a árvore sem fim.
    Object.defineProperties(this, {
      ownerDocument: { value: doc },
      pai: { value: null, writable: true }
    });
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
  prepend(filho) { this.append(filho); this.filhos.unshift(this.filhos.pop()); }
  querySelector(seletor) {
    return this.todos().find(el => seletor.startsWith('.') ? el.className?.split(' ').includes(seletor.slice(1))
      : el.tagName === seletor.toUpperCase());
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
  removeAttribute(nome) { this.atributos.delete(nome); }
  focus() { this.ownerDocument.activeElement = this; }
  scrollIntoView(opcoes) { this.rolagem = opcoes; }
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
  doc.createElementNS = (_, tag) => Object.assign(new Elemento(tag, doc), { textContent: '' });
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
    return opcoes.fetch ? opcoes.fetch(dados, destino) : resposta(dados.method ? { texto: frase } : aviso);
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
  assert.equal(tela.audios[0].src, undefined);
  assert.equal(tela.audios[0].recargas, 1);
  assert.equal(await resultado(primeiro), false);
  atrasado();
  assert.equal(tela.audios[0].pausas, 1);
  pararAudio();
  assert.equal(tela.audios[1].pausas, 1);
  assert.equal(tela.audios[1].src, undefined);
  assert.equal(tela.audios[1].recargas, 1);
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
  assert.equal(tela.botao('Parar gravação').className, 'principal voz-parar');
  assert.equal(tela.gravadores[0].mimeType, 'audio/webm;codecs=opus');
  assert.equal(tela.trilhas[0].paradas, 0);
  await tela.clicar('Parar gravação');
  assert.equal(tela.trilhas[0].paradas, 1);
  assert.equal(tela.gravadores[0].paradas, 1);
  assert.equal(tela.buscar('Quer se ouvir?', 'H2'), undefined);
  assert.equal(tela.status(), 'A gravação está só neste aparelho.');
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
  await tela.clicar('Só praticar, sem enviar');
  assert.deepEqual(fluxo.eventos, [['ensaio']]);
  assert.deepEqual(tela.pedidos, []);
  assert.ok(tela.doc.activeElement === tela.botao('Gravar outra fala'), 'foco esperado');
});

test('ensaio é opcional, o áudio local para sem perder foco e pode ser repetido', async t => {
  const tela = navegador(t);
  montar(tela, { aoEnsaio: undefined });
  await gravar(tela);
  assert.equal(tela.buscar('Só praticar, sem enviar'), undefined);
  const botao = tela.botao('Ouvir minha gravação');
  botao.click();
  const parou = tela.botao('Parar de ouvir');
  assert.equal(parou, botao);
  assert.equal(botao.filhos[0].tagName, 'SVG', 'o ícone fica ao trocar o rótulo');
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

// Medidas de uma janela de 390 × 720 com “Sua vez” no meio da página. Fora do painel, o botão não tem medida.
function comResposta(t, tela, opcoes) {
  const janela = Object.assign(tela.doc.defaultView, {
    innerHeight: 720, scrollY: 0, scrollTo(_, topo) { rolagens.push(topo); this.scrollY = topo; }
  });
  const rolagens = [], focos = [];
  const posicoes = { 'Sua vez': [500, 530], 'Ver como transcrever': [860, 900] };
  substituir(t, Elemento.prototype, 'getBoundingClientRect', function () {
    const lugar = posicoes[this.textContent] || posicoes[this.className] || posicoes[this.tagName];
    const [topo, base] = tela.raiz.contains(this) && lugar || [0, 0];
    return { top: topo - janela.scrollY, bottom: base - janela.scrollY };
  });
  substituir(t, Elemento.prototype, 'focus', function (...args) {
    focos.push([this.textContent, ...args]);
    this.ownerDocument.activeElement = this;
  });
  const suaVez = Object.assign(tela.doc.createElement('h2'), { textContent: 'Sua vez' });
  tela.raiz.append(suaVez);
  return { ...montar(tela, { suaVez, ...opcoes }), janela, rolagens, focos, posicoes };
}
const painelDaVoz = tela => tela.raiz.todos().find(el => el.tagName === 'SECTION').filhos[1].filhos;
const esboco = el => [el.tagName, el.className ?? '', el.tagName === 'DIV' ? el.filhos.map(esboco) : el.textContent];
const ouvirPronta = ['BUTTON', 'principal', 'Ouvir minha gravação'];
const repetir = [['BUTTON', 'apoio', 'Gravar de novo'], ['BUTTON', 'simples', 'Descartar']];
const praticar = ['BUTTON', 'apoio', 'Só praticar, sem enviar'];
const verComo = ['BUTTON', 'apoio', 'Ver como transcrever'];
const escreverPronta = ['BUTTON', 'apoio voz-escrever', 'Prefiro escrever'];

test('na vez de responder, a gravação pronta dá nome ao caminho até o Charles', async t => {
  for (const [caso, opcoes, seguinte] of [
    ['na conversa guiada', {}, [praticar]], ['na prática livre', { aoEnsaio: undefined }, []]
  ]) await t.test(caso, async t => {
    const tela = navegador(t);
    const { eventos } = comResposta(t, tela, opcoes);
    await gravar(tela);
    assert.equal(tela.status(), 'A gravação está só neste aparelho.');
    assert.deepEqual(painelDaVoz(tela).map(esboco), [
      ouvirPronta,
      ['DIV', 'voz-atalhos', repetir],
      ['DIV', 'voz-responder', [['H3', '', 'Responder ao Charles'],
        ['P', '', 'Para usar sua voz, confira antes como o áudio será enviado.'], verComo]],
      ...seguinte,
      escreverPronta
    ]);
    if (!seguinte.length) return;
    await tela.clicar('Só praticar, sem enviar');
    assert.deepEqual(eventos, [['ensaio']]);
    assert.deepEqual(tela.pedidos, []);
  });
});

test('a página se move até “Sua vez” e “Ver como transcrever” caberem em toda chegada à gravação pronta', async t => {
  let falha = false, oferecido = aviso;
  const tela = navegador(t, { fetch({ method }) {
    if (falha) throw new TypeError('Falha sintética de rede');
    return resposta(method ? {} : oferecido, method ? 503 : 200);
  } });
  const { janela, rolagens, focos, posicoes } = comResposta(t, tela);
  const recado = 'Confira como o áudio será usado antes de enviar.';
  const chegou = (caso, alvo = 192) => {
    assert.deepEqual(rolagens.splice(0), [alvo], caso);
    assert.deepEqual(focos.at(-1), ['Ouvir minha gravação', { preventScroll: true }], caso);
    janela.scrollY = 0;
  };
  await gravar(tela);
  chegou('ao parar');
  Object.assign(posicoes, { [recado]: [400, 420], 'Voltar à gravação': [880, 920] });
  await tela.clicar('Ver como transcrever');
  assert.deepEqual(rolagens.splice(0), [212], 'o aviso rola até “Voltar à gravação” caber');
  assert.deepEqual(focos.at(-1)[1], { preventScroll: true }, 'no aviso, só a regra move a página');
  // As chegadas seguintes olham só a gravação pronta: sem medida no recado, o aviso não move a página.
  delete posicoes[recado];
  janela.scrollY = 0;
  await tela.clicar('Voltar à gravação');
  chegou('ao voltar do aviso');
  falha = true;
  await tela.clicar('Ver como transcrever');
  assert.match(tela.status(), /Não consegui consultar o aviso/);
  chegou('depois de uma falha na consulta');
  janela.scrollY = 600;
  await tela.clicar('Ver como transcrever');
  chegou('depois de uma falha na consulta, com “Sua vez” acima da janela', 492);
  falha = false;
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  assert.match(tela.status(), /indisponível agora/);
  chegou('depois de uma falha no envio');
  janela.scrollY = 400;
  await tela.clicar('Gravar de novo');
  await tela.clicar('Parar gravação');
  assert.deepEqual(rolagens, [], 'com o trecho à vista a página não se move');
  await tela.clicar('Ver como transcrever');
  janela.scrollY = 600;
  await tela.clicar('Voltar à gravação');
  chegou('ao voltar do aviso com “Sua vez” acima da janela', 492);
  oferecido = avisosComAnalise;
  await tela.clicar('Ver como transcrever');
  tela.botao(enviarAnalise);
  await tela.clicar('Voltar à gravação');
  chegou('ao voltar do aviso com análise de clareza');
  await tela.clicar('Ver como transcrever');
  janela.scrollY = 600;
  await tela.clicar('Voltar à gravação');
  chegou('ao voltar do aviso com análise de clareza e “Sua vez” acima da janela', 492);
});

test('o tema, o ensaio da dica e a tela sem transcrição ficam sem o bloco e sem a rolagem', async t => {
  await t.test('tema', async t => {
    const tela = navegador(t);
    const { rolagens, focos } = comResposta(t, tela, { suaVez: undefined, aoEnsaio: undefined });
    await gravar(tela);
    assert.deepEqual(painelDaVoz(tela).map(esboco), [ouvirPronta, ['DIV', 'voz-atalhos', repetir], verComo, escreverPronta]);
    assert.deepEqual([rolagens, focos.at(-1).filter(Boolean)], [[], ['Ouvir minha gravação']]);
  });
  await t.test('ensaio da dica', async t => {
    const tela = navegador(t);
    const { rolagens, focos } = comResposta(t, tela, { suaVez: undefined, somenteEnsaio: true });
    await gravar(tela);
    assert.deepEqual(painelDaVoz(tela).map(esboco), [ouvirPronta, ['DIV', 'voz-atalhos', [...repetir, praticar]]]);
    assert.deepEqual([rolagens, focos.at(-1).filter(Boolean)], [[], ['Ouvir minha gravação']]);
  });
  await t.test('sem “Ver como transcrever”', async t => {
    const tela = navegador(t, { fetch: ({ method }) => resposta(method ? {} : aviso, method ? 422 : 200) });
    const { janela, rolagens, focos } = comResposta(t, tela);
    await gravar(tela);
    rolagens.length = janela.scrollY = 0;
    await tela.clicar('Ver como transcrever');
    await tela.clicar('Enviar áudio para transcrever');
    assert.match(tela.status(), /não gerou texto/);
    assert.deepEqual(painelDaVoz(tela).map(esboco),
      [ouvirPronta, ['DIV', 'voz-atalhos', [...repetir, praticar]], escreverPronta]);
    assert.deepEqual([rolagens, focos.at(-1).filter(Boolean)], [[], ['Ouvir minha gravação']]);
  });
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

const recadoDeHoje = 'A gravação está só neste aparelho.';
const recadoDoLimite = 'A gravação parou sozinha aos 30 segundos, o limite de cada resposta. Ela está só neste aparelho.';

// O relógio simulado não move performance.now(), de onde a linha tira o tempo. `passar` move os dois.
function comTempo(t, opcoes, montagem) {
  const relogio = simularRelogio(t);
  let agora = 5_000;
  t.mock.method(performance, 'now', () => agora);
  const tela = navegador(t, opcoes);
  const fluxo = montar(tela, montagem);
  const tempo = () => tela.raiz.todos().find(el => el.className === 'voz-tempo');
  // Só o monotônico anda: é o disparo que vai chegar atrasado.
  const atrasar = ms => { agora += ms; };
  const passar = ms => {
    atrasar(ms);
    t.mock.timers.tick(ms);
  };
  const ateOLimite = async () => {
    for (let segundo = 0; segundo < 30; segundo++) passar(1_000);
    await setImmediate();
  };
  return { tela, fluxo, relogio, tempo, atrasar, passar, ateOLimite };
}

test('ao gravar, a linha do tempo abre o corpo em “0:00 de 0:30”, sem anúncio, e o foco fica na parada', async t => {
  const { tela } = comTempo(t);
  await tela.clicar('Gravar minha resposta');
  const [linha] = painelDaVoz(tela);
  assert.deepEqual([linha.tagName, linha.className, linha.textContent, [...linha.atributos]],
    ['P', 'voz-tempo', '0:00 de 0:30', [['role', 'timer'], ['aria-live', 'off']]]);
  assert.equal(tela.status(), 'Gravando no aparelho');
  assert.ok(tela.doc.activeElement === tela.botao('Parar gravação'), 'foco esperado');
});

test('a linha conta um segundo por vez até “0:29 de 0:30” e sai quando o limite para a gravação', async t => {
  const { tela, tempo, passar } = comTempo(t);
  await tela.clicar('Gravar minha resposta');
  for (let segundo = 1; segundo < 30; segundo++) {
    passar(1_000);
    assert.equal(tempo().textContent, `0:${String(segundo).padStart(2, '0')} de 0:30`);
  }
  passar(1_000);
  await setImmediate();
  assert.equal(tempo(), undefined);
  assert.equal(tela.status(), recadoDoLimite);
});

test('um disparo atrasado mostra o segundo decorrido, e o próximo vem na virada do segundo', async t => {
  const { tela, tempo, atrasar } = comTempo(t);
  await tela.clicar('Gravar minha resposta');
  atrasar(7_400);
  t.mock.timers.tick(1_000);
  assert.equal(tempo().textContent, '0:07 de 0:30');
  atrasar(600);
  t.mock.timers.tick(599);
  assert.equal(tempo().textContent, '0:07 de 0:30', 'o disparo não vem antes dos 600 ms');
  t.mock.timers.tick(1);
  assert.equal(tempo().textContent, '0:08 de 0:30');
  atrasar(17_000);
  t.mock.timers.tick(1_000);
  assert.equal(tempo().textContent, '0:25 de 0:30');
  // O segundo só vira quando completa.
  atrasar(1_700);
  t.mock.timers.tick(1_000);
  assert.equal(tempo().textContent, '0:26 de 0:30');
});

test('a linha não passa de “0:30 de 0:30” quando o disparo atrasa além do limite', async t => {
  const { tela, tempo, atrasar } = comTempo(t);
  await tela.clicar('Gravar minha resposta');
  atrasar(31_000);
  t.mock.timers.tick(1_000);
  assert.equal(tempo().textContent, '0:30 de 0:30');
});

// O navegador corta a casa decimal do atraso, e o de 0 ms ainda roda numa tarefa posterior: aqui, no milissegundo
// seguinte. Cada rearme da contagem fica anotado com o atraso pedido, antes do corte.
function cortarAtraso(t) {
  const armar = globalThis.setTimeout, partida = performance.now(), rearmes = [];
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    if (fn.name === 'contar') rearmes.push({ passado: performance.now() - partida, ms });
    return armar(fn, Math.max(1, Math.trunc(ms)));
  });
  return rearmes;
}

// O atraso é um inteiro de 1 a 1000 ms, e o disparo pedido nunca cai antes da virada do segundo seguinte.
function conferirRearmes(rearmes) {
  for (const { passado, ms } of rearmes) {
    const virada = (Math.floor(passado / 1000) + 1) * 1000;
    assert.ok(Number.isInteger(ms) && ms >= 1 && ms <= 1000 && passado + ms >= virada,
      `rearme aos ${passado} ms pediu ${ms} ms`);
  }
}

// Anota tudo o que a linha do tempo escreve, desde antes de ela entrar na tela.
function escritasDaLinha(tela) {
  const criar = tela.doc.createElement, escritas = [];
  tela.doc.createElement = tag => {
    const el = criar(tag);
    const { get, set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'textContent');
    return Object.defineProperty(el, 'textContent', { get, set(valor) {
      if (this.className === 'voz-tempo') escritas.push(valor);
      set.call(this, valor);
    } });
  };
  return escritas;
}

test('uma gravação de 30 s escreve cada segundo uma vez só, com o atraso cortado como o navegador corta', async t => {
  const { tela, tempo, atrasar, passar } = comTempo(t);
  const escritas = escritasDaLinha(tela), rearmes = cortarAtraso(t);
  await tela.clicar('Gravar minha resposta');
  // Todo disparo chega um quarto de milissegundo depois do pedido, como no navegador.
  atrasar(.25);
  for (let ms = 0; ms < 30_000; ms++) passar(1);
  await setImmediate();
  assert.deepEqual(escritas, Array.from({ length: 30 }, (_, s) => `0:${String(s).padStart(2, '0')} de 0:30`));
  assert.equal(tempo(), undefined);
  assert.equal(rearmes.length, 30);
  conferirRearmes(rearmes);
});

test('um disparo um quarto de milissegundo antes da virada pede 1 ms, e o segundo vira no disparo seguinte', async t => {
  const { tela, tempo, atrasar, passar } = comTempo(t);
  const rearmes = cortarAtraso(t);
  await tela.clicar('Gravar minha resposta');
  atrasar(999.75);
  t.mock.timers.tick(1_000);
  assert.equal(tempo().textContent, '0:00 de 0:30');
  assert.deepEqual(rearmes.at(-1), { passado: 999.75, ms: 1 });
  passar(1);
  assert.equal(tempo().textContent, '0:01 de 0:30');
  conferirRearmes(rearmes);
});

test('a contagem e o limite ficam desarmados em todo caminho que encerra a captura', async t => {
  for (const [caminho, encerrar, opcoes] of [
    ['parar pelo botão', ({ tela }) => tela.botao('Parar gravação').click()],
    ['limite de 30 s', ({ passar }) => passar(30_000)],
    ['descartar', ({ tela }) => tela.botao('Descartar gravação').click()],
    ['parar e escrever', ({ tela }) => tela.botao('Parar e escrever').click()],
    ['desmontar, como ao pausar, sair ou bloquear os envios', ({ fluxo }) => fluxo.desmontar()],
    ['fim da sessão', ({ fluxo }) => fluxo.vida.abort()],
    ['ocultar', ({ tela }) => tela.ocultar()],
    ['sair da página', ({ tela }) => tela.doc.defaultView.dispatchEvent(new Event('pagehide'))],
    ['erro do gravador', ({ tela }) => tela.gravadores[0].onerror()],
    ['stop que lança', ({ tela }) => tela.botao('Parar gravação').click(), { erroStop: true }],
    ['microfone encerrado pelo sistema', ({ tela }) => {
      tela.gravadores[0].state = 'inactive';
      tela.gravadores[0].finalizar();
    }]
  ]) await t.test(caminho, async t => {
    // Sem o `onstop` automático, quem desarma é o próprio caminho.
    const cena = comTempo(t, { paradaManual: true, ...opcoes });
    await cena.tela.clicar('Gravar minha resposta');
    assert.equal(cena.relogio.armados, 2, 'o limite e a contagem');
    encerrar(cena);
    assert.equal(cena.relogio.armados, 0);
  });
});

test('a parada pelo limite diz por que a gravação parou, em todo uso do gravador', async t => {
  for (const [caso, montagem] of [
    ['conversa guiada', {}],
    ['prática livre', { aoEnsaio: undefined }],
    ['ensaio da dica', { somenteEnsaio: true }]
  ]) await t.test(caso, async t => {
    const { tela, tempo, ateOLimite } = comTempo(t, {}, montagem);
    await tela.clicar('Gravar minha resposta');
    await ateOLimite();
    assert.equal(tela.status(), recadoDoLimite);
    assert.equal(tempo(), undefined);
    assert.ok(tela.doc.activeElement === tela.botao('Ouvir minha gravação'), 'foco esperado');
    assert.deepEqual(tela.pedidos, []);
  });
});

test('a parada pelo botão perto dos 30 s e o fim pelo sistema mantêm o recado de hoje', async t => {
  for (const [caso, montagem, recado] of [
    ['conversa', {}, recadoDeHoje],
    ['ensaio da dica', { somenteEnsaio: true }, 'Gravação pronta.']
  ]) await t.test(`botão, ${caso}`, async t => {
    const { tela, passar } = comTempo(t, {}, montagem);
    await tela.clicar('Gravar minha resposta');
    passar(29_999);
    await tela.clicar('Parar gravação');
    assert.equal(tela.status(), recado);
  });
  await t.test('microfone encerrado pelo sistema', async t => {
    const { tela, passar } = comTempo(t);
    await tela.clicar('Gravar minha resposta');
    passar(29_999);
    tela.gravadores[0].state = 'inactive';
    tela.gravadores[0].finalizar();
    assert.equal(tela.status(), recadoDeHoje);
  });
});

test('depois de um limite, a captura seguinte recomeça a contagem e o recado volta ao de hoje', async t => {
  const { tela, tempo, passar, ateOLimite } = comTempo(t);
  await tela.clicar('Gravar minha resposta');
  await ateOLimite();
  await tela.clicar('Gravar de novo');
  assert.equal(tempo().textContent, '0:00 de 0:30');
  passar(1_000);
  assert.equal(tempo().textContent, '0:01 de 0:30');
  await tela.clicar('Parar gravação');
  assert.equal(tela.status(), recadoDeHoje);
});

test('na volta do aviso de envio, o recado do limite não volta', async t => {
  const { tela, ateOLimite } = comTempo(t, {
    fetch: ({ method }) => resposta(method ? {} : aviso, method ? 503 : 200)
  });
  await tela.clicar('Gravar minha resposta');
  await ateOLimite();
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Voltar à gravação');
  assert.equal(tela.status(), recadoDeHoje);
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Voltar à gravação');
  assert.equal(tela.status(), 'Já houve uma tentativa de envio deste áudio.');
});

test('gravação vazia ou interrompida no limite mantém o recado de erro', async t => {
  for (const [caso, opcoes, recado] of [
    ['gravação vazia', { vazio: true }, 'A gravação ficou vazia. Tente falar por alguns segundos.'],
    ['stop que lança', { erroStop: true }, 'A gravação foi interrompida. Tente gravar de novo.']
  ]) await t.test(caso, async t => {
    const { tela, ateOLimite } = comTempo(t, opcoes);
    await tela.clicar('Gravar minha resposta');
    await ateOLimite();
    assert.equal(tela.status(), recado);
    assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
  });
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
      assert.match(tela.botao('Prefiro escrever').className, /\bvoz-escrever\b/);
      await tela.clicar('Prefiro escrever');
      assert.deepEqual(eventos, [['escrever']]);
      assert.deepEqual(tela.pedidos, []);
    });
  }
});

const bloqueado = 'O microfone está bloqueado. Você pode escrever ou ver como liberar o acesso.';
const bloqueadoNoEnsaio = 'O microfone está bloqueado. Veja como liberar o acesso.';
const montagens = [
  ['na resposta', {}, 'Gravar minha resposta', bloqueado],
  ['no tema falado', { rotulo: 'Dizer meu tema' }, 'Dizer meu tema', bloqueado],
  ['no ensaio da dica', { rotulo: 'Gravar meu ensaio', somenteEnsaio: true }, 'Gravar meu ensaio', bloqueadoNoEnsaio]
];

test('microfone bloqueado: “Ver instruções” chega aberto, com os cinco passos e o botão de gravar de cada tela', async t => {
  for (const nome of ['NotAllowedError', 'SecurityError']) {
    for (const [caso, opcoes, rotulo, recado] of montagens) await t.test(`${nome} ${caso}`, async t => {
      const tela = navegador(t, { permissao: () => Promise.reject(new DOMException('Falha sintética', nome)) });
      montar(tela, opcoes);
      await tela.clicar(rotulo);
      assert.equal(tela.status(), recado);
      const [gravar, instrucoes, ...depois] = painelDaVoz(tela);
      assert.equal(gravar, tela.botao(rotulo));
      assert.deepEqual(depois.map(el => el.textContent), opcoes.somenteEnsaio ? [] : ['Prefiro escrever']);
      assert.deepEqual([instrucoes.tagName, instrucoes.open], ['DETAILS', true]);
      assert.deepEqual(instrucoes.filhos.map(el => el.tagName), ['SUMMARY', 'OL', 'P']);
      const [resumo, passos, final] = instrucoes.filhos;
      assert.equal(resumo.textContent, 'Ver instruções');
      assert.deepEqual(passos.filhos.map(el => [el.tagName, el.textContent]), [
        ['LI', 'Toque nos três pontos, ao lado do endereço.'],
        ['LI', 'Toque em Configurações e depois em Configurações do site.'],
        ['LI', 'Toque em Microfone.'],
        ['LI', 'Na lista de bloqueados, toque no endereço deste aplicativo e escolha Permitir.'],
        ['LI', `Volte para esta tela e toque em ${rotulo}.`]
      ]);
      assert.equal(final.textContent,
        'Se o próprio Chrome estiver sem acesso ao microfone, libere nas configurações do Android, em permissões do app Chrome.');
      assert.doesNotMatch(tela.raiz.textContent, /Abra as permissões/);
    });
  }
});

// Pede a gravação e segura a permissão, com “Gravar…”, as instruções e “Prefiro escrever” abaixo do recado numa janela de 720.
async function pedirComMedidas(t, opcoes, rotulo, recado, sobra = 0) {
  const acesso = pendente();
  const tela = navegador(t, { permissao: () => acesso.promise });
  const medidas = comResposta(t, tela, opcoes);
  Object.assign(medidas.posicoes, {
    [recado]: [500, 530], [rotulo]: [550, 600], DETAILS: [620, 900 + sobra], 'Prefiro escrever': [912, 956 + sobra]
  });
  await tela.clicar(rotulo);
  const negar = async () => {
    acesso.rejeitar(new DOMException('Acesso negado.', 'NotAllowedError'));
    await setImmediate();
  };
  return { tela, negar, ...medidas };
}

test('microfone bloqueado: a página traz do recado a “Prefiro escrever”, ou às instruções no ensaio', async t => {
  for (const [caso, opcoes, rotulo, recado] of montagens) {
    // As instruções terminam em 900 e “Prefiro escrever” em 956. Com 12 px de folga, a página desce 192 ou 248.
    for (const [posicao, sobra, de, alvo] of [
      ['do alto, desce até o fim do trecho', 0, 0, opcoes.somenteEnsaio ? 192 : 248],
      ['de baixo, sobe até o recado', 0, 1000, 492],
      ['sem caber o trecho, o recado fica à vista e o fim é cortado', 500, 0, 492]
    ]) await t.test(`${caso}, ${posicao}`, async t => {
      const { tela, negar, janela, rolagens, focos } = await pedirComMedidas(t, opcoes, rotulo, recado, sobra);
      janela.scrollY = de;
      const antes = focos.length;
      await negar();
      assert.deepEqual(rolagens, [alvo]);
      assert.deepEqual(focos.slice(antes), [[rotulo, { preventScroll: true }]]);
      assert.equal(tela.doc.activeElement, tela.botao(rotulo));
    });
  }
});

test('microfone bloqueado: o Menu é lido antes de a tela trocar e, aberto, fica sem foco novo nem rolagem', async t => {
  for (const aberto of [true, false]) await t.test(aberto ? 'aberto' : 'fechado', async t => {
    const { tela, negar, rolagens, focos } = await pedirComMedidas(t, {}, 'Gravar minha resposta', bloqueado);
    const menu = tela.doc.createElement('details');
    const itemDoMenu = tela.doc.createElement('button');
    const leituras = [];
    tela.doc.getElementById = id => {
      if (id !== 'menu') return null;
      leituras.push(tela.status());
      return menu;
    };
    menu.open = aberto;
    itemDoMenu.focus();
    const antes = focos.length;
    await negar();
    assert.equal(tela.status(), bloqueado);
    assert.equal(painelDaVoz(tela)[1].open, true);
    assert.deepEqual(leituras, ['Aguardando acesso ao microfone…']);
    assert.equal(menu.open, aberto);
    assert.deepEqual(rolagens, aberto ? [] : [248]);
    assert.deepEqual(focos.slice(antes), aberto ? [] : [['Gravar minha resposta', { preventScroll: true }]]);
    assert.equal(tela.doc.activeElement, aberto ? itemDoMenu : tela.botao('Gravar minha resposta'));
  });
});

test('microfone bloqueado: o foco chega com a troca da tela, e a rolagem vem depois', async t => {
  let naEspera;
  const { tela, negar, rolagens } = await pedirComMedidas(t, {
    // Chamado de dentro da troca da tela: a microtarefa roda antes da medida.
    aoVoltarAoInicio: () => queueMicrotask(() => { naEspera = [tela.doc.activeElement, [...rolagens]]; })
  }, 'Gravar minha resposta', bloqueado);
  await negar();
  assert.equal(naEspera[0], tela.botao('Gravar minha resposta'));
  assert.deepEqual(naEspera[1], []);
  assert.deepEqual(rolagens, [248]);
});

test('microfone bloqueado: se a tela troca antes da medida, a página não se move', async t => {
  const pedidos = [pendente(), pendente()];
  let feitos = 0;
  const tela = navegador(t, { permissao: () => pedidos[feitos++].promise });
  const { janela, rolagens, posicoes } = comResposta(t, tela, {
    // Uma gravação nova entra antes da medida, e o recado passa a ser o da espera.
    aoVoltarAoInicio: () => queueMicrotask(() => tela.botao('Gravar minha resposta').onclick())
  });
  posicoes['Aguardando acesso ao microfone…'] = [500, 530];
  await tela.clicar('Gravar minha resposta');
  janela.scrollY = 1000;
  pedidos[0].rejeitar(new DOMException('Acesso negado.', 'NotAllowedError'));
  await setImmediate();
  assert.equal(tela.status(), 'Aguardando acesso ao microfone…');
  assert.deepEqual(rolagens, []);
});

test('os outros recados do gravador ficam sem a rolagem e com o foco de antes', async t => {
  const semPermissao = nome => () => Promise.reject(new DOMException('Falha sintética', nome));
  const parar = tela => tela.clicar('Parar gravação');
  for (const [caso, ambiente, recado, depois] of [
    ['falha que não é de permissão', { permissao: semPermissao('NotFoundError') },
      'Não consegui gravar. Confira o microfone e tente de novo.'],
    ['sem a API de microfone', { semApi: true }, 'Este navegador não permite gravar. Você pode escrever.'],
    ['sem o gravador do navegador', { semGravador: true }, 'Este navegador não permite gravar. Você pode escrever.'],
    ['gravação vazia', { vazio: true }, 'A gravação ficou vazia. Tente falar por alguns segundos.', parar],
    ['gravação interrompida', {}, 'A gravação foi interrompida. Tente gravar de novo.', tela => tela.gravadores[0].onerror()],
    ['página ocultada', {}, 'A gravação foi descartada ao ocultar a página.', tela => tela.ocultar()]
  ]) await t.test(caso, async t => {
    const tela = navegador(t, ambiente);
    const { janela, rolagens, focos, posicoes } = comResposta(t, tela);
    // Com o recado acima da janela, qualquer pedido de rolagem a partir dele moveria a página.
    posicoes[recado] = [500, 530];
    janela.scrollY = 1000;
    await tela.clicar('Gravar minha resposta');
    const antes = focos.length;
    await depois?.(tela);
    await setImmediate();
    assert.equal(tela.status(), recado);
    assert.deepEqual(rolagens, []);
    // Ao ocultar a página, ninguém recebe foco. Nos outros, o botão de gravar recebe o foco sem `preventScroll`.
    if (caso === 'página ocultada') assert.deepEqual(focos.slice(antes), []);
    else assert.deepEqual(focos.at(-1), ['Gravar minha resposta', undefined]);
  });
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
    assert.doesNotThrow(() => gravador.onerror());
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
  assert.equal(desmontar.gravando(), false, 'tela inicial');
  assert.equal(desmontar.esperando(), false, 'tela inicial');
  await tela.clicar('Gravar minha resposta');
  assert.equal(desmontar.pendente(), true, 'espera da permissão');
  assert.equal(desmontar.gravando(), false, 'espera da permissão');
  assert.equal(desmontar.esperando(), true, 'espera da permissão');
  permissao.resolver(tela.fluxo());
  await setImmediate();
  assert.equal(desmontar.pendente(), true, 'captura');
  assert.equal(desmontar.gravando(), true, 'captura');
  assert.equal(desmontar.esperando(), false, 'captura');
  await tela.clicar('Parar gravação');
  assert.equal(desmontar.pendente(), true, 'espera do último trecho');
  assert.equal(desmontar.gravando(), false, 'espera do último trecho');
  assert.equal(desmontar.esperando(), false, 'espera do último trecho');
  tela.gravadores[0].finalizar();
  assert.equal(desmontar.pendente(), true, 'ensaio local');
  assert.equal(desmontar.gravando(), false, 'ensaio local');
  assert.equal(desmontar.esperando(), false, 'ensaio local');
  await tela.clicar('Ver como transcrever');
  assert.equal(desmontar.pendente(), true, 'consulta do aviso');
  assert.equal(desmontar.esperando(), false, 'consulta do aviso');
  metadados.resolver(resposta(aviso));
  await setImmediate();
  assert.equal(desmontar.pendente(), true, 'aviso');
  assert.equal(desmontar.esperando(), false, 'aviso');
  await tela.clicar('Enviar áudio para transcrever');
  assert.equal(desmontar.pendente(), true, 'espera da transcrição');
  assert.equal(desmontar.esperando(), false, 'espera da transcrição');
  transcricao.resolver(resposta({ texto: frase }));
  await setImmediate();
  assert.equal(desmontar.pendente(), true, 'conferência da transcrição');
  assert.equal(desmontar.gravando(), false, 'conferência da transcrição');
  assert.equal(desmontar.esperando(), false, 'conferência da transcrição');
  await tela.clicar('Confirmar resposta');
  assert.equal(desmontar.pendente(), false, 'confirmação');
  assert.equal(desmontar.esperando(), false, 'confirmação');
  assert.deepEqual(eventos, [[frase, 'fala']]);
  assert.equal(tela.raiz.filhos[0].className, 'voz');
  await tela.clicar('Gravar minha resposta');
  assert.equal(desmontar.pendente(), true);
  await tela.clicar('Descartar gravação');
  assert.equal(desmontar.pendente(), false, 'descarte');
  assert.equal(desmontar.esperando(), false, 'descarte');
});

test('a espera do microfone termina ao cancelar, ao ter o acesso negado, ao ocultar e ao desmontar', async t => {
  for (const fim of ['cancelar', 'negar', 'ocultar', 'desmontar']) await t.test(fim, async t => {
    const permissao = pendente();
    const tela = navegador(t, { permissao: () => permissao.promise });
    const { desmontar } = montar(tela);
    await tela.clicar('Gravar minha resposta');
    assert.deepEqual([desmontar.pendente(), desmontar.esperando()], [true, true]);
    if (fim === 'cancelar') await tela.clicar('Cancelar');
    if (fim === 'negar') permissao.rejeitar(new DOMException('Acesso negado.', 'NotAllowedError'));
    if (fim === 'ocultar') tela.ocultar();
    if (fim === 'desmontar') desmontar();
    await setImmediate();
    assert.deepEqual([desmontar.pendente(), desmontar.esperando()], [false, false]);
    if (fim === 'negar') return;
    permissao.resolver(tela.fluxo());
    await setImmediate();
    assert.equal(tela.trilhas[0].paradas, 1, 'A permissão tardia devolve o microfone');
    assert.deepEqual([desmontar.pendente(), desmontar.esperando(), tela.gravadores.length], [false, false, 0]);
  });
});

test('a permissão de um pedido cancelado não encerra a espera do pedido seguinte', async t => {
  const pedidos = [pendente(), pendente()];
  const tela = navegador(t, { permissao: () => pedidos[tela.permissoes - 1].promise });
  const { desmontar } = montar(tela);
  await tela.clicar('Gravar minha resposta');
  await tela.clicar('Cancelar');
  await tela.clicar('Gravar minha resposta');
  assert.equal(tela.permissoes, 2);
  pedidos[0].resolver(tela.fluxo());
  await setImmediate();
  assert.equal(desmontar.esperando(), true, 'O pedido novo continua à espera');
  assert.equal(tela.trilhas[0].paradas, 1);
  assert.equal(tela.gravadores.length, 0);
  pedidos[1].resolver(tela.fluxo());
  await setImmediate();
  assert.deepEqual([desmontar.esperando(), desmontar.gravando(), tela.trilhas[1].paradas], [false, true, 0]);
  desmontar();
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
  assert.deepEqual(campo.rolagem, { block: 'center' });
  assert.match(tela.raiz.filhos[0].className, /\bvoz-ativa\b/);
  assert.equal(campo.value, frase);
  assert.equal(campo.readOnly, true);
  assert.equal(campo.pai.textContent, 'Sua resposta');
  assert.ok(tela.buscar(assunto, 'P'));
  const enviarTexto = tela.botao('Confirmar resposta');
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
  assert.equal(tela.buscar('Confirmar resposta'), undefined);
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

// Grava e envia o áudio com a tela parada no elemento `fora`, para ver quem pede foco na chegada.
async function transcreverSemConferencia(t, dados, opcoes = {}) {
  const tela = navegador(t, { fetch: ({ method }) => !method ? resposta(avisosComAnalise)
    : typeof dados === 'number' ? resposta({}, dados) : resposta(dados) });
  const entregas = [];
  const { eventos, desmontar } = montar(tela, {
    semConferencia: true, aoConfirmar: (...args) => entregas.push({ args, pendente: desmontar.pendente(),
      textos: tela.raiz.todos().filter(el => el.tagName === 'BUTTON').map(el => el.textContent), foco: tela.doc.activeElement }),
    ...opcoes
  });
  await lerAvisos(tela);
  tela.botao(enviarAnalise).click();
  tela.fora.focus();
  await setImmediate();
  return { tela, eventos, desmontar, entregas };
}

test('sem conferência, a transcrição é entregue com o gravador já no início e sem pedir foco', async t => {
  for (const [caso, pronuncia] of [['só o texto', undefined], ['com dúvida', duvidaDeTeste], ['com dica', dicaDeTeste]]) {
    await t.test(caso, async t => {
      const { tela, entregas } = await transcreverSemConferencia(t, { texto: `  ${frase} `, pronuncia });
      assert.equal(entregas.length, 1);
      const [{ args, pendente, textos, foco }] = entregas;
      assert.deepEqual(args, [frase, 'fala', pronuncia]);
      assert.equal(pendente, false);
      assert.deepEqual(textos, ['Gravar minha resposta']);
      assert.equal(foco, tela.fora);
      assert.equal(tela.doc.activeElement, tela.fora);
      assert.equal(tela.status(), '');
      assert.equal(tela.raiz.querySelector('textarea'), undefined);
      assert.equal(tela.pedidos.filter(({ method }) => method === 'POST').length, 1);
    });
  }
});

test('sem conferência, transcrição vazia, falha e recusa mostram no gravador os recados de hoje', async t => {
  for (const [dados, recado] of [
    [{ texto: ' ' }, 'Não apareceu texto na transcrição. Você pode regravar ou escrever.'],
    [409, 'Este envio já foi recebido. Você pode regravar ou escrever.'],
    [422, 'A gravação não gerou texto. Você pode regravar ou escrever.'],
    [429, 'A transcrição com análise de clareza está indisponível agora. Você pode tentar mais tarde ou escrever.'],
    [502, 'Não consegui transcrever e conferir a clareza nesta gravação. Você pode regravar ou escrever.'],
    [503, 'A transcrição com análise de clareza está indisponível agora. Você pode tentar mais tarde ou escrever.']
  ]) await t.test(JSON.stringify(dados), async t => {
    const { tela, entregas, desmontar } = await transcreverSemConferencia(t, dados);
    assert.deepEqual(entregas, []);
    assert.equal(tela.status(), recado);
    assert.equal(desmontar.pendente(), true);
    tela.botao('Ouvir minha gravação');
  });
});

test('quem montou o gravador pode começar a gravar e deixar um recado no início, sem pedir foco', async t => {
  const tela = navegador(t);
  const { desmontar } = montar(tela);
  assert.deepEqual([typeof desmontar.avisar, typeof desmontar.gravar], ['function', 'function']);
  desmontar.avisar('Recado de teste.');
  assert.equal(tela.status(), 'Recado de teste.');
  assert.equal(tela.doc.activeElement, tela.fora);
  assert.deepEqual(tela.raiz.todos().filter(el => el.tagName === 'BUTTON').map(el => el.textContent),
    ['Gravar minha resposta', 'Prefiro escrever']);
  assert.equal(desmontar.pendente(), false);
  assert.equal(tela.permissoes, 0);
  desmontar.gravar();
  await setImmediate();
  assert.equal(tela.permissoes, 1);
  assert.equal(tela.status(), 'Gravando no aparelho');
  assert.equal(desmontar.gravando(), true);
  assert.deepEqual(tela.pedidos, []);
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
    await tela.clicar('Só praticar, sem enviar');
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
  const confirmar = tela.botao('Confirmar resposta');
  assert.equal(confirmar.disabled, true);
  confirmar.onclick();
  assert.deepEqual(eventos, []);
  campo.value = ' ' + frase + ' ';
  campo.oninput();
  assert.equal(confirmar.disabled, false);
  await tela.clicar('Confirmar resposta');
  assert.deepEqual(eventos, [[frase, 'editada']]);
});

test('edição envia o texto humano; regravar invalida a confirmação antiga', async t => {
  const tela = navegador(t);
  const { eventos } = montar(tela);
  let campo = await conferir(tela);
  const confirmarAntigo = tela.botao('Confirmar resposta');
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
  await tela.clicar('Confirmar resposta');
  assert.deepEqual(eventos, [['I prefer a window seat.', 'editada']]);
  assert.notEqual(tela.pedidos[1].headers['Idempotency-Key'], tela.pedidos[3].headers['Idempotency-Key']);
});

test('indisponibilidade ou perda de resposta permite repetir com o mesmo WAV e a mesma chave', async t => {
  for (const status of [429, 503, 'rede', 'corpo interrompido']) await t.test(String(status), async t => {
    let uploads = 0;
    const tela = navegador(t, { fetch(dados) {
      if (!dados.method) return resposta(aviso);
      if (++uploads === 1) {
        if (status === 'rede') throw new TypeError('Falha sintética de rede');
        if (status === 'corpo interrompido') {
          return { ...resposta(null), json: () => Promise.reject(new TypeError('Leitura interrompida')) };
        }
        return resposta({ texto: 'Este erro não é uma resposta' }, status);
      }
      return resposta({ texto: frase });
    } });
    const { eventos } = montar(tela);
    assert.equal(await conferir(tela), undefined);
    assert.match(tela.status(), typeof status === 'number' ? /indisponível/ : /confirmar o envio/);
    assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
    tela.botao('Prefiro escrever');
    await tela.clicar('Ver como transcrever');
    await tela.clicar('Voltar à gravação');
    assert.match(tela.status(), /tentativa de envio/);
    assert.doesNotMatch(tela.status(), /só neste aparelho/);
    assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
    await tela.clicar('Ver como transcrever');
    await tela.clicar('Enviar áudio para transcrever');
    const [primeiro, segundo] = tela.pedidos.filter(pedido => pedido.method === 'POST');
    assert.equal(primeiro.body, segundo.body);
    assert.equal(primeiro.headers['Idempotency-Key'], segundo.headers['Idempotency-Key']);
    assert.equal(tela.decodificacoes.length, 1);
    assert.equal(tela.doc.activeElement.value, frase);
    assert.deepEqual(eventos, []);
  });
});

const comReserva = (status, valor = 'consumida') =>
  ({ ...resposta({}, status), headers: new Headers({ 'X-Charles-Reserva': valor }) });

test('429 e 503 com a reserva consumida encerram os envios da gravação, e regravar usa outra chave', async t => {
  for (const comAnalise of [false, true]) for (const status of [429, 503]) {
    await t.test(`${status} ${comAnalise ? 'com' : 'sem'} análise`, async t => {
      let uploads = 0;
      const tela = navegador(t, { fetch({ method }) {
        if (!method) return resposta(comAnalise ? avisosComAnalise : aviso);
        return ++uploads === 1 ? comReserva(status) : resposta({ texto: frase });
      } });
      const { eventos } = montar(tela);
      const envio = comAnalise ? enviarAnalise : 'Enviar áudio para transcrever';
      const posts = () => tela.pedidos.filter(pedido => pedido.method === 'POST');
      await gravar(tela);
      await tela.clicar('Ver como transcrever');
      const antigo = tela.botao(envio);
      await tela.clicar(envio);
      assert.equal(tela.status(), comAnalise
        ? 'A transcrição com análise de clareza está indisponível agora. Você pode regravar mais tarde ou escrever.'
        : 'A transcrição está indisponível agora. Você pode regravar mais tarde ou escrever.');
      assert.deepEqual(tela.raiz.todos().filter(el => el.tagName === 'BUTTON').map(el => el.textContent),
        ['Ouvir minha gravação', 'Gravar de novo', 'Descartar', 'Só praticar, sem enviar', 'Prefiro escrever']);
      assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
      antigo.onclick();
      await tela.clicar('Ouvir minha gravação');
      assert.match(await tela.blobs[0].text(), /sintético/);
      assert.equal(tela.buscar('Ver como transcrever'), undefined);
      assert.equal(posts().length, 1);

      await tela.clicar('Gravar de novo');
      await tela.clicar('Parar gravação');
      assert.match(tela.status(), /só neste aparelho/);
      await tela.clicar('Ver como transcrever');
      await tela.clicar(envio);
      assert.equal(tela.doc.activeElement.value, frase);
      const [primeiro, segundo] = posts();
      assert.notEqual(segundo.headers['Idempotency-Key'], primeiro.headers['Idempotency-Key']);
      assert.equal(posts().length, 2);
      assert.deepEqual(eventos, []);
    });
  }
});

test('escrever continua disponível depois de 503 com a reserva consumida', async t => {
  const tela = navegador(t, { fetch: ({ method }) => method ? comReserva(503) : resposta(aviso) });
  const { eventos } = montar(tela);
  await conferir(tela);
  await tela.clicar('Prefiro escrever');
  assert.deepEqual(eventos, [['escrever']]);
  assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
});

test('perda da resposta seguida de 503 com a reserva consumida encerra os envios', async t => {
  let uploads = 0;
  const tela = navegador(t, { fetch({ method }) {
    if (!method) return resposta(aviso);
    if (++uploads === 1) throw new TypeError('Perda sintética da primeira resposta');
    return comReserva(503);
  } });
  montar(tela);
  await conferir(tela);
  assert.match(tela.status(), /confirmar o envio/);
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  assert.match(tela.status(), /regravar mais tarde/);
  assert.equal(tela.buscar('Ver como transcrever'), undefined);
  assert.equal(uploads, 2);
});

test('429 e 503 com cabeçalhos, mas sem a reserva consumida, mantêm a nova tentativa e a chave', async t => {
  for (const status of [429, 503]) for (const headers of [new Headers(), comReserva(status, 'outro valor').headers]) {
    await t.test(`${status} ${headers.get('X-Charles-Reserva')}`, async t => {
      const tela = navegador(t, { fetch: ({ method }) => method ? { ...resposta({}, status), headers } : resposta(aviso) });
      montar(tela);
      await conferir(tela);
      assert.equal(tela.status(), 'A transcrição está indisponível agora. Você pode tentar mais tarde ou escrever.');
      await tela.clicar('Ver como transcrever');
      await tela.clicar('Enviar áudio para transcrever');
      const [primeiro, segundo] = tela.pedidos.filter(pedido => pedido.method === 'POST');
      assert.equal(segundo.headers['Idempotency-Key'], primeiro.headers['Idempotency-Key']);
      assert.equal(segundo.body, primeiro.body);
    });
  }
});

test('422, 502 e 504 mantêm o recado de hoje quando trazem a reserva consumida', async t => {
  for (const [status, recado] of [
    [422, 'A gravação não gerou texto. Você pode regravar ou escrever.'],
    [502, 'Não consegui transcrever esta gravação. Você pode regravar ou escrever.'],
    [504, 'Não consegui transcrever esta gravação. Você pode regravar ou escrever.']
  ]) await t.test(String(status), async t => {
    const tela = navegador(t, { fetch: ({ method }) => method ? comReserva(status) : resposta(aviso) });
    montar(tela);
    await conferir(tela);
    assert.equal(tela.status(), recado);
    assert.equal(tela.buscar('Ver como transcrever'), undefined);
  });
});

test('409 encerra as tentativas com a mesma gravação após perder a resposta', async t => {
  let uploads = 0;
  const tela = navegador(t, { fetch({ method }) {
    if (!method) return resposta(aviso);
    if (++uploads === 1) throw new TypeError('Perda sintética da primeira resposta');
    return uploads === 2 ? resposta({}, 409) : resposta({ texto: frase });
  } });
  const { eventos } = montar(tela);
  await conferir(tela);
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  assert.match(tela.status(), /envio já foi recebido/);
  assert.doesNotMatch(tela.status(), /só neste aparelho/);
  assert.equal(tela.buscar('Ver como transcrever'), undefined);
  assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
  assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
  await tela.clicar('Ouvir minha gravação');
  assert.equal(tela.audios.length, 1);
  tela.botao('Prefiro escrever');
  const [primeiro, segundo] = tela.pedidos.filter(pedido => pedido.method === 'POST');
  assert.equal(segundo.headers['Idempotency-Key'], primeiro.headers['Idempotency-Key']);
  assert.equal(segundo.body, primeiro.body);
  assert.equal(uploads, 2);
  await tela.clicar('Gravar de novo');
  await tela.clicar('Parar gravação');
  assert.match(tela.status(), /só neste aparelho/);
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  assert.notEqual(tela.pedidos.at(-1).headers['Idempotency-Key'], segundo.headers['Idempotency-Key']);
  assert.deepEqual(eventos, []);
});

test('422 e falhas HTTP definitivas deixam ouvir, regravar ou escrever', async t => {
  for (const [codigo, mensagem] of [[422, /gravação não gerou texto/], [502, /Não consegui transcrever/],
    [504, /Não consegui transcrever/]]) await t.test(String(codigo), async t => {
    const tela = navegador(t, { fetch: ({ method }) => method ? resposta({}, codigo) : resposta(aviso) });
    const { eventos } = montar(tela);
    assert.equal(await conferir(tela), undefined);
    assert.match(tela.status(), mensagem);
    assert.doesNotMatch(tela.status(), /só neste aparelho/);
    assert.equal(tela.buscar('Ver como transcrever'), undefined);
    assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
    assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
    await tela.clicar('Ouvir minha gravação');
    assert.equal(tela.audios.length, 1);
    tela.botao('Gravar de novo');
    await tela.clicar('Prefiro escrever');
    assert.deepEqual(eventos, [['escrever']]);
    assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
    assert.equal(tela.doc.activeElement, tela.botao('Gravar minha resposta'));
  });
});

test('falha HTTP ao consultar o aviso mantém a gravação só no aparelho e deixa reler', async t => {
  const tela = navegador(t, { fetch: () => resposta({}, 502) });
  const { eventos } = montar(tela);
  await gravar(tela);
  await tela.clicar('Ver como transcrever');
  assert.match(tela.status(), /indisponível/);
  assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
  tela.botao('Ver como transcrever');
  assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
  assert.deepEqual(eventos, []);
  assert.equal(tela.pedidos[0].method, undefined);
});

test('perder a consulta do aviso após uma tentativa não envia novamente', async t => {
  let consultas = 0;
  const tela = navegador(t, { fetch({ method }) {
    if (method) throw new TypeError('Perda da resposta do envio');
    if (++consultas === 2) throw new TypeError('Perda da resposta do aviso');
    return resposta(aviso);
  } });
  const { eventos } = montar(tela);
  await conferir(tela);
  assert.match(tela.status(), /confirmar o envio/);
  await tela.clicar('Ver como transcrever');
  assert.match(tela.status(), /consultar o aviso/);
  assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
  assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Voltar à gravação');
  assert.match(tela.status(), /tentativa de envio/);
  assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
  assert.deepEqual(eventos, []);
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
    assert.equal(tela.buscar('Confirmar resposta'), undefined);
    assert.deepEqual(eventos, []);
    tela.botao('Ouvir minha gravação');
    tela.botao('Prefiro escrever');
    if (pedidos === 2) assert.equal(tela.buscar('Ver como transcrever'), undefined);
  });
});

test('401 em qualquer etapa ou 403 ao consultar o aviso comunicam expiração', async t => {
  for (const [codigo, naEtapa] of [[401, 'GET'], [401, 'POST'], [403, 'GET']]) await t.test(codigo + ' ' + naEtapa, async t => {
    const tela = navegador(t, { fetch: ({ method = 'GET' }) =>
      method === naEtapa ? resposta({ texto: frase }, codigo) : resposta(aviso) });
    const { eventos } = montar(tela);
    await gravar(tela);
    await tela.clicar('Ver como transcrever');
    if (naEtapa === 'POST') await tela.clicar('Enviar áudio para transcrever');
    assert.deepEqual(eventos, [['expirar']]);
    assert.equal(tela.buscar('Confirmar resposta'), undefined);
    assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
    assert.equal(tela.doc.activeElement, tela.botao('Gravar minha resposta'));
    assert.equal(tela.pedidos.some(pedido => pedido.destino === '/api/conta'), false);
  });
});

test('403 com a mesma conta pede novo aviso e só reenvia após confirmação', async t => {
  let avisoAtual = aviso;
  const tela = navegador(t, { fetch(dados, destino) {
    if (destino === '/api/conta') return resposta({ conta: 'conta-sintetica' });
    if (!dados.method) return resposta(avisoAtual);
    if (avisoAtual === aviso) {
      avisoAtual = { ...aviso, versaoAviso: 'aviso-de-teste-2' };
      return resposta({}, 403);
    }
    return resposta({ texto: frase });
  } });
  const { eventos, desmontar } = montar(tela);
  assert.equal(await conferir(tela), undefined);
  assert.deepEqual(tela.pedidos.map(({ destino, method }) => [destino, method]), [
    ['/api/transcricao', undefined], ['/api/transcricao', 'POST'], ['/api/conta', undefined]
  ]);
  const consulta = tela.pedidos[2];
  assert.equal(consulta.cache, 'no-store');
  assert.equal(consulta.redirect, 'error');
  assert.equal(consulta.headers, undefined);
  assert.equal(consulta.body, undefined);
  assert.equal(consulta.signal, tela.pedidos[1].signal);
  assert.match(tela.status(), /aviso atualizado/);
  assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
  assert.equal(desmontar.pendente(), true);
  assert.deepEqual(eventos, []);
  await tela.clicar('Ver como transcrever');
  assert.ok(tela.buscar('aviso-de-teste-2', 'DD'));
  assert.equal(tela.doc.activeElement, tela.botao('Voltar à gravação'));
  assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
  await tela.clicar('Voltar à gravação');
  assert.match(tela.status(), /tentativa de envio/);
  assert.doesNotMatch(tela.status(), /só neste aparelho/);
  await tela.clicar('Ver como transcrever');
  await tela.clicar('Enviar áudio para transcrever');
  const [primeiro, segundo] = tela.pedidos.filter(pedido => pedido.method === 'POST');
  assert.equal(segundo.headers['X-Charles-Aviso'], 'aviso-de-teste-2');
  assert.equal(segundo.headers['Idempotency-Key'], primeiro.headers['Idempotency-Key']);
  assert.equal(segundo.body, primeiro.body);
  assert.equal(tela.doc.activeElement.value, frase);
  assert.deepEqual(eventos, []);
});

test('403 descarta o áudio quando a conta não pode ser confirmada', async t => {
  const casos = [
    ['outra conta', () => resposta({ conta: 'outra-conta' })],
    ['sem conta', () => resposta(null)],
    ['sessão inválida', () => resposta({ conta: 'conta-sintetica' }, 401)],
    ['indisponível', () => resposta({ conta: 'conta-sintetica' }, 503)],
    ['rede', () => { throw new TypeError('Falha sintética de rede'); }]
  ];
  for (const [nome, consultar] of casos) await t.test(nome, async t => {
    const tela = navegador(t, { fetch(dados, destino) {
      if (destino === '/api/conta') return consultar();
      return dados.method ? resposta({}, 403) : resposta(aviso);
    } });
    const { eventos, desmontar } = montar(tela);
    assert.equal(await conferir(tela), undefined);
    assert.equal(tela.pedidos.at(-1).destino, '/api/conta');
    assert.equal(desmontar.pendente(), false);
    assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
    assert.equal(tela.buscar('Ver como transcrever'), undefined);
    assert.equal(tela.doc.activeElement, tela.botao('Gravar minha resposta'));
    assert.deepEqual(eventos, [['expirar']]);
  });
});

test('403 ignora conta tardia após descarte e expira quando a consulta perde o prazo', async t => {
  for (const fim of ['Cancelar', 'ocultar', 'desmontar', 'prazo']) await t.test(fim, async t => {
    const contaPendente = pendente();
    const tempo = new AbortController();
    if (fim === 'prazo') substituir(t, AbortSignal, 'timeout', () => tempo.signal);
    const tela = navegador(t, { fetch(dados, destino) {
      if (destino === '/api/conta') return { ...resposta(null), json: () => contaPendente.promise };
      return dados.method ? resposta({}, 403) : resposta(aviso);
    } });
    const { eventos, desmontar } = montar(tela);
    await conferir(tela);
    const consulta = tela.pedidos.at(-1);
    assert.equal(consulta.destino, '/api/conta');
    assert.equal(consulta.signal.aborted, false);
    if (fim === 'Cancelar') await tela.clicar(fim);
    if (fim === 'ocultar') tela.ocultar();
    if (fim === 'desmontar') desmontar();
    if (fim === 'prazo') tempo.abort(new DOMException('Prazo expirou', 'TimeoutError'));
    contaPendente.resolver({ conta: 'conta-sintetica' });
    await setImmediate();
    assert.equal(consulta.signal.aborted, true);
    assert.equal(desmontar.pendente(), false);
    assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
    assert.equal(tela.buscar('Ver como transcrever'), undefined);
    assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
    assert.deepEqual(eventos, fim === 'prazo' ? [['expirar']] : []);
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
    assert.equal(tela.buscar('Confirmar resposta'), undefined);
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
  assert.match(tela.status(), /Não consegui consultar o aviso/);
  tela.botao('Ouvir minha gravação');
  assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
});

test('desmontar elimina os controles e a transcrição, inclusive com sinal já abortado', async t => {
  const tela = navegador(t);
  const { desmontar, eventos } = montar(tela);
  await conferir(tela);
  const antigo = tela.botao('Confirmar resposta');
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
  assert.equal(tela.audios[0].src, undefined);
  assert.equal(tela.audios[0].recargas, 1);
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

const avisoAnalise = {
  ...aviso, processador: 'Processador de clareza', finalidade: 'Transcrever e conferir a clareza',
  retencao: 'Até dois dias', versaoAviso: 'aviso-de-clareza-1'
};
const avisosComAnalise = { ...aviso, pronuncia: avisoAnalise };
const enviarAnalise = 'Enviar áudio para transcrever e conferir a clareza';
const enviarSoTexto = 'Enviar áudio só para transcrever';
const atalhoSoTexto = 'Quero só transcrever';
const dicaDeTeste = { tipo: 'dica', trecho: 'aisle', dica: 'Pratique o som inicial da palavra.' };
const duvidaDeTeste = { tipo: 'duvida', trecho: 'aisle', alternativa: 'window' };
const trechoDe120 = 'I need an aisle seat near the front of the plane because my next flight leaves in thirty minutes and I have a connection';

async function lerAvisos(tela) {
  await gravar(tela);
  await tela.clicar('Ver como transcrever');
}

function configurarPagina(tela, caminho, indicador) {
  tela.doc.defaultView.location = { pathname: caminho };
  tela.doc.getElementById = id => id === 'piloto-estado' ? { textContent: indicador } : null;
}

test('clareza: cada escolha informa quem recebe o áudio, finalidade, retenção e versão', async t => {
  const tela = navegador(t, {
    fetch: ({ method }) => resposta(method ? { texto: frase, pronuncia: dicaDeTeste } : avisosComAnalise)
  });
  const { eventos } = montar(tela);
  await gravar(tela);
  assert.deepEqual(tela.pedidos, []);
  await tela.clicar('Ouvir minha gravação');
  await tela.clicar('Parar de ouvir');
  assert.deepEqual(tela.pedidos, []);
  await tela.clicar('Ver como transcrever');
  assert.equal(tela.doc.activeElement, tela.buscar('Transcrever e conferir a clareza', 'H2'));
  assert.equal(tela.doc.activeElement.tabIndex, -1);
  assert.equal(tela.pedidos.length, 1);
  assert.equal(tela.pedidos[0].method, undefined);
  assert.equal(tela.pedidos[0].body, undefined);
  assert.deepEqual(tela.decodificacoes, []);

  const conferirAviso = (titulo, atalho, rotulo, dados) => {
    assert.equal(tela.doc.activeElement, tela.buscar(titulo, 'H2'));
    const alternativas = tela.botao(atalho).pai;
    assert.ok(alternativas.contains(tela.botao('Voltar à gravação')));
    const botao = tela.botao(rotulo);
    assert.equal(alternativas.pai, botao.pai);
    assert.equal(botao.pai.filhos[1], alternativas);
    const detalhes = botao.pai.filhos[2];
    assert.equal(detalhes.tagName, 'DL');
    assert.ok(detalhes.id);
    assert.equal(botao.pai.filhos[3], botao);
    assert.equal(botao.atributos.get('aria-describedby'), detalhes.id);
    assert.deepEqual(detalhes.filhos.map(el => el.textContent), [
      'Quem recebe o áudio', dados.processador, 'Para quê', dados.finalidade,
      'Por quanto tempo pode guardar', dados.retencao
    ]);
    const versao = botao.pai.filhos[4];
    assert.equal(versao.tagName, 'DETAILS');
    assert.equal(versao.filhos[0].textContent, 'Versão do aviso');
    assert.equal(versao.filhos[1].textContent, dados.versaoAviso);
    return detalhes.id;
  };

  const avisoPrincipal = conferirAviso('Transcrever e conferir a clareza', atalhoSoTexto, enviarAnalise, avisoAnalise);
  assert.match(tela.botao(enviarAnalise).className, /\bprincipal\b/);
  assert.equal(tela.buscar(enviarSoTexto), undefined);
  await tela.clicar(atalhoSoTexto);
  const avisoSimples = conferirAviso('Só transcrever', 'Quero conferir a clareza', enviarSoTexto, aviso);
  assert.notEqual(avisoPrincipal, avisoSimples);
  assert.equal(tela.buscar(enviarAnalise), undefined);
  assert.equal(tela.pedidos.length, 1);
  await tela.clicar('Quero conferir a clareza');
  conferirAviso('Transcrever e conferir a clareza', atalhoSoTexto, enviarAnalise, avisoAnalise);
  assert.equal(tela.pedidos.length, 1);
  await tela.clicar('Voltar à gravação');
  assert.match(tela.status(), /só neste aparelho/);
  assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
  await tela.clicar('Ver como transcrever');
  const envio = tela.botao(enviarAnalise);
  envio.click();
  envio.onclick();
  await setImmediate();
  const post = tela.pedidos.filter(pedido => pedido.method === 'POST');
  assert.equal(post.length, 1);
  assert.equal(post[0].destino, '/api/pronuncia');
  assert.equal(post[0].redirect, 'error');
  assert.deepEqual(post[0].headers, {
    'Content-Type': 'audio/wav', 'Idempotency-Key': '00000000-0000-4000-a000-000000000001',
    'X-Charles-Conta': 'conta-sintetica', 'X-Charles-Aviso': avisoAnalise.versaoAviso
  });
  assert.equal(post[0].body.type, 'audio/wav');
  assert.equal(tela.permissoes, 1);
  assert.deepEqual(eventos, []);
  assert.equal(tela.buscar(dicaDeTeste.dica, 'P'), undefined);
  await tela.clicar('Confirmar resposta');
  assert.deepEqual(eventos, [[frase, 'fala', dicaDeTeste]]);
});

// No aviso de teste, a finalidade não repete o título: as posições são achadas pelo texto do elemento.
const comClareza = { ...aviso, pronuncia: { ...avisoAnalise, finalidade: 'Ajudar na clareza' } };
const recadoDoAviso = 'Confira como o áudio será usado antes de enviar.';
// Cada candidato a começo ou fim do trecho tem um lugar próprio, para que a troca mude a conta.
const lugaresDaEscolha = {
  [recadoDoAviso]: [300, 320], 'Transcrever e conferir a clareza': [400, 430], 'voz-atalhos': [440, 480],
  DL: [500, 700], [enviarAnalise]: [880, 940], DETAILS: [960, 990],
  'Só transcrever': [560, 590], [enviarSoTexto]: [1000, 1060]
};
const lugaresDoAviso = {
  [recadoDoAviso]: [400, 420], DL: [500, 700], 'Enviar áudio para transcrever': [860, 900],
  'Voltar à gravação': [960, 1000]
};

function conferirFocoNoTitulo(tela, focos, titulo) {
  assert.equal(tela.doc.activeElement, tela.buscar(titulo, 'H2'));
  assert.deepEqual(focos.at(-1), [titulo, { preventScroll: true }]);
}

test('aviso à vista: com clareza, a página traz do título ao botão de enviar, e o foco fica no título', async t => {
  const tela = navegador(t, { fetch: () => resposta(comClareza) });
  const { janela, rolagens, focos, posicoes } = comResposta(t, tela);
  Object.assign(posicoes, lugaresDaEscolha);
  await gravar(tela);
  rolagens.length = 0;
  for (const [caso, de, alvo] of [['do alto, desce até o botão de enviar', 0, 232], ['de baixo, sobe até o título', 1000, 392]]) {
    janela.scrollY = de;
    await tela.clicar('Ver como transcrever');
    assert.deepEqual(rolagens.splice(0), [alvo], caso);
    conferirFocoNoTitulo(tela, focos, 'Transcrever e conferir a clareza');
    janela.scrollY = 0;
    await tela.clicar('Voltar à gravação');
    assert.deepEqual(rolagens.splice(0), [192], 'a volta pede de “Sua vez” até “Ver como transcrever”');
  }
});

test('aviso à vista: a troca entre “Só transcrever” e a clareza traz o trecho de cada tela', async t => {
  const tela = navegador(t, { fetch: () => resposta(comClareza) });
  const { janela, rolagens, focos, posicoes } = comResposta(t, tela);
  Object.assign(posicoes, lugaresDaEscolha);
  await lerAvisos(tela);
  rolagens.length = 0;
  for (const [atalho, titulo, de, alvo] of [
    [atalhoSoTexto, 'Só transcrever', 0, 352],
    ['Quero conferir a clareza', 'Transcrever e conferir a clareza', 0, 232],
    [atalhoSoTexto, 'Só transcrever', 1000, 552],
    ['Quero conferir a clareza', 'Transcrever e conferir a clareza', 1000, 392]
  ]) {
    janela.scrollY = de;
    await tela.clicar(atalho);
    assert.deepEqual(rolagens.splice(0), [alvo], `${titulo}, a partir de ${de}`);
    conferirFocoNoTitulo(tela, focos, titulo);
  }
});

test('aviso à vista: sem clareza, a página traz do recado a “Voltar à gravação”, que fica com o foco', async t => {
  for (const [caso, opcoes, oferecido, volta] of [
    ['na resposta', {}, aviso, [192]],
    ['no tema falado', { suaVez: undefined, aceitarAnalise: false, aoEnsaio: undefined }, avisosComAnalise, []]
  ]) await t.test(caso, async t => {
    const tela = navegador(t, { fetch: () => resposta(oferecido) });
    const { janela, rolagens, focos, posicoes } = comResposta(t, tela, opcoes);
    Object.assign(posicoes, lugaresDoAviso);
    await gravar(tela);
    rolagens.length = 0;
    for (const [de, alvo] of [[0, 292], [1000, 392]]) {
      janela.scrollY = de;
      await tela.clicar('Ver como transcrever');
      assert.deepEqual(rolagens.splice(0), [alvo], `a partir de ${de}`);
      assert.equal(tela.doc.activeElement, tela.botao('Voltar à gravação'));
      assert.deepEqual(focos.at(-1), ['Voltar à gravação', { preventScroll: true }]);
      janela.scrollY = 0;
      await tela.clicar('Voltar à gravação');
      assert.deepEqual(rolagens.splice(0), volta, 'a volta à gravação não muda');
    }
  });
});

test('aviso à vista: com o Menu aberto na chegada, a tela troca sem mexer no foco nem na rolagem', async t => {
  for (const [caso, oferecido, lugares, envio] of [
    ['com clareza', comClareza, lugaresDaEscolha, enviarAnalise],
    ['sem clareza', aviso, lugaresDoAviso, 'Enviar áudio para transcrever']
  ]) await t.test(caso, async t => {
    const consulta = pendente();
    const tela = navegador(t, { fetch: () => consulta.promise });
    const menu = tela.doc.createElement('details');
    const itemDoMenu = tela.doc.createElement('button');
    tela.doc.getElementById = id => id === 'menu' ? menu : null;
    const { janela, rolagens, focos, posicoes } = comResposta(t, tela);
    Object.assign(posicoes, lugares);
    await lerAvisos(tela);
    menu.open = true;
    itemDoMenu.focus();
    rolagens.length = janela.scrollY = 0;
    const antes = focos.length;
    consulta.resolver(resposta(oferecido));
    await setImmediate();
    tela.botao(envio);
    assert.equal(tela.status(), recadoDoAviso);
    assert.deepEqual([focos.slice(antes), rolagens, menu.open], [[], [], true]);
    assert.equal(tela.doc.activeElement, itemDoMenu);
    if (oferecido !== comClareza) return;
    // Fechado o Menu, a tela seguinte volta a pedir foco e rolagem.
    menu.open = false;
    await tela.clicar(atalhoSoTexto);
    assert.deepEqual(rolagens, [352]);
    conferirFocoNoTitulo(tela, focos, 'Só transcrever');
  });
});

test('aviso à vista: com o Menu aberto, o atalho acionado sem foco no botão foca o título e pede o trecho', async t => {
  const tela = navegador(t, { fetch: () => resposta(comClareza) });
  const menu = tela.doc.createElement('details');
  const itemDoMenu = tela.doc.createElement('button');
  tela.doc.getElementById = id => id === 'menu' ? menu : null;
  const { janela, rolagens, focos, posicoes } = comResposta(t, tela);
  Object.assign(posicoes, lugaresDaEscolha);
  await lerAvisos(tela);
  for (const [atalho, titulo, alvo] of [
    [atalhoSoTexto, 'Só transcrever', 352],
    ['Quero conferir a clareza', 'Transcrever e conferir a clareza', 232]
  ]) {
    menu.open = true;
    itemDoMenu.focus();
    rolagens.length = janela.scrollY = 0;
    // O `click()` da tela falsa leva o foco ao botão. No acionamento sem foco, só a ação roda.
    tela.botao(atalho).onclick();
    assert.deepEqual(rolagens, [alvo], titulo);
    conferirFocoNoTitulo(tela, focos, titulo);
  }
});

test('aviso à vista: o Menu é lido uma vez, antes de a tela trocar, e os atalhos não o leem', async t => {
  for (const [caso, oferecido] of [['com clareza', comClareza], ['sem clareza', aviso]]) await t.test(caso, async t => {
    const tela = navegador(t, { fetch: () => resposta(oferecido) });
    const menu = tela.doc.createElement('details');
    const leituras = [];
    tela.doc.getElementById = id => {
      if (id !== 'menu') return null;
      leituras.push(tela.status());
      return menu;
    };
    montar(tela);
    await lerAvisos(tela);
    assert.equal(tela.status(), recadoDoAviso);
    assert.deepEqual(leituras, ['Consultando o aviso de transcrição…']);
    if (oferecido !== comClareza) return;
    await tela.clicar(atalhoSoTexto);
    await tela.clicar('Quero conferir a clareza');
    assert.equal(leituras.length, 1);
  });
});

test('clareza: descartar ou escrever em cada aviso encerra a gravação sem enviar', async t => {
  for (const [titulo, envio] of [
    ['Transcrever e conferir a clareza', enviarAnalise], ['Só transcrever', enviarSoTexto]
  ]) {
    for (const saida of ['Descartar e voltar', 'Prefiro escrever']) {
      await t.test(titulo + ' / ' + saida, async t => {
        const tela = navegador(t, { fetch: () => resposta(avisosComAnalise) });
        const campo = tela.doc.createElement('textarea');
        tela.raiz.append(campo);
        let chamadasEscrita = 0;
        const { desmontar, eventos } = montar(tela, {
          aoEscrever() {
            chamadasEscrita++;
            campo.focus();
          }
        });
        await lerAvisos(tela);
        if (envio === enviarSoTexto) await tela.clicar(atalhoSoTexto);
        assert.equal(tela.doc.activeElement, tela.buscar(titulo, 'H2'));
        const enviar = tela.botao(envio);
        assert.equal(desmontar.pendente(), true);

        await tela.clicar(saida);
        const botaoGravar = tela.botao('Gravar minha resposta');
        const vaiEscrever = saida === 'Prefiro escrever';
        assert.equal(desmontar.pendente(), false);
        assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
        assert.equal(tela.buscar('Ver como transcrever'), undefined);
        assert.equal(tela.doc.activeElement, vaiEscrever ? campo : botaoGravar);
        assert.equal(chamadasEscrita, vaiEscrever ? 1 : 0);
        assert.deepEqual(eventos, []);

        enviar.onclick();
        await setImmediate();
        assert.deepEqual(tela.pedidos.map(({ destino, method, body }) => [destino, method, body]), [
          ['/api/transcricao', undefined, undefined]
        ]);
        assert.deepEqual(tela.decodificacoes, []);
      });
    }
  }
});

test('clareza: enviar só para transcrever ignora qualquer análise na resposta', async t => {
  const tela = navegador(t, {
    fetch: ({ method }) => resposta(method ? { texto: frase, pronuncia: dicaDeTeste } : avisosComAnalise)
  });
  const { eventos } = montar(tela, { copiarTexto: true });
  await lerAvisos(tela);
  await tela.clicar(atalhoSoTexto);
  await tela.clicar(enviarSoTexto);
  const post = tela.pedidos.filter(pedido => pedido.method === 'POST');
  assert.equal(post.length, 1);
  assert.equal(post[0].destino, '/api/transcricao');
  assert.equal(post[0].headers['X-Charles-Aviso'], aviso.versaoAviso);
  assert.equal(tela.doc.activeElement.value, frase);
  await tela.clicar('Usar este texto');
  assert.deepEqual(eventos, [[frase, 'fala']]);
});

test('clareza: versão de aviso no limite de 64 caracteres oferece análise', async t => {
  const versaoAviso = 'v'.repeat(64);
  const pronuncia = { ...avisoAnalise, versaoAviso };
  const tela = navegador(t, {
    fetch: ({ method }) => resposta(method ? { texto: frase } : { ...aviso, pronuncia })
  });
  montar(tela);
  await lerAvisos(tela);
  assert.ok(tela.buscar(versaoAviso, 'P'));
  await tela.clicar(enviarAnalise);
  const envio = tela.pedidos.at(-1);
  assert.equal(envio.method, 'POST');
  assert.equal(envio.destino, '/api/pronuncia');
  assert.equal(envio.headers['X-Charles-Aviso'], versaoAviso);
});

test('clareza: anúncio ausente ou inválido mantém somente a transcrição antiga', async t => {
  for (const [caso, pronuncia] of [
    ['ausente', undefined], ['desligada', { ...avisoAnalise, ativo: false }],
    ['limite diferente', { ...avisoAnalise, maxMs: 31000 }],
    ['sem destinatário', { ...avisoAnalise, processador: ' ' }],
    ['sem finalidade', { ...avisoAnalise, finalidade: 1 }],
    ['sem retenção', { ...avisoAnalise, retencao: '' }],
    ['versão malformada', { ...avisoAnalise, versaoAviso: 'aviso de análise' }],
    ['versão com 65 caracteres', { ...avisoAnalise, versaoAviso: 'v'.repeat(65) }],
    ['versão repetida', { ...avisoAnalise, versaoAviso: aviso.versaoAviso }]
  ]) {
    await t.test(caso, async t => {
      const tela = navegador(t, {
        fetch: ({ method }) => resposta(method ? { texto: frase } : { ...aviso, pronuncia })
      });
      const { eventos } = montar(tela);
      await lerAvisos(tela);
      assert.equal(tela.buscar(enviarAnalise), undefined);
      assert.equal(tela.buscar(atalhoSoTexto), undefined);
      await tela.clicar('Enviar áudio para transcrever');
      assert.equal(tela.pedidos.at(-1).destino, '/api/transcricao');
      assert.equal(tela.pedidos.at(-1).headers['X-Charles-Aviso'], aviso.versaoAviso);
      await tela.clicar('Confirmar resposta');
      assert.deepEqual(eventos, [[frase, 'fala']]);
    });
  }
});

test('clareza: um aviso de análise sozinho não autoriza envio', async t => {
  const tela = navegador(t, { fetch: () => resposta({ ...avisosComAnalise, ativo: false }) });
  montar(tela);
  await lerAvisos(tela);
  assert.equal(tela.buscar(enviarAnalise), undefined);
  assert.equal(tela.buscar(atalhoSoTexto), undefined);
  assert.equal(tela.buscar('Enviar áudio para transcrever'), undefined);
  tela.botao('Ouvir minha gravação');
  tela.botao('Prefiro escrever');
  assert.equal(tela.pedidos.length, 1);
});

test('clareza: só a página de ensaio com o indicador ativo marca a consulta e a análise', async t => {
  const pronto = 'Ensaio com áudio sintético e progresso temporário.';
  for (const [caso, caminho, indicador, sufixo] of [
    ['ensaio ativo', '/ensaio.html', pronto, '?ensaio=1'],
    ['página normal', '/', pronto, ''],
    ['ensaio sem indicador', '/ensaio.html', undefined, ''],
    ['ensaio não iniciou', '/ensaio.html', 'O ensaio não pôde começar.', '']
  ]) {
    await t.test(caso, async t => {
      const tela = navegador(t, {
        fetch: ({ method }) => resposta(method ? { texto: frase } : avisosComAnalise)
      });
      configurarPagina(tela, caminho, indicador);
      montar(tela);
      await lerAvisos(tela);
      await tela.clicar(enviarAnalise);
      assert.deepEqual(tela.pedidos.map(({ destino }) => destino), [
        '/api/transcricao' + sufixo, '/api/pronuncia' + sufixo
      ]);
      await tela.clicar('Descartar e voltar');
      await lerAvisos(tela);
      await tela.clicar(atalhoSoTexto);
      await tela.clicar(enviarSoTexto);
      assert.equal(tela.pedidos.at(-1).destino, '/api/transcricao');
    });
  }
});

test('clareza: dúvida acessível aparece na conferência e nunca segue como dica', async t => {
  for (const corrigir of [false, true]) await t.test(corrigir ? 'editar' : 'confirmar', async t => {
    const tela = navegador(t, {
      fetch: ({ method }) => resposta(method ? { texto: frase, pronuncia: duvidaDeTeste } : avisosComAnalise)
    });
    const { eventos } = montar(tela);
    await lerAvisos(tela);
    assert.equal(tela.buscar('window', 'Q'), undefined);
    await tela.clicar(enviarAnalise);
    const campo = tela.doc.activeElement;
    assert.equal(campo.tagName, 'TEXTAREA');
    assert.equal(campo.value, frase);
    const duvida = tela.raiz.todos().find(el => el.id === campo.atributos.get('aria-describedby'));
    assert.ok(duvida, 'dúvida referenciada pelo campo');
    assert.equal(duvida.textContent, 'Entendi aisle. Você quis dizer window?');
    assert.deepEqual(duvida.filhos.filter(el => el.tagName === 'Q').map(el => el.lang), ['en', 'en']);
    assert.deepEqual(eventos, []);
    const esperado = corrigir ? frase.replace('aisle', 'window') : frase;
    if (corrigir) {
      await tela.clicar('Editar texto');
      campo.value = esperado;
      campo.oninput();
      assert.equal(tela.buscar('window', 'Q'), undefined);
      assert.equal(campo.atributos.has('aria-describedby'), false);
      campo.oninput();
    }
    await tela.clicar('Confirmar resposta');
    assert.deepEqual(eventos, [[esperado, corrigir ? 'editada' : 'fala']]);
    assert.equal(tela.buscar('window', 'Q'), undefined);
    assert.equal(tela.pedidos.length, 2);
  });
});

test('clareza: fala clara segue apenas após confirmação sem edição', async t => {
  const tela = navegador(t, {
    fetch: ({ method }) => resposta(method ? { texto: frase, pronuncia: { tipo: 'clara' } } : avisosComAnalise)
  });
  const { eventos } = montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  assert.deepEqual(eventos, []);
  await tela.clicar('Confirmar resposta');
  assert.deepEqual(eventos, [[frase, 'fala', { tipo: 'clara' }]]);
});

test('clareza: editar, até revertendo o texto, deixa a análise para trás', async t => {
  for (const entrada of ['edição revertida', 'campo alterado sem evento']) await t.test(entrada, async t => {
    const tela = navegador(t, {
      fetch: ({ method }) => resposta(method ? { texto: frase, pronuncia: dicaDeTeste } : avisosComAnalise)
    });
    const { eventos } = montar(tela);
    await lerAvisos(tela);
    await tela.clicar(enviarAnalise);
    const campo = tela.doc.activeElement;
    await tela.clicar('Editar texto');
    campo.value = 'Thanks.';
    if (entrada === 'edição revertida') {
      assert.doesNotThrow(() => campo.oninput());
      campo.value = frase;
      campo.oninput();
    }
    await tela.clicar('Confirmar resposta');
    assert.deepEqual(eventos, [[campo.value, 'editada']]);
  });
});

test('clareza: trecho e dica nos limites de 120 e 240 caracteres seguem com o texto', async t => {
  const texto = trechoDe120 + '.';
  const pronuncia = { ...dicaDeTeste, trecho: trechoDe120, dica: 'a'.repeat(240) };
  const tela = navegador(t, {
    fetch: ({ method }) => resposta(method ? { texto, pronuncia } : avisosComAnalise)
  });
  const { eventos } = montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  assert.equal(tela.doc.activeElement.value, texto);
  await tela.clicar('Confirmar resposta');
  assert.deepEqual(eventos, [[texto, 'fala', pronuncia]]);
});

test('clareza: alternativa no limite de 80 caracteres aparece ao conferir o texto', async t => {
  const alternativa = 'a'.repeat(80);
  const tela = navegador(t, {
    fetch: ({ method }) => resposta(method ? { texto: frase, pronuncia: { ...duvidaDeTeste, alternativa } }
      : avisosComAnalise)
  });
  montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  const citacao = tela.buscar(alternativa, 'Q');
  assert.ok(citacao, 'alternativa de 80 caracteres visível');
  assert.equal(tela.doc.activeElement.atributos.get('aria-describedby'), citacao.pai.id);
});

test('clareza: análise ausente ou fora do contrato preserva só o texto', async t => {
  const trechoDe121 = trechoDe120 + 's';
  for (const [caso, pronuncia, texto = frase] of [
    ['abstenção', null],
    ['tipo desconhecido', { ...duvidaDeTeste, dica: dicaDeTeste.dica, tipo: 'sotaque' }],
    ['trecho de outro contexto', { ...dicaDeTeste, trecho: 'bus' }],
    ['trecho vazio', { ...dicaDeTeste, trecho: ' ' }],
    ['trecho com 121 caracteres', { ...dicaDeTeste, trecho: trechoDe121 }, trechoDe121 + '.'],
    ['dica vazia', { ...dicaDeTeste, dica: '' }],
    ['dica sem palavras', { ...dicaDeTeste, dica: '???' }],
    ['dica em lista', { ...dicaDeTeste, dica: [dicaDeTeste.dica] }],
    ['dica muito longa', { ...dicaDeTeste, dica: 'a'.repeat(241) }],
    ['alternativa vazia', { ...duvidaDeTeste, alternativa: '' }],
    ['alternativa muito longa', { ...duvidaDeTeste, alternativa: 'a'.repeat(81) }],
    ['alternativa igual', { ...duvidaDeTeste, alternativa: 'Aisle?' }]
  ]) {
    await t.test(caso, async t => {
      const tela = navegador(t, {
        fetch: ({ method }) => resposta(method ? { texto, pronuncia } : avisosComAnalise)
      });
      const { eventos } = montar(tela);
      await lerAvisos(tela);
      await tela.clicar(enviarAnalise);
      assert.equal(tela.doc.activeElement.value, texto);
      assert.equal(tela.doc.activeElement.atributos.has('aria-describedby'), false);
      await tela.clicar('Confirmar resposta');
      assert.deepEqual(eventos, [[texto, 'fala']]);
    });
  }
});

test('clareza: erro deixa a escolha explícita e usa a mesma chave se trocar de serviço', async t => {
  for (const falha of [429, 503, 'rede']) await t.test(String(falha), async t => {
    const tela = navegador(t, {
      fetch({ method }, destino) {
        if (!method) return resposta(avisosComAnalise);
        if (destino === '/api/transcricao') return resposta({}, 409);
        if (falha === 'rede') throw new TypeError('Erro sintético de rede');
        return resposta({}, falha);
      }
    });
    const { eventos } = montar(tela);
    await lerAvisos(tela);
    await tela.clicar(enviarAnalise);
    assert.match(tela.status(), falha === 'rede' ? /confirmar o envio/ : /análise de clareza está indisponível/);
    assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
    await tela.clicar('Ver como transcrever');
    assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
    await tela.clicar(atalhoSoTexto);
    await tela.clicar(enviarSoTexto);
    const [primeiro, segundo] = tela.pedidos.filter(pedido => pedido.method === 'POST');
    assert.equal(primeiro.destino, '/api/pronuncia');
    assert.equal(segundo.destino, '/api/transcricao');
    assert.equal(primeiro.body, segundo.body);
    assert.equal(primeiro.headers['Idempotency-Key'], segundo.headers['Idempotency-Key']);
    assert.equal(tela.decodificacoes.length, 1);
    assert.match(tela.status(), /envio já foi recebido/);
    assert.equal(tela.buscar('Ver como transcrever'), undefined);
    assert.deepEqual(eventos, []);
  });
});

test('clareza: falha definitiva aponta para regravar ou escrever sem novo envio', async t => {
  const tela = navegador(t, {
    fetch: ({ method }) => method ? resposta({}, 502) : resposta(avisosComAnalise)
  });
  const { eventos } = montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  assert.match(tela.status(), /Não consegui transcrever e conferir a clareza.*regravar ou escrever/);
  assert.equal(tela.buscar('Ver como transcrever'), undefined);
  assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
  assert.deepEqual(eventos, []);
});

test('clareza: desativação após rejeitar aviso exige nova confirmação sem análise', async t => {
  let ativos = true;
  const tela = navegador(t, {
    fetch({ method }, destino) {
      if (destino === '/api/conta') return resposta({ conta: 'conta-sintetica' });
      if (!method) return resposta(ativos ? avisosComAnalise : aviso);
      if (destino === '/api/pronuncia') {
        ativos = false;
        return resposta({}, 403);
      }
      return resposta({ texto: frase });
    }
  });
  const { eventos } = montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  assert.match(tela.status(), /aviso atualizado/);
  assert.equal(tela.pedidos.at(-1).destino, '/api/conta');
  await tela.clicar('Ver como transcrever');
  assert.equal(tela.buscar(enviarAnalise), undefined);
  assert.equal(tela.pedidos.filter(pedido => pedido.method === 'POST').length, 1);
  await tela.clicar('Enviar áudio para transcrever');
  const [primeiro, segundo] = tela.pedidos.filter(pedido => pedido.method === 'POST');
  assert.equal(segundo.headers['Idempotency-Key'], primeiro.headers['Idempotency-Key']);
  await tela.clicar('Confirmar resposta');
  assert.deepEqual(eventos, [[frase, 'fala']]);
});

test('clareza: cancelar, ocultar ou trocar de conta ignora análise tardia', async t => {
  const sair = {
    cancelar: tela => tela.clicar('Cancelar'),
    ocultar: tela => tela.ocultar(),
    'trocar conta': (tela, vida) => vida.abort()
  };
  for (const [caso, parar] of Object.entries(sair)) await t.test(caso, async t => {
    const rede = pendente();
    const tela = navegador(t, {
      fetch: ({ method }) => method ? rede.promise : resposta(avisosComAnalise)
    });
    const { eventos, vida } = montar(tela);
    await lerAvisos(tela);
    await tela.clicar(enviarAnalise);
    const post = tela.pedidos.at(-1);
    assert.match(tela.status(), /Transcrevendo e conferindo a clareza/);
    tela.botao('Prefiro escrever');
    await parar(tela, vida);
    assert.equal(post.signal.aborted, true);
    rede.resolver(resposta({ texto: frase, pronuncia: duvidaDeTeste }));
    await setImmediate();
    assert.equal(tela.buscar('window', 'Q'), undefined);
    assert.equal(tela.buscar('Confirmar resposta'), undefined);
    assert.equal(tela.pedidos.length, 2);
    assert.deepEqual(eventos, []);
  });
});

test('clareza: regravar descarta a observação e inicia outra operação', async t => {
  let envios = 0;
  const tela = navegador(t, {
    fetch: ({ method }) => resposta(method ? {
      texto: frase, pronuncia: ++envios === 1 ? duvidaDeTeste : null
    } : avisosComAnalise)
  });
  const { eventos } = montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  assert.ok(tela.buscar('window', 'Q'));
  const anterior = tela.botao('Confirmar resposta');
  await tela.clicar('Gravar de novo');
  anterior.onclick();
  assert.equal(tela.buscar('window', 'Q'), undefined);
  await tela.clicar('Parar gravação');
  await tela.clicar('Ver como transcrever');
  await tela.clicar(enviarAnalise);
  await tela.clicar('Confirmar resposta');
  const [primeiro, segundo] = tela.pedidos.filter(pedido => pedido.method === 'POST');
  assert.notEqual(primeiro.headers['Idempotency-Key'], segundo.headers['Idempotency-Key']);
  assert.deepEqual(eventos, [[frase, 'fala']]);
});

test('clareza: ditado sem análise mantém as funções de transcrição simples', async t => {
  const tela = navegador(t, {
    fetch: ({ method }) => resposta(method ? { texto: 'Viagens' } : avisosComAnalise)
  });
  const { eventos } = montar(tela, { aceitarAnalise: false, copiarTexto: true });
  await lerAvisos(tela);
  assert.equal(tela.buscar(enviarAnalise), undefined);
  assert.equal(tela.buscar(atalhoSoTexto), undefined);
  await tela.clicar('Enviar áudio para transcrever');
  await tela.clicar('Usar este texto');
  assert.equal(tela.pedidos.at(-1).destino, '/api/transcricao');
  assert.deepEqual(eventos, [['Viagens', 'fala']]);
});

test('clareza: gravador só de ensaio permite repetir, concluir e descartar sem envio', async t => {
  const tela = navegador(t);
  const { eventos, desmontar } = montar(tela, { somenteEnsaio: true });
  await tela.clicar('Gravar minha resposta');
  assert.equal(tela.buscar('Parar e escrever'), undefined);
  await tela.clicar('Parar gravação');
  assert.ok(!tela.raiz.todos().some(el => /^H[1-6]$/.test(el.tagName)));
  assert.equal(tela.status(), 'Gravação pronta.');
  assert.equal(tela.doc.activeElement, tela.botao('Ouvir minha gravação'));
  assert.equal(tela.buscar('Ver como transcrever'), undefined);
  assert.equal(tela.buscar('Prefiro escrever'), undefined);
  await tela.clicar('Ouvir minha gravação');
  await tela.clicar('Parar de ouvir');
  await tela.clicar('Gravar de novo');
  await tela.clicar('Parar gravação');
  await tela.clicar('Descartar');
  assert.equal(desmontar.pendente(), false);
  await gravar(tela);
  await tela.clicar('Só praticar, sem enviar');
  assert.equal(desmontar.pendente(), false);
  await gravar(tela);
  tela.ocultar();
  assert.equal(desmontar.pendente(), false);
  assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
  assert.deepEqual(tela.pedidos, []);
  assert.deepEqual(eventos, [['ensaio']]);
});

test('clareza: gravador só de ensaio mantém saída local quando não pode gravar', async t => {
  for (const [caso, opcoes] of [
    ['microfone bloqueado', { permissao: () => { throw new DOMException('', 'NotAllowedError'); } }],
    ['gravador indisponível', { semGravador: true }],
    ['falha ao capturar', { erroStart: true }]
  ]) {
    await t.test(caso, async t => {
      const tela = navegador(t, opcoes);
      const { eventos } = montar(tela, { somenteEnsaio: true });
      await tela.clicar('Gravar minha resposta');
      tela.botao('Gravar minha resposta');
      assert.doesNotMatch(tela.status(), /escrever/);
      assert.equal(tela.buscar('Prefiro escrever'), undefined);
      assert.deepEqual(tela.pedidos, []);
      assert.deepEqual(eventos, []);
    });
  }
});

test('avisa ao voltar de um ensaio pendente e mantém o erro do gravador visível', async t => {
  for (const [caso, motivo] of [
    ['permissão negada', /microfone está bloqueado/],
    ['erro do gravador', /gravação foi interrompida/],
    ['áudio vazio', /gravação ficou vazia/],
    ['descarte', /^$/]
  ]) {
    await t.test(caso, async t => {
      const acesso = Promise.withResolvers();
      const tela = navegador(t, {
        permissao: caso === 'permissão negada' ? () => acesso.promise : undefined,
        vazio: caso === 'áudio vazio'
      });
      const retornos = [];
      let desmontar;
      desmontar = montar(tela, {
        somenteEnsaio: true,
        aoVoltarAoInicio: (...args) => retornos.push({
          argumentos: args, pendente: desmontar?.pendente(), status: tela.status()
        })
      }).desmontar;
      assert.deepEqual(retornos, []);
      await tela.clicar('Gravar minha resposta');
      assert.equal(desmontar.pendente(), true);
      assert.deepEqual(retornos, []);

      if (caso === 'permissão negada') {
        acesso.reject(new DOMException('Falha sintética', 'NotAllowedError'));
        await setImmediate();
      } else if (caso === 'erro do gravador') {
        tela.gravadores[0].onerror();
      } else if (caso === 'áudio vazio') {
        await tela.clicar('Parar gravação');
      } else {
        await tela.clicar('Descartar gravação');
      }

      assert.equal(retornos.length, 1);
      assert.deepEqual(retornos[0].argumentos, []);
      assert.equal(retornos[0].pendente, false);
      assert.match(retornos[0].status, motivo);
      assert.match(tela.status(), motivo);
      tela.botao('Gravar minha resposta');
      assert.deepEqual(tela.pedidos, []);
    });
  }
});

test('clareza: erro de conversão mantém a gravação e não inicia o POST', async t => {
  const tela = navegador(t, {
    decoder: () => { throw new TypeError('Conversão sintética interrompida'); },
    fetch: () => resposta(avisosComAnalise)
  });
  const { eventos } = montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  assert.match(tela.status(), /Não consegui transcrever e conferir a clareza agora/);
  tela.botao('Ouvir minha gravação');
  tela.botao('Prefiro escrever');
  assert.equal(tela.pedidos.length, 1);
  assert.deepEqual(eventos, []);
});

test('clareza: resposta de outra conta encerra a tentativa e descarta o áudio', async t => {
  const tela = navegador(t, {
    fetch({ method }, destino) {
      if (method) return resposta({}, 403);
      if (destino === '/api/conta') return resposta({ conta: 'outra-conta-sintetica' });
      return resposta(avisosComAnalise);
    }
  });
  const { eventos, desmontar } = montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  assert.equal(desmontar.pendente(), false);
  assert.equal(tela.buscar('Ouvir minha gravação'), undefined);
  assert.deepEqual(eventos, [['expirar']]);
  assert.deepEqual(tela.pedidos.map(({ method, destino }) => [method, destino]), [
    [undefined, '/api/transcricao'], ['POST', '/api/pronuncia'], [undefined, '/api/conta']
  ]);
});

test('clareza: cancelar durante a leitura ignora o comentário pendente', async t => {
  const leitura = pendente();
  const tela = navegador(t, {
    fetch: ({ method }) => method ? { ...resposta(null), json: () => leitura.promise } : resposta(avisosComAnalise)
  });
  const { eventos } = montar(tela);
  await lerAvisos(tela);
  await tela.clicar(enviarAnalise);
  await tela.clicar('Cancelar');
  leitura.resolver({ texto: frase, pronuncia: duvidaDeTeste });
  await setImmediate();
  assert.equal(tela.buscar('window', 'Q'), undefined);
  assert.equal(tela.buscar('Confirmar resposta'), undefined);
  assert.deepEqual(eventos, []);
});

const dicaDoEnsaio = { tipo: 'dica', trecho: 'aisle', dica: 'Em aisle, o s é mudo.' };

function montarEnsaio(tela) {
  const vida = new AbortController();
  // Como no ciclo da página: os dois eventos chamam o que a tela registrou, antes dos ouvintes do gravador.
  const saida = new EventTarget(), esconder = () => saida.dispatchEvent(new Event('ocultar'));
  tela.doc.addEventListener('visibilitychange', () => { if (tela.doc.hidden) esconder(); });
  tela.doc.defaultView.addEventListener('pagehide', esconder);
  const retorno = montarRetornoOral({ conta: 'conta-sintetica', falar, pararAudio,
    montarVoz: (local, opcoes) => montarVoz(local, { ...opcoes, signal: AbortSignal.any([vida.signal, opcoes.signal]) }),
    aoOcultar: (fn, signal) => saida.addEventListener('ocultar', () => fn(), { signal })
  }, tela.raiz, dicaDoEnsaio, () => {});
  tela.recado = () => tela.raiz.todos().find(no => no.className === 'voz').filhos[0].textContent;
  return { retorno, vida };
}

test('bloquear ou ocultar descarta o ensaio real em cada estado e desliga o microfone', async t => {
  const fins = {
    bloquear: (_, retorno) => retorno.ocultar(),
    ocultar: tela => tela.ocultar(),
    'sair da página': tela => tela.doc.defaultView.dispatchEvent(new Event('pagehide'))
  };
  for (const estado of ['pedido de microfone', 'gravando', 'preparando', 'pronta', 'ouvindo a gravação']) {
    for (const [fim, encerrar] of Object.entries(fins)) await t.test(`${estado}, ${fim}`, async t => {
      const acesso = pendente();
      const tela = navegador(t, {
        paradaManual: estado === 'preparando',
        permissao: estado === 'pedido de microfone' ? () => acesso.promise : undefined,
        tocar: () => new Promise(() => {})
      });
      const { retorno, vida } = montarEnsaio(tela);
      await tela.clicar('Gravar meu ensaio');
      if (!['pedido de microfone', 'gravando'].includes(estado)) await tela.clicar('Parar gravação');
      if (estado === 'ouvindo a gravação') await tela.clicar('Ouvir minha gravação');
      encerrar(tela, retorno);
      // A permissão e o arquivo que chegam depois não reabrem o ensaio.
      if (estado === 'pedido de microfone') acesso.resolver(tela.fluxo());
      if (estado === 'preparando') tela.gravadores[0].finalizar();
      await setImmediate();
      assert.equal(tela.trilhas.length, 1);
      assert.equal(tela.trilhas[0].paradas, 1);
      assert.equal(tela.gravadores.every(({ state }) => state === 'inactive'), true);
      assert.equal(tela.audios.every(audio => audio.src === undefined), true);
      assert.deepEqual(tela.raiz.todos().filter(no => no.tagName === 'BUTTON').map(no => no.textContent),
        ['Ouvir trecho', 'Devagar', 'Gravar meu ensaio']);
      assert.equal(tela.recado(), fim === 'bloquear' ? '' : 'A gravação foi descartada ao ocultar a página.');
      assert.deepEqual(tela.pedidos, []);
      vida.abort();
    });
  }
});

test('o recado do ensaio descartado ao ocultar também aparece depois de bloquear os envios', async t => {
  const tela = navegador(t);
  const { retorno } = montarEnsaio(tela);
  await tela.clicar('Gravar meu ensaio');
  retorno.ocultar();
  await tela.clicar('Gravar meu ensaio');
  tela.ocultar();
  assert.equal(tela.trilhas[1].paradas, 1);
  assert.equal(tela.recado(), 'A gravação foi descartada ao ocultar a página.');
  tela.mostrar();
  assert.equal(tela.recado(), 'A gravação foi descartada ao ocultar a página.');
});
