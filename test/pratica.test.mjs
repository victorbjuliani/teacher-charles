import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { livre } from '../public/pratica.js';
import { enviar, fixture, idDona, modeloCharles, simularProvedor } from './servicos-fixture.mjs';

class Elemento {
  constructor(doc, tag) {
    this.ownerDocument = doc;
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
  replaceChildren(...filhos) {
    for (const filho of this.filhos) filho.pai = null;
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
    if (this.pai) this.pai.filhos = this.pai.filhos.filter(filho => filho !== this);
    this.pai = null;
  }
  contains(no) { return no === this || this.filhos.some(filho => filho.contains(no)); }
  focus() { this.ownerDocument.activeElement = this; }
  setAttribute(chave, valor) { this.atributos.set(chave, valor); }
  getAttribute(chave) { return this.atributos.get(chave); }
  clicar() { if (!this.disabled) return this.onclick(); }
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
const opaca = 'conta-de-teste';
const json = (dados, status) => Response.json(dados, { status });

function montar({ avisos = [aviso], respostas = [], contas = [], inicial, preAbortado, contaDados, worker, conta = opaca } = {}) {
  const requisicoes = [];
  const confirmacoes = [];
  const confirm = [];
  const navegacoes = [];
  const recomendacoes = [];
  const estados = { expirou: 0, parou: 0, desmontouVoz: 0, salvar: [], guardar: [], fala: [], voz: [] };
  const habilidades = [{ id: 'reservas', titulo: 'Fazer uma reserva', descritor: hotel },
    { id: 'transporte', titulo: 'Usar transporte', descritor: 'Quero confirmar a plataforma.' }];
  const cenas = [{ id: 'hotel', habilidade: 'reservas' }, { id: 'trem', habilidade: 'transporte' }];
  const dados = { preferencias: { interesse: 'reservas' }, ...contaDados };
  const fila = { GET: avisos, POST: respostas, conta: contas };
  const doc = { createElement: tag => new Elemento(doc, tag) };
  const raiz = doc.createElement('main');
  doc.defaultView = {
    crypto: { randomUUID },
    confirm: aviso => { confirmacoes.push(aviso); return confirm.shift() ?? true; },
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
  };
  const ctrl = new AbortController();
  if (preAbortado) ctrl.abort();
  let aoSair;
  const ctx = {
    raiz, conta, signal: ctrl.signal, habilidades, cenas, dados,
    salvar: async dados => { estados.salvar.push(dados); return true; },
    guardar: async frase => { estados.guardar.push(frase); return true; },
    falar: async (...args) => { estados.fala.push(args); return true; },
    recomendar: (_, cenas) => { recomendacoes.push(cenas); return { cena: cenas[0] }; },
    pararAudio: () => { estados.parou++; },
    montarVoz: (_, opcoes) => { estados.voz.push(opcoes); return () => { estados.desmontouVoz++; }; },
    ir: (...caminho) => navegacoes.push(caminho), aoSair: fn => { aoSair = fn; },
    sessaoExpirada: () => { estados.expirou++; }
  };
  const sair = livre(ctx, inicial);
  function procurar(filtro, no = raiz) {
    if (filtro(no)) return no;
    for (const filho of no.filhos) {
      const achado = procurar(filtro, filho);
      if (achado) return achado;
    }
  }
  const botao = texto => procurar(no => no.tag === 'button' && no.textContent === texto);
  const clicar = texto => {
    const no = botao(texto);
    assert.ok(no, `Cadê o botão ${texto}?`);
    return no.clicar();
  };
  const campo = () => procurar(no => no.tag === 'textarea');
  const post = () => requisicoes.filter(({ metodo }) => metodo === 'POST');
  const status = () => procurar(no => no.getAttribute('role') === 'status')?.textContent;
  return { raiz, doc, ctrl, ctx, sair, confirm, confirmacoes, consultarSaida: () => aoSair(), estados, navegar: navegacoes,
    recomendacoes, requisicoes, botao, clicar, campo, post, status, procurar, fila };
}

async function pronta(opcoes) {
  const tela = montar(opcoes);
  await setImmediate();
  return tela;
}

async function comecar(opcoes = {}) {
  const tela = await pronta({ inicial: hotel, ...opcoes });
  await tela.clicar('Começar a conversa');
  return tela;
}

async function responder(tela, texto) {
  tela.campo().value = texto;
  return tela.clicar('Enviar resposta');
}

test('abrir, escolher habilidade, escolher uma frase e editar o tema não autoriza POST', async () => {
  const tela = await pronta({ inicial: hotel, contaDados: { tema: 'Tema antigo',
    frases: [{ en: 'Where is the station?', pt: 'Onde é a estação?' }] } });
  assert.equal(tela.campo().value, hotel);
  assert.equal(tela.doc.activeElement.tag, 'h1');
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade')).open, true);
  assert.equal(tela.campo().pai.tag, 'label');
  assert.equal(tela.campo().maxLength, 400);
  assert.match(tela.raiz.textContent, /Anthropic.*Finalidade.*Retenção.*Versão do aviso/);
  assert.match(tela.raiz.textContent, /voz do Charles é gerada no aparelho/);
  tela.clicar('Usar transporte');
  assert.equal(tela.campo().value, 'Quero confirmar a plataforma.');
  tela.clicar('Where is the station?');
  assert.equal(tela.campo().value, 'Where is the station?');
  assert.equal(tela.botao('Where is the station?').lang, 'en');
  await tela.clicar('Começar a conversa');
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
  assert.equal(tela.procurar(no => no.textContent === professor.ingles && no.tag === 'p').lang, 'en');
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Ver exemplo')).open, false);
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Traduzir')).open, false);
  assert.match(tela.raiz.textContent, /esta resposta e as falas desta rodada/);
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Ver outras ideias')), undefined);
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade')).open, false);
});

test('um tema amplo recebe uma pergunta e uma dúvida pode ficar apenas na explicação', async () => {
  const pergunta = { ...professor, ingles: 'What would you like to do when you travel?' };
  const explicacao = { ...professor, ingles: '“Check in” means to tell reception you have arrived.' };
  const tela = await comecar({ inicial: 'Viagens', respostas: [pergunta, explicacao] });
  assert.equal(tela.procurar(no => no.tag === 'p' && no.lang === 'en').textContent, pergunta.ingles);
  assert.equal(tela.estados.salvar.length, 0);
  await responder(tela, 'O que significa check in?');
  assert.equal(tela.procurar(no => no.tag === 'p' && no.lang === 'en').textContent, explicacao.ingles);
  assert.equal(tela.post().length, 2);
});

test('uma transcrição confirmada fica no campo até o envio e a recusa devolve o foco à escrita', async () => {
  const tela = await pronta();
  const gravador = tela.estados.voz.at(-1);
  assert.equal(gravador.conta, opaca);
  assert.equal(gravador.rotulo, 'Dizer meu tema');
  gravador.aoEscrever();
  assert.equal(tela.doc.activeElement, tela.campo());
  gravador.aoConfirmar('Quero reservar a room', 'editada');
  assert.equal(tela.campo().value, 'Quero reservar a room');
  assert.equal(tela.doc.activeElement, tela.campo());
  assert.equal(tela.post().length, 0);
  await tela.clicar('Começar a conversa');
  const resposta = tela.estados.voz.at(-1);
  resposta.aoConfirmar('Friday, por favor', 'fala');
  assert.equal(tela.post().length, 1);
  assert.equal(tela.campo().value, 'Friday, por favor');
  await tela.clicar('Enviar resposta');
  assert.deepEqual(JSON.parse(tela.post().at(-1).body).historico, [
    { papel: 'charles', texto: professor.ingles }, { papel: 'aluna', texto: 'Friday, por favor' }
  ]);
});

test('valida rascunhos vazios e longos nos dois limites, inclusive transcrição', async () => {
  const tela = await pronta();
  await tela.clicar('Começar a conversa');
  assert.match(tela.status(), /1 a 400/);
  tela.estados.voz.at(-1).aoConfirmar('x'.repeat(401));
  assert.equal(tela.campo().value.length, 401);
  assert.match(tela.status(), /Encurte.*400/);
  await tela.clicar('Começar a conversa');
  assert.equal(tela.post().length, 0);
  tela.campo().value = 'ç'.repeat(400);
  await tela.clicar('Começar a conversa');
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
  const tela = await comecar({ respostas: [...Array(6).fill(professor), { ...professor, ingles: ultimaFala }] });
  for (let turno = 1; turno <= 6; turno++) {
    await responder(tela, `Resposta ${turno}`);
    const { tema, historico } = JSON.parse(tela.post().at(-1).body);
    assert.equal(tema, hotel);
    assert.equal(historico.length, turno * 2);
    assert.equal(historico.at(-1).texto, `Resposta ${turno}`);
  }
  assert.equal(tela.post().length, 7);
  assert.ok(tela.raiz.textContent.includes('Onde a conversa parou' + ultimaFala));
  assert.match(tela.campo().value, /Objetivo: .*Último ponto: Resposta 6/s);
  assert.ok(tela.campo().value.includes(ultimaFala));
  assert.match(tela.raiz.textContent, /Revise o que quer levar para a próxima rodada/);
  tela.campo().value = '';
  tela.campo().oninput();
  assert.equal(tela.botao('Confirmar resumo e continuar').className, 'principal');
  assert.match(tela.raiz.textContent, /só o resumo que você conferir/);
  assert.equal(tela.campo().maxLength, 400);
  const voz = tela.estados.voz.at(-1);
  assert.equal(voz.signal.aborted, true);
  assert.equal(tela.botao('Enviar resposta'), undefined);
  tela.campo().value = 's'.repeat(401);
  await tela.clicar('Confirmar resumo e continuar');
  assert.equal(tela.post().length, 7);
  tela.campo().value = 'Já confirmei a data. Quero conferir o preço.';
  await tela.clicar('Confirmar resumo e continuar');
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: 'Já confirmei a data. Quero conferir o preço.', historico: [] });
  assert.equal(tela.campo().value, '');
  assert.equal(tela.estados.salvar.length, 0);
  assert.equal(tela.estados.guardar.length, 0);
  assert.equal(tela.estados.voz.at(-1).signal.aborted, false);
});

