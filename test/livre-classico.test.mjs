import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const codigo = readFileSync(new URL('../public/livre.js', import.meta.url), 'utf8');
const tema = 'Quero pedir uma mesa na varanda.';
const avisoNovo = {
  ativo: true,
  processador: 'Anthropic',
  finalidade: 'Gerar respostas para a conversa.',
  retencao: 'Conforme o aviso de prática.',
  versaoAviso: 'pratica-v2'
};

function montar(...respostas) {
  const campo = {};
  const botao = { disabled: true };
  const ajuda = {};
  const estado = {};
  const alternativa = { hidden: true };
  const titulo = { focus() {} };
  const elementos = {
    textarea: campo,
    'button[type="submit"]': botao,
    '.livre-ajuda': ajuda,
    '.livre-estado': estado,
    '.livre-alternativa': alternativa,
    h1: titulo,
    '.livre-traducao': {},
    '.livre-dica': {},
    'details [lang]': {},
    '.livre-sentido': {},
    '.livre-anterior': { append() {} }
  };
  const eventos = {};
  const area = {
    addEventListener: (tipo, ouvinte) => { eventos[tipo] = ouvinte; },
    querySelector: seletor => elementos[seletor],
    remove() {}
  };
  const janela = { addEventListener() {}, scrollTo() {} };
  const chamadas = [];
  const armazenamento = new Map();
  runInNewContext(codigo, {
    window: janela,
    document: {
      createElement: tag => tag === 'div' ? area : { append() {} },
      getElementById: () => ({ replaceChildren() {} }),
      addEventListener() {}
    },
    localStorage: { getItem: chave => armazenamento.get(chave), setItem: (chave, valor) => armazenamento.set(chave, valor) },
    AbortController, setTimeout, clearTimeout,
    icon: () => '',
    stage: html => html,
    fetch: async (url, { method = 'GET', body, headers }) => {
      chamadas.push({ url, method, body, headers });
      const resposta = respostas.shift();
      if (resposta instanceof Error) throw resposta;
      return { ok: true, json: async () => resposta };
    }
  }, { filename: 'public/livre.js' });
  return {
    abrir: () => janela.praticaLivre.abrir([[], [], []]),
    enviar: () => eventos.submit({ target: area, preventDefault() {} }),
    reconectar: async () => {
      eventos.click({ target: { closest: () => ({ dataset: { livre: 'checar' } }) } });
      assert.equal(botao.disabled, true);
      await setImmediate();
    },
    area, campo, botao, ajuda, estado, alternativa, titulo, chamadas
  };
}

for (const versaoAviso of ['pratica-v2', '', null]) {
  test(`guarda e recupera o tema sem POST quando versaoAviso é ${JSON.stringify(versaoAviso)}`, async () => {
    const dados = { ...avisoNovo, versaoAviso };
    const tela = montar(dados, dados);
    await tela.abrir();
    tela.campo.value = tema;
    await tela.enviar();

    assert.deepEqual(tela.chamadas.map(({ method }) => method), ['GET']);
    assert.equal(tela.botao.textContent, 'Guardar tema');
    assert.equal(tela.botao.disabled, false);
    assert.equal(tela.alternativa.hidden, false);
    assert.match(tela.area.innerHTML, /<a href="#inicio">Seguir meu plano<\/a>/);
    assert.match(tela.estado.textContent, /Tema guardado/);
    assert.match(tela.ajuda.textContent, /^A prática com IA ainda não está conectada\./);

    tela.campo.value = '';
    await tela.abrir();
    assert.equal(tela.campo.value, tema);
  });
}

test('mantém a opção de guardar tema quando a prática está desativada', async () => {
  const tela = montar({ ativo: false });
  await tela.abrir();
  assert.equal(tela.botao.textContent, 'Guardar tema');
  assert.equal(tela.alternativa.hidden, false);
  assert.match(tela.ajuda.textContent, /^A prática com IA ainda não está conectada\./);
});

test('reconecta após falha, preserva o tema e só inicia conversa com o contrato anterior', async () => {
  const resposta = {
    ingles: 'Would you like to sit outside?',
    traducao: 'Você gostaria de sentar lá fora?',
    dica: 'Confirme onde quer sentar.',
    exemplo: 'Yes, please.',
    sentido: 'Sim, por favor.'
  };
  const tela = montar(new Error('Falha simulada'), avisoNovo, { ativo: true }, resposta);
  await tela.abrir();
  assert.equal(tela.botao.textContent, 'Guardar tema');
  assert.equal(tela.alternativa.hidden, false);
  assert.match(tela.ajuda.textContent, /^Não consegui conectar agora\./);
  tela.campo.value = tema;

  await tela.reconectar();
  assert.equal(tela.botao.textContent, 'Guardar tema');
  assert.equal(tela.alternativa.hidden, false);
  assert.equal(tela.campo.value, tema);
  assert.deepEqual(tela.chamadas.map(({ method }) => method), ['GET', 'GET']);

  await tela.reconectar();
  assert.equal(tela.botao.textContent, 'Começar a conversa');
  assert.equal(tela.botao.disabled, false);
  assert.equal(tela.alternativa.hidden, true);
  assert.equal(tela.campo.value, tema);
  await tela.enviar();

  assert.deepEqual(tela.chamadas.map(({ method }) => method), ['GET', 'GET', 'GET', 'POST']);
  const { url, body, headers } = tela.chamadas.at(-1);
  assert.equal(url, '/api/pratica');
  assert.deepEqual(JSON.parse(body), { tema, historico: [] });
  assert.deepEqual({ ...headers }, { 'Content-Type': 'application/json' });
  assert.equal(tela.titulo.textContent, resposta.ingles);
});
