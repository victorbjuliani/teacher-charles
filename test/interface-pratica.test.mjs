import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { livre } from '../public/pratica.js';
import { lerRegras } from './support/regras-css.mjs';

class Elemento extends EventTarget {
  constructor(doc, tag) {
    super();
    // Fora da impressão: uma comparação que falha percorreria a árvore sem fim.
    Object.defineProperties(this, {
      ownerDocument: { value: doc },
      pai: { value: null, writable: true }
    });
    this.tag = tag;
    this.filhos = [];
    this.value = '';
    this.texto = '';
  }
  get textContent() { return this.texto + this.filhos.map(filho => filho.textContent).join(''); }
  set textContent(valor) { this.replaceChildren(); this.texto = String(valor); }
  append(...filhos) {
    for (const filho of filhos) {
      filho.remove();
      filho.pai = this;
      this.filhos.push(filho);
    }
  }
  prepend(filho) {
    this.append(filho);
    this.filhos.unshift(this.filhos.pop());
  }
  remove() {
    if (this.pai) this.pai.filhos = this.pai.filhos.filter(filho => filho !== this);
  }
  replaceChildren(...filhos) { this.filhos = []; this.append(...filhos); }
  replaceWith(...filhos) {
    const lista = [...this.pai.filhos];
    lista.splice(lista.indexOf(this), 1, ...filhos);
    this.pai.replaceChildren(...lista);
  }
  get lastChild() { return this.filhos.at(-1); }
  get childElementCount() { return this.filhos.length; }
  contains(no) { return no === this || this.filhos.some(filho => filho.contains(no)); }
  // Como no navegador, só um controle ou quem tem tabindex recebe o foco.
  focus() {
    if (['button', 'textarea', 'summary'].includes(this.tag) || this.tabIndex !== undefined) this.ownerDocument.activeElement = this;
  }
  setAttribute(chave, valor) { this[chave] = valor; }
  removeAttribute(chave) { delete this[chave]; }
  // Anota o que o elemento mostrava quando foi trazido à janela.
  scrollIntoView(opcoes) { this.rolagem = { ...opcoes, texto: this.textContent }; }
}

const aviso = { ativo: true, processador: 'Processador sintético', finalidade: 'Teste local', retencao: 'Nenhuma',
  versaoAviso: 'pratica-teste' };
const resposta = {
  ingles: 'Is Friday good for you?', traducao: 'Sexta é um bom dia para você?',
  dica: 'Confirme o dia.', exemplo: 'Friday works for me.', sentido: 'Sexta serve para mim.'
};
const pedido = 'Quero confirmar a data.';

function fixture(t, { ativo = false, aguardar, confirmados, dados = {}, post, avisar, falar } = {}) {
  const doc = new EventTarget();
  const janela = new EventTarget();
  doc.defaultView = janela;
  doc.createElement = tag => new Elemento(doc, tag);
  doc.createElementNS = (_, tag) => new Elemento(doc, tag);
  // Como no ciclo da página: os dois eventos chamam o que a tela registrou, antes dos ouvintes do gravador.
  const saida = new EventTarget(), esconder = () => saida.dispatchEvent(new Event('ocultar'));
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) esconder(); });
  janela.addEventListener('pagehide', esconder);
  const raiz = doc.createElement('main');
  const vida = new AbortController();
  t.after(() => vida.abort());
  janela.crypto = crypto;
  const chamadas = [], gravacoes = [], recomendacoes = [];
  let montagens = 0, paradas = 0;
  janela.fetch = async (url, opcoes) => {
    chamadas.push({ url, ...opcoes });
    if (opcoes.method === 'POST') return post ? post() : Response.json(resposta);
    return Response.json({ ...aviso, ativo });
  };
  const habilidade = { id: 'reservas', titulo: 'Fazer uma reserva', descritor: pedido };
  const ctx = {
    raiz, signal: vida.signal, conta: 'conta-sintetica', dados, confirmados, habilidades: [habilidade],
    cenas: [{ id: 'reserva', habilidade: habilidade.id }],
    aoOcultar: (fn, signal) => saida.addEventListener('ocultar', () => fn(), { signal }),
    aoSair() {}, aoVoltar() {}, ir() {}, perguntar: async () => true, pararAudio() { paradas++; }, avisar, falar,
    montarVoz(container, opcoes) {
      montagens++;
      const painel = doc.createElement('section');
      painel.className = 'voz';
      const gravar = doc.createElement('button');
      gravar.textContent = opcoes.rotulo;
      gravar.className = 'principal';
      painel.append(gravar);
      container.append(painel);
      return () => painel.remove();
    },
    salvar: async proximo => { gravacoes.push(proximo); return aguardar ?? true; },
    guardar: async frase => { gravacoes.push(frase); return true; },
    sugerirHabilidade: () => habilidade.id,
    sugerirResumo: () => 'Confira a data e o que foi combinado.',
    recomendar(base, cenas) { recomendacoes.push(base); return { cena: cenas[0] }; }
  };
  livre(ctx);
  function buscar(condicao, local = raiz) {
    if (local.hidden) return;
    if (condicao(local)) return local;
    for (const filho of local.filhos) {
      const no = buscar(condicao, filho);
      if (no) return no;
    }
  }
  return {
    doc, janela, chamadas, gravacoes, recomendacoes, buscar,
    get paradas() { return paradas; },
    get montagens() { return montagens; },
    campo: () => buscar(no => no.tag === 'textarea'),
    status: () => buscar(no => no.role === 'status').textContent,
    clicar: texto => buscar(no => no.tag === 'button' && no.textContent === texto).onclick(),
    texto: () => (buscar(no => no.tag === 'textarea')?.value) ?? buscar(no => no.tag === 'blockquote')?.textContent,
    editar(texto) {
      const abrir = ['Editar texto', 'Escrever'].find(rotulo => buscar(no => no.tag === 'button' && no.textContent === rotulo));
      if (!this.campo()) this.clicar(abrir);
      const campo = this.campo();
      campo.value = texto;
      campo.oninput();
    }
  };
}