test('um resumo de falas longas pode ser confirmado sem exceder 400 caracteres', async () => {
  const tela = await comecar({ inicial: 'a'.repeat(400), respostas: Array(7).fill({ ...professor, ingles: 'c'.repeat(600) }) });
  for (let i = 0; i < 6; i++) await responder(tela, 'b'.repeat(600));
  assert.ok(tela.campo().value.length <= 400);
  await tela.clicar('Confirmar resumo e continuar');
  assert.equal(tela.post().length, 8);
});

test('aviso incompleto ou desativado permite só ações locais e conta a pedido', async () => {
  for (const meta of [{ ativo: false }, { ...aviso, versaoAviso: '!' }, { ...aviso, ativo: 1 },
    { ...aviso, retencao: ' ' }, { ...aviso, finalidade: 5 }, { ...aviso, processador: 'p'.repeat(501) }, null,
    json(aviso, 503), new Error('Sem rede')]) {
    const tela = await pronta({ avisos: [meta === null ? json(null) : meta], contaDados: { tema: hotel, progresso: [] } });
    assert.equal(tela.campo().value, hotel);
    assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), 'true');
    assert.equal(tela.botao('Começar a conversa').className, 'apoio');
    assert.equal(tela.botao('Praticar com os áudios').pai.hidden, false);
    await tela.clicar('Começar a conversa');
    assert.equal(tela.post().length, 0);
    assert.equal(tela.estados.voz.length, 0);
    if (meta instanceof Error) assert.match(tela.status(), /consultar o aviso/);
    else assert.match(tela.status(), /indisponível/);
    assert.equal(tela.estados.salvar.length, 0);
    await tela.clicar('Guardar tema na conta');
    assert.deepEqual(tela.estados.salvar, [{ ...tela.ctx.dados, tema: hotel }]);
    assert.match(tela.status(), /Tema guardado/);
    tela.clicar('Usar transporte');
    tela.clicar('Praticar com os áudios');
    assert.deepEqual(tela.recomendacoes, [[{ id: 'trem', habilidade: 'transporte' }]]);
    assert.deepEqual(tela.navegar, [['cena', 'trem']]);
  }
});

