import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { livre } from '../public/pratica.js';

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
  focus() { this.ownerDocument.activeElement = this; }
  setAttribute(chave, valor) { this[chave] = valor; }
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
  const raiz = doc.createElement('main');
  const vida = new AbortController();
  t.after(() => vida.abort());
  janela.crypto = crypto;
  janela.confirm = () => true;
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
    aoSair() {}, ir() {}, pararAudio() { paradas++; }, avisar, falar,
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
    sugerirHabilidade: () => habilidade.id,
    sugerirResumo: () => 'Confira a data e o que foi combinado.',
    recomendar(base, cenas) { recomendacoes.push(base); return { cena: cenas[0] }; }
  };
  livre(ctx);
  function buscar(condicao, local = raiz) {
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
    editar(texto) {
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
  assert.equal(f.campo().value, pedido);
  assert.ok(f.buscar(no => no.tag === 'button' && no.textContent === 'Friday works.'));
  assert.equal(f.buscar(no => no.textContent === 'Unsaved phrase'), undefined);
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
  assert.equal(f.campo().value, pedido);
  const salvamento = f.clicar('Guardar tema na conta');
  f.editar('Outro assunto');
  espera.resolve(true);
  await salvamento;
  assert.equal(f.status(), '');
  assert.equal(f.campo().value, 'Outro assunto');
  assert.equal(f.gravacoes[0].tema, pedido);
});

test('ocultar cancela a resposta atrasada e deixa o texto disponível para nova tentativa', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, post: () => espera.promise });
  await setImmediate();
  const envio = f.clicar('Começar a conversa');
  const rede = f.chamadas.at(-1);
  assert.equal(rede.method, 'POST');
  f.doc.hidden = true;
  f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(rede.signal.aborted, true);
  assert.match(f.status(), /interrompida/);
  espera.resolve(Response.json(resposta));
  await envio;
  assert.equal(f.campo().value, pedido);
  assert.equal(f.buscar(no => no.textContent === resposta.ingles), undefined);
});

test('a revisão do resumo exibe mais linhas que o campo de resposta', async t => {
  const f = fixture(t, { ativo: true, dados: { tema: pedido } });
  await setImmediate();
  await f.clicar('Começar a conversa');
  const iniciais = f.campo().rows;
  for (let i = 0; i < 6; i++) {
    f.editar('Yes, Friday works for me.');
    await f.clicar('Enviar resposta');
  }
  assert.ok(f.campo().rows > iniciais);
  assert.equal(f.campo().value, 'Confira a data e o que foi combinado.');
});


test('um evento de visibilidade com a página visível não interrompe o envio', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, post: () => espera.promise });
  await setImmediate();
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
  await f.clicar('Guardar tema na conta');
  assert.match(avisos[0], /Ainda não foi salvo/);
  assert.doesNotMatch(f.status(), /Ainda não foi salvo/);
});

test('guardar tema trata falha local e confirma no próprio formulário', async t => {
  const falha = fixture(t, { dados: { tema: pedido }, aguardar: false });
  await setImmediate();
  await falha.clicar('Guardar tema na conta');
  assert.match(falha.status(), /Ainda não foi salvo/);
  const avisos = [];
  const ok = fixture(t, { dados: { tema: pedido }, avisar: texto => avisos.push(texto) });
  await setImmediate();
  await ok.clicar('Guardar tema na conta');
  assert.equal(ok.status(), 'Tema guardado na sua conta.');
  assert.deepEqual(avisos, []);
});

test('guardar tema após o começo da conversa conserva o tema e a resposta em edição', async t => {
  let envios = 0;
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, post: () =>
    ++envios === 1 ? Response.json(resposta) : new Response(null, { status: 503 }) });
  await setImmediate();
  await f.clicar('Começar a conversa');
  f.editar('Confirmo sexta.');
  await f.clicar('Enviar resposta');
  await f.clicar('Guardar tema na conta');
  assert.equal(f.status(), 'Tema guardado na sua conta.');
  assert.equal(f.campo().value, 'Confirmo sexta.');
  assert.deepEqual(f.gravacoes, [{ tema: pedido }]);
});

