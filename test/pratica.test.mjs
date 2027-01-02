import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { livre } from '../public/pratica.js';
import { enviar, fixture, idDona, modeloCharles, simularProvedor } from './servicos-fixture.mjs';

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
    this.atributos = new Map();
    this.value = '';
    if (tag === 'details') this.open = false;
    this.texto = '';
  }
  get textContent() { return this.texto + this.filhos.map(filho => filho.textContent).join(''); }
  set textContent(texto) { this.replaceChildren(); this.texto = String(texto); }
  set innerHTML(_) { throw new Error('Use textContent para entradas e respostas'); }
  get lastChild() { return this.filhos.at(-1); }
  get childElementCount() { return this.filhos.length; }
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
  // Como no navegador, quem sai da página perde o foco.
  perderFoco() {
    if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = null;
  }
  replaceChildren(...filhos) {
    for (const filho of this.filhos) {
      filho.perderFoco();
      filho.pai = null;
    }
    this.filhos = [];
    this.texto = '';
    this.append(...filhos);
  }
  replaceWith(...filhos) {
    const outros = [...this.pai.filhos];
    outros.splice(outros.indexOf(this), 1, ...filhos);
    this.pai.replaceChildren(...outros);
  }
  remove() {
    if (this.pai) this.perderFoco();
    if (this.pai) this.pai.filhos = this.pai.filhos.filter(filho => filho !== this);
    this.pai = null;
  }
  querySelector(tag) {
    for (const filho of this.filhos) {
      const achado = filho.tag === tag ? filho : filho.querySelector(tag);
      if (achado) return achado;
    }
    return null;
  }
  contains(no) { return no === this || this.filhos.some(filho => filho.contains(no)); }
  // Como no navegador, só um controle ou quem tem tabindex recebe o foco.
  focus(opcoes) {
    this.ownerDocument.movimentos?.push(['foco', this.className || this.tag, opcoes]);
    if (['button', 'textarea', 'summary'].includes(this.tag) || this.tabIndex !== undefined) this.ownerDocument.activeElement = this;
  }
  getBoundingClientRect() { return this.ownerDocument.medir?.(this) ?? { top: 0, bottom: 0 }; }
  setAttribute(chave, valor) { this.atributos.set(chave, valor); }
  getAttribute(chave) { return this.atributos.get(chave); }
  removeAttribute(chave) { this.atributos.delete(chave); }
  clicar() {
    if (this.disabled) return;
    const evento = new Event('click', { cancelable: true });
    const retorno = this.onclick?.(evento);
    if (this.tag === 'summary' && !evento.defaultPrevented) this.pai.open = !this.pai.open;
    return retorno;
  }
}

const aviso = {
  ativo: true, processador: 'Anthropic', finalidade: 'Gerar uma fala.',
  retencao: 'Conforme o aviso de demonstração.', versaoAviso: 'pratica-v1'
};
const professor = {
  ingles: 'Do you want to book a room?', traducao: 'Quer reservar um quarto?', dica: 'Confirme a data.',
  exemplo: 'Could I book a room for Friday?', sentido: 'Posso reservar um quarto para sexta?'
};
const hotel = 'Quero um quarto mais silencioso.';
const perguntas = {
  sair: { titulo: 'Sair da conversa?', frase: 'O diálogo e os rascunhos desta prática serão descartados.',
    manter: 'Continuar a conversa', descartar: 'Sair e descartar' },
  mudar: { titulo: 'Mudar de assunto?', frase: 'O diálogo e os rascunhos desta prática serão descartados.',
    manter: 'Manter este assunto', descartar: 'Mudar e descartar' },
  gravando: { titulo: 'Pausar agora?', frase: 'A gravação será descartada.',
    manter: 'Continuar gravando', descartar: 'Pausar e descartar' },
  parada: { titulo: 'Pausar agora?', frase: 'A gravação será descartada.',
    manter: 'Voltar à gravação', descartar: 'Pausar e descartar' }
};
const opaca = 'conta-de-teste';
const json = (dados, status) => Response.json(dados, { status });

// No resumo, o título e os botões não têm classe própria. As posições são as do protótipo em 390 × 720.
// A de “Enviar resposta” é inventada: abaixo da janela, para a conferência da fala precisar descer.
const medidasDoResumo = {
  'button Enviar resposta': [900, 960], 'h2 Conferir e continuar': [717, 741], 'button Confirmar resumo e continuar': [1053, 1109], 'button Encerrar': [1119, 1163]
};

// Uma página com medidas. O gravador aumenta a linha de “Escrever”, e quem está fora da página mede zero.
// `movimentos` guarda cada rolagem, com o gravador na linha ou não, e cada foco, com as opções.
function medirPagina(doc, raiz) {
  const janela = doc.defaultView;
  const gravadorNaLinha = (no = raiz) => no.className === 'voz' || no.filhos.some(filho => gravadorNaLinha(filho));
  doc.movimentos = [];
  Object.assign(janela, {
    innerHeight: 720, scrollY: 0,
    scrollTo(x, y) {
      doc.movimentos.push(['rola', y, gravadorNaLinha() ? 'com gravador' : 'sem gravador']);
      janela.scrollY = y;
    }
  });
  doc.medir = no => {
    if (!raiz.contains(no)) return;
    const [topo, base] = { 'pratica-meios': [760, gravadorNaLinha(no) ? 880 : 816], 'fala-contexto': [300, 330] }[no.className] ??
      medidasDoResumo[`${no.tag} ${no.textContent}`] ?? [350, 390];
    return { top: topo - janela.scrollY, bottom: base - janela.scrollY };
  };
}

function montar({
  avisos = [aviso], respostas = [], contas = [], inicial, preAbortado, contaDados, worker, conta = opaca,
  sugerirHabilidade = () => undefined, sugerirResumo = ({ contexto }) => contexto, gravadorSemPendencia = false, comEspera = false,
  falar = async () => true, geometria = false
} = {}) {
  const requisicoes = [];
  const confirmacoes = [];
  // O que a pessoa responde a cada pergunta. Sem resposta combinada, ela descarta.
  const escolhas = [];
  const navegacoes = [];
  const recomendacoes = [];
  const estados = {
    expirou: 0, parou: 0, desmontouVoz: 0, salvar: [], guardar: [], fala: [], voz: [], locaisVoz: [], sugestoes: [], resumos: [],
    gravar: [], recados: []
  };
  const habilidades = [{ id: 'reservas', titulo: 'Fazer uma reserva', descritor: hotel },
    { id: 'transporte', titulo: 'Usar transporte', descritor: 'Quero confirmar a plataforma.' }];
  const cenas = [{ id: 'hotel', habilidade: 'reservas' }, { id: 'trem', habilidade: 'transporte' }];
  const dados = { preferencias: { interesse: 'reservas' }, ...contaDados };
  const fila = { GET: avisos, POST: respostas, conta: contas };
  const doc = Object.assign(new EventTarget(), {
    createElement: tag => new Elemento(doc, tag), createElementNS: (_, tag) => new Elemento(doc, tag)
  });
  const raiz = doc.createElement('main');
  doc.defaultView = Object.assign(new EventTarget(), {
    crypto: { randomUUID },
    fetch: async (url, opcoes) => {
      assert.ok(['/api/pratica', '/api/conta'].includes(url));
      const metodo = opcoes.method ?? 'GET';
      requisicoes.push({ url, metodo, ...opcoes });
      if (worker) return worker(url, metodo, opcoes);
      const item = fila[url === '/api/conta' ? 'conta' : metodo].shift() ?? json(metodo === 'POST' ? professor : aviso);
      if (item instanceof Error) throw item;
      if (item instanceof Promise || item instanceof Response || typeof item.json === 'function') return item;
      return json(item);
    }
  });
  // Como no ciclo da página: os dois eventos chamam o que a tela registrou, antes dos ouvintes do gravador.
  const registros = [], saida = new EventTarget(), esconder = () => saida.dispatchEvent(new Event('ocultar'));
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) esconder(); });
  doc.defaultView.addEventListener('pagehide', esconder);
  const ctrl = new AbortController();
  if (preAbortado) ctrl.abort();
  let aoSair, voltar, comecarNoAlto, reaparecer;
  const ctx = {
    raiz, conta, signal: ctrl.signal, habilidades, cenas, dados,
    salvar: async dados => { estados.salvar.push(dados); return true; },
    guardar: async frase => { estados.guardar.push(frase); return true; },
    falar: (...args) => { estados.fala.push(args); return falar(...args); },
    recomendar: (_, cenas) => { recomendacoes.push(cenas); return { cena: cenas[0] }; },
    sugerirHabilidade: argumentos => {
      estados.sugestoes.push(argumentos);
      return sugerirHabilidade(argumentos);
    },
    sugerirResumo: argumentos => {
      estados.resumos.push(argumentos);
      return sugerirResumo(argumentos);
    },
    perguntar: async textos => { confirmacoes.push(textos); return escolhas.shift() ?? true; },
    pararAudio: () => { estados.parou++; },
    montarVoz: (local, opcoes) => {
      estados.voz.push(opcoes);
      estados.locaisVoz.push(local);
      if (geometria) local.append(Object.assign(doc.createElement('section'), { className: 'voz' }));
      const desmontar = () => { estados.desmontouVoz++; estados.vozPendente = false; };
      if (!gravadorSemPendencia) {
        desmontar.pendente = () => estados.vozPendente === true;
        desmontar.gravando = () => estados.gravando === true;
      }
      const naTela = () => raiz.contains(local) && !local.hidden;
      desmontar.gravar = () => { estados.gravar.push({ etapa: procurar(no => no.tag === 'h1').textContent, naTela: naTela() }); };
      desmontar.avisar = texto => { estados.recados.push({ texto, naTela: naTela() }); };
      // Sem esta opção, o gravador não informa a espera, e a tela pergunta.
      if (comEspera) desmontar.esperando = () => estados.vozPendente === true && estados.esperando === true;
      return desmontar;
    },
    // Como no ciclo da página: sem nada a perder, sai na hora. Com pergunta, espera a resposta.
    ir(...caminho) {
      const seguir = saiu => { if (saiu === true) navegacoes.push(caminho); };
      const resposta = aoSair();
      return resposta?.then ? resposta.then(seguir) : seguir(resposta);
    },
    aoSair: fn => { aoSair = fn; },
    aoVoltar: fn => { voltar = fn; },
    aoComecarNoAlto: fn => { comecarNoAlto = fn; },
    aoReaparecer: fn => { reaparecer = fn; },
    aoOcultar(fn, signal) {
      registros.push(signal);
      saida.addEventListener('ocultar', () => fn(), { signal });
    },
    sessaoExpirada: () => { estados.expirou++; }
  };
  if (geometria) medirPagina(doc, raiz);
  const sair = livre(ctx, inicial);
  function procurar(filtro, no = raiz) {
    if (filtro(no)) return no;
    for (const filho of no.filhos) {
      const achado = procurar(filtro, filho);
      if (achado) return achado;
    }
  }
  // Quem usa a tela só alcança o que está nela e fora de um trecho oculto.
  function visivel(filtro, no = raiz) {
    if (no.hidden) return;
    if (filtro(no)) return no;
    for (const filho of no.filhos) {
      const achado = visivel(filtro, filho);
      if (achado) return achado;
    }
  }
  const botao = texto => procurar(no => no.tag === 'button' && no.textContent === texto);
  const clicar = texto => {
    const no = visivel(no => no.tag === 'button' && no.textContent === texto);
    assert.ok(no, `Cadê o botão ${texto}?`);
    return no.clicar();
  };
  const campo = () => visivel(no => no.tag === 'textarea');
  const texto = () => campo()?.value ?? visivel(no => no.tag === 'blockquote')?.textContent;
  function escrever(valor) {
    if (!campo()) clicar(botao('Editar texto') ? 'Editar texto' : 'Escrever');
    campo().value = valor;
    campo().oninput();
  }
  const envios = ['Começar a conversa', 'Enviar resposta', 'Confirmar resumo e continuar'];
  function enviarTexto() {
    if (botao('Escrever')) clicar('Escrever');
    if (botao('Conferir antes de enviar')) clicar('Conferir antes de enviar');
    const rotulo = envios.find(botao);
    return rotulo && clicar(rotulo);
  }
  const post = () => requisicoes.filter(({ metodo }) => metodo === 'POST');
  function status(no = raiz) {
    if (no.hidden) return '';
    return no.getAttribute('role') === 'status' ? no.textContent : no.filhos.map(filho => status(filho)).join('');
  }
  return { raiz, doc, ctrl, ctx, sair, escolhas, confirmacoes, consultarSaida: () => aoSair(), voltar: () => voltar(), comecarNoAlto: () => comecarNoAlto(),
    reaparecer: () => reaparecer(), registros: () => registros.filter(signal => !signal?.aborted).length,
    estados, navegar: navegacoes,
    recomendacoes, requisicoes, botao, clicar, campo, post, status, procurar, visivel, texto, escrever, enviarTexto, fila };
}

async function pronta(opcoes) {
  const tela = montar(opcoes);
  await setImmediate();
  return tela;
}

async function comecar(opcoes = {}) {
  const tela = await pronta({ inicial: hotel, ...opcoes });
  await tela.enviarTexto();
  return tela;
}

async function mudarDeAssunto(tela) {
  if (tela.botao('Voltar')) tela.clicar('Voltar');
  tela.clicar('Pausar');
  await tela.clicar('Mudar de assunto');
}

async function sairPor(tela, rotulo) {
  tela.clicar(rotulo);
  await setImmediate();
}

async function responder(tela, texto) {
  tela.escrever(texto);
  return tela.enviarTexto();
}

test('abrir, escolher habilidade, escolher uma frase e editar o tema não autoriza POST', async () => {
  const tela = await pronta({ inicial: hotel, contaDados: { tema: 'Tema antigo',
    frases: [{ en: 'Where is the station?', pt: 'Onde é a estação?' }] } });
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.doc.activeElement.tag, 'h1');
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade')).open, true);
  assert.match(tela.raiz.textContent, /Anthropic.*Finalidade.*Retenção.*Versão do aviso/);
  assert.match(tela.raiz.textContent, /voz do Charles é gerada no aparelho/);
  tela.clicar('Editar texto');
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.campo().pai.tag, 'label');
  assert.equal(tela.campo().maxLength, 400);
  tela.clicar('Usar transporte');
  assert.equal(tela.texto(), 'Quero confirmar a plataforma.');
  assert.equal(tela.post().length, 0);
  tela.clicar('Editar texto');
  assert.equal(tela.botao('Where is the station?').lang, 'en');
  tela.clicar('Where is the station?');
  assert.equal(tela.texto(), 'Where is the station?');
  await tela.enviarTexto();
  assert.equal(tela.post().length, 1);
  const [envio] = tela.post();
  assert.deepEqual(JSON.parse(envio.body), { tema: 'Where is the station?', historico: [] });
  assert.equal(envio.headers['Content-Type'], 'application/json');
  assert.equal(envio.headers['X-Charles-Conta'], opaca);
  assert.equal(envio.headers['X-Charles-Aviso'], aviso.versaoAviso);
  assert.match(envio.headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
  assert.equal(envio.cache, 'no-store');
  assert.equal(envio.redirect, 'error');
  assert.match(tela.raiz.textContent, /Do you want to book a room\?/);
  assert.equal(tela.doc.activeElement.textContent, 'Charles');
  assert.equal(tela.procurar(no => no.textContent === professor.ingles && no.tag === 'h1').lang, 'en');
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Ver exemplo')).open, false);
  assert.equal(tela.visivel(no => no.textContent === professor.traducao), undefined);
  assert.equal(tela.botao('Traduzir').getAttribute('aria-expanded'), 'false');
  tela.clicar('Traduzir');
  assert.ok(tela.visivel(no => no.textContent === professor.traducao));
  assert.equal(tela.botao('Traduzir').getAttribute('aria-expanded'), 'true');
  tela.clicar('Traduzir');
  assert.equal(tela.visivel(no => no.textContent === professor.traducao), undefined);
  tela.escrever('Friday');
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Ver outras ideias')), undefined);
  tela.clicar('Conferir antes de enviar');
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade')).open, false);
});

test('um tema amplo recebe uma pergunta e uma dúvida pode ficar apenas na explicação', async () => {
  const pergunta = { ...professor, ingles: 'What would you like to do when you travel?' };
  const explicacao = { ...professor, ingles: '“Check in” means to tell reception you have arrived.' };
  const tela = await comecar({ inicial: 'Viagens', respostas: [pergunta, explicacao] });
  assert.equal(tela.procurar(no => no.tag === 'h1').textContent, pergunta.ingles);
  assert.equal(tela.estados.salvar.length, 0);
  await responder(tela, 'O que significa check in?');
  assert.equal(tela.procurar(no => no.tag === 'h1').textContent, explicacao.ingles);
  assert.equal(tela.post().length, 2);
});

test('uma transcrição confirmada espera a conferência até o envio e a recusa devolve o foco à escrita', async () => {
  const tela = await pronta();
  const gravador = tela.estados.voz.at(-1);
  assert.equal(gravador.conta, opaca);
  assert.equal(gravador.rotulo, 'Dizer meu tema');
  assert.equal(gravador.copiarTexto, true);
  assert.equal(gravador.avisoTexto, 'Confira a transcrição. Na próxima etapa, você decide se quer enviá-la ao Charles.');
  gravador.aoEscrever();
  assert.equal(tela.doc.activeElement, tela.campo());
  gravador.aoConfirmar('Quero reservar a room', 'editada');
  assert.equal(tela.campo(), undefined);
  assert.equal(tela.texto(), 'Quero reservar a room');
  assert.equal(tela.doc.activeElement.textContent, 'É esse o tema?');
  assert.equal(tela.post().length, 0);
  await tela.enviarTexto();
  const resposta = tela.estados.voz.at(-1);
  assert.equal(resposta.rotulo, 'Gravar minha resposta');
  assert.equal(resposta.copiarTexto, true);
  resposta.aoConfirmar('Friday, por favor', 'fala');
  assert.equal(tela.doc.activeElement.textContent, 'Foi isso que você disse?');
  assert.equal(tela.post().length, 1);
  assert.equal(tela.texto(), 'Friday, por favor');
  await tela.enviarTexto();
  assert.deepEqual(JSON.parse(tela.post().at(-1).body).historico, [
    { papel: 'charles', texto: professor.ingles }, { papel: 'aluna', texto: 'Friday, por favor' }
  ]);
});

test('valida rascunhos vazios e longos nos dois limites, inclusive transcrição', async () => {
  const tela = await pronta();
  await tela.enviarTexto();
  assert.match(tela.status(), /1 a 400/);
  tela.estados.voz.at(-1).aoConfirmar('x'.repeat(401));
  assert.equal(tela.campo().value.length, 401);
  assert.equal(tela.doc.activeElement, tela.campo());
  assert.match(tela.status(), /1 a 400/);
  await tela.enviarTexto();
  assert.equal(tela.post().length, 0);
  tela.escrever('ç'.repeat(400));
  assert.equal(tela.status(), '');
  await tela.enviarTexto();
  tela.clicar('Escrever');
  assert.equal(tela.campo().maxLength, 600);
  await responder(tela, ' '.repeat(20));
  assert.match(tela.status(), /1 a 600/);
  await responder(tela, 'x'.repeat(601));
  assert.equal(tela.post().length, 1);
  await responder(tela, 'é'.repeat(600));
  assert.equal(tela.post().length, 2);
});

test('seis respostas deixam a fala pendente e só o resumo editado abre outro bloco', async () => {
  const ultimaFala = 'Can you bring your key to reception?';
  const proposto = `${hotel} Falta combinar a entrega da chave.`;
  const tela = await comecar({
    respostas: [...Array(6).fill(professor), { ...professor, ingles: ultimaFala }],
    sugerirResumo: () => proposto
  });
  for (let turno = 1; turno <= 6; turno++) {
    await responder(tela, `Resposta ${turno}`);
    const { tema, historico } = JSON.parse(tela.post().at(-1).body);
    assert.equal(tema, hotel);
    assert.equal(historico.length, turno * 2);
    assert.equal(historico.at(-1).texto, `Resposta ${turno}`);
  }
  assert.equal(tela.post().length, 7);
  assert.ok(tela.raiz.textContent.includes('Onde a conversa parou' + ultimaFala));
  assert.equal(tela.texto(), proposto);
  assert.deepEqual(tela.estados.resumos, [{ contexto: hotel,
    falas: JSON.parse(tela.post().at(-1).body).historico, ultimaFala }]);
  assert.match(tela.raiz.textContent, /Confira o resumo antes de continuar\./);
  assert.doesNotMatch(tela.raiz.textContent, /Revise o objetivo|O diálogo será descartado ao sair/);
  tela.escrever('');
  assert.equal(tela.botao('Confirmar resumo e continuar').className, 'principal');
  await tela.enviarTexto();
  assert.equal(tela.post().length, 7);
  assert.equal(tela.doc.activeElement, tela.campo());
  assert.match(tela.status(), /Use de 1 a 400 caracteres/);
  assert.match(tela.raiz.textContent, /só o resumo que você conferir/);
  assert.equal(tela.campo().maxLength, 400);
  const voz = tela.estados.voz.at(-1);
  assert.equal(voz.signal.aborted, true);
  assert.equal(tela.botao('Enviar resposta'), undefined);
  tela.escrever('s'.repeat(401));
  await tela.enviarTexto();
  assert.equal(tela.post().length, 7);
  tela.escrever('Já confirmei a data. Quero conferir o preço.');
  await tela.enviarTexto();
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: 'Já confirmei a data. Quero conferir o preço.', historico: [] });
  tela.clicar('Escrever');
  assert.equal(tela.texto(), '');
  assert.equal(tela.estados.salvar.length, 0);
  assert.equal(tela.estados.guardar.length, 0);
  assert.equal(tela.estados.voz.at(-1).signal.aborted, false);
});

test('um resumo de falas longas pode ser confirmado sem exceder 400 caracteres', async () => {
  const tela = await comecar({ inicial: 'a'.repeat(400), respostas: Array(7).fill({ ...professor, ingles: 'c'.repeat(600) }) });
  for (let i = 0; i < 6; i++) await responder(tela, 'b'.repeat(600));
  assert.equal(tela.texto(), 'a'.repeat(400));
  assert.equal(tela.estados.resumos[0].ultimaFala, 'c'.repeat(600));
  await tela.enviarTexto();
  assert.equal(tela.post().length, 8);
});

test('aviso incompleto ou desativado permite só ações locais e conta a pedido', async () => {
  for (const meta of [{ ativo: false }, { ...aviso, versaoAviso: '!' }, { ...aviso, ativo: 1 },
    { ...aviso, retencao: ' ' }, { ...aviso, finalidade: 5 }, { ...aviso, processador: 'p'.repeat(501) }, null,
    json(aviso, 503), new Error('Sem rede')]) {
    const tela = await pronta({ avisos: [meta === null ? json(null) : meta], contaDados: { tema: hotel, progresso: [] },
      sugerirHabilidade: ({ atalho }) => atalho?.id });
    assert.equal(tela.botao('Dizer meu tema'), undefined);
    assert.equal(tela.botao('Praticar com os áudios').className, 'principal');
    tela.clicar('Retomar meu tema');
    assert.equal(tela.texto(), hotel);
    assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), 'true');
    assert.equal(tela.botao('Começar a conversa').className, 'apoio');
    assert.equal(tela.botao('Praticar com os áudios').pai.hidden, false);
    await tela.enviarTexto();
    assert.equal(tela.post().length, 0);
    assert.equal(tela.estados.voz.length, 0);
    if (meta instanceof Error) assert.match(tela.status(), /consultar o aviso/);
    else assert.match(tela.status(), /indisponível/);
    assert.equal(tela.estados.salvar.length, 0);
    await tela.clicar('Guardar tema na conta');
    assert.deepEqual(tela.estados.salvar, [{ ...tela.ctx.dados, tema: hotel }]);
    assert.match(tela.status(), /Tema guardado/);
    tela.clicar('Editar texto');
    tela.clicar('Usar transporte');
    await sairPor(tela, 'Praticar com os áudios');
    assert.deepEqual(tela.recomendacoes, [[{ id: 'trem', habilidade: 'transporte' }]]);
    assert.deepEqual(tela.navegar, [['cena', 'trem']]);
  }
});