test('sem habilidade conhecida usa o plano e sem cenas abre o catálogo', async () => {
  const tela = await pronta({ avisos: [{ ativo: false }], contaDados: { preferencias: { interesse: 'outra' } } });
  tela.clicar('Praticar com os áudios');
  assert.deepEqual(tela.recomendacoes, [tela.ctx.cenas]);
  assert.deepEqual(tela.navegar, [['cena', 'hotel']]);
  tela.ctx.cenas.splice(0);
  tela.clicar('Praticar com os áudios');
  assert.deepEqual(tela.navegar.at(-1), ['catalogo', undefined]);
  tela.campo().value = 'x'.repeat(401);
  await tela.clicar('Guardar tema na conta');
  assert.equal(tela.estados.salvar.length, 0);
  assert.match(tela.status(), /até 400/);
});

test('reconectar atualiza o aviso sem enviar nem perder o tema', async () => {
  const tela = await pronta({ avisos: [json({}, 503), { ...aviso, versaoAviso: 'pratica-v2' }] });
  tela.campo().value = hotel;
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.equal(tela.campo().value, hotel);
  assert.equal(tela.post().length, 0);
  assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), 'false');
  assert.equal(tela.botao('Praticar com os áudios').pai.hidden, true);
  await tela.clicar('Começar a conversa');
  assert.equal(tela.post()[0].headers['X-Charles-Aviso'], 'pratica-v2');
});