test('prática livre lê tema, caderno e sugestão confirmados e compõe o salvamento com a fila', async t => {
  const confirmados = { tema: pedido, frases: [{ en: 'Friday works.' }] };
  const dados = { tema: 'Tema em fila', frases: [{ en: 'Unsaved phrase' }], pendentes: { cafe: { etapa: 'virada' } } };
  const f = fixture(t, { confirmados, dados });
  await setImmediate();
  f.clicar('Escrever');
  assert.equal(f.campo().value, pedido);
  assert.ok(f.buscar(no => no.tag === 'button' && no.textContent === 'Friday works.'));
  assert.equal(f.buscar(no => no.textContent === 'Unsaved phrase'), undefined);
  f.clicar('Conferir antes de enviar');
  await f.clicar('Praticar com os áudios');
  assert.deepEqual(f.recomendacoes, [confirmados]);
  await f.clicar('Guardar tema na conta');
  assert.deepEqual(f.gravacoes, [{ ...dados, tema: pedido }]);
  assert.match(f.status(), /Tema guardado/);
  f.editar('Quero pedir um novo horário.');
  assert.equal(f.status(), '');
  assert.equal(f.gravacoes.length, 1);
});

test('o ACK de um tema anterior não diz que o rascunho editado foi salvo', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { dados: { tema: pedido }, aguardar: espera.promise });
  await setImmediate();
  f.clicar('Retomar meu tema');
  assert.equal(f.texto(), pedido);
  const salvamento = f.clicar('Guardar tema na conta');
  f.editar('Outro assunto');
  espera.resolve(true);
  await salvamento;
  assert.equal(f.status(), '');
  assert.equal(f.campo().value, 'Outro assunto');
  assert.equal(f.gravacoes[0].tema, pedido);
});

// Decisão da #96: ocultar a página não cancela um envio confirmado, que já pode ter gasto a reserva.
const seguinte = { ...resposta, ingles: 'What time works best for you?' };
const interrompida = 'A solicitação foi interrompida. Você pode tentar de novo.';
const ocultacoes = {
  visibilitychange(f) { f.doc.hidden = true; f.doc.dispatchEvent(new Event('visibilitychange')); },
  pagehide(f) { f.janela.dispatchEvent(new Event('pagehide')); }
};
function mostrarPagina(f) {
  f.doc.hidden = false;
  f.doc.dispatchEvent(new Event('visibilitychange'));
}
// O resumo tem dois status, e o do limite do campo costuma estar vazio.
const recado = f => f.buscar(no => no.role === 'status' && no.textContent)?.textContent ?? '';
const envios = f => f.chamadas.filter(({ method }) => method === 'POST');

// Leva a prática até um envio que só termina quando `espera` responde.
async function enviarNaFase(t, fase, espera = Promise.withResolvers()) {
  const anteriores = { tema: 0, resposta: 1, resumo: 7 }[fase];
  const falas = [];
  let feitos = 0;
  const f = fixture(t, {
    ativo: true, dados: { tema: pedido }, falar: async frase => { falas.push(frase); return true; },
    post: () => feitos++ < anteriores ? Response.json(resposta) : espera.promise
  });
  await setImmediate();
  f.editar(pedido);
  for (let i = 0; i < anteriores; i++) {
    f.clicar('Conferir antes de enviar');
    await f.clicar(i ? 'Enviar resposta' : 'Começar a conversa');
    if (i < 6) f.editar('Yes, Friday works for me.');
  }
  const campo = f.campo();
  if (fase !== 'resumo') f.clicar('Conferir antes de enviar');
  const rotulo = { tema: 'Começar a conversa', resposta: 'Enviar resposta', resumo: 'Confirmar resumo e continuar' }[fase];
  const enviar = f.buscar(no => no.tag === 'button' && no.textContent === rotulo);
  const rascunho = campo.value;
  const envio = enviar.onclick();
  assert.equal(envios(f).length, anteriores + 1);
  return { f, espera, campo, rascunho, enviar, envio, falas, rede: envios(f).at(-1) };
}