test('sem relação clara ou sem cena da habilidade abre o catálogo', async () => {
  const tela = await pronta({ avisos: [{ ativo: false }], contaDados: { preferencias: { interesse: 'transporte' } },
    sugerirHabilidade: ({ tema }) => tema === 'I need a hotel reservation.' ? 'reservas' : undefined });
  await sairPor(tela, 'Praticar com os áudios');
  assert.deepEqual(tela.recomendacoes, []);
  assert.deepEqual(tela.navegar, [['catalogo', undefined]]);
  tela.escrever('I need a hotel reservation.');
  const campo = tela.campo();
  tela.clicar('Conferir antes de enviar');
  tela.ctx.cenas.shift();
  await sairPor(tela, 'Praticar com os áudios');
  assert.deepEqual(tela.navegar.at(-1), ['catalogo', 'reservas']);
  campo.value = 'x'.repeat(401);
  await tela.clicar('Guardar tema na conta');
  assert.equal(tela.estados.salvar.length, 0);
  assert.match(tela.status(), /até 400/);
});

test('reconectar atualiza o aviso sem enviar nem perder o tema', async () => {
  const tela = await pronta({ avisos: [json({}, 503), { ...aviso, versaoAviso: 'pratica-v2' }] });
  tela.escrever(hotel);
  tela.clicar('Conferir antes de enviar');
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.post().length, 0);
  assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), 'false');
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, true);
  await tela.enviarTexto();
  assert.equal(tela.post()[0].headers['X-Charles-Aviso'], 'pratica-v2');
});

test('duplo clique não repete POST e a falha de rede repete exatamente o mesmo envio', async () => {
  const pendente = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [pendente.promise, json({ erro: 'Este envio já foi recebido.' }, 409), professor] });
  tela.clicar('Editar texto');
  const campo = tela.campo();
  tela.clicar('Conferir antes de enviar');
  const botao = tela.botao('Começar a conversa');
  botao.focus();
  const envio = botao.clicar();
  assert.equal(tela.status(), 'Enviando…');
  assert.equal(campo.readOnly, true);
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.doc.activeElement, botao);
  assert.equal(botao.getAttribute('aria-disabled'), 'true');
  await botao.clicar();
  assert.equal(tela.post().length, 1);
  pendente.reject(new Error('Sem rede'));
  await envio;
  assert.equal(campo.readOnly, false);
  assert.equal(tela.texto(), hotel);
  assert.match(tela.status(), /resposta não chegou/);
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, false);
  await botao.clicar();
  assert.equal(tela.post()[0].body, tela.post()[1].body);
  assert.deepEqual(tela.post()[0].headers, tela.post()[1].headers);
  assert.match(tela.status(), /já foi recebido/);
  await botao.clicar();
  assert.equal(tela.post().length, 2);
  tela.escrever(`${hotel} De preferência no andar alto.`);
  await tela.enviarTexto();
  assert.equal(tela.post().length, 3);
  assert.notEqual(tela.post()[1].headers['Idempotency-Key'], tela.post()[2].headers['Idempotency-Key']);
});

test('429, 502, 503 e 504 oferecem áudios e 422 permite corrigir o pedido', async () => {
  const casos = [[429, 'O limite de envios foi atingido.'], [422, 'Tente pedir outra situação.'],
    [502, 'A resposta ficou incompleta.'], [503, 'A conversa livre está indisponível.'], [504, 'A resposta demorou demais.']];
  for (const [codigo, erro] of casos) {
    const tela = await pronta({ inicial: hotel, respostas: [json({ erro }, codigo), professor] });
    await tela.enviarTexto();
    assert.equal(tela.status(), erro);
    assert.equal(tela.botao('Praticar com os áudios').pai.hidden, codigo === 422);
    assert.equal(tela.texto(), hotel);
    assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), String(codigo === 503));
    if (codigo === 503) {
      assert.equal(tela.estados.voz.at(-1).signal.aborted, true);
      await tela.clicar('Ler aviso e tentar reconectar');
    }
    await tela.enviarTexto();
    assert.equal(tela.botao('Praticar com os áudios').pai.hidden, true);
    assert.notEqual(tela.post()[0].headers['Idempotency-Key'], tela.post()[1].headers['Idempotency-Key']);
  }
});

test('resposta incompleta não avança e falha sem JSON mostra mensagem de recuperação', async () => {
  const tela = await pronta({ inicial: hotel, respostas: [{ ...professor, dica: '' }, new Response('Indisponível', { status: 500 })] });
  await tela.enviarTexto();
  assert.match(tela.status(), /resposta não chegou/);
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, true);
  await tela.enviarTexto();
  assert.match(tela.status(), /Não consegui responder agora/);
});

test('403 de aviso preserva a mensagem só após conferir a conta e pede confirmação com nova versão', async () => {
  const nova = { ...aviso, versaoAviso: 'pratica-v2' };
  const tela = await pronta({ inicial: hotel, avisos: [aviso, nova], contas: [{ conta: opaca }],
    respostas: [json({ erro: 'Leia o aviso novamente.' }, 403), professor] });
  await tela.enviarTexto();
  assert.equal(tela.estados.expirou, 0);
  assert.equal(tela.requisicoes.at(-1).url, '/api/conta');
  assert.equal(tela.texto(), hotel);
  assert.match(tela.status(), /aviso atualizado/);
  await tela.enviarTexto();
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.equal(tela.post().length, 1);
  await tela.enviarTexto();
  assert.equal(tela.post()[1].headers['X-Charles-Aviso'], nova.versaoAviso);
  assert.notEqual(tela.post()[0].headers['Idempotency-Key'], tela.post()[1].headers['Idempotency-Key']);
});

test('sessão expirada no aviso, envio, conferência da conta ou gravador descarta o diálogo', async () => {
  for (const codigo of [401, 403]) {
    const tela = await pronta({ inicial: hotel, avisos: [json({}, codigo)] });
    assert.equal(tela.estados.expirou, 1);
    assert.equal(tela.raiz.childElementCount, 0);
  }
  for (const [codigo, contas] of [[401, []], [403, [{ conta: 'outra' }]], [403, [json({ conta: opaca }, 401)]],
    [403, [new Error('Sem rede')]], [403, [json(null)]]]) {
    const tela = await pronta({ inicial: hotel, respostas: [json({}, codigo)], contas });
    await tela.enviarTexto();
    assert.equal(tela.estados.expirou, 1);
    assert.equal(tela.raiz.childElementCount, 0);
    assert.equal(tela.requisicoes.filter(({ url }) => url === '/api/conta').length, Number(codigo === 403));
  }
  const tela = await pronta();
  tela.estados.voz.at(-1).aoExpirar();
  assert.equal(tela.estados.expirou, 1);
  assert.equal(tela.raiz.childElementCount, 0);
});

test('um 403 atrasado após bloqueio não expira uma nova consulta', async () => {
  const pendente = Promise.withResolvers();
  const novaConsulta = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, avisos: [aviso, novaConsulta.promise], contas: [pendente.promise],
    respostas: [json({}, 403)] });
  const envio = tela.enviarTexto();
  await setImmediate();
  assert.equal(tela.requisicoes.at(-1).url, '/api/conta');
  tela.clicar('Bloquear novos envios');
  const ler = tela.clicar('Ler aviso e tentar reconectar');
  pendente.resolve(json({ conta: 'outra' }));
  await envio;
  assert.equal(tela.estados.expirou, 0);
  novaConsulta.resolve(json(aviso));
  await ler;
  assert.equal(tela.texto(), hotel);
});

test('bloquear revoga os envios e descarta áudio, callbacks antigos e resposta em trânsito', async () => {
  const pendente = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [pendente.promise, professor] });
  const antiga = tela.estados.voz.at(-1);
  const pendencia = tela.enviarTexto();
  tela.clicar('Bloquear novos envios');
  assert.equal(tela.post()[0].signal.aborted, true);
  assert.match(tela.status(), /envios bloqueados/);
  assert.ok(tela.estados.desmontouVoz > 0);
  assert.ok(tela.estados.parou > 0);
  assert.equal(antiga.signal.aborted, true);
  await tela.clicar('Ler aviso e tentar reconectar');
  antiga.aoConfirmar('Texto antigo');
  antiga.aoExpirar();
  const foco = tela.doc.activeElement;
  antiga.aoEscrever();
  assert.equal(tela.doc.activeElement, foco);
  assert.equal(tela.estados.expirou, 0);
  pendente.resolve(json(professor));
  await pendencia;
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.botao('Enviar resposta'), undefined);
  await tela.enviarTexto();
  assert.equal(tela.post()[1].headers['Idempotency-Key'], tela.post()[0].headers['Idempotency-Key']);
});

test('o prazo cancela a espera e preserva o UUID para nova tentativa explícita', async t => {
  const prazo = new AbortController();
  t.mock.method(AbortSignal, 'timeout', tempo => {
    assert.equal(tempo, 25_000);
    return prazo.signal;
  });
  const pendente = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [pendente.promise] });
  const envio = tela.enviarTexto();
  prazo.abort(new DOMException('Prazo expirado', 'TimeoutError'));
  assert.equal(tela.post()[0].signal.aborted, true);
  pendente.reject(prazo.signal.reason);
  await envio;
  assert.match(tela.status(), /resposta não chegou/);
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, false);
  t.mock.restoreAll();
  await tela.enviarTexto();
  assert.equal(tela.post()[1].body, tela.post()[0].body);
  assert.deepEqual(tela.post()[1].headers, tela.post()[0].headers);
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, true);
});

test('mudar de assunto cancela a espera sem oferecer áudios por falha de rede', async () => {
  const antigo = Promise.withResolvers();
  const novo = Promise.withResolvers();
  const tela = await comecar({ respostas: [professor, antigo.promise, novo.promise] });
  const envio = responder(tela, 'Pode ser na sexta?');
  await mudarDeAssunto(tela);
  const cancelado = tela.post().at(-1).signal;
  assert.equal(cancelado.aborted, true);
  antigo.reject(cancelado.reason);
  await envio;
  assert.equal(tela.status(), '');
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, true);
  tela.escrever('Cinema');
  const novoEnvio = tela.enviarTexto();
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, true);
  novo.resolve(json(professor));
  await novoEnvio;
});

test('trocar de tema ou sair pede confirmação, cancela a chamada e descarta o histórico', async () => {
  const pendente = Promise.withResolvers();
  const tela = await comecar({ respostas: [professor, pendente.promise, professor] });
  const envio = responder(tela, 'Uma resposta inconclusiva');
  assert.equal(tela.post().at(-1).signal.aborted, false);
  tela.escolhas.push(false);
  await mudarDeAssunto(tela);
  assert.equal(tela.post().at(-1).signal.aborted, true);
  tela.clicar('Retomar a conversa');
  tela.clicar('Escrever');
  assert.equal(tela.texto(), 'Uma resposta inconclusiva');
  await mudarDeAssunto(tela);
  assert.equal(tela.doc.activeElement.textContent, 'O que vamos praticar?');
  assert.equal(tela.botao('Retomar meu tema'), undefined);
  assert.equal(tela.estados.voz.at(-1).rotulo, 'Dizer meu tema');
  assert.equal(tela.estados.voz.at(-1).signal.aborted, false);
  pendente.resolve(json(professor));
  await envio;
  assert.equal(tela.botao('Enviar resposta'), undefined);
  tela.escrever('Cinema');
  tela.clicar('Conferir antes de enviar');
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade')).open, true);
  await tela.enviarTexto();
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: 'Cinema', historico: [] });
  tela.escolhas.push(false);
  assert.equal(await tela.consultarSaida(), false);
  assert.deepEqual(tela.confirmacoes, [perguntas.mudar, perguntas.mudar, perguntas.sair]);
  assert.equal(await tela.consultarSaida(), true);
  tela.escrever('Rascunho');
  const campo = tela.campo();
  tela.clicar('Conferir antes de enviar');
  const enviar = tela.botao('Enviar resposta');
  tela.ctrl.abort();
  await enviar.clicar();
  assert.equal(campo.value, '');
  assert.equal(tela.raiz.childElementCount, 0);
  assert.equal(tela.post().length, 3);
  assert.equal(tela.estados.voz.at(-1).signal.aborted, true);
  const parou = tela.estados.parou;
  tela.sair();
  assert.equal(tela.estados.parou, parou);
  assert.equal(tela.consultarSaida(), true);
});

test('sinal já abortado não abre consulta e sair sem texto dispensa confirmação', async () => {
  const tela = await pronta({ preAbortado: true });
  assert.equal(tela.requisicoes.length, 0);
  assert.equal(tela.raiz.childElementCount, 0);
  const vazia = await pronta();
  assert.equal(vazia.consultarSaida(), true);
  assert.equal(vazia.confirmacoes.length, 0);
});

test('ouvir, traduzir, guardar e pedir revisão são opções e não registram autonomia', async () => {
  const espera = Promise.withResolvers();
  const tela = await comecar({ sugerirHabilidade: () => 'reservas' });
  const orig = tela.ctx.guardar;
  tela.ctx.guardar = async frase => { await espera.promise; return orig(frase); };
  tela.ctx.falar = async () => false;
  await tela.clicar('Ouvir');
  assert.match(tela.status(), /áudio não tocou/);
  tela.ctx.falar = async (...args) => { tela.estados.fala.push(args); return true; };
  await tela.clicar('Devagar');
  assert.deepEqual(tela.estados.fala, [[{ en: professor.ingles, pt: professor.traducao }, true]]);
  tela.clicar('Pausar');
  assert.equal(tela.botao('Abrir uma conversa guiada'), undefined);
  tela.clicar('Sugerir uma revisão');
  assert.equal(tela.doc.activeElement.textContent, 'Abrir uma conversa guiada');
  await sairPor(tela, 'Abrir uma conversa guiada');
  assert.deepEqual(tela.navegar, [['cena', 'hotel']]);
  tela.clicar('Retomar a conversa');
  const guardar = tela.clicar('Guardar frase');
  assert.equal(tela.botao('Guardar frase').disabled, true);
  tela.clicar('Guardar frase');
  espera.resolve();
  await guardar;
  assert.equal(tela.botao('Guardar frase').disabled, false);
  assert.equal(tela.status(), 'Frase guardada.');
  await tela.clicar('Guardar exemplo');
  assert.deepEqual(tela.estados.guardar, [{ en: professor.ingles, pt: professor.traducao, origem: 'livre' },
    { en: professor.exemplo, pt: professor.sentido, origem: 'livre' }]);
  assert.equal(tela.estados.salvar.length, 0);
  assert.equal(tela.post().length, 1);
});

test('limite do caderno considera os dois idiomas e confirmação só aparece depois da persistência', async () => {
  const tela = await comecar({ respostas: [{ ...professor, ingles: 'x'.repeat(401), sentido: 'p'.repeat(401) }] });
  for (const acao of ['Guardar frase', 'Guardar exemplo']) {
    await tela.clicar(acao);
    assert.match(tela.status(), /até 400 caracteres/);
  }
  assert.equal(tela.estados.guardar.length, 0);
  const outra = await comecar();
  outra.ctx.guardar = async () => false;
  await outra.clicar('Guardar frase');
  assert.match(outra.status(), /Ainda não foi salvo/);
  outra.ctx.guardar = async () => { throw new Error('Falhou'); };
  await outra.clicar('Guardar exemplo');
  assert.match(outra.status(), /Ainda não foi salvo/);
});

test('renderiza dados desconhecidos como texto simples em inglês e português', async () => {
  const frase = '<uma expressão>'; const traducao = '<a tradução>';
  const tela = await comecar({ respostas: [{ ...professor, ingles: frase, traducao }],
    avisos: [{ ...aviso, finalidade: '<a finalidade>' }] });
  assert.match(tela.raiz.textContent, /<uma expressão>.*<a tradução>/);
  tela.escrever('Friday');
  tela.clicar('Conferir antes de enviar');
  assert.match(tela.raiz.textContent, /<a finalidade>/);
});

test('o componente envia o bloco e o resumo ao Worker com a conta, aviso e idempotência reais', async t => {
  const { contas, env, reservas } = await fixture(t);
  const provedor = simularProvedor(t, async () => modeloCharles(professor));
  const tela = await pronta({ inicial: hotel, conta: contas[idDona], worker: (url, metodo, { headers, signal, body }) => {
    return enviar(env, { rota: url.split('/').at(-1), metodo, corpo: body, signal,
      headers: headers && Object.fromEntries(Object.entries(headers).map(([nome, valor]) => [nome.toLowerCase(), valor])) });
  } });
  assert.equal(provedor.mock.callCount(), 0);
  assert.match(tela.raiz.textContent, /Anthropic/);
  await tela.enviarTexto();
  for (let i = 1; i <= 6; i++) await responder(tela, `Ponto ${i}`);
  assert.equal(provedor.mock.callCount(), 7);
  const sexto = JSON.parse(provedor.mock.calls[6].arguments[1].body);
  assert.equal(sexto.messages.length, 13);
  assert.deepEqual(sexto.messages.at(-1), { role: 'user', content: 'Ponto 6' });
  tela.escrever('Quero confirmar o preço.');
  await tela.enviarTexto();
  const resumo = JSON.parse(provedor.mock.calls[7].arguments[1].body);
  assert.deepEqual(resumo.messages, [{ role: 'user', content: 'Quero confirmar o preço.' }]);
  assert.equal(reservas().length, 8);
  assert.equal(new Set(reservas().map(({ operacao }) => operacao)).size, 8);
});

test('o aviso completo volta quando a versão muda e só o envio com texto fica em destaque', async () => {
  const versaoNova = { ...aviso, versaoAviso: 'pratica-v2' };
  const tela = await pronta({ avisos: [aviso, versaoNova], contas: [{ conta: opaca }], respostas: [professor, json({}, 403)] });
  const privado = () => tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade'));
  assert.equal(privado(), undefined);
  tela.escrever(hotel);
  tela.clicar('Conferir antes de enviar');
  assert.equal(privado().open, true);
  assert.equal(tela.botao('Começar a conversa').className, 'principal');
  await tela.enviarTexto();
  tela.escrever('Friday');
  tela.clicar('Conferir antes de enviar');
  assert.equal(privado().open, false);
  await tela.enviarTexto();
  assert.equal(tela.botao('Enviar resposta').className, 'apoio');
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.equal(privado().open, true);
  assert.match(privado().textContent, /pratica-v2/);
  assert.equal(tela.texto(), 'Friday');
});

test('parar a reprodução voluntariamente não anuncia falha', async () => {
  const tela = await comecar();
  const pendente = Promise.withResolvers();
  tela.ctx.falar = () => pendente.promise;
  assert.equal(tela.botao('Parar'), undefined);
  const ouvir = tela.botao('Ouvir');
  const som = tela.clicar('Ouvir');
  assert.equal(tela.botao('Parar'), ouvir);
  tela.clicar('Parar');
  pendente.resolve(false);
  await som;
  assert.equal(tela.status(), '');
  assert.equal(tela.botao('Ouvir'), ouvir);
});

test('os ritmos da prática livre trocam de controle e ignoram uma reprodução antiga', async () => {
  const pendentes = [Promise.withResolvers(), Promise.withResolvers()];
  const tela = await comecar({ falar: (_, lento) => pendentes[Number(lento)].promise });
  const devagar = tela.botao('Devagar');
  const ouvir = tela.botao('Ouvir');
  const normal = tela.clicar('Ouvir');
  const paradas = tela.estados.parou;
  const lenta = tela.clicar('Devagar');
  assert.equal(tela.estados.parou, paradas + 1);
  assert.equal(tela.botao('Ouvir'), ouvir);
  assert.equal(tela.botao('Parar'), devagar);
  pendentes[0].reject(new Error('áudio antigo'));
  await assert.doesNotReject(normal);
  assert.equal(tela.status(), '');
  assert.equal(tela.botao('Parar'), devagar);
  pendentes[1].reject(new Error('áudio atual'));
  await assert.doesNotReject(lenta);
  assert.match(tela.status(), /O áudio não tocou/);
  assert.equal(tela.botao('Devagar'), devagar);
});

test('a gravação livre interrompe a escuta e mantém a fala do Charles parada até o descarte', async () => {
  const pendente = Promise.withResolvers();
  const tela = await comecar({ falar: () => pendente.promise });
  const captura = tela.estados.locaisVoz.at(-1);
  const antes = tela.estados.parou;
  captura.dispatchEvent(new Event('click'));
  assert.equal(tela.estados.parou, antes);
  const escuta = tela.clicar('Ouvir');
  captura.dispatchEvent(new Event('click'));
  assert.equal(tela.estados.parou, antes + 1);
  pendente.resolve(false);
  await escuta;
  assert.equal(tela.status(), '');
  tela.estados.vozPendente = true;
  await tela.clicar('Devagar');
  assert.equal(tela.estados.fala.length, 1);
  assert.match(tela.status(), /Conclua ou descarte a gravação/);
  assert.equal(tela.botao('Parar'), undefined);
});

test('cancelamento protege leitura atrasada do aviso e mantém o pedido atual ativo', async () => {
  for (const etapa of ['status', 'corpo', 'rede']) {
    const antigo = Promise.withResolvers();
    const novo = Promise.withResolvers();
    const item = etapa === 'corpo' ? { ok: true, status: 200, json: () => antigo.promise } : antigo.promise;
    const tela = await pronta({ inicial: hotel, avisos: [item, novo.promise] });
    assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), 'true');
    tela.clicar('Bloquear novos envios');
    assert.equal(tela.requisicoes[0].signal.aborted, true);
    const consulta = tela.clicar('Ler aviso e tentar reconectar');
    if (etapa === 'rede') antigo.reject(new Error('Sem rede'));
    else antigo.resolve(etapa === 'status' ? json({}, 401) : aviso);
    await setImmediate();
    assert.equal(tela.status(), 'Consultando o aviso…');
    assert.equal(tela.estados.expirou, 0);
    assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), 'true');
    assert.equal(tela.estados.voz.length, 0);
    novo.resolve(json(aviso));
    await consulta;
    assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), 'false');
    assert.equal(tela.estados.voz.length, 1);
  }
});

test('uma resposta ou erro atrasado no corpo do JSON não muda a tela revogada', async () => {
  for (const ok of [true, false]) {
    const antigo = Promise.withResolvers();
    const tela = await pronta({ inicial: hotel, respostas: [{ ok, status: ok ? 200 : 504, json: () => antigo.promise }] });
    const envio = tela.enviarTexto();
    await setImmediate();
    tela.clicar('Bloquear novos envios');
    antigo.resolve(ok ? professor : { erro: 'Mensagem antiga.' });
    await envio;
    assert.equal(tela.status(), 'Novos envios bloqueados. Você pode reler o aviso quando quiser.');
    assert.equal(tela.texto(), hotel);
    assert.equal(tela.botao('Enviar resposta'), undefined);
  }
});

test('mesma conta já revogada e retorno atrasado não restauram aviso nem substituem a consulta atual', async () => {
  const antiga = Promise.withResolvers();
  const nova = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [json({}, 403)], avisos: [aviso, nova.promise], contas: [antiga.promise] });
  const envio = tela.enviarTexto();
  await setImmediate();
  tela.clicar('Bloquear novos envios');
  const ler = tela.clicar('Ler aviso e tentar reconectar');
  antiga.resolve(json({ conta: opaca }));
  await envio;
  assert.equal(tela.status(), 'Consultando o aviso…');
  nova.resolve(json(aviso));
  await ler;
  assert.equal(tela.estados.expirou, 0);
  assert.equal(tela.texto(), hotel);
});

test('desmonta o gravador da vez e ignora ações da tela anterior', async () => {
  const tela = await pronta({ inicial: hotel });
  const antigo = tela.botao('Começar a conversa');
  const captura = tela.estados.voz.at(-1);
  await antigo.clicar();
  assert.equal(tela.estados.desmontouVoz, 1);
  assert.equal(captura.signal.aborted, true);
  tela.escrever('Este texto só vale para a tela nova.');
  await antigo.clicar();
  assert.equal(tela.post().length, 1);
  assert.equal(tela.texto(), 'Este texto só vale para a tela nova.');
  assert.equal(tela.texto(), 'Este texto só vale para a tela nova.');
  tela.clicar('Voltar');
  tela.clicar('Pausar');
  await sairPor(tela, 'Encerrar');
  assert.deepEqual(tela.navegar, [['inicio']]);
});

test('no meio da conversa sem IA só guarda o tema que a pessoa confirmou', async () => {
  const tela = await pronta({ respostas: [professor, json({ erro: 'Indisponível.' }, 503)] });
  assert.equal(tela.botao('Sugerir uma revisão'), undefined);
  assert.equal(tela.botao('Mudar de assunto'), undefined);
  assert.equal(tela.botao('Pausar'), undefined);
  tela.escrever(hotel);
  assert.ok(tela.raiz.textContent.includes('As frases que você guardar aparecem aqui.'));
  await tela.enviarTexto();
  await responder(tela, 'Este rascunho é privado');
  await tela.clicar('Guardar tema na conta');
  assert.deepEqual(tela.estados.salvar, [{ ...tela.ctx.dados, tema: hotel }]);
});