test('duplo clique não repete POST e a falha de rede repete exatamente o mesmo envio', async () => {
  const pendente = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [pendente.promise, json({ erro: 'Este envio já foi recebido.' }, 409), professor] });
  const botao = tela.botao('Começar a conversa');
  botao.focus();
  const envio = botao.clicar();
  assert.equal(tela.status(), 'Enviando…');
  assert.equal(tela.campo().readOnly, true);
  tela.clicar('Usar transporte');
  assert.equal(tela.campo().value, hotel);
  assert.equal(tela.doc.activeElement, botao);
  assert.equal(botao.getAttribute('aria-disabled'), 'true');
  await botao.clicar();
  assert.equal(tela.post().length, 1);
  pendente.reject(new Error('Sem rede'));
  await envio;
  assert.equal(tela.campo().readOnly, false);
  assert.equal(tela.campo().value, hotel);
  assert.match(tela.status(), /resposta não chegou/);
  await botao.clicar();
  assert.equal(tela.post()[0].body, tela.post()[1].body);
  assert.deepEqual(tela.post()[0].headers, tela.post()[1].headers);
  assert.match(tela.status(), /já foi recebido/);
  await botao.clicar();
  assert.equal(tela.post().length, 2);
  tela.campo().value = `${hotel} De preferência no andar alto.`;
  await botao.clicar();
  assert.equal(tela.post().length, 3);
  assert.notEqual(tela.post()[1].headers['Idempotency-Key'], tela.post()[2].headers['Idempotency-Key']);
});

test('429, 422, 503 e 504 preservam o rascunho e explicam a recuperação', async () => {
  const casos = [[429, 'O limite de envios foi atingido.'], [422, 'Tente pedir outra situação.'],
    [503, 'A conversa livre está indisponível.'], [504, 'A resposta demorou demais.']];
  for (const [codigo, erro] of casos) {
    const tela = await pronta({ inicial: hotel, respostas: [json({ erro }, codigo), professor] });
    await tela.clicar('Começar a conversa');
    assert.equal(tela.status(), erro);
    assert.equal(tela.campo().value, hotel);
    assert.equal(tela.botao('Começar a conversa').getAttribute('aria-disabled'), String(codigo === 503));
    if (codigo === 503) {
      assert.equal(tela.estados.voz.at(-1).signal.aborted, true);
      await tela.clicar('Ler aviso e tentar reconectar');
    }
    await tela.clicar('Começar a conversa');
    assert.notEqual(tela.post()[0].headers['Idempotency-Key'], tela.post()[1].headers['Idempotency-Key']);
  }
});

test('resposta incompleta não avança e falha sem JSON mostra mensagem de recuperação', async () => {
  const tela = await pronta({ inicial: hotel, respostas: [{ ...professor, dica: '' }, new Response('Indisponível', { status: 500 })] });
  await tela.clicar('Começar a conversa');
  assert.match(tela.status(), /resposta não chegou/);
  assert.equal(tela.campo().value, hotel);
  await tela.clicar('Começar a conversa');
  assert.match(tela.status(), /Não consegui responder agora/);
});