for (const fase of ['tema', 'resposta', 'resumo']) {
  test(`ocultar a página mantém o envio (${fase}) e a resposta entra na conversa sem outro pedido`, async t => {
    const { f, espera, campo, rascunho, enviar, envio, falas, rede } = await enviarNaFase(t, fase);
    const { paradas, montagens } = f, total = envios(f).length;
    ocultacoes.visibilitychange(f);
    assert.equal(rede.signal.aborted, false);
    assert.equal(recado(f), 'Enviando…');
    assert.equal(campo.readOnly, true);
    assert.equal(campo.value, rascunho);
    assert.equal(enviar['aria-disabled'], 'true');
    assert.equal(f.paradas, paradas + 1, 'O áudio para');
    assert.equal(f.montagens, montagens, 'O gravador só volta quando o envio termina');
    enviar.onclick();
    assert.equal(envios(f).length, total);

    espera.resolve(Response.json(seguinte));
    await envio;
    const conferir = () => {
      assert.equal(f.buscar(no => no.tag === 'h1').textContent, seguinte.ingles);
      assert.equal(recado(f), '');
      assert.equal(envios(f).length, total);
      assert.equal(f.montagens, montagens + 1);
      assert.deepEqual(falas, []);
    };
    conferir();
    mostrarPagina(f);
    await setImmediate();
    conferir();
  });
}

test('ocultar durante o envio do resumo para a fala do Charles que estava tocando', async t => {
  const { f, espera, envio } = await enviarNaFase(t, 'resumo');
  const ouvir = f.buscar(no => no.tag === 'button' && no.textContent === 'Ouvir');
  ouvir.onclick();
  assert.equal(ouvir.textContent, 'Parar');
  const { paradas } = f;
  ocultacoes.visibilitychange(f);
  assert.equal(f.paradas, paradas + 1);
  assert.equal(ouvir.textContent, 'Ouvir');
  espera.resolve(Response.json(seguinte));
  await envio;
});

test('a falha com a página oculta deixa o recado de quando a página está visível', async t => {
  const semResposta = 'A resposta não chegou. Você pode tentar o mesmo envio de novo.';
  const erro = status => ({ espera }) => espera.resolve(Response.json({ erro: `Falha sintética ${status}.` }, { status }));
  const casos = {
    'erro 429': [erro(429), 'Falha sintética 429.'],
    'erro 502': [erro(502), 'Falha sintética 502.'],
    'erro 503': [erro(503), 'Falha sintética 503.'],
    'erro sem texto': [({ espera }) => espera.resolve(new Response(null, { status: 504 })),
      'Não consegui responder agora. Você pode tentar de novo.'],
    'rede caída': [({ espera }) => espera.reject(new TypeError('Rede sintética')), semResposta],
    'prazo de 25 s': [({ prazo }) => prazo.abort(new DOMException('Prazo sintético', 'TimeoutError')), semResposta]
  };
  for (const [nome, [falhar, esperado]] of Object.entries(casos)) {
    for (const oculta of [false, true]) await t.test(`${nome}, página ${oculta ? 'oculta' : 'visível'}`, async t => {
      const prazo = new AbortController();
      const tempos = [];
      t.mock.method(AbortSignal, 'timeout', tempo => { tempos.push(tempo); return prazo.signal; });
      const { f, espera, rascunho, envio, rede } = await enviarNaFase(t, 'tema');
      rede.signal.addEventListener('abort', () => espera.reject(rede.signal.reason));
      if (oculta) ocultacoes.visibilitychange(f);
      assert.equal(rede.signal.aborted, false);
      assert.deepEqual(tempos, [25_000, 25_000], 'Um prazo para o aviso e um para o envio');
      falhar({ espera, prazo });
      await envio;
      assert.equal(recado(f), esperado);
      mostrarPagina(f);
      assert.equal(recado(f), esperado);
      assert.equal(f.texto(), rascunho);
      assert.equal(envios(f).length, 1);
    });
  }
});

test('ocultar enquanto o corpo de um 503 chega não troca o recado do servidor', async t => {
  const corpo = Promise.withResolvers();
  const { f, espera, envio, rede } = await enviarNaFase(t, 'tema');
  espera.resolve({ ok: false, status: 503, json: () => corpo.promise });
  await setImmediate();
  ocultacoes.visibilitychange(f);
  assert.equal(rede.signal.aborted, false);
  assert.equal(recado(f), 'Enviando…');
  corpo.resolve({ erro: 'Falha sintética 503.' });
  await envio;
  assert.equal(recado(f), 'Falha sintética 503.');
});