test('guardado atrasado pertence à conversa anterior e deixa o aviso atual intacto', async () => {
  const tela = await comecar();
  const salvar = Promise.withResolvers();
  tela.ctx.guardar = () => salvar.promise;
  const guardar = tela.clicar('Guardar frase');
  await mudarDeAssunto(tela);
  salvar.resolve(true);
  await guardar;
  assert.equal(tela.status(), '');
  assert.equal(tela.texto(), undefined);
});

test('o recado de uma frase guardada acompanha a troca de etapa, mas não quem já saiu', async () => {
  const tela = await comecar();
  const avisos = [];
  tela.ctx.avisar = texto => avisos.push(texto);
  const guardarDepois = resposta => {
    const espera = Promise.withResolvers();
    tela.ctx.guardar = () => espera.promise;
    const guardar = tela.clicar('Guardar frase');
    return () => { espera.resolve(resposta); return guardar; };
  };
  let concluir = guardarDepois(false);
  tela.clicar('Escrever');
  await concluir();
  assert.deepEqual(avisos, ['Ainda não foi salvo. Você pode tentar de novo.']);
  tela.clicar('Voltar');
  for (const etapa of ['Escrever', 'Pausar']) {
    concluir = guardarDepois(true);
    tela.clicar(etapa);
    assert.equal(tela.status(), '');
    await concluir();
    assert.equal(tela.status(), 'Frase guardada.', etapa);
    if (etapa === 'Escrever') tela.clicar('Voltar');
  }
  tela.clicar('Retomar a conversa');
  concluir = guardarDepois(false);
  tela.ctrl.abort();
  await concluir();
  assert.equal(avisos.length, 1);
});

test('áudios seguem o tema escrito e outras conversas abrem o catálogo acessível', async () => {
  const tela = await pronta({ avisos: [{ ativo: false }], contaDados: { preferencias: { interesse: 'transporte' } },
    sugerirHabilidade: ({ tema }) => tema === 'Quero fazer uma reserva de hotel.' ? 'reservas' : undefined });
  tela.clicar('Escrever');
  tela.clicar('Usar transporte');
  tela.escrever('Quero fazer uma reserva de hotel.');
  tela.clicar('Conferir antes de enviar');
  await sairPor(tela, 'Praticar com os áudios');
  assert.deepEqual(tela.navegar, [['cena', 'hotel']]);
  assert.deepEqual(tela.estados.sugestoes, [{ tema: 'Quero fazer uma reserva de hotel.',
    rascunho: '', ultimaResposta: '', atalho: undefined }]);
  const outras = tela.botao('Ver outras conversas');
  assert.equal(outras.type, 'button');
  assert.equal(outras.pai.hidden, false);
  await outras.clicar();
  assert.deepEqual(tela.navegar.at(-1), ['catalogo']);
});

test('um 401 de POST atrasado após revogação não fecha a conta', async () => {
  const antigo = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [antigo.promise] });
  const envio = tela.enviarTexto();
  tela.clicar('Bloquear novos envios');
  antigo.resolve(json({}, 401));
  await envio;
  assert.equal(tela.estados.expirou, 0);
  assert.equal(tela.texto(), hotel);
});

test('rascunho ainda sem conversa exige confirmação de saída', async () => {
  const tela = await pronta();
  tela.escrever(hotel);
  tela.escolhas.push(false);
  assert.equal(await tela.consultarSaida(), false);
  assert.deepEqual(tela.confirmacoes, [perguntas.sair]);
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.post().length, 0);
});

function avisoAntesDeEnviar(tela, botao, texto) {
  const aviso = tela.procurar(no => no.tag === 'p' && no.textContent === texto);
  assert.ok(aviso, texto);
  const editor = tela.botao(botao).pai;
  assert.ok(editor.contains(aviso));
  assert.ok(editor.filhos.indexOf(aviso.pai) < editor.filhos.indexOf(tela.botao(botao)));
}

test('aviso de cada envio identifica Anthropic e corresponde ao tema, ao resumo e às falas do POST', async () => {
  const tela = await pronta({ inicial: hotel });
  avisoAntesDeEnviar(tela, 'Começar a conversa', 'Ao confirmar, você envia o tema para Anthropic.');
  await tela.enviarTexto();
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: hotel, historico: [] });
  tela.escrever('Friday.');
  tela.clicar('Conferir antes de enviar');
  const resposta = 'Ao confirmar, você envia o tema, esta resposta e as falas desta rodada para Anthropic.';
  avisoAntesDeEnviar(tela, 'Enviar resposta', resposta);
  const primeiroHistorico = [{ papel: 'charles', texto: professor.ingles }, { papel: 'aluna', texto: 'Friday.' }];
  await responder(tela, 'Friday.');
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: hotel, historico: primeiroHistorico });
  for (let i = 1; i < 6; i++) await responder(tela, 'Ainda estou praticando.');
  avisoAntesDeEnviar(tela, 'Confirmar resumo e continuar', 'Ao confirmar, você envia só o resumo que você conferir para Anthropic.');
  const resumido = 'Combinei sexta e preciso confirmar o valor.';
  tela.escrever(resumido);
  await tela.enviarTexto();
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: resumido, historico: [] });
  tela.escrever('What is the price?');
  tela.clicar('Conferir antes de enviar');
  avisoAntesDeEnviar(tela, 'Enviar resposta',
    'Ao confirmar, você envia o resumo da rodada anterior, esta resposta e as falas desta rodada para Anthropic.');
  await responder(tela, 'What is the price?');
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: resumido,
    historico: [primeiroHistorico[0], { papel: 'aluna', texto: 'What is the price?' }] });
});

test('confere o combinado anterior e passa o contexto editado à sugestão da próxima rodada', async () => {
  const combinado = 'Your room for Friday is confirmed.';
  const pendencia = 'Would you like to add breakfast?';
  const outroCombinado = 'Breakfast is included.';
  const outraPendencia = 'What time will you arrive?';
  const fala = ingles => ({ ...professor, ingles });
  const primeiro = `${hotel} ${combinado} ${pendencia}`;
  const confirmado = primeiro + '\nQuero confirmar o horário.';
  const segundo = `${confirmado} ${outroCombinado} ${outraPendencia}`;
  const propostas = [primeiro, segundo];
  const tela = await comecar({ sugerirResumo: () => propostas.shift(), respostas: [
    professor, fala(combinado), professor, professor, professor, professor, fala(pendencia),
    professor, fala(outroCombinado), professor, professor, professor, professor, fala(outraPendencia)
  ] });
  const respostaMista = 'Pode ser Friday, please?';
  for (let i = 0; i < 6; i++) await responder(tela, i === 0 ? respostaMista : 'One more detail.');
  assert.equal(tela.texto(), primeiro);
  assert.deepEqual(tela.estados.resumos, [{ contexto: hotel,
    falas: JSON.parse(tela.post().at(-1).body).historico, ultimaFala: pendencia }]);
  const revisar = tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Consultar falas da rodada'));
  const falaConhecida = tela.procurar(no => no.tag === 'p' && no.textContent === `Charles: ${combinado}`, revisar);
  const falaMista = tela.procurar(no => no.tag === 'p' && no.textContent === `Você: ${respostaMista}`, revisar);
  assert.equal(falaConhecida?.lang, 'en');
  assert.ok(falaMista);
  assert.equal(falaMista.lang ?? '', '');
  assert.equal(revisar.open, false);
  assert.equal(tela.post().length, 7);
  tela.escrever(confirmado);
  await tela.enviarTexto();
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: confirmado, historico: [] });
  for (let i = 0; i < 6; i++) await responder(tela, 'Thanks!');
  assert.equal(tela.texto(), segundo);
  assert.equal(tela.estados.resumos.length, 2);
  assert.deepEqual(tela.estados.resumos[1], { contexto: confirmado,
    falas: JSON.parse(tela.post().at(-1).body).historico, ultimaFala: outraPendencia });
  await tela.enviarTexto();
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: segundo, historico: [] });
  assert.equal(tela.post().length, 15);
  assert.deepEqual(tela.estados.salvar, []);
  assert.deepEqual(tela.estados.guardar, []);
});

test('revisão informa a dúvida atual e descarta a escolha de habilidade ao mudar de assunto', async () => {
  const rotas = ['transporte', 'reservas', 'reservas', undefined];
  const tela = await pronta({ contaDados: { preferencias: { interesse: 'transporte' } },
    sugerirHabilidade: () => rotas.shift() });
  tela.clicar('Escrever');
  tela.clicar('Usar transporte');
  await tela.enviarTexto();
  tela.clicar('Pausar');
  tela.clicar('Sugerir uma revisão');
  await sairPor(tela, 'Abrir uma conversa guiada');
  assert.deepEqual(tela.navegar.at(-1), ['cena', 'trem']);
  const atalho = { texto: 'Quero confirmar a plataforma.', id: 'transporte' };
  assert.deepEqual(tela.estados.sugestoes.at(-1), { tema: atalho.texto, rascunho: '', ultimaResposta: '', atalho });
  const duvida = 'Como eu peço para mudar a reserva do hotel?';
  tela.estados.voz.at(-1).aoConfirmar(duvida, 'fala');
  tela.clicar('Voltar');
  tela.clicar('Pausar');
  tela.clicar('Sugerir uma revisão');
  await sairPor(tela, 'Abrir uma conversa guiada');
  assert.deepEqual(tela.navegar.at(-1), ['cena', 'hotel']);
  assert.deepEqual(tela.estados.sugestoes.at(-1), { tema: atalho.texto, rascunho: duvida, ultimaResposta: '', atalho });
  assert.equal(tela.post().length, 1);
  tela.clicar('Retomar a conversa');
  await tela.enviarTexto();
  tela.clicar('Pausar');
  tela.clicar('Sugerir uma revisão');
  await sairPor(tela, 'Abrir uma conversa guiada');
  assert.deepEqual(tela.estados.sugestoes.at(-1), { tema: atalho.texto, rascunho: '', ultimaResposta: duvida, atalho });
  await tela.clicar('Mudar de assunto');
  tela.escrever('Como falo sobre uma receita?');
  await tela.enviarTexto();
  tela.clicar('Pausar');
  tela.clicar('Sugerir uma revisão');
  await sairPor(tela, 'Abrir uma conversa guiada');
  assert.deepEqual(tela.navegar.at(-1), ['catalogo', undefined]);
  assert.deepEqual(tela.estados.sugestoes.at(-1), { tema: 'Como falo sobre uma receita?',
    rascunho: '', ultimaResposta: '', atalho: undefined });
});

test('rascunho de voz sem texto confirma saída, e cancelar preserva o mesmo gravador', async () => {
  const tela = await pronta();
  const voz = tela.estados.voz.at(-1);
  tela.estados.vozPendente = true;
  tela.escolhas.push(false);
  await tela.ctx.ir('inicio');
  assert.deepEqual(tela.confirmacoes, [perguntas.sair]);
  assert.equal(voz.signal.aborted, false);
  assert.equal(tela.estados.vozPendente, true);
  assert.deepEqual(tela.navegar, []);
  await tela.ctx.ir('inicio');
  assert.deepEqual(tela.navegar, [['inicio']]);
  tela.ctrl.abort();
  assert.equal(voz.signal.aborted, true);
  assert.equal(tela.estados.vozPendente, false);
  assert.equal(tela.post().length, 0);
});

test('mudar de assunto durante reprodução para o áudio e ignora sua falha atrasada', async () => {
  const tela = await comecar();
  const pendente = Promise.withResolvers();
  tela.ctx.falar = () => pendente.promise;
  const som = tela.clicar('Devagar');
  const parou = tela.estados.parou;
  tela.clicar('Pausar');
  assert.equal(tela.estados.parou, parou + 1);
  await tela.clicar('Mudar de assunto');
  pendente.resolve(false);
  await som;
  assert.equal(tela.status(), '');
  assert.ok(tela.botao('Escrever'));
  assert.equal(tela.botao('Devagar'), undefined);
});

test('tema e resposta oferecem fala e escrita nos dois idiomas, e resumo pede conferência', async () => {
  const tela = await pronta();
  const instrucao = /(?:Me conte|Escreva) em português ou inglês/;
  assert.match(tela.raiz.textContent, instrucao);
  tela.escrever(hotel);
  assert.match(tela.raiz.textContent, instrucao);
  assert.doesNotMatch(tela.raiz.textContent, /Consultar falas da rodada/);
  await tela.enviarTexto();
  assert.match(tela.raiz.textContent, /Responda em português ou inglês/);
  assert.doesNotMatch(tela.raiz.textContent, /Consultar falas da rodada/);
  for (let i = 0; i < 6; i++) await responder(tela, 'Please continue.');
  assert.doesNotMatch(tela.raiz.textContent, instrucao);
  assert.match(tela.raiz.textContent, /Confira o resumo antes de continuar\./);
});

test('reler um aviso válido retira a alternativa exibida após falha do provedor sem reenviar', async () => {
  const tela = await pronta({ inicial: hotel, respostas: [json({ erro: 'Resposta incompleta.' }, 502)] });
  await tela.enviarTexto();
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, false);
  tela.clicar('Bloquear novos envios');
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, true);
  assert.equal(tela.texto(), hotel);
  assert.equal(tela.post().length, 1);
});

test('a revisão recebe o resumo confirmado como tema e a troca volta a anunciar o tema novo', async () => {
  const tela = await comecar({ sugerirHabilidade: () => 'reservas' });
  for (let i = 0; i < 6; i++) await responder(tela, 'Ainda não sei.');
  const contexto = 'Já confirmei o hotel. Quero saber o horário.';
  tela.escrever(contexto);
  await tela.enviarTexto();
  tela.clicar('Pausar');
  tela.clicar('Sugerir uma revisão');
  await sairPor(tela, 'Abrir uma conversa guiada');
  assert.deepEqual(tela.estados.sugestoes.at(-1), { tema: contexto, rascunho: '', ultimaResposta: '', atalho: undefined });
  await tela.clicar('Mudar de assunto');
  tela.escrever('Outra conversa.');
  await tela.enviarTexto();
  tela.escrever('Friday');
  tela.clicar('Conferir antes de enviar');
  avisoAntesDeEnviar(tela, 'Enviar resposta',
    'Ao confirmar, você envia o tema, esta resposta e as falas desta rodada para Anthropic.');
});

test('a saída funciona com gravador desmontável que ainda não expõe rascunho de voz', async () => {
  const tela = await pronta({ gravadorSemPendencia: true });
  tela.clicar('Escrever');
  tela.ctx.ir('inicio');
  assert.deepEqual(tela.navegar, [['inicio']]);
  assert.deepEqual(tela.confirmacoes, []);
  const conversa = await comecar({ gravadorSemPendencia: true });
  conversa.clicar('Pausar');
  assert.equal(conversa.doc.activeElement.textContent, 'Conversa em pausa');
  assert.deepEqual(conversa.confirmacoes, []);
});

test('usar uma frase do caderno descarta o atalho explícito anterior', async () => {
  const frase = 'I want to talk about movies.';
  const tela = await pronta({ avisos: [{ ativo: false }], contaDados: { frases: [{ en: frase }] },
    sugerirHabilidade: ({ atalho }) => atalho?.id });
  tela.clicar('Escrever');
  tela.clicar('Usar transporte');
  tela.clicar('Editar texto');
  tela.clicar(frase);
  await sairPor(tela, 'Praticar com os áudios');
  assert.deepEqual(tela.estados.sugestoes, [{ tema: frase, rascunho: '', ultimaResposta: '', atalho: undefined }]);
  assert.deepEqual(tela.navegar, [['catalogo', undefined]]);
});

const falaSexta = 'I would like breakfast at eight.';
const dicaCaf = { tipo: 'dica', trecho: 'breakfast', dica: 'Dê mais força à primeira sílaba de breakfast.' };
const dicaOito = { tipo: 'dica', trecho: 'eight', dica: 'Faça soar o t no fim de eight.' };

async function responderComAudio(tela, texto, pronuncia, modo = 'fala') {
  tela.estados.voz.at(-1).aoConfirmar(texto, modo, pronuncia);
  return tela.enviarTexto();
}

test('só a vez de responder entrega ao gravador o título “Sua vez”, que é o da tela', async () => {
  const tela = await pronta({ inicial: hotel });
  assert.equal(tela.estados.voz.at(-1).suaVez, undefined, 'a gravação do tema não responde ao Charles');
  await tela.enviarTexto();
  const titulo = () => tela.procurar(no => no.tag === 'h2' && no.textContent === 'Sua vez');
  assert.ok(titulo());
  assert.equal(tela.estados.voz.at(-1).suaVez, titulo());
  const montagens = tela.estados.voz.length;
  tela.clicar('Escrever');
  assert.equal(titulo(), undefined);
  tela.clicar('Voltar');
  assert.equal(tela.estados.voz.length, montagens, 'o gravador é o mesmo depois de voltar');
  assert.equal(tela.estados.voz.at(-1).suaVez, titulo());
});

const trechoDevagar = tela => tela.procurar(no => no.tag === 'button' && no.textContent === 'Devagar',
  tela.procurar(no => no.className === 'dica'));

async function completarRespostas(tela, quantidade = 5) {
  for (let i = 0; i < quantidade; i++) await responder(tela, 'One more detail.');
}

test('retorno oral livre só aparece no fim de uma rodada aceita e não entra no próximo contexto', async () => {
  const tela = await pronta({ inicial: hotel });
  assert.equal(tela.estados.voz.at(-1).aceitarAnalise, false);
  const avisoDeClareza = /Se a opção estiver disponível, você pode enviar o áudio.*clareza/;
  assert.doesNotMatch(tela.raiz.textContent, avisoDeClareza);
  tela.estados.voz.at(-1).aoConfirmar('Um quarto com breakfast', 'fala', dicaCaf);
  await tela.enviarTexto();
  assert.equal(tela.estados.voz.at(-1).aceitarAnalise, true);
  tela.escrever('Friday, please');
  tela.clicar('Conferir antes de enviar');
  assert.match(tela.raiz.textContent, avisoDeClareza);
  assert.match(tela.raiz.textContent, /voz do Charles é gerada no aparelho/);
  await responderComAudio(tela, 'Friday, please', { tipo: 'clara' });
  await responderComAudio(tela, falaSexta, dicaCaf);
  await completarRespostas(tela, 3);
  assert.ok(!tela.botao('Ver dica para sua fala'));
  await responderComAudio(tela, falaSexta, dicaOito);
  assert.equal(tela.doc.activeElement.textContent, 'Onde a conversa parou');
  assert.ok(!tela.botao('Ouvir trecho'));
  assert.doesNotMatch(tela.raiz.textContent, avisoDeClareza);
  tela.clicar('Ver dica para sua fala');
  const titulo = tela.procurar(no => no.tag === 'p' && no.textContent === 'Clareza da fala');
  assert.equal(titulo.pai.pai.className, 'balao');
  assert.equal(titulo.pai.getAttribute('aria-labelledby'), titulo.id);
  const trechoMostrado = tela.procurar(no => no.tag === 'h1' && no.textContent === 'breakfast', titulo.pai);
  assert.equal(tela.doc.activeElement, trechoMostrado);
  assert.equal(trechoMostrado.lang, 'en');
  assert.match(tela.raiz.textContent, /Dê mais força à primeira sílaba de breakfast/);
  assert.doesNotMatch(tela.raiz.textContent, /Faça soar|Deu para entender/);
  assert.deepEqual(JSON.parse(tela.post().at(-1).body).historico.at(-1), { papel: 'aluna', texto: falaSexta });
  assert.ok(tela.post().every(({ body }) => !body.includes('trecho') && !body.includes(dicaCaf.dica)));
  assert.deepEqual(tela.estados.salvar, []);
  assert.deepEqual(tela.estados.guardar, []);

  const ensaiar = tela.procurar(no => no.tag === 'h2' && no.textContent === 'Quer ensaiar?');
  assert.match(ensaiar.pai.pai.className, /\bfaixa-xadrez\b/);
  assert.match(ensaiar.pai.textContent, /Seu ensaio fica só neste aparelho\./);
  tela.clicar('Voltar à conversa');
  assert.equal(tela.doc.activeElement.textContent, 'Onde a conversa parou');
  await tela.enviarTexto();
  assert.ok(!tela.botao('Ver dica para sua fala'));
  assert.deepEqual(JSON.parse(tela.post().at(-1).body).historico, []);
  await completarRespostas(tela, 6);
  assert.ok(!tela.botao('Ver dica para sua fala'));
});

test('retorno oral livre espera aceitação do professor mesmo quando o sexto envio falha e é repetido', async () => {
  const tela = await comecar({ respostas: [...Array(6).fill(professor), json({ erro: 'Tente de novo' }, 502), professor] });
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  assert.equal(tela.status(), 'Tente de novo');
  assert.ok(!tela.botao('Ver dica para sua fala'));
  await tela.enviarTexto();
  assert.ok(tela.botao('Ver dica para sua fala'));
});

test('retorno oral livre descarta uma transcrição editada, substituída, regravada ou de tema', async t => {
  const casos = {
    'editada no gravador': tela => tela.estados.voz.at(-1).aoConfirmar(falaSexta, 'editada', dicaCaf),
    'editada no campo e restaurada': tela => {
      tela.escrever('I would like breakfast at nine.');
      tela.campo().oninput();
      tela.escrever(falaSexta);
      tela.campo().oninput();
    },
    'substituída no campo antes do envio': tela => {
      tela.clicar('Editar texto');
      tela.campo().value = 'Breakfast at nine.';
    },
    'substituída por nova gravação sem análise': tela => tela.estados.voz.at(-1).aoConfirmar(falaSexta, 'fala'),
    'regravação cancelada': tela => {
      const gravador = tela.estados.locaisVoz.at(-1);
      gravador.dispatchEvent(new Event('click'));
    }
  };
  for (const [nome, alterar] of Object.entries(casos)) await t.test(nome, async () => {
    const tela = await pronta({ inicial: hotel });
    tela.estados.voz.at(-1).aoConfirmar('Breakfast', 'fala', { ...dicaCaf, trecho: 'Breakfast' });
    await tela.enviarTexto();
    await completarRespostas(tela);
    tela.estados.voz.at(-1).aoConfirmar(falaSexta, 'fala', dicaCaf);
    alterar(tela);
    await tela.enviarTexto();
    assert.equal(tela.doc.activeElement.textContent, 'Onde a conversa parou');
    assert.ok(!tela.botao('Ver dica para sua fala'));
    assert.doesNotMatch(tela.raiz.textContent, /Clareza da fala/);
  });
});

test('retorno oral livre usa o áudio local e perde a dica quando muda de assunto', async () => {
  const tela = await comecar();
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  tela.clicar('Ver dica para sua fala');
  await tela.clicar('Ouvir trecho');
  assert.deepEqual(tela.estados.fala.at(-1), [{ en: 'breakfast' }, false]);
  await trechoDevagar(tela).clicar();
  assert.deepEqual(tela.estados.fala.at(-1), [{ en: 'breakfast' }, true]);
  const ensaio = tela.estados.voz.at(-1);
  assert.equal(ensaio.somenteEnsaio, true);
  assert.equal(ensaio.aoConfirmar, undefined);
  assert.equal(ensaio.aoEscrever, undefined);
  tela.estados.vozPendente = true;
  await tela.clicar('Ouvir trecho');
  assert.match(tela.raiz.textContent, /Descarte a gravação do ensaio para ouvir o trecho/);
  assert.deepEqual(tela.estados.fala.at(-1), [{ en: 'breakfast' }, true]);
  await setImmediate();
  tela.estados.vozPendente = false;
  ensaio.aoVoltarAoInicio?.();
  assert.doesNotMatch(tela.raiz.textContent, /Descarte a gravação/);
  tela.estados.vozPendente = true;
  tela.clicar('Voltar à conversa');
  assert.equal(tela.estados.vozPendente, false);
  await tela.clicar('Ouvir');
  assert.deepEqual(tela.estados.fala.at(-1), [{ en: professor.ingles, pt: professor.traducao }, false]);
  await mudarDeAssunto(tela);
  assert.ok(!tela.botao('Ver dica para sua fala'));
  assert.equal(tela.botao('Retomar meu tema'), undefined);
  tela.ctrl.abort();
  assert.equal(tela.raiz.textContent, '');
});