test('403 de aviso preserva a mensagem só após conferir a conta e pede confirmação com nova versão', async () => {
  const nova = { ...aviso, versaoAviso: 'pratica-v2' };
  const tela = await pronta({ inicial: hotel, avisos: [aviso, nova], contas: [{ conta: opaca }],
    respostas: [json({ erro: 'Leia o aviso novamente.' }, 403), professor] });
  await tela.clicar('Começar a conversa');
  assert.equal(tela.estados.expirou, 0);
  assert.equal(tela.requisicoes.at(-1).url, '/api/conta');
  assert.equal(tela.campo().value, hotel);
  assert.match(tela.status(), /aviso atualizado/);
  await tela.clicar('Começar a conversa');
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.equal(tela.post().length, 1);
  await tela.clicar('Começar a conversa');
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
    await tela.clicar('Começar a conversa');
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
  const envio = tela.clicar('Começar a conversa');
  await setImmediate();
  assert.equal(tela.requisicoes.at(-1).url, '/api/conta');
  tela.clicar('Bloquear novos envios');
  const ler = tela.clicar('Ler aviso e tentar reconectar');
  pendente.resolve(json({ conta: 'outra' }));
  await envio;
  assert.equal(tela.estados.expirou, 0);
  novaConsulta.resolve(json(aviso));
  await ler;
  assert.equal(tela.campo().value, hotel);
});

test('bloquear revoga os envios e descarta áudio, callbacks antigos e resposta em trânsito', async () => {
  const pendente = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [pendente.promise, professor] });
  const antiga = tela.estados.voz.at(-1);
  const pendencia = tela.clicar('Começar a conversa');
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
  assert.equal(tela.campo().value, hotel);
  assert.equal(tela.botao('Enviar resposta'), undefined);
  await tela.clicar('Começar a conversa');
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
  const envio = tela.clicar('Começar a conversa');
  prazo.abort();
  assert.equal(tela.post()[0].signal.aborted, true);
  pendente.reject(new Error('Prazo expirado'));
  await envio;
  assert.match(tela.status(), /resposta não chegou/);
  t.mock.restoreAll();
  await tela.clicar('Começar a conversa');
  assert.deepEqual(tela.post()[1].headers, tela.post()[0].headers);
});

