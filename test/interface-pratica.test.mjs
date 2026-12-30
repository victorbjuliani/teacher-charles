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
    aoSair() {}, aoVoltar() {}, ir() {}, pararAudio() { paradas++; }, avisar, falar,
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

test('ocultar cancela a resposta atrasada e deixa o texto disponível para nova tentativa', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, post: () => espera.promise });
  await setImmediate();
  f.clicar('Retomar meu tema');
  const envio = f.clicar('Começar a conversa');
  const rede = f.chamadas.at(-1);
  assert.equal(rede.method, 'POST');
  f.doc.hidden = true;
  f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(rede.signal.aborted, true);
  assert.match(f.status(), /interrompida/);
  espera.resolve(Response.json(resposta));
  await envio;
  assert.equal(f.texto(), pedido);
  assert.equal(f.buscar(no => no.textContent === resposta.ingles), undefined);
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

test('pagehide interrompe o envio sem descartar o rascunho da prática livre', async t => {
  const espera = Promise.withResolvers();
  const f = fixture(t, { ativo: true, dados: { tema: pedido }, post: () => espera.promise });
  await setImmediate();
  f.clicar('Retomar meu tema');
  const envio = f.clicar('Começar a conversa');
  const rede = f.chamadas.at(-1);
  f.janela.dispatchEvent(new Event('pagehide'));
  assert.equal(rede.signal.aborted, true);
  espera.resolve(Response.json(resposta));
  await envio;
  assert.equal(f.texto(), pedido);
  assert.equal(f.buscar(no => no.textContent === resposta.ingles), undefined);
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