test('retorno oral livre não recupera a transcrição da resposta ao confirmar um resumo idêntico', async () => {
  const tela = await comecar({ sugerirResumo: () => falaSexta });
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  assert.ok(tela.botao('Ver dica para sua fala'));
  assert.equal(tela.texto(), falaSexta);
  await tela.enviarTexto();
  await completarRespostas(tela, 6);
  assert.ok(!tela.botao('Ver dica para sua fala'));
});

test('retorno oral livre mantém o aviso visível, mas descarta o áudio anterior ao revogar os envios', async () => {
  const tela = await comecar();
  await completarRespostas(tela);
  const anterior = tela.estados.voz.at(-1);
  anterior.aoConfirmar(falaSexta, 'fala', dicaCaf);
  tela.clicar('Bloquear novos envios');
  await tela.clicar('Ler aviso e tentar reconectar');
  anterior.aoConfirmar(falaSexta, 'fala', dicaCaf);
  assert.equal(tela.texto(), falaSexta);
  await tela.enviarTexto();
  assert.ok(!tela.botao('Ver dica para sua fala'));
});

test('a prática livre e a dica deixam de ser avisadas da saída do aplicativo quando saem da tela', async () => {
  const tela = await comecar();
  assert.equal(tela.registros(), 1);
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  tela.clicar('Ver dica para sua fala');
  assert.equal(tela.registros(), 2);
  tela.clicar('Voltar à conversa');
  assert.equal(tela.registros(), 1);
  tela.sair();
  assert.equal(tela.registros(), 0);
});

test('retorno oral livre interrompe o trecho ao tocar a fala ou escolher Parar', async () => {
  const sons = [];
  const tela = await comecar({ falar: () => {
    const som = Promise.withResolvers();
    sons.push(som);
    return som.promise;
  } });
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  const falaCharles = tela.clicar('Ouvir');
  tela.clicar('Ver dica para sua fala');
  const paradas = tela.estados.parou;
  const primeiraEscuta = tela.clicar('Ouvir trecho');
  assert.equal(tela.estados.parou, paradas + 1);
  sons[0].resolve(false);
  await falaCharles;
  assert.doesNotMatch(tela.raiz.textContent, /não tocou/);
  assert.equal(tela.botao('Parar'), tela.procurar(no => no.className === 'fala-ritmos').filhos[0]);
  tela.clicar('Voltar à conversa');
  sons[1].resolve(false);
  await primeiraEscuta;
  assert.equal(tela.status(), '');
  tela.clicar('Ver dica para sua fala');
  assert.doesNotMatch(tela.raiz.textContent, /O áudio do trecho não tocou/);

  const segundaEscuta = trechoDevagar(tela).clicar();
  tela.clicar('Parar');
  sons[2].resolve(false);
  await segundaEscuta;
  assert.equal(tela.botao('Parar'), undefined);
  assert.doesNotMatch(tela.raiz.textContent, /O áudio do trecho não tocou/);
});

test('retorno oral livre descarta o ensaio na volta e mantém a dica quando o resumo falha', async () => {
  const tela = await comecar({
    respostas: [...Array(7).fill(professor), json({ erro: 'Tente novamente' }, 502)]
  });
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  tela.clicar('Ver dica para sua fala');
  const local = tela.estados.locaisVoz.at(-1);
  tela.estados.vozPendente = true;
  const paradas = tela.estados.parou;
  local.dispatchEvent(new Event('click'));
  assert.equal(tela.estados.parou, paradas);
  tela.clicar('Voltar à conversa');
  assert.equal(tela.estados.vozPendente, false);
  assert.equal(tela.botao('Ouvir trecho'), undefined);
  tela.clicar('Bloquear novos envios');
  assert.ok(tela.botao('Ver dica para sua fala'));
  await tela.clicar('Ler aviso e tentar reconectar');
  await tela.enviarTexto();
  assert.equal(tela.status(), 'Tente novamente');
  assert.ok(tela.botao('Ver dica para sua fala'));
});

test('retorno oral livre ignora uma aceitação que chega depois da troca de tema', async () => {
  const respostaAtrasada = Promise.withResolvers();
  const tela = await comecar({ respostas: [...Array(6).fill(professor), respostaAtrasada.promise] });
  await completarRespostas(tela);
  const envio = responderComAudio(tela, falaSexta, dicaCaf);
  await mudarDeAssunto(tela);
  respostaAtrasada.resolve(json(professor));
  await envio;
  assert.ok(!tela.botao('Ver dica para sua fala'));
  tela.estados.voz.at(-1).aoConfirmar(hotel, 'fala');
  await tela.enviarTexto();
  await completarRespostas(tela, 6);
  assert.ok(!tela.botao('Ver dica para sua fala'));
});

test('retorno oral livre não guarda a observação de um envio recusado que foi substituído', async () => {
  const tela = await comecar({ respostas: [...Array(6).fill(professor), json({ erro: 'Tente novamente' }, 502)] });
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  assert.equal(tela.status(), 'Tente novamente');
  tela.escrever('I would like coffee.');
  tela.campo().oninput();
  await tela.enviarTexto();
  assert.equal(tela.doc.activeElement.textContent, 'Onde a conversa parou');
  assert.ok(!tela.botao('Ver dica para sua fala'));
});

test('retorno oral livre descarta a dica de uma resposta incompleta substituída por texto', async () => {
  const incompleta = json({ ingles: professor.ingles });
  const tela = await comecar({ respostas: [...Array(6).fill(professor), incompleta] });
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  assert.equal(tela.status(), 'A resposta não chegou. Você pode tentar o mesmo envio de novo.');
  assert.ok(!tela.botao('Confirmar resumo e continuar'));

  tela.escrever('I would like coffee.');
  tela.campo().oninput();
  await tela.enviarTexto();
  assert.ok(tela.botao('Confirmar resumo e continuar'));
  assert.ok(!tela.botao('Ver dica para sua fala'));
});

const disse = 'Foi isso que você disse?';
const recadoDoDescarte = 'A gravação foi descartada ao ocultar a página.';
const bloqueioNaTela = 'Novos envios bloqueados. Você pode reler o aviso quando quiser.';
const descarteSemGravador = `${recadoDoDescarte} ${bloqueioNaTela}`;
const fraseDoAviso = 'Ao confirmar, você envia o tema, esta resposta e as falas desta rodada para Anthropic.';
const duvidaOito = { tipo: 'duvida', trecho: 'eight', alternativa: 'late' };
const rascunhoEscrito = 'Maybe on Saturday.';
// O gravador só entrega a transcrição depois de voltar ao início, sem nada pendente.
function falou(tela, texto = falaSexta, pronuncia) {
  tela.estados.vozPendente = false;
  tela.estados.voz.at(-1).aoConfirmar(texto, 'fala', pronuncia);
}
// Os recados da tela, de cima para baixo. A linha do descarte só existe enquanto ele vale, logo antes do recado comum.
function recados(tela) {
  const linhas = no => no.hidden ? [] : no.getAttribute('role') === 'status' && !no.className ? [no] : no.filhos.flatMap(linhas);
  const achadas = linhas(tela.raiz), irmaos = achadas[0].pai.filhos, lugar = irmaos.indexOf(achadas[0]);
  assert.deepEqual(achadas.map(no => irmaos.indexOf(no)), achadas.map((_, i) => lugar + i), 'os recados ficam juntos');
  const textos = achadas.map(({ textContent }) => textContent);
  assert.equal(tela.status(), textos.join(''), 'nenhum recado fora das duas linhas');
  return textos;
}
const tituloDe = tela => tela.procurar(no => no.tag === 'h1').textContent;
function guardarRascunho(tela, texto = rascunhoEscrito) {
  tela.escrever(texto);
  tela.clicar('Voltar');
}
// O que “Retomar minha resposta” traz da vez de responder, ou nada.
function retomada(tela) {
  assert.equal(tituloDe(tela), professor.ingles, 'na vez de responder');
  if (!tela.botao('Retomar minha resposta')) return null;
  tela.clicar('Retomar minha resposta');
  const volta = [tituloDe(tela), tela.texto()];
  tela.clicar('Voltar');
  return volta;
}
const escrita = texto => ['Vamos conferir?', texto];
function esconder(tela) {
  tela.doc.hidden = true;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  tela.doc.hidden = false;
}
// O que está à vista depois do xadrez, de cima para baixo. O recado vazio sai como “recado”.
const faixa = tela => tela.visivel(no => /pratica-folha/.test(no.className)).filhos.filter(no => !no.hidden)
  .map(no => no.className === 'pratica-envio' ? no.filhos.map(({ textContent }) => textContent)
    : no.getAttribute('role') === 'status' ? 'recado ' + no.textContent : no.textContent);
const linhasDoAviso = 'Privacidade e versão do avisoDestinatárioAnthropicFinalidadeGerar uma fala.' +
  'RetençãoConforme o aviso de demonstração.Versão do avisopratica-v1A voz do Charles é gerada no aparelho.' +
  'Se a opção estiver disponível, você pode enviar o áudio de uma resposta para transcrever e conferir a clareza da fala.';

test('fala conferida: só a resposta pula a conferência do gravador, e o tema continua com a frase da etapa seguinte', async () => {
  const tela = await pronta();
  const doTema = tela.estados.voz.at(-1);
  assert.equal(doTema.semConferencia, false);
  assert.match(doTema.avisoTexto, /^Confira a transcrição\. Na próxima etapa/);
  falou(tela, hotel, duvidaOito);
  assert.equal(tituloDe(tela), 'É esse o tema?');
  assert.deepEqual(faixa(tela).slice(0, 2), [hotel, 'Editar texto']);
  assert.ok(!tela.botao('Gravar de novo') && !tela.botao('Descartar e voltar'));
  esconder(tela);
  assert.deepEqual([tituloDe(tela), tela.texto(), tela.estados.recados], ['É esse o tema?', hotel, []], 'o tema fica ao ocultar');
  await tela.enviarTexto();
  const daResposta = tela.estados.voz.at(-1);
  assert.equal(daResposta.semConferencia, true);
  assert.equal(daResposta.avisoTexto, undefined);
});

test('fala conferida: a chegada abre a tela nova na ordem combinada, com o foco no título, e não envia nada', async () => {
  const tela = await comecar();
  falou(tela);
  assert.equal(tituloDe(tela), disse);
  assert.equal(tela.doc.activeElement.textContent, disse);
  assert.deepEqual(faixa(tela), [falaSexta, 'Editar texto', 'Gravar de novo',
    [fraseDoAviso + linhasDoAviso, 'Enviar resposta'], 'recado ', 'Voltar', 'Descartar e voltar', 'Bloquear novos envios']);
  assert.ok(!tela.botao('Usar este texto') && !tela.botao('Prefiro escrever'));
  await setImmediate();
  assert.equal(tela.post().length, 1, 'só o envio do tema');
  assert.equal(tela.status(), '');
});

test('fala conferida: o envio só sai pelo botão, com a frase do aviso na tela e o mesmo corpo da resposta escrita', async () => {
  const tela = await comecar();
  const janela = tela.doc.defaultView, { fetch } = janela;
  const aVista = [];
  janela.fetch = (url, opcoes) => {
    if (opcoes.method === 'POST') aVista.push(Boolean(tela.visivel(no => no.tag === 'p' && no.textContent === fraseDoAviso)));
    return fetch(url, opcoes);
  };
  falou(tela);
  assert.deepEqual(aVista, []);
  await tela.clicar('Enviar resposta');
  assert.deepEqual(aVista, [true]);
  const { body, headers } = tela.post().at(-1);
  assert.deepEqual(JSON.parse(body), { tema: hotel,
    historico: [{ papel: 'charles', texto: professor.ingles }, { papel: 'aluna', texto: falaSexta }] });
  assert.deepEqual([headers['X-Charles-Aviso'], headers['X-Charles-Conta']], [aviso.versaoAviso, opaca]);
  assert.deepEqual([tela.estados.salvar, tela.estados.guardar], [[], []], 'nada novo na conta');
});

test('fala conferida: o detalhe do aviso fica fechado para a versão já usada e abre depois de reconectar', async () => {
  const tela = await comecar();
  const aberto = () => tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade')).open;
  falou(tela);
  assert.equal(aberto(), false);
  tela.clicar('Bloquear novos envios');
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.equal(tituloDe(tela), disse);
  assert.equal(aberto(), true);
  await tela.clicar('Enviar resposta');
  falou(tela);
  assert.equal(aberto(), false);
});

test('fala conferida: o título segue a origem do texto', async () => {
  const tela = await comecar();
  falou(tela);
  tela.clicar('Editar texto');
  assert.equal(tela.texto(), falaSexta);
  assert.equal(tela.doc.activeElement, tela.campo());
  tela.clicar('Conferir antes de enviar');
  assert.equal(tituloDe(tela), disse, 'sem digitar');
  for (const [voltar, foco] of [[() => tela.clicar('Voltar'), 'Charles'], [() => tela.voltar(), professor.ingles]]) {
    voltar();
    assert.equal(tituloDe(tela), professor.ingles);
    assert.equal(tela.doc.activeElement.textContent, foco);
    tela.clicar('Retomar minha resposta');
    assert.deepEqual([tituloDe(tela), tela.texto()], [disse, falaSexta], 'retomada');
  }
  assert.deepEqual(tela.confirmacoes, []);
  tela.escrever('I would like breakfast at nine.');
  tela.clicar('Conferir antes de enviar');
  assert.equal(tituloDe(tela), 'Vamos conferir?', 'editada');
  assert.ok(!tela.botao('Gravar de novo') && !tela.botao('Descartar e voltar'));
  tela.estados.voz.at(-1).aoConfirmar(falaSexta, 'editada');
  assert.equal(tituloDe(tela), 'Vamos conferir?', 'texto que o gravador diz ter sido editado');
  falou(tela);
  assert.equal(tituloDe(tela), disse);
  await tela.clicar('Enviar resposta');
  assert.equal(tela.botao('Retomar minha resposta'), undefined);
  esconder(tela);
  assert.deepEqual(tela.estados.recados, [], 'a rodada seguinte começa sem a fala anterior');
  await responder(tela, 'Friday');
  assert.equal(tela.post().length, 3);
  tela.escrever('Friday');
  tela.clicar('Conferir antes de enviar');
  assert.equal(tituloDe(tela), 'Vamos conferir?', 'digitada na rodada seguinte');
});

test('fala conferida: a dúvida de clareza fica entre o título e a transcrição e some ao editar', async () => {
  const tela = await comecar();
  const ligada = () => tela.procurar(no => no.tag === 'h1').getAttribute('aria-describedby');
  falou(tela, falaSexta, duvidaOito);
  for (const caso of ['na chegada', 'na retomada']) {
    const [duvida, transcricao] = tela.visivel(no => /pratica-folha/.test(no.className)).filhos;
    assert.equal(duvida.textContent, 'Entendi eight. Você quis dizer late?', caso);
    assert.deepEqual(duvida.filhos.filter(no => no.tag === 'q').map(no => no.lang), ['en', 'en']);
    assert.equal(transcricao.textContent, falaSexta);
    assert.ok(duvida.id);
    assert.equal(ligada(), duvida.id, caso);
    tela.clicar('Voltar');
    assert.equal(ligada(), undefined, 'a fala do Charles não leva a dúvida');
    tela.clicar('Retomar minha resposta');
  }
  tela.escrever('I would like breakfast late.');
  tela.clicar('Conferir antes de enviar');
  assert.doesNotMatch(tela.raiz.textContent, /Você quis dizer/);
  assert.equal(ligada(), undefined);
  falou(tela, falaSexta, dicaCaf);
  assert.doesNotMatch(tela.raiz.textContent, /Você quis dizer|primeira sílaba/, 'a dica continua para o fim da rodada');
  assert.equal(ligada(), undefined);
});

test('fala conferida: “Gravar de novo” volta à vez de responder sem a transcrição e só então grava', async () => {
  const tela = await comecar();
  falou(tela);
  const antigo = tela.visivel(no => no.tag === 'button' && no.textContent === 'Gravar de novo');
  antigo.clicar();
  assert.deepEqual(tela.estados.gravar, [{ etapa: professor.ingles, naTela: true }], 'uma gravação, com o gravador à vista');
  assert.equal(retomada(tela), null, 'quem desiste da gravação não recebe a transcrição de volta');
  antigo.clicar();
  assert.equal(tela.estados.gravar.length, 1, 'fora da tela, o botão não age');
  await setImmediate();
  assert.equal(tela.post().length, 1);
});

test('fala conferida: sem aviso de envio, “Gravar de novo” some e volta ao reconectar', async () => {
  const regravar = tela => Boolean(tela.visivel(no => no.tag === 'button' && no.textContent === 'Gravar de novo'));
  const quedas = {
    bloqueio: tela => tela.clicar('Bloquear novos envios'),
    403: tela => { tela.fila.POST.push(json({}, 403)); tela.fila.conta.push({ conta: opaca }); return tela.clicar('Enviar resposta'); },
    503: tela => { tela.fila.POST.push(json({}, 503)); return tela.clicar('Enviar resposta'); }
  };
  for (const [caso, cair] of Object.entries(quedas)) {
    const tela = await comecar();
    falou(tela);
    assert.equal(regravar(tela), true, caso);
    await cair(tela);
    assert.deepEqual([tituloDe(tela), tela.texto()], [disse, falaSexta], caso);
    assert.equal(regravar(tela), false, caso);
    await tela.clicar('Ler aviso e tentar reconectar');
    assert.equal(regravar(tela), true, caso);
    tela.clicar('Gravar de novo');
    assert.equal(tela.estados.gravar.length, 1, caso);
  }
});

// Cada caminho que descarta a transcrição sem edição e deixa a pessoa na vez de responder.
const descartes = {
  'Descartar e voltar': tela => tela.clicar('Descartar e voltar'),
  'Gravar de novo': tela => tela.clicar('Gravar de novo'),
  'Pausar e descartar': async tela => {
    tela.clicar('Voltar');
    const pergunta = pausarPerguntando(tela);
    falou(tela);
    await pergunta.responder(true);
    tela.clicar('Retomar a conversa');
  },
  'ocultar o aplicativo': esconder
};
function pausarPerguntando(tela) {
  const resposta = Promise.withResolvers();
  tela.ctx.perguntar = textos => { tela.confirmacoes.push(textos); return resposta.promise; };
  tela.estados.vozPendente = true;
  const acao = tela.clicar('Pausar');
  return { responder(descartou) { resposta.resolve(descartou); return acao; } };
}

test('fala conferida: cada descarte apaga a transcrição e devolve o rascunho escrito que ela deixou de lado', async t => {
  for (const [nome, descartar] of Object.entries(descartes)) await t.test(nome, async () => {
    const sem = await comecar();
    falou(sem);
    await descartar(sem);
    assert.equal(retomada(sem), null, 'sem rascunho, nada a retomar');

    const tela = await comecar();
    guardarRascunho(tela);
    falou(tela);
    assert.equal(tela.texto(), falaSexta);
    await descartar(tela);
    assert.deepEqual(retomada(tela), escrita(rascunhoEscrito));
    assert.equal(tela.post().length, 1);

    // Uma transcrição guardada por “Voltar” dá lugar à nova. O rascunho de antes dela continua guardado.
    falou(tela, 'The first one.');
    tela.clicar('Voltar');
    falou(tela, 'The second one.');
    assert.equal(tela.texto(), 'The second one.');
    await descartar(tela);
    assert.deepEqual(retomada(tela), escrita(rascunhoEscrito), 'a primeira transcrição não é rascunho');
  });
});

test('fala conferida: o rascunho deixa de existir quando a transcrição é editada ou enviada', async () => {
  const tela = await comecar();
  guardarRascunho(tela);
  falou(tela);
  tela.escrever('I would like breakfast at nine.');
  esconder(tela);
  tela.clicar('Voltar');
  assert.deepEqual(retomada(tela), escrita('I would like breakfast at nine.'));
  falou(tela);
  tela.clicar('Descartar e voltar');
  assert.deepEqual(retomada(tela), escrita('I would like breakfast at nine.'), 'a edição virou o rascunho');
  falou(tela);
  await tela.clicar('Enviar resposta');
  assert.equal(tela.post().length, 2);
  esconder(tela);
  assert.equal(retomada(tela), null);
  falou(tela);
  tela.clicar('Descartar e voltar');
  assert.equal(retomada(tela), null);
});

test('fala conferida: a observação de clareza sai com a transcrição, mesmo que o rascunho tenha as mesmas palavras', async t => {
  for (const rotulo of ['Descartar e voltar', 'Gravar de novo']) await t.test(rotulo, async () => {
    const tela = await comecar();
    await completarRespostas(tela);
    guardarRascunho(tela, falaSexta);
    falou(tela, falaSexta, dicaCaf);
    tela.clicar(rotulo);
    await tela.enviarTexto();
    assert.equal(tela.doc.activeElement.textContent, 'Onde a conversa parou');
    assert.ok(!tela.botao('Ver dica para sua fala'));
  });
});

test('fala conferida: ocultar descarta a transcrição sem edição e deixa o recado no gravador', async t => {
  const lugares = {
    'na tela nova': () => {},
    'depois de “Voltar”': tela => tela.clicar('Voltar'),
    'no voltar do aparelho': tela => tela.voltar(),
    'na escrita, antes de digitar': tela => tela.clicar('Editar texto'),
    'na pausa': tela => { tela.clicar('Voltar'); return tela.clicar('Pausar'); },
    'texto longo demais': tela => falou(tela, 'x'.repeat(601))
  };
  for (const [lugar, abrir] of Object.entries(lugares)) await t.test(lugar, async () => {
    const tela = await comecar();
    falou(tela);
    await abrir(tela);
    esconder(tela);
    assert.deepEqual(tela.estados.recados, [{ texto: recadoDoDescarte, naTela: true }]);
    assert.deepEqual(recados(tela), ['']);
    assert.equal(retomada(tela), null);
    tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
    assert.equal(tela.estados.recados.length, 1, 'o recado entra uma vez');
  });
  await t.test('pagehide', async () => {
    const tela = await comecar();
    falou(tela);
    tela.doc.defaultView.dispatchEvent(new Event('pagehide'));
    assert.equal(tela.estados.recados.length, 1);
    assert.equal(retomada(tela), null);
  });
  // Sem gravador, a tela diz o descarte e o bloqueio, qualquer que fosse o recado anterior.
  const semGravador = {
    'com os envios bloqueados': [bloqueioNaTela],
    'com a consulta do aviso que falhou': ['Não consegui consultar o aviso. Tente reconectar ou pratique com os áudios.', new TypeError('Rede sintética')],
    'com a conversa indisponível': ['A conversa livre está indisponível. Você pode praticar com os áudios.', { ativo: false }]
  };
  for (const [caso, [anterior, consulta]] of Object.entries(semGravador)) await t.test(`${caso}, sem gravador`, async () => {
    const tela = await comecar();
    falou(tela);
    tela.clicar('Bloquear novos envios');
    if (consulta) {
      tela.fila.GET.push(consulta);
      await tela.clicar('Ler aviso e tentar reconectar');
    }
    assert.deepEqual(recados(tela), [anterior]);
    esconder(tela);
    assert.deepEqual([tela.estados.recados, recados(tela)], [[], [descarteSemGravador, '']]);
    assert.equal(retomada(tela), null);
  });
  await t.test('com o aviso sendo consultado de novo', async () => {
    const tela = await comecar();
    falou(tela);
    tela.clicar('Bloquear novos envios');
    tela.fila.GET.push(new Promise(() => {}));
    tela.clicar('Ler aviso e tentar reconectar');
    esconder(tela);
    assert.equal(tela.requisicoes.at(-1).signal.aborted, true, 'a consulta para, como hoje');
    assert.deepEqual(recados(tela), [descarteSemGravador, '']);
    assert.ok(tela.botao('Ler aviso e tentar reconectar'));
  });
});