for (const [evento, ocultar] of Object.entries(ocultacoes)) {
  test(`${evento} cancela a consulta do aviso, que não gasta envio`, async t => {
    const primeira = fixture(t, { ativo: true });
    ocultar(primeira);
    assert.equal(primeira.chamadas[0].signal.aborted, true);
    assert.equal(primeira.status(), interrompida);

    const nova = fixture(t);
    await setImmediate();
    const consulta = nova.clicar('Ler aviso e tentar reconectar');
    assert.equal(nova.chamadas.at(-1).signal.aborted, false);
    ocultar(nova);
    assert.equal(nova.chamadas.at(-1).signal.aborted, true);
    await consulta;
    assert.equal(nova.status(), interrompida);
    assert.deepEqual([...envios(primeira), ...envios(nova)], []);
  });
}

test('um evento de visibilidade com a página visível não cancela a consulta do aviso', async t => {
  const f = fixture(t, { ativo: true });
  mostrarPagina(f);
  assert.equal(f.chamadas[0].signal.aborted, false);
  assert.equal(f.status(), 'Consultando o aviso…');
  await setImmediate();
  assert.equal(f.status(), '');
});

test('bloquear ou voltar depois de ocultar a página ainda cancela o envio', async t => {
  for (const acao of ['Bloquear novos envios', 'Voltar']) {
    const { f, espera, envio, rede } = await enviarNaFase(t, 'tema');
    ocultacoes.visibilitychange(f);
    mostrarPagina(f);
    assert.equal(rede.signal.aborted, false);
    f.clicar(acao);
    assert.equal(rede.signal.aborted, true, acao);
    espera.resolve(Response.json(seguinte));
    await envio;
    assert.equal(f.buscar(no => no.textContent === seguinte.ingles), undefined);
  }
});

test('a revisão do resumo exibe mais linhas que o campo de resposta', async t => {
  const f = fixture(t, { ativo: true, dados: { tema: pedido } });
  await setImmediate();
  f.clicar('Retomar meu tema');
  await f.clicar('Começar a conversa');
  f.clicar('Escrever');
  const iniciais = f.campo().rows;
  for (let i = 0; i < 6; i++) {
    f.editar('Yes, Friday works for me.');
    f.clicar('Conferir antes de enviar');
    await f.clicar('Enviar resposta');
  }
  assert.ok(f.campo().rows > iniciais);
  assert.equal(f.campo().value, 'Confira a data e o que foi combinado.');
});


test('um evento de visibilidade com a página visível não interrompe o envio', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, post: () => espera.promise });
  await setImmediate();
  f.clicar('Retomar meu tema');
  const envio = f.clicar('Começar a conversa');
  const rede = f.chamadas.at(-1);
  f.doc.hidden = false;
  f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(rede.signal.aborted, false);
  espera.resolve(Response.json(resposta));
  await envio;
  assert.ok(f.buscar(no => no.textContent === resposta.ingles));
});


test('a falha ao guardar tema usa o status global que acompanha a operação', async t => {
  const avisos = [];
  const f = fixture(t, { dados: { tema: pedido }, aguardar: Promise.resolve(false), avisar: texto => avisos.push(texto) });
  await setImmediate();
  f.clicar('Retomar meu tema');
  await f.clicar('Guardar tema na conta');
  assert.match(avisos[0], /Ainda não foi salvo/);
  assert.doesNotMatch(f.status(), /Ainda não foi salvo/);
});

test('guardar tema trata falha local e confirma no próprio formulário', async t => {
  const falha = fixture(t, { dados: { tema: pedido }, aguardar: false });
  await setImmediate();
  falha.clicar('Retomar meu tema');
  await falha.clicar('Guardar tema na conta');
  assert.match(falha.status(), /Ainda não foi salvo/);
  const avisos = [];
  const ok = fixture(t, { dados: { tema: pedido }, avisar: texto => avisos.push(texto) });
  await setImmediate();
  ok.clicar('Retomar meu tema');
  await ok.clicar('Guardar tema na conta');
  assert.equal(ok.status(), 'Tema guardado na sua conta.');
  assert.deepEqual(avisos, []);
});