test('trocar de tema ou sair pede confirmação, cancela a chamada e descarta o histórico', async () => {
  const pendente = Promise.withResolvers();
  const tela = await comecar({ respostas: [professor, pendente.promise, professor] });
  const envio = responder(tela, 'Uma resposta inconclusiva');
  tela.confirm.push(false);
  tela.clicar('Mudar de assunto');
  assert.equal(tela.campo().value, 'Uma resposta inconclusiva');
  assert.equal(tela.post().at(-1).signal.aborted, false);
  tela.clicar('Mudar de assunto');
  assert.equal(tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade')).open, true);
  assert.equal(tela.post().at(-1).signal.aborted, true);
  assert.equal(tela.campo().value, '');
  pendente.resolve(json(professor));
  await envio;
  assert.equal(tela.botao('Enviar resposta'), undefined);
  tela.campo().value = 'Cinema';
  await tela.clicar('Começar a conversa');
  assert.deepEqual(JSON.parse(tela.post().at(-1).body), { tema: 'Cinema', historico: [] });
  tela.confirm.push(false);
  assert.equal(tela.consultarSaida(), false);
  assert.match(tela.confirmacoes.at(-1), /diálogo e os rascunhos.*descartados/);
  assert.equal(tela.consultarSaida(), true);
  const enviar = tela.botao('Enviar resposta');
  const campo = tela.campo();
  campo.value = 'Rascunho';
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
  const tela = await comecar();
  const orig = tela.ctx.guardar;
  tela.ctx.guardar = async frase => { await espera.promise; return orig(frase); };
  tela.ctx.falar = async () => false;
  await tela.clicar('Ouvir');
  assert.match(tela.status(), /áudio não tocou/);
  tela.ctx.falar = async (...args) => { tela.estados.fala.push(args); return true; };
  await tela.clicar('Devagar');
  assert.deepEqual(tela.estados.fala, [[{ en: professor.ingles, pt: professor.traducao }, true]]);
  assert.equal(tela.botao('Abrir uma conversa guiada'), undefined);
  await tela.clicar('Sugerir uma revisão');
  assert.equal(tela.doc.activeElement.textContent, 'Abrir uma conversa guiada');
  tela.clicar('Abrir uma conversa guiada');
  assert.deepEqual(tela.navegar, [['cena', 'hotel']]);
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
  assert.match(tela.raiz.textContent, /<uma expressão>.*<a tradução>.*<a finalidade>/);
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
  await tela.clicar('Começar a conversa');
  for (let i = 1; i <= 6; i++) await responder(tela, `Ponto ${i}`);
  assert.equal(provedor.mock.callCount(), 7);
  const sexto = JSON.parse(provedor.mock.calls[6].arguments[1].body);
  assert.equal(sexto.messages.length, 13);
  assert.deepEqual(sexto.messages.at(-1), { role: 'user', content: 'Ponto 6' });
  tela.campo().value = 'Quero confirmar o preço.';
  await tela.clicar('Confirmar resumo e continuar');
  const resumo = JSON.parse(provedor.mock.calls[7].arguments[1].body);
  assert.deepEqual(resumo.messages, [{ role: 'user', content: 'Quero confirmar o preço.' }]);
  assert.equal(reservas().length, 8);
  assert.equal(new Set(reservas().map(({ operacao }) => operacao)).size, 8);
});

test('o aviso completo volta quando a versão muda e só o envio com texto fica em destaque', async () => {
  const versaoNova = { ...aviso, versaoAviso: 'pratica-v2' };
  const tela = await pronta({ avisos: [aviso, versaoNova], contas: [{ conta: opaca }], respostas: [professor, json({}, 403)] });
  const privado = () => tela.procurar(no => no.tag === 'details' && no.textContent.startsWith('Privacidade'));
  const voz = () => tela.procurar(no => no.className === 'pratica-voz-secundaria');
  assert.equal(privado().open, true);
  assert.equal(voz(), undefined);
  assert.equal(tela.botao('Começar a conversa').className, 'apoio');
  tela.campo().value = hotel;
  tela.campo().oninput();
  assert.equal(tela.botao('Começar a conversa').className, 'principal');
  assert.ok(voz());
  await tela.clicar('Começar a conversa');
  assert.equal(tela.botao('Enviar resposta').className, 'apoio');
  assert.equal(privado().open, false);
  await responder(tela, 'Friday');
  await tela.clicar('Ler aviso e tentar reconectar');
  assert.equal(privado().open, true);
  assert.match(privado().textContent, /pratica-v2/);
  assert.equal(tela.campo().value, 'Friday');
});

test('parar a reprodução voluntariamente não anuncia falha', async () => {
  const tela = await comecar();
  const pendente = Promise.withResolvers();
  tela.ctx.falar = () => pendente.promise;
  const som = tela.clicar('Ouvir');
  tela.clicar('Parar áudio');
  pendente.resolve(false);
  await som;
  assert.equal(tela.status(), '');
});

test('cancelamento protege leitura atrasada do aviso e mantém o pedido atual ativo', async () => {
  for (const etapa of ['status', 'corpo', 'rede']) {
    const antigo = Promise.withResolvers();
    const novo = Promise.withResolvers();
    const item = etapa === 'corpo' ? { ok: true, status: 200, json: () => antigo.promise } : antigo.promise;
    const tela = await pronta({ inicial: hotel, avisos: [item, novo.promise] });
    assert.equal(tela.campo().readOnly, true);
    tela.clicar('Bloquear novos envios');
    assert.equal(tela.requisicoes[0].signal.aborted, true);
    const consulta = tela.clicar('Ler aviso e tentar reconectar');
    if (etapa === 'rede') antigo.reject(new Error('Sem rede'));
    else antigo.resolve(etapa === 'status' ? json({}, 401) : aviso);
    await setImmediate();
    assert.equal(tela.status(), 'Consultando o aviso…');
    assert.equal(tela.estados.expirou, 0);
    assert.equal(tela.campo().readOnly, true);
    assert.equal(tela.estados.voz.length, 0);
    novo.resolve(json(aviso));
    await consulta;
    assert.equal(tela.campo().readOnly, false);
    assert.equal(tela.estados.voz.length, 1);
  }
});

test('uma resposta ou erro atrasado no corpo do JSON não muda a tela revogada', async () => {
  for (const ok of [true, false]) {
    const antigo = Promise.withResolvers();
    const tela = await pronta({ inicial: hotel, respostas: [{ ok, status: ok ? 200 : 504, json: () => antigo.promise }] });
    const envio = tela.clicar('Começar a conversa');
    await setImmediate();
    tela.clicar('Bloquear novos envios');
    antigo.resolve(ok ? professor : { erro: 'Mensagem antiga.' });
    await envio;
    assert.equal(tela.status(), 'Novos envios bloqueados. Você pode reler o aviso quando quiser.');
    assert.equal(tela.campo().value, hotel);
    assert.equal(tela.botao('Enviar resposta'), undefined);
  }
});

test('mesma conta já revogada e retorno atrasado não restauram aviso nem substituem a consulta atual', async () => {
  const antiga = Promise.withResolvers();
  const nova = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [json({}, 403)], avisos: [aviso, nova.promise], contas: [antiga.promise] });
  const envio = tela.clicar('Começar a conversa');
  await setImmediate();
  tela.clicar('Bloquear novos envios');
  const ler = tela.clicar('Ler aviso e tentar reconectar');
  antiga.resolve(json({ conta: opaca }));
  await envio;
  assert.equal(tela.status(), 'Consultando o aviso…');
  nova.resolve(json(aviso));
  await ler;
  assert.equal(tela.estados.expirou, 0);
  assert.equal(tela.campo().value, hotel);
});