test('fala conferida: na volta, o recado do descarte sem gravador sai e entra uma vez, sem mexer no foco', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const passar = () => t.mock.timers.tick(150);
  // Como no ciclo da página: a volta põe a tela no alto, devolve o foco e só então chama o gancho.
  async function voltando({ bloquear = true, falada = true } = {}) {
    const tela = await comecar({ geometria: true });
    if (falada) falou(tela);
    if (bloquear) tela.clicar('Bloquear novos envios');
    esconder(tela);
    tela.procurar(no => no.tag === 'h1').focus();
    return tela;
  }
  function gancho(tela) {
    const { doc } = tela, foco = doc.activeElement;
    doc.movimentos.length = 0;
    doc.defaultView.scrollY = 0;
    tela.comecarNoAlto();
    assert.equal(doc.activeElement, foco);
    return doc.movimentos.map(([tipo]) => tipo);
  }
  await t.test('uma vez só', async () => {
    const tela = await voltando();
    assert.deepEqual(recados(tela), [descarteSemGravador, ''], 'o texto já está na tela antes da volta');
    assert.deepEqual(gancho(tela), ['rola'], 'a página desce até o trecho, e ninguém recebe foco');
    t.mock.timers.tick(149);
    assert.deepEqual(recados(tela), ['', ''], 'o recado sai e entra depois da tela, na mesma linha');
    t.mock.timers.tick(1);
    assert.deepEqual(recados(tela), [descarteSemGravador, '']);
    assert.deepEqual(gancho(tela), ['rola'], 'a navegação também desce');
    assert.deepEqual(recados(tela), [descarteSemGravador, ''], 'a navegação não anuncia de novo');
  });
  // A resposta da conta pode chegar com a página oculta ou logo depois da volta.
  for (const quando of ['com a página oculta', 'na volta, antes dos 150 ms']) {
    for (const [ok, daConta] of [[true, 'Tema guardado na sua conta.'], [false, 'Ainda não foi salvo. Você pode tentar de novo.']]) {
      await t.test(`a conta responde ${quando}: ${daConta}`, async () => {
        const tela = await comecar(), conta = Promise.withResolvers();
        tela.ctx.salvar = () => conta.promise;
        falou(tela);
        tela.clicar('Bloquear novos envios');
        const guardar = tela.clicar('Guardar tema na conta');
        const responder = () => { conta.resolve(ok); return guardar; };
        esconder(tela);
        if (quando === 'com a página oculta') {
          await responder();
          assert.deepEqual(recados(tela), [descarteSemGravador, daConta]);
        }
        tela.comecarNoAlto();
        await responder();
        assert.deepEqual(recados(tela), ['', daConta]);
        passar();
        assert.deepEqual(recados(tela), [descarteSemGravador, daConta]);
      });
    }
  }
  await t.test('um recado novo não é trocado pelo do descarte', async () => {
    const tela = await voltando(), consulta = Promise.withResolvers();
    gancho(tela);
    tela.fila.GET.push(consulta.promise);
    const reconectar = tela.clicar('Ler aviso e tentar reconectar');
    passar();
    assert.deepEqual(recados(tela), [descarteSemGravador, 'Consultando o aviso…']);
    consulta.resolve(json(aviso));
    await reconectar;
    assert.deepEqual(recados(tela), [''], 'com o aviso de volta, a frase de bloqueio sai');
  });
  await t.test('com o aviso de volta, a tela não diz que os envios estão bloqueados', async () => {
    const tela = await voltando();
    gancho(tela);
    await tela.clicar('Ler aviso e tentar reconectar');
    passar();
    assert.deepEqual(recados(tela), [recadoDoDescarte, '']);
    assert.ok(tela.botao('Bloquear novos envios'));
  });
  await t.test('depois do anúncio, um recado novo tira o do descarte', async () => {
    const tela = await voltando();
    gancho(tela);
    passar();
    tela.fila.GET.push(new Promise(() => {}));
    tela.clicar('Ler aviso e tentar reconectar');
    assert.deepEqual(recados(tela), ['Consultando o aviso…'], 'a linha sai inteira, sem deixar espaço');
    tela.clicar('Escrever');
    assert.deepEqual(recados(tela), ['Consultando o aviso…'], 'e não volta em outra etapa');
  });
  await t.test('a linha acompanha a troca de etapa enquanto o recado vale', async () => {
    const tela = await voltando();
    gancho(tela);
    tela.clicar('Escrever');
    assert.deepEqual(recados(tela), ['', ''], 'antes do anúncio');
    passar();
    assert.deepEqual(recados(tela), [descarteSemGravador, '']);
    tela.clicar('Voltar');
    assert.deepEqual(recados(tela), [descarteSemGravador, ''], 'depois do anúncio');
    await tela.clicar('Pausar');
    assert.deepEqual(recados(tela), [descarteSemGravador, ''], 'na pausa');
    await tela.clicar('Mudar de assunto');
    assert.deepEqual([tituloDe(tela), recados(tela)], ['O que vamos praticar?', [descarteSemGravador, '']]);
  });
  await t.test('sem descarte', async () => {
    const tela = await voltando({ falada: false });
    gancho(tela);
    assert.deepEqual(recados(tela), [bloqueioNaTela]);
  });
  await t.test('com o gravador na tela', async () => {
    const tela = await voltando({ bloquear: false });
    assert.equal(tela.estados.recados.length, 1);
    await tela.clicar('Guardar frase');
    gancho(tela);
    assert.deepEqual(recados(tela), ['Frase guardada.']);
    await tela.clicar('Pausar');
    passar();
    await tela.clicar('Mudar de assunto');
    assert.deepEqual([tituloDe(tela), recados(tela)], ['O que vamos praticar?', ['']], 'nada fica guardado para outra etapa');
  });
});

test('fala conferida: texto editado continua na tela ao ocultar', async () => {
  const tela = await comecar();
  falou(tela);
  tela.escrever('I would like breakfast at nine.');
  esconder(tela);
  assert.equal(tela.campo().value, 'I would like breakfast at nine.');
  tela.clicar('Conferir antes de enviar');
  esconder(tela);
  assert.deepEqual([tituloDe(tela), tela.estados.recados], ['Vamos conferir?', []]);
});

test('fala conferida: depois de uma tentativa de envio que falhou, ocultar não descarta, e a transcrição nova volta a sair', async t => {
  const falhas = { rede: new TypeError('Rede sintética'), 409: json({}, 409), 502: json({}, 502), 503: json({}, 503) };
  for (const [caso, falha] of Object.entries(falhas)) await t.test(caso, async () => {
    const tela = await comecar();
    guardarRascunho(tela);
    falou(tela);
    tela.fila.POST.push(falha);
    await tela.clicar('Enviar resposta');
    const recado = tela.status();
    assert.notEqual(recado, '');
    esconder(tela);
    assert.deepEqual([tituloDe(tela), tela.texto(), tela.status(), tela.estados.recados], [disse, falaSexta, recado, []]);
    tela.clicar('Voltar');
    esconder(tela);
    assert.deepEqual(retomada(tela), [disse, falaSexta]);
    assert.deepEqual(tela.estados.recados, []);
    if (caso === '503') await tela.clicar('Ler aviso e tentar reconectar');
    falou(tela, 'Friday at eight.');
    esconder(tela);
    assert.equal(tela.estados.recados.length, 1, 'a tentativa não passa para a transcrição seguinte');
    assert.deepEqual(retomada(tela), escrita(rascunhoEscrito));
  });
});

test('fala conferida: “Enviar resposta” com os envios bloqueados não conta como tentativa, e ocultar descarta', async () => {
  const tela = await comecar();
  falou(tela);
  tela.clicar('Bloquear novos envios');
  await tela.clicar('Enviar resposta');
  assert.equal(tela.post().length, 1, 'só o envio do tema');
  esconder(tela);
  assert.equal(retomada(tela), null);
});

test('fala conferida: a mesma frase transcrita depois de um 409 não sai do aparelho nem conta como tentativa', async () => {
  const tela = await comecar({ respostas: [professor, json({}, 409)] });
  falou(tela);
  await tela.clicar('Enviar resposta');
  falou(tela);
  await tela.clicar('Enviar resposta');
  assert.match(tela.status(), /^Esse envio já foi recebido/);
  assert.equal(tela.post().length, 2, 'o tema e a primeira transcrição');
  esconder(tela);
  assert.equal(retomada(tela), null);
});

test('fala conferida: com o envio confirmado em curso, ocultar não descarta, e a resposta entra na conversa', async () => {
  const pendente = Promise.withResolvers();
  const tela = await comecar({ respostas: [professor, pendente.promise] });
  falou(tela);
  const envio = tela.clicar('Enviar resposta');
  esconder(tela);
  assert.deepEqual([tituloDe(tela), tela.texto(), tela.status()], [disse, falaSexta, 'Enviando…']);
  assert.equal(tela.post().at(-1).signal.aborted, false);
  assert.deepEqual(tela.estados.recados, []);
  pendente.resolve(json({ ...professor, ingles: 'What time on Friday?' }));
  await envio;
  assert.equal(tituloDe(tela), 'What time on Friday?');
});

test('fala conferida: a página traz do título a “Enviar resposta”, e a resposta digitada fica no alto', async () => {
  const tela = await comecar({ geometria: true });
  const chegada = [['rola', 0, 'sem gravador'], ['rola', 252, 'sem gravador'], ['foco', 'h1', semRolar]];
  assert.deepEqual(await movimentos(tela, () => falou(tela)), chegada);
  tela.clicar('Voltar');
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Retomar minha resposta')), chegada);
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Editar texto')),
    [['rola', 0, 'sem gravador'], ['foco', 'textarea', undefined]], 'a escrita começa no alto, mesmo com a transcrição');
  tela.doc.defaultView.innerHeight = 400;
  tela.clicar('Voltar');
  assert.deepEqual((await movimentos(tela, () => tela.clicar('Retomar minha resposta')))[1], ['rola', 342, 'sem gravador'],
    'sem caber, o título fica à vista');
  tela.escrever('Friday, please');
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Conferir antes de enviar')),
    [['rola', 0, 'sem gravador'], ['foco', 'h1', undefined]]);
});

test('fala conferida: com o Menu aberto na chegada, a tela troca sem mexer no foco nem na rolagem', async t => {
  for (const [caso, texto, titulo] of [['na conferência', falaSexta, disse],
    ['com texto longo demais', 'x'.repeat(601), 'Como você respon\u00ADderia?']]) await t.test(caso, async () => {
    const tela = await comecar({ geometria: true });
    const menu = { open: true }, item = tela.doc.createElement('button');
    tela.doc.getElementById = id => id === 'menu' ? menu : null;
    item.focus();
    assert.deepEqual(await movimentos(tela, () => falou(tela, texto)), []);
    assert.deepEqual([tituloDe(tela), tela.texto()], [titulo, texto]);
    assert.equal(tela.doc.activeElement, item);
    assert.equal(menu.open, true);
    if (texto !== falaSexta) return assert.match(tela.status(), /1 a 600/);
    // Só a chegada pela rede respeita o Menu. Um toque na tela pede foco e rolagem como sempre.
    for (const rotulo of ['Voltar', 'Retomar minha resposta']) {
      assert.deepEqual((await movimentos(tela, () => tela.clicar(rotulo))).map(([tipo]) => tipo), ['rola', 'rola', 'foco'], rotulo);
    }
  });
});

test('fala conferida: “Pausar agora?” aberta na chegada vale para a transcrição', async t => {
  await t.test('descartar leva à pausa sem ela', async () => {
    const tela = await comecar();
    const pergunta = pausarPerguntando(tela);
    falou(tela);
    assert.equal(tituloDe(tela), disse);
    await pergunta.responder(true);
    assert.deepEqual(tela.confirmacoes, [perguntas.parada]);
    assert.equal(tituloDe(tela), 'Conversa em pausa');
    tela.clicar('Retomar a conversa');
    assert.equal(retomada(tela), null);
  });
  await t.test('voltar à gravação deixa a tela nova', async () => {
    const tela = await comecar();
    const pergunta = pausarPerguntando(tela);
    falou(tela);
    await pergunta.responder(false);
    assert.deepEqual([tituloDe(tela), tela.texto()], [disse, falaSexta]);
  });
  await t.test('uma transcrição de antes da pergunta não abre a guarda', async () => {
    const tela = await comecar();
    falou(tela);
    tela.clicar('Voltar');
    const pergunta = pausarPerguntando(tela);
    tela.clicar('Escrever');
    await pergunta.responder(true);
    assert.equal(tituloDe(tela), 'Como você respon\u00ADderia?');
    assert.equal(tela.campo().value, falaSexta);
    tela.clicar('Conferir antes de enviar');
    assert.equal(tituloDe(tela), disse);
  });
  await t.test('sem transcrição nova, descartar a gravação mantém a que “Voltar” guardou', async () => {
    const tela = await comecar();
    falou(tela);
    tela.clicar('Voltar');
    await pausarPerguntando(tela).responder(true);
    tela.clicar('Retomar a conversa');
    assert.deepEqual(retomada(tela), [disse, falaSexta]);
  });
  await t.test('transcrição já editada não é descartada', async () => {
    const tela = await comecar();
    falou(tela);
    tela.clicar('Voltar');
    const pergunta = pausarPerguntando(tela);
    falou(tela, 'The second one.');
    tela.escrever('Friday');
    await assert.doesNotReject(pergunta.responder(true));
    assert.equal(tela.campo().value, 'Friday');
  });
  await t.test('tela desmontada fica como está', async () => {
    const tela = await comecar({ geometria: true });
    const pergunta = pausarPerguntando(tela);
    falou(tela);
    tela.ctrl.abort();
    assert.deepEqual(await movimentos(tela, () => pergunta.responder(true)), []);
    assert.equal(tela.raiz.childElementCount, 0);
  });
});

test('fala conferida: “Sair da conversa?” aberta na chegada mantém a tela nova ou sai', async () => {
  for (const saiu of [false, true]) {
    const tela = await comecar();
    const resposta = Promise.withResolvers();
    tela.ctx.perguntar = textos => { tela.confirmacoes.push(textos); return resposta.promise; };
    tela.estados.vozPendente = true;
    const saida = tela.ctx.ir('plano');
    falou(tela);
    resposta.resolve(saiu);
    await saida;
    assert.deepEqual(tela.confirmacoes, [perguntas.sair]);
    assert.deepEqual(tela.navegar, saiu ? [['plano']] : []);
    assert.deepEqual([tituloDe(tela), tela.texto()], [disse, falaSexta]);
  }
});

test('sair da prática livre desmonta o gravador de ensaio pendente', async () => {
  const tela = await comecar();
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  tela.clicar('Ver dica para sua fala');
  const desmontagens = tela.estados.desmontouVoz;
  tela.estados.vozPendente = true;

  tela.ctrl.abort();

  assert.equal(tela.raiz.textContent, '');
  assert.equal(tela.estados.vozPendente, false);
  assert.equal(tela.estados.desmontouVoz, desmontagens + 1);
});

test('o convite fala com a pessoa sem campo de texto, sem provedor e com três ideias ilustradas', async () => {
  const tela = await pronta();
  assert.equal(tela.campo(), undefined);
  assert.doesNotMatch(tela.raiz.textContent, /Anthropic|Privacidade/);
  assert.equal(tela.doc.activeElement.textContent, 'O que vamos praticar?');
  assert.match(tela.raiz.filhos[0].className, /\bpratica-convite\b/);
  const figuras = [];
  tela.procurar(no => { if (no.className?.startsWith('object ')) figuras.push(no); });
  assert.deepEqual(figuras.map(no => [no.className, no.getAttribute('aria-hidden'), no.pai.textContent]), [
    ['object object-1', 'true', 'No caféCombinar um horário'],
    ['object object-2', 'true', 'No hotelTrocar de quarto'],
    ['object object-0', 'true', 'No cinemaFalar do filme']
  ]);
  assert.equal(tela.procurar(no => no.className === 'plano-areas').pai.className, 'faixa-xadrez plano-atalhos');
  assert.equal(tela.botao('Retomar meu tema'), undefined);
  assert.deepEqual(tela.botao('Escrever').filhos.map(no => [no.tag, no.textContent]), [['svg', ''], ['span', 'Escrever']]);
  assert.equal(tela.botao('Praticar com os áudios').className, 'apoio');
  assert.equal(tela.visivel(no => no.textContent === 'Praticar com os áudios'), undefined);
  assert.equal(tela.post().length, 0);
});

test('cada ideia preenche o tema, leva à conferência e só sai depois da confirmação', async () => {
  const ideias = [['No caféCombinar um horário', /café/, 'combinar', 'No café', 'cafe'],
    ['No hotelTrocar de quarto', /hotel/, 'reservas', 'No hotel', 'cafe'],
    ['No cinemaFalar do filme', /cinema/, 'conversar', 'No cinema', 'cinema']];
  for (const [rotulo, assunto, id, lugar, arte] of ideias) {
    const tela = await pronta({ sugerirHabilidade: () => 'reservas' });
    tela.clicar(rotulo);
    const tema = tela.texto();
    assert.match(tema, assunto);
    assert.equal(tela.doc.activeElement.textContent, 'É esse o tema?');
    assert.match(tela.raiz.textContent, /Ao confirmar, você envia o tema para Anthropic\./);
    assert.equal(tela.requisicoes.length, 1);
    assert.deepEqual(tela.estados.salvar, []);
    tela.clicar('Editar texto');
    assert.equal(tela.texto(), tema);
    assert.equal(tela.doc.activeElement, tela.campo());
    tela.clicar('Voltar');
    assert.equal(tela.doc.activeElement.textContent, 'O que vamos praticar?');
    assert.ok(tela.procurar(no => no.className === 'cena cafe'));
    tela.clicar('Retomar meu tema');
    assert.equal(tela.texto(), tema);
    await tela.enviarTexto();
    assert.equal(tela.status(), '');
    assert.deepEqual(JSON.parse(tela.post()[0].body), { tema, historico: [] });
    assert.equal(tela.doc.activeElement.textContent, lugar);
    assert.equal(tela.doc.activeElement.className, 'fala-contexto');
    assert.ok(tela.procurar(no => no.className === `cena ${arte}`));
    tela.clicar('Pausar');
    tela.clicar('Sugerir uma revisão');
    await sairPor(tela, 'Abrir uma conversa guiada');
    assert.deepEqual(tela.estados.sugestoes.at(-1).atalho, { texto: tema, id });
  }
});

test('a cena segue o tema digitado e um tema próprio não ganha o rótulo de uma ideia', async () => {
  for (const [tema, arte] of [['My flight is late.', 'viagem'], ['Perdi o voo.', 'viagem'], ['No aeroporto', 'viagem'],
    ['Cinema', 'cinema'],
    ['I loved that movie.', 'cinema'], ['Um filmezinho qualquer', 'cafe'], ['Quero falar de jardim.', 'cafe']]) {
    const tela = await pronta();
    tela.escrever(tema);
    tela.clicar('Conferir antes de enviar');
    assert.ok(tela.procurar(no => no.className === `cena ${arte}`), tema);
    await tela.enviarTexto();
    assert.ok(tela.procurar(no => no.className === `cena ${arte}`), tema);
    assert.equal(tela.doc.activeElement.textContent, 'Charles');
  }
});

test('escrever e conferir mostram o retrato compacto e a escrita aponta o limite do campo', async () => {
  const tela = await comecar();
  const turno = () => tela.procurar(no => /\bfaixa-xadrez\b/.test(no.className));
  assert.doesNotMatch(turno().className, /pratica-folha/);
  tela.clicar('Escrever');
  assert.match(turno().className, /\bpratica-folha\b/);
  assert.equal(tela.procurar(no => no.tag === 'h1').textContent, 'Como você respon\u00ADderia?');
  assert.equal(tela.procurar(no => no.tag === 'p' && no.lang === 'en').textContent, professor.ingles);
  assert.equal(tela.campo().getAttribute('aria-describedby'), 'limite-do-texto');
  tela.clicar('Conferir antes de enviar');
  const limite = tela.procurar(no => no.id === 'limite-do-texto');
  assert.equal(limite.textContent, 'Use de 1 a 600 caracteres.');
  assert.equal(tela.doc.activeElement, tela.campo());
  tela.escrever('Friday');
  assert.equal(limite.textContent, '');
  tela.escrever(' ');
  tela.clicar('Conferir antes de enviar');
  assert.notEqual(limite.textContent, '');
  tela.clicar('Voltar');
  tela.clicar('Escrever');
  assert.equal(limite.textContent, '');
  tela.escrever('Friday');
  tela.clicar('Conferir antes de enviar');
  assert.match(turno().className, /\bpratica-folha\b/);
  assert.equal(tela.procurar(no => no.tag === 'h1').textContent, 'Vamos conferir?');
  assert.equal(tela.procurar(no => no.tag === 'h1').lang, 'pt-BR');
  assert.equal(tela.post().length, 1);
  tela.clicar('Voltar');
  assert.equal(tela.procurar(no => no.tag === 'h1').lang, 'en');
  tela.clicar('Escrever');
  assert.equal(tela.texto(), 'Friday');
});

test('voltar durante o envio cancela o pedido, mantém o texto e devolve o gravador', async () => {
  const pendente = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [pendente.promise] });
  const envio = tela.enviarTexto();
  assert.equal(tela.status(), 'Enviando…');
  assert.equal(tela.post()[0].signal.aborted, false);
  tela.clicar('Voltar');
  assert.equal(tela.post()[0].signal.aborted, true);
  assert.equal(tela.status(), '');
  assert.equal(tela.estados.voz.at(-1).signal.aborted, false);
  pendente.resolve(json(professor));
  await envio;
  assert.equal(tela.botao('Gravar minha resposta'), undefined);
  assert.equal(tela.doc.activeElement.textContent, 'O que vamos praticar?');
  tela.clicar('Retomar meu tema');
  assert.equal(tela.texto(), hotel);
  await tela.enviarTexto();
  assert.equal(tela.post()[1].headers['Idempotency-Key'], tela.post()[0].headers['Idempotency-Key']);
});

test('o voltar do aparelho abre a mesma etapa do botão, com o texto e o foco no título', async () => {
  const titulo = tela => {
    const foco = tela.doc.activeElement;
    assert.equal(foco.tag, 'h1');
    return foco.textContent;
  };
  const tema = await pronta();
  assert.equal(tema.voltar(), false);
  tema.escrever(hotel);
  assert.equal(tema.voltar(), true);
  assert.equal(titulo(tema), 'O que vamos praticar?');
  assert.equal(tema.voltar(), false);
  tema.clicar('Retomar meu tema');
  assert.equal(titulo(tema), 'É esse o tema?');
  assert.equal(tema.texto(), hotel);
  assert.equal(tema.voltar(), true);
  assert.equal(titulo(tema), 'O que vamos praticar?');
  assert.equal(tema.post().length, 0);

  const tela = await comecar();
  assert.equal(tela.voltar(), false);
  for (const abrir of [() => tela.clicar('Escrever'), () => tela.clicar('Pausar'),
    () => { tela.clicar('Escrever'); tela.clicar('Conferir antes de enviar'); }]) {
    tela.escrever('Friday, please');
    tela.clicar('Voltar');
    abrir();
    assert.equal(tela.voltar(), true);
    assert.equal(titulo(tela), professor.ingles);
    assert.ok(tela.botao('Gravar minha resposta') || tela.botao('Pausar'));
    assert.equal(tela.voltar(), false);
    tela.clicar('Escrever');
    assert.equal(tela.texto(), 'Friday, please');
    tela.voltar();
  }
  assert.equal(tela.post().length, 1);
  assert.deepEqual(tela.confirmacoes, []);
  assert.deepEqual(tela.navegar, []);
});

test('o voltar do aparelho interrompe o envio sem reenviar', async () => {
  const pendente = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [pendente.promise] });
  const envio = tela.enviarTexto();
  assert.equal(tela.voltar(), true);
  assert.equal(tela.post()[0].signal.aborted, true);
  assert.equal(tela.status(), '');
  pendente.resolve(json(professor));
  await envio;
  assert.equal(tela.doc.activeElement.textContent, 'O que vamos praticar?');
  assert.equal(tela.post().length, 1);
  tela.clicar('Retomar meu tema');
  assert.equal(tela.texto(), hotel);
});

test('na primeira etapa a gravação e a escuta seguem com a saída e a confirmação da página', async () => {
  const escuta = Promise.withResolvers();
  const tela = await comecar({ falar: () => escuta.promise });
  tela.clicar('Ouvir');
  tela.estados.vozPendente = true;
  const paradas = tela.estados.parou;
  tela.escolhas.push(false);
  assert.equal(tela.voltar(), false);
  assert.equal(tela.estados.parou, paradas);
  assert.equal(tela.estados.vozPendente, true);
  assert.equal(await tela.consultarSaida(), false);
  assert.deepEqual(tela.confirmacoes, [perguntas.sair]);
  escuta.resolve(true);
});