const cadernoLotado = () => Array.from({ length: 128 }, (_, i) => ({ en: 'Phrase ' + i + '.', pt: 'Frase ' + i + '.' }));
const recadoDaFrase = 'A conta não guarda texto com “data:” colado a uma vírgula nem com “blob:”. Por isso esta frase não foi guardada.';
const recadoDoLimite = 'Você já guardou 128 frases, o limite da conta. Retire uma em Frases para guardar outra.';
const audioMudo = 'O áudio não tocou. Você pode ouvir de novo ou ler a fala.';
const recadoDoTema = 'A conta não guarda texto com “data:” colado a uma vírgula nem com “blob:”. Mude esse trecho para guardar.';
const botaoDe = (f, rotulo) => f.buscar(no => no.tag === 'button' && no.textContent === rotulo);
// O recado da tela é o único status sem a classe de erro.
const recadoDaTela = f => f.buscar(no => no.role === 'status' && no.className !== 'erro').textContent;
// A recusa sai logo depois do botão ou do grupo de ações dele. Sem recusa, fica oculta e não ocupa lugar.
function recusaDepoisDe(no) {
  const { filhos } = no.pai, recado = filhos[filhos.indexOf(no) + 1];
  assert.equal(recado.tag, 'p');
  assert.equal(recado.role, 'status');
  assert.equal(recado.className, 'erro');
  if (recado.hidden) return '';
  // O botão pode estar no pé da janela: o recado escrito é trazido à vista.
  assert.deepEqual(recado.rolagem, { block: 'nearest', texto: recado.textContent });
  // Em tela larga o recado empurra o botão para cima, e ele também volta à vista.
  const botao = no.tag === 'button' ? no : no.lastChild;
  assert.deepEqual(botao.rolagem, { block: 'nearest', texto: botao.textContent });
  return recado.textContent;
}
const recusaDoBalao = f => recusaDepoisDe(botaoDe(f, 'Guardar frase').pai);
const recusaDoTema = f => recusaDepoisDe(botaoDe(f, 'Guardar tema na conta'));
async function conversar(f) {
  await setImmediate();
  f.clicar('Retomar meu tema');
  await f.clicar('Começar a conversa');
}
async function responderAteOResumo(f) {
  for (let i = 0; i < 6; i++) {
    f.editar('Friday works ' + i + '.');
    f.clicar('Conferir antes de enviar');
    await f.clicar('Enviar resposta');
  }
  assert.ok(f.buscar(no => no.tag === 'h2' && no.textContent === 'Conferir e continuar'));
}
const telasDaConversa = { 'Sua vez': async () => {}, 'Conferir e continuar': responderAteOResumo };
// O recado do exemplo vem logo depois do botão, dentro de “Ver exemplo”.
function recadoDoExemplo(f) {
  const caixa = f.buscar(no => no.tag === 'details' && no.filhos[0].textContent === 'Ver exemplo');
  const [botao, recado] = caixa.filhos.slice(-2);
  assert.equal(botao.textContent, 'Guardar exemplo');
  assert.equal(recado.role, 'status');
  assert.equal(recado.className, 'erro');
  // O botão pode estar no pé da janela: o recado escrito é trazido à vista.
  if (recado.textContent) assert.deepEqual(recado.rolagem, { block: 'nearest', texto: recado.textContent });
  return recado.textContent;
}

test('com 128 frases, Guardar frase e Guardar exemplo explicam o limite sem enviar nem perder a conversa', async t => {
  const avisos = [];
  // A conta só confirmou o tema; as frases ainda estão na fila de gravação.
  const f = fixture(t, { ativo: true, confirmados: { tema: pedido }, dados: { tema: pedido, frases: cadernoLotado() },
    avisar: texto => avisos.push(texto) });
  await setImmediate();
  f.clicar('Retomar meu tema');
  await f.clicar('Começar a conversa');
  for (const [rotulo, recado] of [['Guardar frase', () => recusaDoBalao(f)], ['Guardar exemplo', () => recadoDoExemplo(f)]]) {
    await f.clicar(rotulo);
    assert.equal(recado(), recadoDoLimite, rotulo);
    assert.ok(f.buscar(no => no.textContent === resposta.ingles));
    assert.equal(f.buscar(no => no.tag === 'button' && no.textContent === rotulo).disabled ?? false, false);
  }
  assert.deepEqual(f.gravacoes, []);
  assert.deepEqual(avisos, []);
});

test('com 128 frases, Guardar exemplo põe o recado ao lado do botão e deixa o recado da tela como estava', async t => {
  const f = fixture(t, { ativo: true, dados: { tema: pedido, frases: cadernoLotado() }, falar: async () => false });
  await setImmediate();
  f.clicar('Retomar meu tema');
  await f.clicar('Começar a conversa');
  await f.clicar('Ouvir');
  await f.clicar('Guardar exemplo');
  assert.equal(recadoDoExemplo(f), recadoDoLimite);
  assert.equal(f.status(), audioMudo);
  assert.deepEqual(f.chamadas.filter(({ url }) => url === '/api/conta'), []);
  assert.deepEqual(f.gravacoes, []);
});

