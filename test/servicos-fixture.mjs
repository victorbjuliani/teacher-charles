import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fonteWorker } from '../scripts/empacotar.mjs';
import { abrirBancoLocal } from './support/sqlite-conta.mjs';

const fonte = Buffer.from(fonteWorker({})).toString('base64');
const { default: worker } = await import('data:text/javascript;base64,' + fonte);

export const origem = 'https://charles.example';
export const idDona = 'pessoa-local-1';
export const idAluna = 'pessoa-local-2';
export const inicio = { tema: 'Quero marcar um café.', historico: [] };
export const fala = {
  ingles: 'Are you free for coffee tomorrow?',
  traducao: 'Você está livre para um café amanhã?',
  dica: 'Use “How about” para sugerir outro dia.',
  exemplo: 'How about Friday?',
  sentido: 'Que tal sexta?'
};
export const historicoCompleto = Array.from({ length: 6 }, () => [
  { papel: 'charles', texto: ' Hi! ' },
  { papel: 'aluna', texto: 'a'.repeat(600) }
]).flat();

export const limites = {
  diarioConta: 2_000_000, diarioGlobal: 2_000_000,
  vitalicioConta: 2_000_000, vitalicioGlobal: 2_000_000, porMinuto: 60
};
export const avisoPratica = {
  processador: 'Anthropic', finalidade: 'Gerar a resposta do Charles.',
  retencao: 'Prazo de teste informado pelo operador.', versaoAviso: 'pratica-v1'
};
export const avisoTranscricao = {
  processador: 'OpenAI', finalidade: 'Transformar a gravação enviada em texto.',
  retencao: 'Prazo de teste informado pelo operador.', versaoAviso: 'transcricao-v1'
};
export const configPratica = { ...avisoPratica, modelo: 'claude-sonnet-5-6', reserva: 130_000 };
export const configTranscricao = { ...avisoTranscricao, modelo: 'gpt-transcribe', reserva: 4500 };
export const avisoPronuncia = {
  processador: 'OpenAI', finalidade: 'Transcrever e orientar sobre a clareza da gravação enviada.',
  retencao: 'Prazo da análise informado pelo operador.', versaoAviso: 'pronuncia-v1'
};
export const configPronuncia = { ...avisoPronuncia, modelo: 'gpt-6.3-astra', reserva: 65_000, modo: 'ativo' };
export const avisosVazios = { processador: '', finalidade: '', retencao: '', versaoAviso: '' };

export function configurarFixture(cotas = {}) {
  return {
    ANTHROPIC_API_KEY: 'teste-local-anthropic', OPENAI_API_KEY: 'teste-local-openai',
    CHARLES_IA_LIMITES: JSON.stringify({ ...limites, ...cotas }),
    CHARLES_PRATICA: JSON.stringify(configPratica), CHARLES_TRANSCRICAO: JSON.stringify(configTranscricao)
  };
}

export async function fixture(t, cotas = {}) {
  t.mock.method(globalThis, 'fetch', async () => {
    assert.fail('Chamadas de provedores exigem uma resposta simulada explícita.');
  });
  const { DB, sqlite } = abrirBancoLocal(fileURLToPath(new URL('../drizzle', import.meta.url)));
  t.after(() => sqlite.close());
  const env = { ...configurarFixture(cotas), DB, CHARLES_OWNER_ID: idDona };
  assert.equal(Object.getOwnPropertyNames(worker).join(','), 'fetch');
  const contas = Object.fromEntries(await Promise.all([idDona, idAluna].map(async id => {
    const resposta = await worker.fetch(new Request(origem + '/api/conta', {
      headers: { 'oai-authenticated-user-id': id }
    }), env);
    return [id, (await resposta.json()).conta];
  })));
  Object.defineProperty(env, 'contas', { value: contas });
  return {
    env, sqlite, contas,
    reservas: () => sqlite.prepare('SELECT * FROM charles_reservas_ia ORDER BY momento, conta').all(),
    avancar(segundos) {
      let agora = 20_815 * 86400 + segundos;
      sqlite.function('unixepoch', { varargs: true }, (...args) => (
        args.length === 2 ? Math.floor(agora / 86400) * 86400 : agora
      ));
      return aumento => { agora += aumento; };
    }
  };
}

export function wav(amostras = 16) {
  const audio = Buffer.alloc(44 + amostras * 2, 0);
  audio.write('RIFF', 0);
  audio.writeUInt32LE(audio.length - 8, 4);
  audio.write('WAVEfmt ', 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(16_000, 24);
  audio.writeUInt32LE(32_000, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write('data', 36);
  audio.writeUInt32LE(amostras * 2, 40);
  return new Uint8Array(audio);
}

export async function enviar(env, {
  rota = 'pratica', id = idDona, conta = env.contas?.[id], metodo = 'POST', solicitacao = randomUUID(),
  dados = rota === 'transcricao' ? wav() : inicio,
  corpo = typeof dados === 'string' || dados instanceof Uint8Array ? dados : JSON.stringify(dados),
  headers = {}, signal, aplicacao = worker
} = {}) {
  const padrao = {
    origin: origem, 'content-type': rota === 'transcricao' ? 'audio/wav' : 'application/json; charset=utf-8',
    'oai-authenticated-user-id': id, 'x-charles-conta': conta,
    'x-charles-aviso': rota === 'pratica' ? avisoPratica.versaoAviso : avisoTranscricao.versaoAviso,
    'idempotency-key': solicitacao
  };
  const cabecalhos = Object.fromEntries(Object.entries({ ...padrao, ...headers })
    .filter(([, valor]) => valor !== undefined && valor !== null));
  const resposta = await aplicacao.fetch(new Request(origem + '/api/' + rota, {
    method: metodo, headers: cabecalhos, body: metodo === 'GET' || metodo === 'HEAD' ? undefined : corpo,
    signal, ...(corpo instanceof ReadableStream ? { duplex: 'half' } : {})
  }), env);
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  return resposta;
}

// O terceiro argumento só entra nos erros que chegam depois de a reserva ser gravada.
export const consumida = 'consumida';
export async function lerErro(resposta, status, reserva = null) {
  assert.equal(resposta.status, status);
  assert.equal(resposta.headers.get('x-charles-reserva'), reserva);
  const dados = await resposta.json();
  assert.deepEqual(Object.keys(dados), ['erro']);
  assert.ok(dados.erro.length);
  assert.doesNotMatch(dados.erro, /teste-local|segredo|pessoa-local/);
  return dados.erro;
}

export function modeloCharles(dados = fala, motivo = 'end_turn') {
  return Response.json({
    stop_reason: motivo,
    content: [{ type: 'thinking' }, { type: 'text', text: JSON.stringify(dados) }]
  });
}

export function modeloPronuncia(texto, observacao = { tipo: 'clara' }) {
  const dados = { texto, inglesAudivel: true, evidenciaAudivel: true, trecho: null, alternativa: null, dica: null, ...observacao };
  return Response.json({ status: 'completed', output: [{ type: 'reasoning' }, {
    type: 'message', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(dados) }]
  }] });
}

export function simularProvedor(t, responder = async destino => destino.includes('anthropic')
  ? modeloCharles()
  : Response.json({ text: 'Thank you.' })) {
  t.mock.method(console, 'warn', () => {});
  globalThis.fetch.mock.mockImplementation(responder);
  return globalThis.fetch;
}