test('o voltar do aparelho sai da dica para o resumo, para a escuta e descarta o ensaio', async () => {
  const escuta = Promise.withResolvers();
  const tela = await comecar({ falar: () => escuta.promise });
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  const envios = tela.post().length;
  tela.campo().value = 'Falta combinar o horário.';
  tela.clicar('Ver dica para sua fala');
  tela.clicar('Ouvir trecho');
  tela.estados.vozPendente = true;
  const { parou, desmontouVoz } = tela.estados;
  assert.equal(tela.voltar(), true);
  assert.ok(tela.estados.parou > parou);
  assert.ok(tela.estados.desmontouVoz > desmontouVoz);
  assert.equal(tela.estados.vozPendente, false);
  assert.equal(tela.doc.activeElement.tag, 'h1');
  assert.ok(tela.botao('Ver dica para sua fala'));
  assert.equal(tela.botao('Ouvir trecho'), undefined);
  assert.equal(tela.texto(), 'Falta combinar o horário.');
  assert.equal(tela.voltar(), false);
  assert.equal(tela.post().length, envios);
  escuta.resolve(true);
});

test('mudar de etapa enquanto o aviso carrega não interrompe a consulta', async () => {
  const consulta = Promise.withResolvers();
  const tela = await pronta({ avisos: [consulta.promise] });
  assert.equal(tela.status(), 'Consultando o aviso…');
  assert.equal(tela.estados.locaisVoz.length, 0);
  assert.equal(tela.visivel(no => no.className === 'pratica-meios').filhos[0].hidden, false);
  assert.equal(tela.botao('Bloquear novos envios').className, 'simples');
  assert.equal(tela.visivel(no => no.textContent === 'Praticar com os áudios'), undefined);
  tela.escrever(hotel);
  assert.equal(tela.procurar(no => no.tag === 'h1').textContent, 'O que vamos praticar?');
  assert.equal(tela.campo().readOnly, false);
  tela.clicar('Conferir antes de enviar');
  assert.equal(tela.requisicoes[0].signal.aborted, false);
  assert.equal(tela.status(), 'Consultando o aviso…');
  await tela.enviarTexto();
  assert.equal(tela.post().length, 0);
  consulta.resolve(json(aviso));
  await setImmediate();
  assert.equal(tela.status(), '');
  assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), 'false');
});

test('reler o aviso mantém as alternativas à vista e o microfone fora da tela', async () => {
  const consulta = Promise.withResolvers();
  const tela = await pronta({ avisos: [{ ativo: false }, consulta.promise] });
  assert.equal(tela.botao('Guardar tema na conta'), undefined);
  const releitura = tela.clicar('Ler aviso e tentar reconectar');
  assert.ok(tela.visivel(no => no.textContent === 'Praticar com os áudios'));
  assert.equal(tela.procurar(no => no.className === 'pratica-meios').filhos[0].hidden, true);
  consulta.resolve(json(aviso));
  await releitura;
  assert.equal(tela.visivel(no => no.textContent === 'Praticar com os áudios'), undefined);
  assert.equal(tela.procurar(no => no.className === 'pratica-meios').filhos[0].hidden, false);
});

test('escolher uma ideia ou pausar com gravação pendente descarta o áudio e não o envia', async () => {
  const tela = await pronta();
  const doTema = tela.estados.voz.at(-1);
  tela.estados.vozPendente = true;
  tela.clicar('No hotelTrocar de quarto');
  assert.equal(doTema.signal.aborted, true);
  assert.equal(tela.estados.vozPendente, false);
  await tela.enviarTexto();
  const daResposta = tela.estados.voz.at(-1);
  tela.clicar('Escrever');
  tela.clicar('Voltar');
  assert.equal(daResposta.signal.aborted, false);
  tela.estados.vozPendente = true;
  await tela.clicar('Pausar');
  assert.equal(daResposta.signal.aborted, true);
  assert.equal(tela.estados.voz.at(-1).signal.aborted, false);
  assert.equal(tela.post().length, 1);
});

test('a pausa guarda a conversa na tela e oferece mudar, revisar ou encerrar', async () => {
  const tela = await comecar();
  tela.escrever('Friday');
  tela.clicar('Voltar');
  tela.clicar('Pausar');
  assert.equal(tela.doc.activeElement.textContent, 'Conversa em pausa');
  assert.ok(tela.procurar(no => /\bpratica-folha\b/.test(no.className)));
  assert.match(tela.raiz.textContent, /Você pode continuar daqui enquanto esta tela estiver aberta\./);
  for (const acao of ['Mudar de assunto', 'Sugerir uma revisão', 'Encerrar']) assert.ok(tela.botao(acao), acao);
  assert.equal(tela.botao('Retomar a conversa').className, 'principal');
  tela.clicar('Retomar a conversa');
  assert.equal(tela.procurar(no => no.tag === 'h1').textContent, professor.ingles);
  tela.clicar('Escrever');
  assert.equal(tela.texto(), 'Friday');
  assert.deepEqual(tela.navegar, []);
});

test('sem aviso o motivo acompanha a pessoa e só uma ação fica em destaque', async () => {
  const tela = await pronta({ avisos: [{ ativo: false }] });
  tela.clicar('No caféCombinar um horário');
  assert.match(tela.status(), /indisponível/);
  const destaques = () => {
    const nos = [];
    tela.visivel(no => { if (no.tag === 'button' && no.className === 'principal') nos.push(no.textContent); });
    return nos;
  };
  assert.deepEqual(destaques(), ['Praticar com os áudios']);
  assert.equal(tela.botao('Ler aviso e tentar reconectar').className, 'apoio');
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.deepEqual(destaques(), ['Começar a conversa']);
  assert.equal(tela.botao('Bloquear novos envios').className, 'simples');
  await tela.enviarTexto();
  tela.clicar('Bloquear novos envios');
  assert.deepEqual(destaques(), ['Praticar com os áudios']);
  assert.match(tela.status(), /envios bloqueados/);
  assert.equal(tela.estados.locaisVoz.at(-1).hidden, true);
  assert.ok(tela.botao('Guardar tema na conta'));
});

test('sair só pede confirmação por um tema que ainda não está na conta', async () => {
  const tela = await pronta({ contaDados: { tema: `${hotel} ` } });
  assert.equal(tela.consultarSaida(), true);
  assert.equal(tela.confirmacoes.length, 0);
  tela.escrever('Outro tema');
  tela.escolhas.push(false);
  assert.equal(await tela.consultarSaida(), false);
  const vinda = await pronta({ inicial: 'Where is the station?', contaDados: { tema: hotel } });
  assert.equal(vinda.texto(), 'Where is the station?');
  vinda.escolhas.push(false);
  assert.equal(await vinda.consultarSaida(), false);
});

test('uma frase longa demais vinda do caderno abre a escrita com o limite à vista', async () => {
  const tela = await pronta({ inicial: 'x'.repeat(401) });
  assert.equal(tela.campo().value.length, 401);
  assert.equal(tela.doc.activeElement, tela.campo());
  assert.match(tela.status(), /Use de 1 a 400 caracteres/);
  assert.equal(tela.botao('Começar a conversa'), undefined);
});

test('a onda acompanha a fala do Charles', async () => {
  const tela = await comecar({ falar: () => som.promise });
  const som = Promise.withResolvers();
  const onda = () => tela.procurar(no => /\bonda\b/.test(no.getAttribute('class'))).getAttribute('class');
  assert.equal(onda(), 'icone onda');
  const escuta = tela.clicar('Ouvir');
  assert.equal(onda(), 'icone onda onda-ativa');
  som.resolve(true);
  await escuta;
  assert.equal(onda(), 'icone onda');
  tela.clicar('Devagar');
  tela.clicar('Parar');
  assert.equal(onda(), 'icone onda');
  const ritmos = tela.botao('Devagar').pai;
  assert.deepEqual([ritmos.className, ritmos.getAttribute('role'), ritmos.getAttribute('aria-label')],
    ['fala-ritmos', 'group', 'Ritmos de escuta']);
});

// Da página rolada até o fim da ação, o que se moveu e quem recebeu o foco.
async function movimentos(tela, acao) {
  const { doc } = tela;
  doc.movimentos.length = 0;
  doc.defaultView.scrollY = 500;
  await acao();
  return [...doc.movimentos];
}
const semRolar = { preventScroll: true };
const falaNova = [
  ['rola', 0, 'sem gravador'], ['rola', 108, 'sem gravador'], ['foco', 'fala-contexto', semRolar],
  ['rola', 172, 'com gravador']
];
const falaDeVolta = [
  ['rola', 0, 'com gravador'], ['rola', 172, 'com gravador'], ['foco', 'fala-contexto', semRolar]
];
// Do título “Conferir e continuar” até “Encerrar”. No resumo não há gravador.
const ateEncerrar = ['rola', 455, 'sem gravador'];
const resumoNovo = [['rola', 0, 'sem gravador'], ateEncerrar, ['foco', 'fala-contexto', semRolar]];

// Cinco respostas depois da primeira fala. A sexta, que leva ao resumo, fica por conta de quem chama.
async function naSextaResposta(opcoes = {}) {
  const tela = await comecar({ geometria: true, ...opcoes });
  await completarRespostas(tela);
  tela.estados.voz.at(-1).aoConfirmar(falaSexta, 'fala', dicaCaf);
  return tela;
}

test('no fim da rodada, na retomada e na volta da dica, a página desce do alto até “Encerrar”', async () => {
  const tela = await naSextaResposta();
  const contexto = () => assert.equal(tela.doc.activeElement.className, 'fala-contexto');
  assert.deepEqual(await movimentos(tela, () => tela.enviarTexto()), resumoNovo, 'sexta resposta');
  contexto();
  tela.clicar('Pausar');
  await setImmediate();
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Retomar a conversa')), resumoNovo, 'pausa');
  contexto();
  tela.clicar('Ver dica para sua fala');
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Voltar à conversa')), resumoNovo, 'dica');
  contexto();
});

test('quando o resumo não cabe na janela, o título “Conferir e continuar” fica à vista', async () => {
  const tela = await naSextaResposta();
  tela.doc.defaultView.innerHeight = 400;
  assert.deepEqual(await movimentos(tela, () => tela.enviarTexto()), [
    ['rola', 0, 'sem gravador'], ['rola', 709, 'sem gravador'], ['foco', 'fala-contexto', semRolar]
  ]);
});

test('“Encerrar” fica depois do recado de envio e continua habilitado enquanto envia e depois da falha', async () => {
  const pendente = Promise.withResolvers();
  const tela = await naSextaResposta({ respostas: [...Array(6).fill(professor), professor, pendente.promise] });
  await tela.enviarTexto();
  const conferir = (recado, caso) => {
    const envio = tela.botao('Confirmar resumo e continuar').pai, encerrar = tela.botao('Encerrar');
    const faixa = encerrar.pai, lugar = faixa.filhos.indexOf(envio);
    assert.equal(envio.className, 'pratica-envio', caso);
    assert.match(faixa.className, /\bfaixa-xadrez\b/, caso);
    const estado = faixa.filhos[lugar + 1];
    assert.equal(estado.getAttribute('role'), 'status', caso);
    assert.deepEqual([estado.textContent, faixa.filhos.indexOf(encerrar)], [recado, lugar + 2], caso);
    assert.ok(!encerrar.disabled, caso);
    assert.equal(encerrar.className, 'simples', caso);
  };
  conferir('', 'sem recado');
  const envio = tela.enviarTexto();
  conferir('Enviando…', 'durante o envio');
  pendente.resolve(json({ erro: 'Tente novamente' }, 502));
  await envio;
  conferir('Tente novamente', 'depois da falha');
});

test('“Encerrar” no resumo pergunta antes de sair, e continuar deixa a etapa e o texto como estavam', async () => {
  const tela = await naSextaResposta();
  await tela.enviarTexto();
  const campo = tela.campo();
  campo.value = 'Falta confirmar o horário.';
  tela.escolhas.push(false);
  assert.deepEqual(await movimentos(tela, () => sairPor(tela, 'Encerrar')), [], 'nada é remontado');
  assert.deepEqual([tela.confirmacoes, tela.navegar], [[perguntas.sair], []]);
  assert.equal(tela.campo(), campo);
  assert.equal(campo.value, 'Falta confirmar o horário.');
  await sairPor(tela, 'Encerrar');
  assert.deepEqual([tela.confirmacoes, tela.navegar], [[perguntas.sair, perguntas.sair], [['inicio']]]);
});

test('cada fala nova parte do alto e desce até “Escrever”, e de novo quando o gravador volta à linha', async () => {
  const tela = await pronta({ inicial: hotel, geometria: true });
  assert.deepEqual(await movimentos(tela, () => tela.enviarTexto()), falaNova, 'primeira fala');
  tela.escrever('Friday, please');
  tela.clicar('Conferir antes de enviar');
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Enviar resposta')), falaNova, 'fala seguinte');
  await completarRespostas(tela);
  assert.ok(tela.botao('Confirmar resumo e continuar'));
  assert.deepEqual(await movimentos(tela, () => tela.enviarTexto()), falaNova, 'depois do resumo');
});

test('retomar a conversa e voltar de escrever ou de conferir mostram a fala e “Escrever”', async () => {
  const tela = await comecar({ geometria: true });
  tela.clicar('Pausar');
  await setImmediate();
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Retomar a conversa')), falaDeVolta, 'pausa');
  tela.clicar('Escrever');
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Voltar')), falaDeVolta, 'escrever');
  tela.escrever('Friday, please');
  tela.clicar('Conferir antes de enviar');
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Voltar')), falaDeVolta, 'conferir');
  tela.clicar('Bloquear novos envios');
  tela.clicar('Escrever');
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Voltar')), [
    ['rola', 0, 'sem gravador'], ['rola', 108, 'sem gravador'], ['foco', 'fala-contexto', semRolar]
  ], 'sem aviso de envio');
});

test('quando o trecho não cabe na janela, o contexto da fala fica à vista', async () => {
  const tela = await pronta({ inicial: hotel, geometria: true });
  tela.doc.defaultView.innerHeight = 500;
  assert.deepEqual(await movimentos(tela, () => tela.enviarTexto()), [
    ['rola', 0, 'sem gravador'], ['rola', 292, 'sem gravador'], ['foco', 'fala-contexto', semRolar]
  ]);
});

test('reconectar e o envio que falha deixam a página onde está', async () => {
  const tela = await comecar({ geometria: true });
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Bloquear novos envios')), [], 'bloquear');
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Ler aviso e tentar reconectar')), [], 'reconectar');
  assert.ok(tela.botao('Bloquear novos envios'));
  tela.fila.POST.push(json({ erro: 'Tente novamente' }, 502), new TypeError('Rede sintética'), json({}, 503));
  tela.escrever('Friday, please');
  tela.clicar('Conferir antes de enviar');
  for (const caso of ['502', 'rede caída', '503']) {
    assert.deepEqual(await movimentos(tela, () => tela.clicar('Enviar resposta')), [], caso);
    assert.notEqual(tela.status(), '', caso);
  }
});

test('o 503 que termina depois de “Voltar” deixa a página onde está', async () => {
  const corpo = Promise.withResolvers();
  const tela = await comecar({ geometria: true });
  tela.escrever('Friday, please');
  tela.clicar('Conferir antes de enviar');
  tela.fila.POST.push({ ok: false, status: 503, json: () => corpo.promise });
  const envio = tela.clicar('Enviar resposta');
  await setImmediate();
  tela.clicar('Voltar');
  assert.ok(tela.botao('Escrever'));
  assert.equal(tela.post().at(-1).signal.aborted, false);
  assert.deepEqual(await movimentos(tela, () => { corpo.resolve({ erro: 'Falha sintética' }); return envio; }), []);
  assert.equal(tela.status(), 'Falha sintética');
});

// Posições do recado na página: com o bloco do aviso na etapa e sem ele, quando o bloco esvazia e o recado sobe.
function medirRecado(tela, comAviso, semAviso = comAviso) {
  const blocoDoAviso = tela.procurar(no => no.className === 'pratica-aviso');
  medirLinha(tela, () => blocoDoAviso.childElementCount ? comAviso : semAviso);
}
function medirLinha(tela, lugar) {
  const { doc } = tela, padrao = doc.medir;
  const recado = tela.procurar(no => no.tag === 'p' && !no.className && no.getAttribute('role') === 'status');
  doc.medir = no => {
    if (no !== recado || !tela.raiz.contains(no)) return padrao(no);
    const [topo, base] = lugar();
    return { top: topo - doc.defaultView.scrollY, bottom: base - doc.defaultView.scrollY };
  };
}
// Com a página em 500 e a janela de 720, este recado passa 20 px da borda. A página para em 1240 + 12 - 720.
const cortado = [1180, 1240];
const ateORecado = [['rola', 532, 'sem gravador']];
const confirmar = 'Confirmar resumo e continuar';
const jaRecebido = 'Esse envio já foi recebido. Edite o texto ou comece outro tema.';
const semResposta = 'A resposta não chegou. Você pode tentar o mesmo envio de novo.';
const recusaPadrao = 'Não consegui responder agora. Você pode tentar de novo.';

// O resumo à vista depois da sexta resposta, com o recado medido onde o caso pedir.
async function noResumo(comAviso = cortado, semAviso) {
  const tela = await naSextaResposta();
  await tela.enviarTexto();
  medirRecado(tela, comAviso, semAviso);
  return tela;
}
// Um toque em confirmar que termina nesta resposta, com o que a página moveu.
async function falhar(tela, resposta) {
  tela.fila.POST.push(resposta);
  return movimentos(tela, () => tela.clicar(confirmar));
}

test('o recado do envio do resumo cortado embaixo, ou abaixo da janela, faz a página descer até 12 px da borda', async () => {
  for (const [lugar, alvo] of [[cortado, 532], [[1400, 1460], 752], [[1150, 1209], 501]]) {
    const tela = await noResumo(lugar);
    assert.deepEqual(await falhar(tela, json({}, 502)), [['rola', alvo, 'sem gravador']], `recado em ${lugar}`);
  }
});

test('o recado já inteiro na janela, com as folgas, deixa a página parada', async () => {
  for (const lugar of [[900, 950], [508, 560], [1150, 1208]]) {
    const tela = await noResumo(lugar);
    assert.deepEqual(await falhar(tela, json({}, 502)), [], `recado em ${lugar}`);
    assert.equal(tela.status(), recusaPadrao);
  }
});

test('o recado acima da janela ou sob a faixa de avisos faz a página subir até 8 px abaixo da faixa', async () => {
  for (const [lugar, alvo] of [[[300, 360], 232], [[530, 580], 462]]) {
    const tela = await noResumo(lugar);
    tela.doc.querySelector = seletor => seletor === '.avisos' ? { getBoundingClientRect: () => ({ height: 60 }) } : null;
    assert.deepEqual(await falhar(tela, json({}, 502)), [['rola', alvo, 'sem gravador']], `recado em ${lugar}`);
  }
  const semFaixa = await noResumo([300, 360]);
  semFaixa.doc.querySelector = () => null;
  assert.deepEqual(await falhar(semFaixa, json({}, 502)), [['rola', 292, 'sem gravador']], 'sem a faixa na página');
});

test('o 503 tira o aviso da etapa, e a página segue o lugar final do recado', async () => {
  const tela = await noResumo([1300, 1360], cortado);
  assert.deepEqual(await falhar(tela, json({}, 503)), ateORecado);
  assert.equal(tela.botao('Ler aviso e tentar reconectar')?.textContent, 'Ler aviso e tentar reconectar');
});

test('cada recado que encerra o toque em confirmar vem à janela, e o foco fica onde estava', async () => {
  const tela = await noResumo();
  const botao = tela.botao(confirmar);
  botao.focus();
  const conferir = async (acao, recado, caso) => {
    assert.deepEqual(await acao(), ateORecado, caso);
    assert.equal(tela.status(), recado, caso);
    assert.equal(tela.doc.activeElement, botao, caso);
  };
  await conferir(() => falhar(tela, json({ erro: 'Tente novamente' }, 502)), 'Tente novamente', 'texto do servidor');
  await conferir(() => falhar(tela, json({}, 500)), recusaPadrao, 'recusa sem texto');
  await conferir(() => falhar(tela, new TypeError('Rede sintética')), semResposta, 'rede caída');
  await conferir(() => falhar(tela, json({}, 409)), jaRecebido, 'envio repetido, pela resposta');
  const enviados = tela.post().length;
  await conferir(() => movimentos(tela, () => tela.clicar(confirmar)), jaRecebido, 'envio já marcado como recebido');
  assert.equal(tela.post().length, enviados, 'o segundo toque não chama o servidor');
  tela.campo().value = 'Falta confirmar o horário.';
  tela.fila.conta.push({ conta: opaca });
  await conferir(() => falhar(tela, json({}, 403)),
    'Confira o aviso atualizado. Depois, confirme de novo o que quer enviar.', 'aviso atualizado');
});

test('“Enviando…” não move a página, e o recado seguinte move uma vez', async () => {
  const pendente = Promise.withResolvers();
  const tela = await noResumo();
  let envio;
  assert.deepEqual(await movimentos(tela, async () => {
    tela.fila.POST.push(pendente.promise);
    envio = tela.clicar(confirmar);
    await setImmediate();
  }), []);
  assert.equal(tela.status(), 'Enviando…');
  assert.deepEqual(await movimentos(tela, () => { pendente.resolve(json({}, 502)); return envio; }), ateORecado);
});

test('com o Menu aberto, o recado do envio do resumo não move a página', async () => {
  const tela = await noResumo();
  tela.doc.getElementById = id => id === 'menu' ? { open: true } : null;
  assert.deepEqual(await falhar(tela, json({}, 409)), [], 'resposta do servidor');
  assert.deepEqual(await movimentos(tela, () => tela.clicar(confirmar)), [], 'envio já recebido');
  assert.equal(tela.status(), jaRecebido);
});

test('o recado sem tamanho não move a página', async () => {
  const tela = await noResumo([0, 0]);
  assert.deepEqual(await falhar(tela, json({}, 502)), []);
});

test('o envio que falha no tema ou na resposta não move a página por causa do recado', async () => {
  for (const etapa of ['tema', 'resposta']) {
    const tela = await pronta({ geometria: true });
    tela.escrever(hotel);
    if (etapa === 'resposta') {
      await tela.enviarTexto();
      tela.escrever('Friday, please');
    }
    tela.clicar('Conferir antes de enviar');
    medirRecado(tela, cortado);
    const rotulo = etapa === 'tema' ? 'Começar a conversa' : 'Enviar resposta';
    for (const resposta of [json({}, 502), json({}, 409), undefined]) {
      if (resposta) tela.fila.POST.push(resposta);
      assert.deepEqual(await movimentos(tela, () => tela.clicar(rotulo)), [], `${etapa}, na conferência`);
    }
    assert.equal(tela.status(), jaRecebido, etapa);
    // No 503 o aviso já saiu quando a pessoa volta, e o recado chega fora da conferência.
    tela.clicar('Voltar');
    tela.escrever('Saturday, please');
    tela.clicar('Conferir antes de enviar');
    const corpo = Promise.withResolvers();
    tela.fila.POST.push({ ok: false, status: 503, json: () => corpo.promise });
    const envio = tela.clicar(rotulo);
    await setImmediate();
    tela.clicar('Voltar');
    assert.deepEqual(await movimentos(tela, () => { corpo.resolve({}); return envio; }), [], `${etapa}, depois de voltar`);
    assert.equal(tela.status(), recusaPadrao, etapa);
  }
});

test('a consulta do aviso que falha no resumo não move a página', async () => {
  const tela = await noResumo();
  await falhar(tela, json({}, 503));
  for (const resposta of [new TypeError('Rede sintética'), json({}, 503)]) {
    tela.fila.GET.push(resposta);
    assert.deepEqual(await movimentos(tela, () => tela.clicar('Ler aviso e tentar reconectar')), []);
    assert.notEqual(tela.status(), '');
  }
});

test('o envio do resumo bloqueado no meio não move a página quando a resposta chega', async () => {
  const pendente = Promise.withResolvers();
  const tela = await noResumo();
  tela.fila.POST.push(pendente.promise);
  const envio = tela.clicar(confirmar);
  await setImmediate();
  tela.clicar('Bloquear novos envios');
  assert.deepEqual(await movimentos(tela, () => { pendente.resolve(json({}, 502)); return envio; }), []);
  assert.match(tela.status(), /envios bloqueados/);
});

test('a falha que chega com a pausa ou a dica na tela não move a página, e a volta rola como na chegada', async () => {
  for (const [abrir, voltar] of [['Pausar', 'Retomar a conversa'], ['Ver dica para sua fala', 'Voltar à conversa']]) {
    const corpo = Promise.withResolvers();
    const tela = await noResumo();
    tela.fila.POST.push({ ok: false, status: 503, json: () => corpo.promise });
    const envio = tela.clicar(confirmar);
    await setImmediate();
    await tela.clicar(abrir);
    assert.deepEqual(await movimentos(tela, () => { corpo.resolve({}); return envio; }), [], abrir);
    assert.equal(tela.status(), recusaPadrao, `${abrir}: o recado está na tela`);
    assert.deepEqual(await movimentos(tela, () => tela.clicar(voltar)), resumoNovo, voltar);
  }
});