for (const [tela, chegar] of Object.entries(telasDaConversa)) {
  for (const [motivo, recado, frases, ingles] of [['128 frases', recadoDoLimite, cadernoLotado(), resposta.ingles],
    ['trecho recusado', recadoDaFrase, [], 'Open blob:x now.']]) {
    test(`em “${tela}”, com ${motivo}, a recusa de Guardar frase sai depois das ações do balão`, async t => {
      const avisos = [];
      const f = fixture(t, { ativo: true, dados: { tema: pedido, frases }, falar: async () => false,
        avisar: texto => avisos.push(texto), post: () => Response.json({ ...resposta, ingles }) });
      await conversar(f);
      await chegar(f);
      await f.clicar('Ouvir');
      assert.equal(recusaDoBalao(f), '');
      await f.clicar('Guardar frase');
      assert.equal(recusaDoBalao(f), recado);
      assert.equal(recadoDaTela(f), audioMudo);
      assert.ok(f.buscar(no => no.textContent === ingles));
      assert.deepEqual(f.gravacoes, []);
      assert.deepEqual(f.chamadas.filter(({ url }) => url === '/api/conta'), []);
      assert.deepEqual(avisos, []);
    });
  }

  test(`em “${tela}”, com vaga no caderno, o novo toque limpa a recusa do balão e guarda a frase`, async t => {
    const dados = { tema: pedido, frases: cadernoLotado() };
    const f = fixture(t, { ativo: true, dados });
    await conversar(f);
    await chegar(f);
    await f.clicar('Guardar frase');
    assert.equal(recusaDoBalao(f), recadoDoLimite);
    dados.frases.pop();
    await f.clicar('Guardar frase');
    assert.equal(recusaDoBalao(f), '');
    assert.equal(recadoDaTela(f), 'Frase guardada.');
    assert.deepEqual(f.gravacoes, [{ en: resposta.ingles, pt: resposta.traducao, origem: 'livre' }]);
  });

  test(`em “${tela}”, a recusa do tema já em conversa sai depois do botão e não confere o campo`, async t => {
    const avisos = [];
    const f = fixture(t, { ativo: true, dados: { tema: 'data:sexta,10h.' }, avisar: texto => avisos.push(texto) });
    await conversar(f);
    await chegar(f);
    // Em “Sua vez”, a resposta fica no campo enquanto a pessoa volta à conversa.
    if (tela === 'Sua vez') {
      f.editar('Confirmo sexta.');
      f.clicar('Voltar');
    }
    f.clicar('Bloquear novos envios');
    const antes = recadoDaTela(f);
    assert.equal(recusaDoTema(f), '');
    await f.clicar('Guardar tema na conta');
    assert.equal(recusaDoTema(f), recadoDoTema);
    assert.equal(recadoDaTela(f), antes);
    assert.deepEqual(f.gravacoes, []);
    assert.deepEqual(f.chamadas.filter(({ url }) => url === '/api/conta'), []);
    assert.deepEqual(avisos, []);
    if (tela === 'Sua vez') f.clicar('Retomar minha resposta');
    if (tela === 'Sua vez') assert.equal(f.texto(), 'Confirmo sexta.');
    else assert.equal(f.campo().value, 'Confira a data e o que foi combinado.');
  });
}

test('depois da recusa, com vaga no caderno, o novo toque limpa o recado ao lado e guarda o exemplo', async t => {
  const dados = { tema: pedido, frases: cadernoLotado() };
  const f = fixture(t, { ativo: true, dados });
  await setImmediate();
  f.clicar('Retomar meu tema');
  await f.clicar('Começar a conversa');
  await f.clicar('Guardar exemplo');
  assert.equal(recadoDoExemplo(f), recadoDoLimite);
  assert.equal(f.status(), '');
  dados.frases.pop();
  await f.clicar('Guardar exemplo');
  assert.equal(recadoDoExemplo(f), '');
  assert.equal(f.status(), 'Frase guardada.');
  assert.deepEqual(f.gravacoes, [{ en: resposta.exemplo, pt: resposta.sentido, origem: 'livre' }]);
});

for (const [rotulo, campo] of [['Guardar frase', 'ingles'], ['Guardar frase', 'traducao'],
  ['Guardar exemplo', 'exemplo'], ['Guardar exemplo', 'sentido']]) {
  test(`${rotulo} não envia trecho que a conta recusa em ${campo}`, async t => {
    const avisos = [];
    const f = fixture(t, { ativo: true, dados: { tema: pedido }, avisar: texto => avisos.push(texto),
      falar: async () => false, post: () => Response.json({ ...resposta, [campo]: 'Open blob:x now.' }) });
    await setImmediate();
    f.clicar('Retomar meu tema');
    await f.clicar('Começar a conversa');
    await f.clicar('Ouvir');
    await f.clicar(rotulo);
    assert.equal(rotulo === 'Guardar exemplo' ? recadoDoExemplo(f) : recusaDoBalao(f), recadoDaFrase);
    assert.equal(recadoDaTela(f), audioMudo);
    assert.deepEqual(f.gravacoes, []);
    assert.deepEqual(avisos, []);
  });
}

test('tema com trecho que a conta recusa não é enviado e continua no campo', async t => {
  const tema = 'Quero remarcar para data:sexta,10h.';
  const avisos = [];
  const f = fixture(t, { dados: { tema }, avisar: texto => avisos.push(texto) });
  await setImmediate();
  f.clicar('Retomar meu tema');
  const antes = recadoDaTela(f);
  await f.clicar('Guardar tema na conta');
  assert.equal(recusaDoTema(f), recadoDoTema);
  assert.equal(recadoDaTela(f), antes);
  assert.equal(f.texto(), tema);
  assert.deepEqual(f.gravacoes, []);
  assert.deepEqual(avisos, []);
  f.clicar('Editar texto');
  assert.equal(f.campo().value, tema);
  f.editar('Quero remarcar para sexta.');
  f.clicar('Conferir antes de enviar');
  await f.clicar('Guardar tema na conta');
  assert.equal(f.status(), 'Tema guardado na sua conta.');
  assert.equal(f.gravacoes.length, 1);
});