test('desmonta o gravador da vez e ignora ações da tela anterior', async () => {
  const tela = await pronta({ inicial: hotel });
  const antigo = tela.botao('Começar a conversa');
  const captura = tela.estados.voz.at(-1);
  await antigo.clicar();
  assert.equal(tela.estados.desmontouVoz, 1);
  assert.equal(captura.signal.aborted, true);
  tela.campo().value = 'Este texto só vale para a tela nova.';
  await antigo.clicar();
  assert.equal(tela.post().length, 1);
  assert.equal(tela.campo().value, 'Este texto só vale para a tela nova.');
  tela.clicar('Encerrar');
  assert.deepEqual(tela.navegar, [['inicio']]);
});

test('no meio da conversa sem IA só guarda o tema que a pessoa confirmou', async () => {
  const tela = await pronta({ respostas: [professor, json({ erro: 'Indisponível.' }, 503)] });
  assert.ok(tela.raiz.textContent.includes('As frases que você guardar aparecem aqui.'));
  assert.equal(tela.botao('Sugerir uma revisão'), undefined);
  assert.equal(tela.botao('Mudar de assunto'), undefined);
  tela.clicar('Pausar');
  assert.deepEqual(tela.navegar, [['inicio']]);
  tela.campo().value = hotel;
  await tela.clicar('Começar a conversa');
  await responder(tela, 'Este rascunho é privado');
  await tela.clicar('Guardar tema na conta');
  assert.deepEqual(tela.estados.salvar, [{ ...tela.ctx.dados, tema: hotel }]);
});

test('guardado atrasado pertence à conversa anterior e deixa o aviso atual intacto', async () => {
  const tela = await comecar();
  const salvar = Promise.withResolvers();
  tela.ctx.guardar = () => salvar.promise;
  const guardar = tela.clicar('Guardar frase');
  tela.clicar('Mudar de assunto');
  salvar.resolve(true);
  await guardar;
  assert.equal(tela.status(), '');
  assert.equal(tela.campo().value, '');
});

test('a alternativa começa pela habilidade preferida na conta', async () => {
  const tela = await pronta({ avisos: [{ ativo: false }], contaDados: { preferencias: { interesse: 'transporte' } } });
  tela.clicar('Praticar com os áudios');
  assert.deepEqual(tela.navegar, [['cena', 'trem']]);
});

test('um 401 de POST atrasado após revogação não fecha a conta', async () => {
  const antigo = Promise.withResolvers();
  const tela = await pronta({ inicial: hotel, respostas: [antigo.promise] });
  const envio = tela.clicar('Começar a conversa');
  tela.clicar('Bloquear novos envios');
  antigo.resolve(json({}, 401));
  await envio;
  assert.equal(tela.estados.expirou, 0);
  assert.equal(tela.campo().value, hotel);
});

test('rascunho ainda sem conversa exige confirmação de saída', async () => {
  const tela = await pronta();
  tela.campo().value = hotel;
  tela.confirm.push(false);
  assert.equal(tela.consultarSaida(), false);
  assert.equal(tela.campo().value, hotel);
  assert.equal(tela.post().length, 0);
});