// A faixa de avisos e o observador de tamanho dela. A âncora do navegador compensa a faixa que cresce,
// e por isso os nós ficam no mesmo lugar da janela até a regra rolar a página. A rolagem do teste
// não inclui o que a âncora soma, os mesmos pixels que a faixa cresceu.
function porFaixa(tela) {
  let altura = 0;
  const observadores = [];
  const faixa = { getBoundingClientRect: () => ({ height: altura }) };
  tela.doc.querySelector = seletor => seletor === '.avisos' ? faixa : null;
  tela.doc.defaultView.ResizeObserver = class {
    constructor(aoMudar) { this.aoMudar = aoMudar; }
    observe() { observadores.push(this.aoMudar); }
  };
  // Muda a altura da faixa e devolve o que a página moveu com isso.
  return nova => {
    altura = nova;
    tela.doc.movimentos.length = 0;
    for (const aoMudar of observadores) aoMudar();
    return [...tela.doc.movimentos];
  };
}
// O resumo que chega numa janela desta altura, com a faixa de avisos ainda vazia.
async function noResumoComFaixa(altura) {
  const tela = await naSextaResposta();
  const crescer = porFaixa(tela);
  tela.doc.defaultView.innerHeight = altura;
  await tela.enviarTexto();
  const titulo = tela.procurar(no => no.tag === 'h2' && no.textContent === 'Conferir e continuar');
  // A rolagem da página e o topo do título na janela.
  const lugar = () => [tela.doc.defaultView.scrollY, titulo.getBoundingClientRect().top];
  return { tela, crescer, lugar };
}
// Um toque em confirmar que falha, sem tirar a página de onde ela está.
async function falharDaqui(tela) {
  tela.fila.POST.push(json({}, 502));
  tela.doc.movimentos.length = 0;
  await tela.clicar(confirmar);
  assert.equal(tela.status(), recusaPadrao);
  return [...tela.doc.movimentos];
}

// Do título a “Encerrar” são 446 px. Em 400 eles não cabem, e o título fica 8 px abaixo do alto.
test('a faixa de avisos que cresce sobre o título do resumo faz a página subir até ele ficar 8 px abaixo dela', async () => {
  const { crescer, lugar } = await noResumoComFaixa(400);
  assert.deepEqual(lugar(), [709, 8]);
  assert.deepEqual(crescer(46), [['rola', 663, 'sem gravador']]);
  assert.deepEqual(lugar(), [663, 54]);
});

test('com o trecho do resumo cabendo abaixo da faixa de avisos, a faixa cresce e nada se move', async () => {
  const { crescer, lugar } = await noResumoComFaixa(520);
  assert.deepEqual(lugar(), [655, 62]);
  assert.deepEqual(crescer(46), []);
  assert.deepEqual(lugar(), [655, 62]);
});

test('com o recado de falha do resumo na tela e a página onde chegou, a faixa que cresce a faz subir', async () => {
  const { tela, crescer, lugar } = await noResumoComFaixa(520);
  medirRecado(tela, [1115, 1160]);
  assert.deepEqual(await falharDaqui(tela), [], 'o recado já está inteiro na janela');
  assert.deepEqual(lugar(), [655, 62]);
  assert.deepEqual(crescer(100), [['rola', 609, 'sem gravador']]);
  assert.deepEqual(lugar(), [609, 108]);
});

test('com a página já descida por causa do recado de falha do resumo, a faixa que cresce não a move', async () => {
  const { tela, crescer, lugar } = await noResumoComFaixa(520);
  medirRecado(tela, [1200, 1260]);
  assert.deepEqual(await falharDaqui(tela), [['rola', 752, 'sem gravador']]);
  assert.deepEqual(lugar(), [752, -35]);
  assert.deepEqual(crescer(100), []);
  assert.deepEqual(lugar(), [752, -35]);
});

// A falha que chega com o aplicativo escondido: o recado não tem tamanho até a volta.
async function falharEscondido(tela, resposta, lugar = cortado) {
  medirRecado(tela, [0, 0]);
  assert.deepEqual(await falhar(tela, resposta), [], 'escondido, a página não se move');
  medirRecado(tela, lugar);
}
// A volta ao aplicativo, com a página já reposta em 500. Quem chama é o ciclo.
const reaparecer = tela => movimentos(tela, () => tela.reaparecer());

test('o recado que chegou com o aplicativo escondido vem à janela na volta, uma vez, sem mudar o foco', async () => {
  const respostas = {
    'texto do servidor': [json({ erro: 'Tente novamente' }, 502), 'Tente novamente'],
    'recusa sem texto': [json({}, 500), recusaPadrao],
    'aviso fora do ar': [json({}, 503), recusaPadrao],
    'rede caída': [new TypeError('Rede sintética'), semResposta],
    'envio repetido': [json({}, 409), jaRecebido],
    'aviso atualizado': [json({}, 403), 'Confira o aviso atualizado. Depois, confirme de novo o que quer enviar.']
  };
  for (const [caso, [resposta, recado]] of Object.entries(respostas)) {
    const tela = await noResumo();
    const botao = tela.botao(confirmar);
    botao.focus();
    tela.fila.conta.push({ conta: opaca });
    await falharEscondido(tela, resposta);
    assert.deepEqual(await reaparecer(tela), ateORecado, caso);
    assert.deepEqual([tela.status(), tela.doc.activeElement === botao], [recado, true], caso);
    assert.deepEqual(await reaparecer(tela), [], `${caso}: a segunda volta não move a página`);
  }
});

test('o recado que a volta já mostra inteiro deixa a página parada', async () => {
  for (const lugar of [[900, 950], [508, 560], [1150, 1208]]) {
    const tela = await noResumo();
    await falharEscondido(tela, json({}, 502), lugar);
    assert.deepEqual(await reaparecer(tela), [], `recado em ${lugar}`);
    medirRecado(tela, cortado);
    assert.deepEqual(await reaparecer(tela), [], 'a volta seguinte também não move');
  }
});

test('a volta que ainda não mostra a tela guarda o recado para a seguinte', async () => {
  const tela = await noResumo();
  await falharEscondido(tela, json({}, 502), [0, 0]);
  assert.deepEqual(await reaparecer(tela), []);
  medirRecado(tela, cortado);
  assert.deepEqual(await reaparecer(tela), ateORecado);
});

test('a falha vista antes de esconder o aplicativo não move a página na volta, mesmo longe do recado', async () => {
  for (const lugar of [cortado, [900, 950]]) {
    const tela = await noResumo(lugar);
    await falhar(tela, json({}, 502));
    medirRecado(tela, cortado);
    assert.deepEqual(await reaparecer(tela), [], `recado em ${lugar}`);
  }
  const tela = await noResumo();
  tela.doc.getElementById = id => id === 'menu' ? { open: true } : null;
  await falhar(tela, json({}, 502));
  delete tela.doc.getElementById;
  assert.deepEqual(await reaparecer(tela), [], 'com o Menu aberto na falha');
});

test('a volta não move a página por causa do recado fora do envio do resumo que falhou', async () => {
  const sucesso = await noResumo();
  medirRecado(sucesso, [0, 0]);
  sucesso.fila.POST.push(professor);
  await sucesso.clicar(confirmar);
  assert.deepEqual(await reaparecer(sucesso), [], 'envio que deu certo');

  const consulta = await noResumo();
  await falhar(consulta, json({}, 503));
  medirRecado(consulta, [0, 0]);
  consulta.fila.GET.push(new TypeError('Rede sintética'));
  await consulta.clicar('Ler aviso e tentar reconectar');
  medirRecado(consulta, cortado);
  assert.deepEqual(await reaparecer(consulta), [], 'consulta do aviso');

  for (const etapa of ['Pausar', 'Ver dica para sua fala']) {
    const corpo = Promise.withResolvers();
    const tela = await noResumo([0, 0]);
    tela.fila.POST.push({ ok: false, status: 503, json: () => corpo.promise });
    const envio = tela.clicar(confirmar);
    await setImmediate();
    await tela.clicar(etapa);
    corpo.resolve({});
    await envio;
    medirRecado(tela, cortado);
    assert.deepEqual(await reaparecer(tela), [], etapa);
  }

  for (const [etapa, rotulo] of [['tema', 'Começar a conversa'], ['resposta', 'Enviar resposta']]) {
    const tela = await pronta({ geometria: true });
    tela.escrever(hotel);
    if (etapa === 'resposta') {
      await tela.enviarTexto();
      tela.escrever('Friday, please');
    }
    tela.clicar('Conferir antes de enviar');
    medirRecado(tela, [0, 0]);
    tela.fila.POST.push(json({}, 502));
    await tela.clicar(rotulo);
    assert.equal(tela.status(), recusaPadrao);
    medirRecado(tela, cortado);
    assert.deepEqual(await reaparecer(tela), [], etapa);
  }
});

// Na etapa da falha, a volta não move a página nem com uma espera ligada por engano. Por isso os casos abaixo
// seguem até o resumo: ali uma falha vista move a página, e a volta seguinte não tem o que trazer.
async function semEsperaNoResumo(tela, caso) {
  assert.ok(tela.botao(confirmar), `${caso}: a pessoa chegou ao resumo`);
  medirRecado(tela, cortado);
  assert.deepEqual(await falhar(tela, json({}, 502)), ateORecado, `${caso}: a falha vista move a página`);
  assert.deepEqual(await reaparecer(tela), [], `${caso}: a volta não move a página`);
}
// Do tema ou da sexta resposta, já na conferência, até o resumo. `falha` é o que acontece no primeiro envio.
async function falharAntesDoResumo(etapa, resposta, falha) {
  const noTema = etapa === 'tema';
  const tela = noTema ? await pronta({ inicial: hotel, geometria: true, respostas: [resposta] })
    : await naSextaResposta({ respostas: [...Array(6).fill(professor), resposta] });
  assert.ok(tela.botao(noTema ? 'Começar a conversa' : 'Enviar resposta'), etapa);
  await falha(tela);
  await tela.enviarTexto();
  if (noTema) await completarRespostas(tela, 6);
  return tela;
}

test('a falha que chega na pausa ou na dica não deixa o recado em espera para o resumo retomado', async () => {
  for (const [abrir, voltar] of [['Pausar', 'Retomar a conversa'], ['Ver dica para sua fala', 'Voltar à conversa']]) {
    const corpo = Promise.withResolvers();
    const tela = await noResumo();
    tela.fila.POST.push({ ok: false, status: 503, json: () => corpo.promise });
    const envio = tela.clicar(confirmar);
    await setImmediate();
    await tela.clicar(abrir);
    corpo.resolve({});
    await envio;
    await tela.clicar(voltar);
    assert.equal(tela.status(), recusaPadrao, abrir);
    assert.deepEqual(await reaparecer(tela), [], abrir);
  }
});

test('a falha vista na conferência do tema ou da resposta não deixa o recado em espera para o resumo', async () => {
  for (const etapa of ['tema', 'resposta']) {
    const tela = await falharAntesDoResumo(etapa, json({}, 502), async tela => {
      await tela.enviarTexto();
      assert.equal(tela.status(), recusaPadrao, etapa);
    });
    await semEsperaNoResumo(tela, etapa);
  }
});

test('o 503 do tema ou da resposta que termina depois de “Voltar” não deixa o recado em espera para o resumo', async () => {
  for (const etapa of ['tema', 'resposta']) {
    const corpo = Promise.withResolvers();
    const tela = await falharAntesDoResumo(etapa, { ok: false, status: 503, json: () => corpo.promise }, async tela => {
      const envio = tela.enviarTexto();
      await setImmediate();
      tela.clicar('Voltar');
      corpo.resolve({});
      await envio;
      assert.equal(tela.status(), recusaPadrao, etapa);
      await tela.clicar('Ler aviso e tentar reconectar');
    });
    await semEsperaNoResumo(tela, etapa);
  }
});

test('o envio do resumo cancelado por “Pausar” não deixa o recado em espera para depois da retomada', async () => {
  const pendente = Promise.withResolvers();
  const tela = await noResumo();
  tela.fila.POST.push(pendente.promise);
  const envio = tela.clicar(confirmar);
  await setImmediate();
  assert.equal(tela.status(), 'Enviando…');
  await tela.clicar('Pausar');
  const { signal } = tela.post().at(-1);
  assert.equal(signal.aborted, true);
  pendente.reject(signal.reason);
  await envio;
  await tela.clicar('Retomar a conversa');
  assert.equal(tela.status(), '');
  await semEsperaNoResumo(tela, 'envio cancelado');
});

// “Encerrar” no resumo, com a pergunta aberta até o teste responder.
function perguntarSaindo(tela) {
  const resposta = Promise.withResolvers();
  tela.ctx.perguntar = textos => { tela.confirmacoes.push(textos); return resposta.promise; };
  tela.clicar('Encerrar');
  assert.deepEqual(tela.confirmacoes, [perguntas.sair]);
  tela.confirmacoes.length = 0;
  return { responder: saiu => movimentos(tela, () => { resposta.resolve(saiu); return setImmediate(); }) };
}
// Um envio que falha com a pergunta de saída aberta.
async function falharPerguntando(tela, resposta = json({}, 502)) {
  const pendente = Promise.withResolvers();
  tela.fila.POST.push(pendente.promise);
  const envio = tela.clicar(confirmar);
  await setImmediate();
  const pergunta = perguntarSaindo(tela);
  assert.deepEqual(await movimentos(tela, () => { pendente.resolve(resposta); return envio; }), [], 'com a pergunta aberta');
  return pergunta;
}

test('com “Sair da conversa?” aberta o recado não move a página, e continuar o traz à janela uma vez', async () => {
  const tela = await noResumo();
  const pergunta = await falharPerguntando(tela);
  assert.equal(tela.status(), recusaPadrao);
  assert.deepEqual(await pergunta.responder(false), ateORecado);
  assert.deepEqual(tela.navegar, []);
  assert.deepEqual(await perguntarSaindo(tela).responder(false), [], 'a pergunta seguinte não o traz de novo');
  assert.deepEqual(await reaparecer(tela), [], 'nem a volta ao aplicativo');
  assert.deepEqual(await falhar(tela, json({}, 502)), ateORecado, 'a falha de um envio novo move a página');
});

test('continuar a conversa não move a página quando nenhuma falha chegou com a pergunta aberta', async () => {
  const tela = await noResumo();
  assert.deepEqual(await falhar(tela, json({}, 502)), ateORecado);
  assert.deepEqual(await perguntarSaindo(tela).responder(false), [], 'recado antigo cortado');
  const inteiro = await noResumo([900, 950]);
  assert.deepEqual(await (await falharPerguntando(inteiro)).responder(false), [], 'recado já inteiro');
});

test('a pergunta que se fecha com o aplicativo escondido deixa o recado para a volta', async () => {
  const tela = await noResumo();
  const pergunta = await falharPerguntando(tela);
  medirRecado(tela, [0, 0]);
  assert.deepEqual(await pergunta.responder(false), []);
  medirRecado(tela, cortado);
  assert.deepEqual(await reaparecer(tela), ateORecado);
  assert.deepEqual(await reaparecer(tela), []);
});

test('“Sair e descartar” não move a página por causa do recado e segue para o plano', async () => {
  const tela = await noResumo();
  const pergunta = await falharPerguntando(tela);
  assert.deepEqual(await pergunta.responder(true), []);
  assert.deepEqual(tela.navegar, [['inicio']]);
});

const interrompida = 'A solicitação foi interrompida. Você pode tentar de novo.';
// A consulta do aviso que não responde.
const consultaPresa = () => new Promise(() => {});
// Na entrada não há bloco do aviso, e o recado tem uma posição só.
const medirNaEntrada = (tela, lugar) => medirLinha(tela, () => lugar);
function sairDaVista(tela, recado = interrompida) {
  tela.doc.hidden = true;
  tela.doc.dispatchEvent(new Event('visibilitychange'));
  tela.doc.hidden = false;
  assert.equal(tela.status(), recado);
}
// A entrada da prática livre que saiu da vista com a consulta em curso, já com o recado onde o caso pedir.
async function interrompidaNaEntrada(lugar = cortado) {
  const tela = await pronta({ geometria: true, avisos: [consultaPresa()] });
  sairDaVista(tela);
  medirNaEntrada(tela, lugar);
  return tela;
}

test('na entrada, o recado da consulta interrompida vem à janela na volta, uma vez, sem mudar o foco', async () => {
  for (const [lugar, alvo] of [[cortado, 532], [[1400, 1460], 752]]) {
    const tela = await interrompidaNaEntrada(lugar);
    const foco = tela.doc.activeElement;
    assert.deepEqual(await reaparecer(tela), [['rola', alvo, 'sem gravador']], `recado em ${lugar}`);
    assert.equal(tela.doc.activeElement, foco);
    assert.deepEqual(await reaparecer(tela), [], `recado em ${lugar}: a segunda volta não move a página`);
  }
  const inteiro = await interrompidaNaEntrada([900, 950]);
  assert.deepEqual(await reaparecer(inteiro), [], 'recado já inteiro');
});

test('a entrada que a volta ainda não mostra guarda o recado, e o Menu aberto o dispensa', async () => {
  const tela = await interrompidaNaEntrada([0, 0]);
  assert.deepEqual(await reaparecer(tela), []);
  medirNaEntrada(tela, cortado);
  assert.deepEqual(await reaparecer(tela), ateORecado);

  const comMenu = await interrompidaNaEntrada();
  comMenu.doc.getElementById = id => id === 'menu' ? { open: true } : null;
  assert.deepEqual(await reaparecer(comMenu), []);
  delete comMenu.doc.getElementById;
  assert.deepEqual(await reaparecer(comMenu), [], 'a volta seguinte');
});

test('a consulta de “Ler aviso e tentar reconectar” interrompida na entrada também traz o recado', async () => {
  const tela = await pronta({ geometria: true, avisos: [new TypeError('Rede sintética'), consultaPresa()] });
  tela.clicar('Ler aviso e tentar reconectar');
  sairDaVista(tela);
  medirNaEntrada(tela, cortado);
  assert.deepEqual(await reaparecer(tela), ateORecado);
});

// Devolve a resposta da pergunta de saída, que fica aberta até ela.
function abrirPergunta(tela) {
  const resposta = Promise.withResolvers();
  tela.ctx.perguntar = () => resposta.promise;
  const saida = tela.consultarSaida();
  return saiu => { resposta.resolve(saiu); return saida; };
}
// Com um tema escrito, sair da entrada abre a pergunta.
function perguntarNaEntrada(tela) {
  tela.escrever(hotel);
  tela.clicar('Voltar');
  return abrirPergunta(tela);
}

test('com “Sair da conversa?” na entrada, o recado espera a pessoa continuar, e quem sai não move a página', async () => {
  for (const [saiu, depois] of [[false, ateORecado], [true, []]]) {
    const tela = await pronta({ geometria: true, avisos: [consultaPresa()] });
    const responder = perguntarNaEntrada(tela);
    sairDaVista(tela);
    medirNaEntrada(tela, cortado);
    assert.deepEqual(await reaparecer(tela), [], 'com a pergunta aberta');
    assert.deepEqual(await movimentos(tela, () => responder(saiu)), depois, `saiu: ${saiu}`);
  }
  // No ciclo, esconder o aplicativo fecha a pergunta como o botão de continuar, ainda fora da vista.
  const tela = await pronta({ geometria: true, avisos: [consultaPresa()] });
  const responder = perguntarNaEntrada(tela);
  medirNaEntrada(tela, [0, 0]);
  sairDaVista(tela);
  await responder(false);
  medirNaEntrada(tela, cortado);
  assert.deepEqual(await reaparecer(tela), ateORecado);
});

test('na entrada, os outros recados não movem a página na volta', async () => {
  for (const [resposta, recado] of [
    [new TypeError('Rede sintética'), 'Não consegui consultar o aviso. Tente reconectar ou pratique com os áudios.'],
    [json({ ativo: false }, 200), 'A conversa livre está indisponível. Você pode praticar com os áudios.']
  ]) {
    const tela = await pronta({ geometria: true, avisos: [resposta] });
    sairDaVista(tela, recado);
    medirNaEntrada(tela, cortado);
    assert.deepEqual(await reaparecer(tela), [], recado);
  }
});

test('a consulta interrompida traz o recado na conversa e no resumo, e não na escrita do tema', async () => {
  const resumo = await noResumo();
  await falhar(resumo, json({}, 503));
  const resposta = await comecar({ geometria: true, respostas: [professor, json({}, 503)] });
  resposta.escrever('Friday, please');
  await resposta.enviarTexto();
  resposta.clicar('Voltar');
  assert.ok(resposta.botao('Retomar minha resposta'));
  for (const [caso, tela] of [['resumo', resumo], ['resposta', resposta]]) {
    tela.fila.GET.push(consultaPresa());
    tela.clicar('Ler aviso e tentar reconectar');
    sairDaVista(tela);
    medirNaEntrada(tela, cortado);
    assert.deepEqual(await reaparecer(tela), ateORecado, caso);
  }

  const escrevendo = await pronta({ geometria: true, avisos: [consultaPresa()] });
  escrevendo.clicar('Escrever');
  sairDaVista(escrevendo);
  medirNaEntrada(escrevendo, cortado);
  assert.deepEqual(await reaparecer(escrevendo), [], 'escrevendo o tema');
});

test('o envio repetido do tema não move a página, na hora nem na volta', async () => {
  const tela = await pronta({ geometria: true, respostas: [json({}, 409)] });
  tela.escrever(hotel);
  tela.clicar('Conferir antes de enviar');
  await tela.clicar('Começar a conversa');
  medirRecado(tela, cortado);
  assert.deepEqual(await movimentos(tela, () => tela.clicar('Começar a conversa')), []);
  assert.equal(tela.status(), jaRecebido);
  assert.deepEqual(await reaparecer(tela), []);
});

test('o recado da entrada ainda em espera é dispensado quando a pessoa muda de etapa', async () => {
  const tela = await interrompidaNaEntrada([0, 0]);
  assert.deepEqual(await reaparecer(tela), []);
  tela.clicar('Escrever');
  tela.clicar('Voltar');
  assert.equal(tela.status(), interrompida);
  medirNaEntrada(tela, cortado);
  assert.deepEqual(await reaparecer(tela), []);
});

test('o recado da entrada ainda em espera é dispensado quando outro recado toma o lugar dele', async () => {
  const tela = await interrompidaNaEntrada([0, 0]);
  assert.deepEqual(await reaparecer(tela), []);
  tela.fila.GET.push(new TypeError('Rede sintética'));
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.notEqual(tela.status(), interrompida);
  medirNaEntrada(tela, cortado);
  assert.deepEqual(await reaparecer(tela), []);
});

// A consulta de “Ler aviso e tentar reconectar”, pedida na própria etapa, que não responde.
function reconectar(tela) {
  tela.fila.GET.push(consultaPresa());
  tela.clicar('Ler aviso e tentar reconectar');
  return tela;
}
function conferirTema(tela) {
  tela.escrever(hotel);
  tela.clicar('Conferir antes de enviar');
  return tela;
}
// A conferência da resposta depois de um envio que respondeu 503, já sem o aviso.
async function respostaSemAviso() {
  const tela = await comecar({ geometria: true, respostas: [professor, json({}, 503)] });
  tela.escrever('Friday, please');
  await tela.enviarTexto();
  return tela;
}
async function resumoSemAviso() {
  const tela = await noResumo();
  await falhar(tela, json({}, 503));
  return tela;
}
const presa = () => pronta({ geometria: true, avisos: [consultaPresa()] });
// As etapas além da entrada em que o recado vem à janela, cada uma com a consulta em curso.
const etapasAtendidas = {
  'conferência do tema, ideia escolhida': async () => {
    const tela = await presa();
    tela.clicar('No cinemaFalar do filme');
    return tela;
  },
  'conferência do tema, tema escrito': async () => conferirTema(await presa()),
  'conferência do tema, reconectar': async () =>
    reconectar(conferirTema(await pronta({ geometria: true, avisos: [new TypeError('Rede sintética')] }))),
  conversa: async () => {
    const tela = await respostaSemAviso();
    tela.clicar('Voltar');
    return reconectar(tela);
  },
  resumo: async () => reconectar(await resumoSemAviso())
};