test('depois da recusa, com o tema trocado, o novo toque limpa o recado ao lado e guarda o tema', async t => {
  const f = fixture(t, { dados: { tema: 'data:sexta,10h.' } });
  await setImmediate();
  f.clicar('Escrever');
  const campo = f.campo();
  f.clicar('Conferir antes de enviar');
  await f.clicar('Guardar tema na conta');
  assert.equal(recusaDoTema(f), recadoDoTema);
  // A tela continua a mesma: quem tira o recado é o toque.
  campo.value = 'Quero remarcar para sexta.';
  await f.clicar('Guardar tema na conta');
  assert.equal(recusaDoTema(f), '');
  assert.equal(recadoDaTela(f), 'Tema guardado na sua conta.');
  assert.deepEqual(f.gravacoes, [{ tema: 'Quero remarcar para sexta.' }]);
});

test('guardar tema após o começo da conversa conserva o tema e a resposta em edição', async t => {
  let envios = 0;
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, post: () =>
    ++envios === 1 ? Response.json(resposta) : new Response(null, { status: 503 }) });
  await setImmediate();
  f.clicar('Retomar meu tema');
  await f.clicar('Começar a conversa');
  f.editar('Confirmo sexta.');
  f.clicar('Conferir antes de enviar');
  await f.clicar('Enviar resposta');
  await f.clicar('Guardar tema na conta');
  assert.equal(f.status(), 'Tema guardado na sua conta.');
  assert.equal(f.texto(), 'Confirmo sexta.');
  assert.deepEqual(f.gravacoes, [{ tema: pedido }]);
});

// Pela decisão da #96, vale no pagehide a mesma regra: a tela não cancela o envio por conta própria.
test('pagehide mantém o envio e o rascunho da prática livre', async t => {
  const { f, espera, campo, rascunho, envio, rede } = await enviarNaFase(t, 'tema');
  const { montagens } = f;
  ocultacoes.pagehide(f);
  assert.equal(rede.signal.aborted, false);
  assert.equal(recado(f), 'Enviando…');
  assert.equal(f.montagens, montagens);
  assert.equal(campo.value, rascunho);
  assert.equal(f.texto(), rascunho);
  espera.resolve(Response.json(seguinte));
  await envio;
  assert.ok(f.buscar(no => no.textContent === seguinte.ingles));
  assert.equal(envios(f).length, 1);
});

test('ocultar para o áudio sem remontar o gravador ou exibir falha tardia', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, falar: () => espera.promise });
  await setImmediate();
  f.clicar('Retomar meu tema');
  await f.clicar('Começar a conversa');
  const escuta = f.clicar('Ouvir');
  const { paradas, montagens } = f;
  f.doc.hidden = true;
  f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.paradas, paradas + 1);
  assert.equal(f.montagens, montagens);
  assert.equal(f.status(), '');
  espera.resolve(false);
  await escuta;
  assert.equal(f.status(), '');
});

test('a prática livre liga a conferência, as alternativas e o campo aos seus estilos', async t => {
  const f = fixture(t, { ativo: true, post: () => new Response(null, { status: 502 }) });
  await setImmediate();
  const botao = texto => f.buscar(no => no.tag === 'button' && no.textContent === texto);
  assert.equal(botao('Dizer meu tema').pai.pai.pai, botao('Escrever').pai);
  assert.equal(botao('Escrever').pai.className, 'pratica-meios');
  assert.equal(botao('Escrever').pai.pai.className, 'balao');
  f.editar(pedido);
  const turno = f.campo().pai.pai;
  assert.match(turno.className, /\bfaixa-xadrez\b.*\bpratica-editor\b/);
  f.clicar('Conferir antes de enviar');
  assert.equal(botao('Começar a conversa').pai.className, 'pratica-envio');
  await f.clicar('Começar a conversa');
  const alternativas = botao('Guardar tema na conta').pai;
  assert.equal(alternativas.hidden, false);
  assert.equal(botao('Praticar com os áudios').pai, alternativas);
  assert.equal(botao('Praticar com os áudios').className, 'apoio');
  assert.match(alternativas.className, /\bpratica-alternativas\b/);
  assert.match(alternativas.className, /\bacoes\b/);
  const regra = lerRegras('navegacao.css');
  assert.ok(regra('.pratica-editor > label').includes('font-weight: 800'));
  assert.ok(regra('.pratica-editor > label > textarea').includes('margin-block-start: .25rem'));
  assert.ok(regra('.pratica-alternativas > p').includes('flex-basis: 100%'));
  // Uma margem própria no gravador o deixaria mais baixo que “Escrever” na mesma linha.
  assert.deepEqual(regra('.pratica-editor > :is(label, details),\n.pratica-envio,\n.pratica-alternativas'),
    ['margin-block-start: .65rem']);
  assert.ok(regra('.pratica textarea').includes('max-block-size: 50svh'));
  const css = readFileSync(new URL('../public/navegacao.css', import.meta.url), 'utf8');
  assert.match(css, /\.guiada-turno:has\(\.guiada-escrita:not\(\[hidden\]\)\) \.voz:not\(\.voz-ativa\) \.principal,[^{]+\{[^}]*background:\s*var\(--mint\)[^}]*box-shadow:\s*none/);
});