test('pagehide interrompe o envio sem descartar o rascunho da prática livre', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, post: () => espera.promise });
  await setImmediate();
  const envio = f.clicar('Começar a conversa');
  const rede = f.chamadas.at(-1);
  f.janela.dispatchEvent(new Event('pagehide'));
  assert.equal(rede.signal.aborted, true);
  espera.resolve(Response.json(resposta));
  await envio;
  assert.equal(f.campo().value, pedido);
  assert.equal(f.buscar(no => no.textContent === resposta.ingles), undefined);
});

test('ocultar para o áudio sem remontar o gravador ou exibir falha tardia', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, falar: () => espera.promise });
  await setImmediate();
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

test('a prática livre liga o espaçamento ao editor, às ações e às alternativas após uma falha', async t => {
  const f = fixture(t, { ativo: true, post: () => new Response(null, { status: 502 }) });
  await setImmediate();
  const botao = texto => f.buscar(no => no.tag === 'button' && no.textContent === texto);
  const editor = f.campo().pai.pai;
  assert.match(editor.className, /\bpratica-editor\b/);
  const envio = botao('Começar a conversa').pai;
  const gravador = botao('Dizer meu tema').pai;
  assert.equal(envio.pai, editor);
  assert.equal(gravador.className, 'voz');
  assert.ok(editor.filhos.indexOf(gravador.pai) < editor.filhos.indexOf(envio));
  f.editar(pedido);
  await f.clicar('Começar a conversa');
  const alternativas = botao('Guardar tema na conta').pai;
  assert.equal(alternativas.hidden, false);
  assert.equal(botao('Praticar com os áudios').pai, alternativas);
  assert.match(alternativas.className, /\bpratica-alternativas\b/);
  assert.match(alternativas.className, /\bacoes\b/);
  const css = readFileSync(new URL('../public/navegacao.css', import.meta.url), 'utf8');
  assert.match(css, /\.pratica-editor > :is\(label, details\),\s*\.charles-app \.pratica-editor \.voz,\s*\.charles-app \.pratica-envio,\s*\.charles-app \.pratica-alternativas\s*\{[^}]*margin-block-start:\s*\.65rem/);
  assert.match(css, /\.pratica-editor > label\s*\{[^}]*display:\s*block[^}]*font-weight:\s*800/);
  assert.match(css, /\.pratica-editor > label > textarea\s*\{[^}]*margin-block-start:\s*\.25rem[^}]*border:[^}]*border-radius:/);
  assert.match(css, /\.pratica-alternativas > p\s*\{[^}]*flex-basis:\s*100%/);
  assert.match(css, /\.pratica-orador \+ p\s*\{[^}]*margin:/);
  assert.match(css, /\.pratica textarea\s*\{[^}]*max-block-size:\s*50svh/);
  assert.match(css, /\.guiada-turno:has\(\.guiada-escrita:not\(\[hidden\]\)\) \.voz:not\(\.voz-ativa\) \.principal/);

});

test('a ação principal alterna entre gravar e enviar no tema e na resposta', async t => {
  const f = fixture(t, { ativo: true });
  await setImmediate();
  function conferir(envio, gravacao) {
    const enviar = f.buscar(no => no.tag === 'button' && no.textContent === envio);
    const gravar = f.buscar(no => no.tag === 'button' && no.textContent === gravacao);
    f.editar('');
    assert.equal(enviar.className, 'apoio');
    assert.equal(gravar.pai.pai.className, 'pratica-captura');
    f.editar(pedido);
    assert.equal(enviar.className, 'principal');
    assert.equal(gravar.pai.pai.className, 'pratica-captura pratica-voz-secundaria');
  }
  conferir('Começar a conversa', 'Dizer meu tema');
  await f.clicar('Começar a conversa');
  conferir('Enviar resposta', 'Gravar minha resposta');
  const css = readFileSync(new URL('../public/navegacao.css', import.meta.url), 'utf8');
  assert.match(css, /\.pratica-voz-secundaria \.voz:not\(\.voz-ativa\) \.principal,[^{]+\{[^}]*background:\s*var\(--mint\)[^}]*box-shadow:\s*none/);
});