test('na conferência do tema, na conversa e no resumo, o recado interrompido vem à janela uma vez, sem mudar o foco', async () => {
  const acima = [['rola', 232, 'sem gravador']];
  for (const [caso, abrir] of Object.entries(etapasAtendidas)) {
    for (const [lugar, passos] of [[cortado, ateORecado], [[300, 360], acima], [[900, 950], []]]) {
      const tela = await abrir();
      tela.doc.querySelector = seletor => seletor === '.avisos' ? { getBoundingClientRect: () => ({ height: 60 }) } : null;
      sairDaVista(tela);
      medirNaEntrada(tela, lugar);
      const foco = tela.doc.activeElement;
      assert.deepEqual(await reaparecer(tela), passos, `${caso}: recado em ${lugar}`);
      assert.equal(tela.doc.activeElement, foco, caso);
      medirNaEntrada(tela, cortado);
      assert.deepEqual(await reaparecer(tela), [], `${caso}: a segunda volta não move a página`);
    }
  }
});

test('nas três etapas, a volta sem tela guarda o recado, o Menu o dispensa e “Sair da conversa?” o segura', async () => {
  for (const [caso, abrir] of Object.entries(etapasAtendidas)) {
    const semTela = await abrir();
    sairDaVista(semTela);
    medirNaEntrada(semTela, [0, 0]);
    assert.deepEqual(await reaparecer(semTela), [], caso);
    medirNaEntrada(semTela, cortado);
    assert.deepEqual(await reaparecer(semTela), ateORecado, caso);

    const comMenu = await abrir();
    sairDaVista(comMenu);
    medirNaEntrada(comMenu, cortado);
    comMenu.doc.getElementById = id => id === 'menu' ? { open: true } : null;
    assert.deepEqual(await reaparecer(comMenu), [], `${caso}: Menu aberto`);
    delete comMenu.doc.getElementById;
    assert.deepEqual(await reaparecer(comMenu), [], `${caso}: a volta depois do Menu`);

    for (const [saiu, depois] of [[false, ateORecado], [true, []]]) {
      const tela = await abrir();
      const responder = abrirPergunta(tela);
      sairDaVista(tela);
      medirNaEntrada(tela, cortado);
      assert.deepEqual(await reaparecer(tela), [], `${caso}: com a pergunta aberta`);
      assert.deepEqual(await movimentos(tela, () => responder(saiu)), depois, `${caso}, saiu: ${saiu}`);
    }
  }
});

test('nas três etapas, a espera acaba quando a etapa muda ou outro recado toma o lugar', async () => {
  const mudancas = {
    'conferência do tema, reconectar': tela => tela.clicar('Voltar'),
    conversa: tela => { tela.clicar('Escrever'); tela.clicar('Voltar'); },
    resumo: tela => { tela.clicar('Pausar'); tela.clicar('Retomar a conversa'); }
  };
  for (const [caso, mudar] of Object.entries(mudancas)) {
    for (const [motivo, agir, mesmoRecado] of [
      ['a etapa muda', mudar, true],
      ['outro recado', tela => {
        tela.fila.GET.push(new TypeError('Rede sintética'));
        return tela.clicar('Ler aviso e tentar reconectar');
      }, false]
    ]) {
      const tela = await etapasAtendidas[caso]();
      sairDaVista(tela);
      medirNaEntrada(tela, [0, 0]);
      assert.deepEqual(await reaparecer(tela), []);
      await agir(tela);
      assert.equal(tela.status() === interrompida, mesmoRecado, `${caso}: ${motivo}`);
      medirNaEntrada(tela, cortado);
      assert.deepEqual(await reaparecer(tela), [], `${caso}: ${motivo}`);
    }
  }
});

// A consulta em curso e a fala sem edição coexistem quando a pessoa bloqueia os envios e pede o aviso de novo.
test('a fala descartada ao esconder o aplicativo não deixa o recado interrompido em espera', async () => {
  for (const voltar of [false, true]) {
    const tela = await comecar({ geometria: true });
    falou(tela, 'Friday, please');
    if (voltar) tela.clicar('Voltar');
    tela.clicar('Bloquear novos envios');
    reconectar(tela);
    medirNaEntrada(tela, cortado);
    esconder(tela);
    assert.ok(tela.botao('Escrever'), 'a tela voltou à vez de responder');
    assert.ok(!tela.status().includes(interrompida));
    assert.deepEqual(await reaparecer(tela), [], `depois de “Voltar”: ${voltar}`);
  }
});

test('na escrita, na conferência da resposta, na pausa e na dica, o recado interrompido não move a página', async () => {
  const pausar = tela => { tela.clicar('Pausar'); return reconectar(tela); };
  // Cada caso traz um botão que só a etapa dele tem.
  for (const [caso, marca, abrir] of [
    ['escrita do tema', 'Conferir antes de enviar', async () => {
      const tela = await presa();
      tela.clicar('Escrever');
      return tela;
    }],
    ['escrita da resposta', 'Conferir antes de enviar', async () => {
      const tela = await respostaSemAviso();
      tela.clicar('Editar texto');
      return reconectar(tela);
    }],
    ['conferência da resposta', 'Editar texto', async () => reconectar(await respostaSemAviso())],
    ['pausa na conversa', 'Retomar a conversa', async () => {
      const tela = await respostaSemAviso();
      tela.clicar('Voltar');
      return pausar(tela);
    }],
    ['pausa no resumo', 'Retomar a conversa', async () => pausar(await resumoSemAviso())],
    ['dica', 'Voltar à conversa', async () => {
      const tela = await resumoSemAviso();
      tela.clicar('Ver dica para sua fala');
      return reconectar(tela);
    }]
  ]) {
    const tela = await abrir();
    assert.ok(tela.botao(marca), caso);
    sairDaVista(tela);
    for (const lugar of [cortado, [300, 360]]) {
      medirNaEntrada(tela, lugar);
      assert.deepEqual(await reaparecer(tela), [], `${caso}: recado em ${lugar}`);
    }
  }
});

test('nas três etapas, os outros recados não movem a página na volta', async () => {
  const semRede = 'Não consegui consultar o aviso. Tente reconectar ou pratique com os áudios.';
  for (const [caso, recado, abrir] of [
    ['consulta que falha, no tema', semRede,
      async () => conferirTema(await pronta({ geometria: true, avisos: [new TypeError('Rede sintética')] }))],
    ['aviso indisponível, no tema', 'A conversa livre está indisponível. Você pode praticar com os áudios.',
      async () => conferirTema(await pronta({ geometria: true, avisos: [json({ ativo: false }, 200)] }))],
    ...[[502, recusaPadrao], [409, jaRecebido]].map(([status, recado]) => [`envio do tema com ${status}`, recado, async () => {
      const tela = conferirTema(await pronta({ geometria: true, respostas: [json({}, status)] }));
      await tela.clicar('Começar a conversa');
      return tela;
    }]),
    ['consulta que falha, na conversa', semRede, async () => {
      const tela = await respostaSemAviso();
      tela.clicar('Voltar');
      tela.fila.GET.push(new TypeError('Rede sintética'));
      await tela.clicar('Ler aviso e tentar reconectar');
      return tela;
    }],
    ['falha do envio da resposta, na conversa', recusaPadrao, async () => {
      const tela = await respostaSemAviso();
      tela.clicar('Voltar');
      return tela;
    }],
    ['consulta que falha, no resumo', semRede, async () => {
      const tela = await resumoSemAviso();
      tela.fila.GET.push(new TypeError('Rede sintética'));
      await tela.clicar('Ler aviso e tentar reconectar');
      return tela;
    }]
  ]) {
    const tela = await abrir();
    sairDaVista(tela, recado);
    medirNaEntrada(tela, cortado);
    assert.deepEqual(await reaparecer(tela), [], caso);
  }
});

test('a espera do resumo continua depois da pausa e não passa para a entrada', async () => {
  for (const [caso, seguir, depois] of [
    ['retomada', tela => { tela.clicar('Pausar'); tela.clicar('Retomar a conversa'); }, ateORecado],
    ['assunto novo', mudarDeAssunto, []]
  ]) {
    const tela = await noResumo();
    await falharEscondido(tela, json({}, 502), [0, 0]);
    assert.deepEqual(await reaparecer(tela), []);
    await seguir(tela);
    medirNaEntrada(tela, cortado);
    assert.deepEqual(await reaparecer(tela), depois, caso);
  }
});

test('as outras etapas começam no alto da página, com o foco de sempre', async () => {
  const tela = await pronta({ geometria: true });
  const abre = async (acao, foco, caso) => {
    const passos = await movimentos(tela, acao);
    assert.deepEqual(passos.map(([tipo, alvo, resto]) => tipo === 'rola' ? [tipo, alvo] : [tipo, alvo, resto]),
      [['rola', 0], ['foco', foco, undefined]], caso);
  };
  await abre(() => tela.clicar('Escrever'), 'textarea', 'escrever o tema');
  await abre(() => tela.clicar('Voltar'), 'h1', 'convite');
  tela.escrever(hotel);
  await abre(() => tela.clicar('Conferir antes de enviar'), 'h1', 'conferir o tema');
  await tela.enviarTexto();
  await abre(() => tela.clicar('Escrever'), 'textarea', 'escrever a resposta');
  tela.escrever('Friday, please');
  await abre(() => tela.clicar('Conferir antes de enviar'), 'h1', 'conferir a resposta');
  tela.clicar('Voltar');
  await abre(async () => { tela.clicar('Pausar'); await setImmediate(); }, 'h1', 'pausa');
  tela.clicar('Retomar a conversa');
  await completarRespostas(tela);
  tela.estados.voz.at(-1).aoConfirmar(falaSexta, 'fala', dicaCaf);
  await tela.clicar('Enviar resposta');
  await abre(() => tela.clicar('Ver dica para sua fala'), 'dica-trecho', 'dica');
  tela.clicar('Voltar à conversa');
  await abre(async () => { tela.clicar('Pausar'); await setImmediate(); }, 'h1', 'pausa no resumo');
  await abre(() => tela.clicar('Mudar de assunto'), 'h1', 'tema novo');
  tela.clicar('Escrever');
  await abre(() => tela.clicar('Voltar'), 'h1', 'convite depois de um resumo');
});

test('posta no alto pela navegação, só a fala e o resumo descem até o seu trecho, sem mexer no foco', async () => {
  const tela = await pronta({ geometria: true });
  const { doc } = tela;
  const doAlto = () => {
    doc.movimentos.length = 0;
    doc.defaultView.scrollY = 0;
    tela.comecarNoAlto();
    return [...doc.movimentos];
  };
  const ateEscrever = [['rola', 172, 'com gravador']];
  assert.deepEqual(doAlto(), [], 'convite');
  tela.clicar('Escrever');
  assert.deepEqual(doAlto(), [], 'escrever o tema');
  tela.escrever(hotel);
  await tela.enviarTexto();
  assert.deepEqual(doAlto(), ateEscrever, 'fala');
  const caminhos = {
    escrever: () => tela.clicar('Escrever'),
    conferir: () => { tela.escrever('Friday, please'); tela.clicar('Conferir antes de enviar'); },
    pausa: () => { tela.clicar('Pausar'); return setImmediate(); }
  };
  for (const [etapa, abrir] of Object.entries(caminhos)) {
    await abrir();
    assert.deepEqual(doAlto(), [], etapa);
    assert.equal(tela.voltar(), true);
    assert.deepEqual(doAlto(), ateEscrever, `voltar de ${etapa}`);
    assert.equal(doc.activeElement.textContent, professor.ingles);
  }
  await completarRespostas(tela);
  tela.estados.voz.at(-1).aoConfirmar(falaSexta, 'fala', dicaCaf);
  await tela.clicar('Enviar resposta');
  assert.deepEqual(doAlto(), [ateEncerrar], 'resumo');
  assert.deepEqual(doAlto(), [ateEncerrar], 'a segunda descida na mesma página');
  const passos = {
    dica: () => tela.clicar('Ver dica para sua fala'),
    pausa: () => { tela.clicar('Pausar'); return setImmediate(); }
  };
  for (const [etapa, abrir] of Object.entries(passos)) {
    await abrir();
    assert.deepEqual(doAlto(), [], etapa);
    assert.equal(tela.voltar(), true);
    assert.deepEqual(doAlto(), [ateEncerrar], `voltar de ${etapa}`);
    assert.equal(doc.activeElement.tag, 'h1', etapa);
    assert.equal(doc.activeElement.textContent, professor.ingles, etapa);
  }
});

test('uma rodada compreendida mostra o retorno depois do resumo, sem oferecer dica', async () => {
  const tela = await comecar();
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, { tipo: 'clara' });
  assert.match(tela.raiz.textContent, /Clareza da falaDeu para entender sua resposta\./);
  assert.equal(tela.botao('Ver dica para sua fala'), undefined);
  tela.clicar('Pausar');
  tela.clicar('Retomar a conversa');
  assert.equal(tela.raiz.textContent.match(/Deu para entender/g).length, 1);
});

test('toda etapa termina com a ação de bloquear novos envios, que descarta a gravação e avisa', async () => {
  const doResumo = async () => {
    const tela = await comecar();
    await completarRespostas(tela);
    await responderComAudio(tela, falaSexta, dicaCaf);
    return tela;
  };
  const etapas = {
    convite: [pronta], 'escrever o tema': [pronta, 'Escrever'], 'conferir o tema': [pronta, 'No hotelTrocar de quarto'],
    resposta: [comecar], 'escrever a resposta': [comecar, 'Escrever'], pausa: [comecar, 'Pausar'],
    resumo: [doResumo], dica: [doResumo, 'Ver dica para sua fala']
  };
  for (const [etapa, [abrir, passo]] of Object.entries(etapas)) {
    const tela = await abrir();
    if (passo) tela.clicar(passo);
    const envios = tela.requisicoes.length;
    const gravador = tela.estados.voz.at(-1);
    // No resumo não há gravador. Na dica, ele é o do ensaio.
    tela.estados.vozPendente = etapa !== 'resumo';
    const bloquear = tela.botao('Bloquear novos envios');
    assert.equal(bloquear?.className, 'simples', etapa);
    assert.equal(bloquear.pai.lastChild, bloquear, etapa);
    assert.match(bloquear.pai.className, /\bfaixa-xadrez\b/, etapa);
    bloquear.clicar();
    assert.equal(tela.estados.vozPendente, false, etapa);
    if (!gravador.somenteEnsaio) assert.equal(gravador.signal.aborted, true, etapa);
    assert.equal(tela.status(), 'Novos envios bloqueados. Você pode reler o aviso quando quiser.', etapa);
    assert.equal(bloquear.textContent, 'Ler aviso e tentar reconectar', etapa);
    assert.equal(tela.requisicoes.length, envios, etapa);
    await tela.clicar('Ler aviso e tentar reconectar');
    assert.equal(tela.requisicoes.at(-1).metodo, 'GET', etapa);
    assert.equal(tela.botao('Bloquear novos envios'), bloquear, etapa);
  }
});

test('durante a gravação ficam à vista só o gravador, a tarefa, pausar e bloquear', async () => {
  const marcados = tela => {
    const nos = [];
    tela.visivel(no => { if (no.getAttribute('data-ao-gravar') === '') nos.push(no.textContent); });
    return nos;
  };
  const tela = await pronta();
  assert.deepEqual(marcados(tela), ['Bloquear novos envios']);
  tela.escrever(hotel);
  await tela.enviarTexto();
  assert.deepEqual(marcados(tela), ['Pausar', 'Bloquear novos envios']);
});

test('bloquear durante a escuta para o Charles e não acusa falha', async () => {
  const som = Promise.withResolvers();
  const tela = await comecar({ falar: () => som.promise });
  const escuta = tela.clicar('Ouvir');
  const paradas = tela.estados.parou;
  tela.clicar('Bloquear novos envios');
  assert.equal(tela.estados.parou, paradas + 1);
  assert.equal(tela.botao('Parar'), undefined);
  som.resolve(false);
  await escuta;
  assert.match(tela.status(), /envios bloqueados/);
});

test('bloquear na dica descarta o ensaio, para o trecho e mantém a etapa', async () => {
  const som = Promise.withResolvers();
  const tela = await comecar({ falar: () => som.promise });
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  tela.clicar('Ver dica para sua fala');
  assert.equal(tela.doc.activeElement.textContent, 'breakfast');
  const trecho = tela.clicar('Ouvir trecho');
  const local = tela.estados.locaisVoz.at(-1);
  const ensaios = tela.estados.voz.length;
  tela.clicar('Bloquear novos envios');
  assert.equal(tela.botao('Parar'), undefined);
  assert.equal(tela.estados.voz.length, ensaios + 1);
  assert.equal(tela.estados.voz.at(-1).somenteEnsaio, true);
  assert.equal(tela.estados.locaisVoz.at(-1), local);
  assert.ok(tela.botao('Ouvir trecho'));
  som.resolve(false);
  await trecho;
  assert.doesNotMatch(tela.raiz.textContent, /não tocou/);
  tela.clicar('Voltar à conversa');
  assert.match(tela.status(), /envios bloqueados/);
});

test('bloquear no resumo de uma rodada compreendida mantém o retorno', async () => {
  const tela = await comecar();
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, { tipo: 'clara' });
  tela.clicar('Bloquear novos envios');
  assert.match(tela.status(), /envios bloqueados/);
  assert.match(tela.raiz.textContent, /Deu para entender sua resposta\./);
});

test('escolher uma ideia enquanto o aviso carrega leva à conferência sem interromper a consulta', async () => {
  const consulta = Promise.withResolvers();
  const tela = await pronta({ avisos: [consulta.promise] });
  tela.clicar('No cinemaFalar do filme');
  const tema = tela.texto();
  assert.match(tema, /filme/);
  assert.equal(tela.doc.activeElement.textContent, 'É esse o tema?');
  assert.equal(tela.requisicoes[0].signal.aborted, false);
  assert.equal(tela.status(), 'Consultando o aviso…');
  await tela.clicar('Começar a conversa');
  assert.equal(tela.post().length, 0);
  consulta.resolve(json(aviso));
  await setImmediate();
  assert.equal(tela.requisicoes.length, 1);
  await tela.clicar('Começar a conversa');
  assert.deepEqual(JSON.parse(tela.post()[0].body), { tema, historico: [] });
});

test('uma resposta em rascunho aparece na conversa e abre na conferência', async () => {
  const tela = await comecar();
  assert.equal(tela.botao('Retomar minha resposta'), undefined);
  tela.escrever(' ');
  tela.clicar('Voltar');
  assert.equal(tela.botao('Retomar minha resposta'), undefined);
  tela.escrever('Friday');
  tela.clicar('Voltar');
  tela.clicar('Retomar minha resposta');
  assert.equal(tela.doc.activeElement.textContent, 'Vamos conferir?');
  assert.equal(tela.texto(), 'Friday');
  assert.equal(tela.post().length, 1);
  await tela.clicar('Enviar resposta');
  assert.equal(tela.botao('Retomar minha resposta'), undefined);
});

test('pausar com gravação em andamento ou já parada pergunta, e o botão verde mantém o áudio', async () => {
  const tela = await comecar();
  const gravador = tela.estados.voz.at(-1);
  tela.clicar('Pausar');
  assert.deepEqual(tela.confirmacoes, []);
  tela.clicar('Retomar a conversa');
  tela.estados.vozPendente = true;
  tela.escolhas.push(false, false);
  tela.estados.gravando = true;
  await tela.clicar('Pausar');
  tela.estados.gravando = false;
  await tela.clicar('Pausar');
  assert.deepEqual(tela.confirmacoes, [perguntas.gravando, perguntas.parada]);
  assert.equal(gravador.signal.aborted, false);
  assert.equal(tela.estados.vozPendente, true);
  assert.ok(tela.botao('Gravar minha resposta') ?? tela.botao('Escrever'));
  await tela.clicar('Pausar');
  assert.equal(gravador.signal.aborted, true);
  assert.equal(tela.doc.activeElement.textContent, 'Conversa em pausa');
});

test('na espera do microfone, pausar não pergunta e sair só pergunta pela conversa ou pelo rascunho', async () => {
  const tela = await pronta({ comEspera: true });
  Object.assign(tela.estados, { vozPendente: true, esperando: true });
  assert.equal(tela.consultarSaida(), true, 'Sem conversa nem rascunho');
  tela.estados.esperando = false;
  tela.escolhas.push(false);
  assert.equal(await tela.consultarSaida(), false, 'Com áudio');
  assert.deepEqual(tela.confirmacoes, [perguntas.sair]);

  tela.escrever(hotel);
  Object.assign(tela.estados, { vozPendente: true, esperando: true });
  tela.escolhas.push(false);
  assert.equal(await tela.consultarSaida(), false, 'Com rascunho');
  assert.deepEqual(tela.confirmacoes.splice(0), [perguntas.sair, perguntas.sair]);

  await tela.enviarTexto();
  tela.escrever('Friday');
  tela.clicar('Voltar');
  Object.assign(tela.estados, { vozPendente: true, esperando: true });
  tela.escolhas.push(false);
  assert.equal(await tela.consultarSaida(), false, 'Com conversa');
  assert.deepEqual(tela.confirmacoes.splice(0), [perguntas.sair]);
  const pedido = tela.estados.voz.at(-1);
  await tela.clicar('Pausar');
  assert.deepEqual(tela.confirmacoes, []);
  assert.equal(pedido.signal.aborted, true, 'O pedido do microfone é cancelado');
  assert.equal(tela.doc.activeElement.textContent, 'Conversa em pausa');
  tela.clicar('Retomar a conversa');
  assert.equal(tela.procurar(no => no.tag === 'h1').textContent, professor.ingles);
  tela.clicar('Escrever');
  assert.equal(tela.texto(), 'Friday', 'A conversa e o rascunho ficam');
});

test('mudar de etapa na espera do microfone cancela o pedido', async () => {
  const tela = await comecar({ comEspera: true });
  const pedido = tela.estados.voz.at(-1);
  Object.assign(tela.estados, { vozPendente: true, esperando: true });
  tela.clicar('Escrever');
  assert.equal(pedido.signal.aborted, true);
  assert.equal(tela.estados.vozPendente, false);
  assert.equal(tela.estados.voz.at(-1).signal.aborted, false);
  assert.deepEqual(tela.confirmacoes, []);
});

test('a resposta à pergunta não age se a tela saiu ou mudou de etapa enquanto isso', async () => {
  async function perguntando(rotulo) {
    const tela = await comecar();
    const resposta = Promise.withResolvers();
    tela.ctx.perguntar = () => resposta.promise;
    if (rotulo === 'Mudar de assunto') tela.clicar('Pausar');
    else tela.estados.vozPendente = true;
    const acao = tela.clicar(rotulo);
    return { tela, descartar() { resposta.resolve(true); return acao; } };
  }
  for (const rotulo of ['Mudar de assunto', 'Pausar']) {
    const { tela, descartar } = await perguntando(rotulo);
    tela.ctrl.abort();
    const vozes = tela.estados.voz.length;
    await descartar();
    assert.equal(tela.estados.voz.length, vozes, rotulo);
    assert.equal(tela.raiz.childElementCount, 0, rotulo);
  }
  const mudar = await perguntando('Mudar de assunto');
  mudar.tela.voltar();
  await mudar.descartar();
  assert.ok(mudar.tela.botao('Pausar'), 'A conversa continua');
  const pausar = await perguntando('Pausar');
  pausar.tela.clicar('Escrever');
  await pausar.descartar();
  assert.equal(pausar.tela.doc.activeElement, pausar.tela.campo());
});

test('o resumo mantém o exemplo da última fala para consultar e guardar', async () => {
  const tela = await comecar();
  await completarRespostas(tela, 6);
  assert.ok(tela.botao('Confirmar resumo e continuar'));
  await tela.clicar('Guardar exemplo');
  assert.deepEqual(tela.estados.guardar, [{ en: professor.exemplo, pt: professor.sentido, origem: 'livre' }]);
  assert.equal(tela.status(), 'Frase guardada.');
});

test('ouvir o Charles retira o recado anterior', async () => {
  const tela = await comecar();
  await tela.clicar('Guardar frase');
  assert.equal(tela.status(), 'Frase guardada.');
  await tela.clicar('Ouvir');
  assert.equal(tela.status(), '');
});

test('começar o ensaio para qualquer áudio do Charles', async () => {
  const tela = await comecar();
  await completarRespostas(tela);
  await responderComAudio(tela, falaSexta, dicaCaf);
  tela.clicar('Ver dica para sua fala');
  const paradas = tela.estados.parou;
  tela.estados.locaisVoz.at(-1).dispatchEvent(new Event('click'));
  assert.equal(tela.estados.parou, paradas + 1);
});