const pratica = lerRegras('pratica.css');
const parada = '.pratica-convite:not(:has(.voz-ativa))';
const celular = '@container charles (width < 54rem)';
const larga = '@container charles (min-width: 48rem)';
const computador = '@container charles (min-width: 54rem)';
function conferir(casos) {
  for (const [seletor, consulta, ...declaracoes] of casos) {
    const atuais = pratica(seletor, consulta);
    for (const declaracao of declaracoes) assert.ok(atuais.includes(declaracao), `${consulta} ${seletor} pede ${declaracao}`);
  }
}

test('a mesa da prática livre vai de borda a borda e o convite repete a cena do plano', () => {
  conferir([
    ['.pratica.conversa', '', 'max-inline-size: none', 'padding: 0 0 2rem'],
    [`${parada} .mesa > .cena`, celular, 'height: min(60vw, 23rem, 45svh)'],
    [`${parada} .balao`, celular, 'text-align: center'],
    [`${parada} .balao > h1 + p`, celular, 'margin-inline: auto'],
    ['.pratica-convite .balao > .pratica-alternativas', celular, 'justify-content: center'],
    [`${parada} .balao`, '', 'padding-block-end: .5rem'],
    [`${parada} .balao > .pratica-meios`, '', 'margin-block-start: 1.25rem'],
    [`${parada} .balao h1`, computador, 'font-size: clamp(2.5rem, 4.05vw, 4rem)'],
    ['.pratica-convite .pratica-meios', computador, 'justify-content: flex-start'],
    ['.pratica-convite .pratica-meios > :empty', '', 'min-inline-size: 12rem'],
    ['.pratica-convite .balao > [role="status"]', '', 'min-block-size: 1.5em', 'margin-block-start: .25rem']
  ]);
  // voz.css e navegacao.css carregam depois, então estas regras precisam de um seletor mais forte.
  const css = readFileSync(new URL('../public/pratica.css', import.meta.url), 'utf8');
  for (const seletor of ['.pratica.conversa', '.conversa .pratica-editor', '.pratica-convite .plano-atalhos',
    '.pratica-convite .balao > h1 + p', '.pratica-convite .balao > [role="status"]', '.pratica-convite .balao > .pratica-alternativas']) {
    assert.ok(css.includes(`.charles-app ${seletor} {`), seletor);
    assert.ok(!css.includes(`  ${seletor} {`), seletor);
  }
});

test('nenhum pseudo-elemento fica dentro de uma pseudo-classe que o navegador descartaria', () => {
  const css = readFileSync(new URL('../public/pratica.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /:(?:is|where|has|not)\([^{}]*::[^{}]*\)/);
});

test('falar e escrever dividem a linha quando cabem e a gravação ocupa a etapa', () => {
  conferir([
    ['.pratica-meios > *', '', 'flex: 1 1 100%'],
    // Com uma classe só, a altura perderia para os 44 px de interface.css.
    ['.pratica .pratica-meios > *', '', 'min-block-size: 3.5rem'],
    ['.pratica-meios:has(.voz-ativa, .voz-escrever) > .apoio', '', 'display: none'],
    [`${parada} .pratica-meios > *`, '', 'flex: 0 1 auto'],
    ['.conversa .pratica-meios:not(:has(.voz-ativa, .voz-escrever)) > *', larga, 'flex: 0 1 auto'],
    ['.pratica-convite:has(.voz-ativa) .plano-atalhos > :not([data-ao-gravar]),\n' +
      '.pratica-editor:has(> .pratica-meios .voz-ativa) > :not(.pratica-meios, h2, h2 + p, [data-ao-gravar])',
      '', 'display: none']
  ]);
});

test('ao escrever, o título acompanha o retrato, a fala perde o destaque e o campo cresce com o texto', () => {
  conferir([
    ['.conversa:has(.pratica-folha) .balao > h1', '@container charles (18rem <= width < 54rem)', 'min-block-size: 4rem', 'align-content: center'],
    ['.conversa:has(.pratica-folha) .balao > p[lang="en"]', '', 'font: inherit'],
    ['.pratica textarea', '', 'field-sizing: content', 'min-block-size: calc(3lh + 1em)'],
    ['.pratica-editor > * + :not(:empty)', '', 'margin-block-start: .65rem']
  ]);
});
