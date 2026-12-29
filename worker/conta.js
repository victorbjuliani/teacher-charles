const limiteConta = 128 * 1024;
const uuidConta = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const objetoConta = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const inteiroConta = valor => Number.isSafeInteger(valor) && valor >= 0;
const booleanoConta = valor => typeof valor === 'boolean';
const textoConta = limite => valor => typeof valor === 'string' && valor.length <= limite &&
  !/\b(?:data:[^\s,]*,|blob:\S)/i.test(valor);
const camposConta = esquema => valor => objetoConta(valor) && Object.entries(valor).every(
  ([chave, item]) => Object.hasOwn(esquema, chave) && esquema[chave](item)
);
const listaConta = (limite, validar) => valor => Array.isArray(valor) &&
  valor.length <= limite && valor.every(validar);

const idConta = textoConta(120);
const trechoConta = textoConta(400);
const categoriaConta = (...valores) => valor => valores.includes(valor);
const versaoConta = valor => Number.isSafeInteger(valor) && valor > 0;
const escutaConta = categoriaConta('primeira', 'repetida', 'texto', 'praticar', 'falha', 'pendente');
const modoConta = categoriaConta('fala', 'editada', 'escrita', 'ensaio');
const evidenciaConta = camposConta({
  id: idConta, versao: versaoConta, quando: inteiroConta,
  escuta: escutaConta, modo: modoConta, resolveu: booleanoConta, apoio: booleanoConta,
  estrategia: booleanoConta, copia: booleanoConta, inedita: booleanoConta, ensaiou: booleanoConta
});
const pendenciaConta = camposConta({
  versao: versaoConta, etapa: categoriaConta('abertura', 'virada', 'confirmacao'),
  quando: inteiroConta, escuta: escutaConta, modo: modoConta,
  apoio: booleanoConta, estrategia: booleanoConta, copia: booleanoConta, ouviu: inteiroConta,
  texto: booleanoConta, acertou: booleanoConta, inedita: booleanoConta, ensaiou: booleanoConta
});
const chavePendenciaConta = /^(?!(?:constructor|prototype)$)[a-z0-9][a-z0-9_.:-]{0,119}$/i;

const dadosConta = camposConta({
  preferencias: camposConta({
    grande: booleanoConta, ajuda: categoriaConta('normal', 'mais', 'menos'),
    interesse: categoriaConta('combinar', 'comprar', 'transporte', 'reservas', 'problemas', 'conversar'),
    boasVindas: booleanoConta, voz: idConta
  }),
  progresso: listaConta(512, evidenciaConta),
  pendentes: valor => objetoConta(valor) && Object.keys(valor).length <= 48 &&
    Object.entries(valor).every(([id, pendencia]) => chavePendenciaConta.test(id) && pendenciaConta(pendencia)),
  frases: listaConta(128, camposConta({ id: idConta, en: trechoConta, pt: trechoConta, origem: idConta })),
  legado: camposConta({
    importado: booleanoConta, ignorado: booleanoConta,
    tentativas: listaConta(512, camposConta({
      id: idConta, quando: inteiroConta, escuta: booleanoConta, fala: inteiroConta,
      rever: inteiroConta, dias: inteiroConta
    }))
  }),
  tema: trechoConta
});
const camposEscritaConta = {
  conta: valor => typeof valor === 'string',
  revisao: valor => inteiroConta(valor) && valor < Number.MAX_SAFE_INTEGER,
  operacao: valor => typeof valor === 'string' && uuidConta.test(valor)
};
const validarGravacaoConta = camposConta({ ...camposEscritaConta, dados: dadosConta });
const validarExclusaoConta = camposConta(camposEscritaConta);

function erroApi(status, erro, headers) {
  return Response.json({ erro }, { status, headers });
}

async function lerJsonConta(request) {
  if (Number(request.headers.get('content-length')) > limiteConta) throw new RangeError();
  const leitor = request.body.getReader();

  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let texto = '';
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) return JSON.parse(texto + decoder.decode());
    bytes += value.byteLength;
    if (bytes > limiteConta) {
      leitor.cancel().catch(() => {});
      throw new RangeError();
    }
    texto += decoder.decode(value, { stream: true });
  }
}

async function identificadorConta(id) {
  const bytes = new TextEncoder().encode('teacher-charles:conta:' + id);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function jsonCanonicoConta(dados) {
  return JSON.stringify(dados, (_, valor) => objetoConta(valor)
    ? Object.fromEntries(Object.keys(valor).sort().map(chave => [chave, valor[chave]]))
    : valor);
}

const consultarConta = 'SELECT revisao, dados, operacao, metodo FROM charles_contas WHERE conta = ?';

function estadoConta(conta, dona, linha) {
  const dados = JSON.parse(linha?.dados ?? '{}');
  if (!dona) delete dados.legado;
  return Response.json({ conta, dona, revisao: linha?.revisao ?? 0, dados });
}

async function gravarConta(db, conta, revisao, dados, operacao, metodo) {
  const [, , consulta] = await db.batch([
    db.prepare(`
      INSERT INTO charles_contas (conta, revisao, dados, operacao, metodo)
      SELECT ?, ? + 1, ?, ?, ?
      WHERE ? = COALESCE((SELECT revisao FROM charles_contas WHERE conta = ?), 0)
        AND NOT EXISTS (SELECT 1 FROM charles_operacoes WHERE conta = ? AND operacao = ?)
      ON CONFLICT(conta) DO UPDATE SET
        revisao = excluded.revisao, dados = excluded.dados,
        operacao = excluded.operacao, metodo = excluded.metodo
    `).bind(conta, revisao, dados, operacao, metodo, revisao, conta, conta, operacao),
    db.prepare(`
      INSERT INTO charles_operacoes (conta, operacao)
      SELECT conta, operacao FROM charles_contas WHERE conta = ?
      ON CONFLICT(conta, operacao) DO NOTHING
    `).bind(conta),
    db.prepare(consultarConta).bind(conta)
  ]);
  return consulta.results[0];
}

async function apiConta(request, env, id) {
  const metodo = request.method;
  const conta = await identificadorConta(id);
  const dona = id === env.CHARLES_OWNER_ID;

  if (metodo === 'GET') {
    const linha = await env.DB.prepare(consultarConta).bind(conta).first();
    return estadoConta(conta, dona, linha);
  }
  if (metodo !== 'PUT' && metodo !== 'DELETE') {
    return erroApi(405, 'Esta ação não está disponível.', { Allow: 'GET, PUT, DELETE' });
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')?.trim() ?? '')) {
    return erroApi(415, 'Não foi possível ler os dados nesse formato.');
  }

  if (!request.body) return erroApi(400, 'Envie os dados antes de tentar de novo.');

  let corpo;
  try {
    corpo = await lerJsonConta(request);
  } catch (erro) {
    if (erro instanceof RangeError) return erroApi(413, 'Os dados excedem o tamanho permitido.');
    return erroApi(400, 'Não foi possível ler os dados. Tente de novo.');
  }
  const gravacao = metodo === 'PUT';
  const campos = gravacao ? validarGravacaoConta : validarExclusaoConta;
  if (!campos(corpo) || corpo.conta === undefined || corpo.revisao === undefined ||
      corpo.operacao === undefined || (gravacao && corpo.dados === undefined)) {
    return erroApi(400, 'Confira os dados e tente de novo.');
  }
  if (corpo.conta !== conta || (!dona && Object.hasOwn(corpo.dados ?? {}, 'legado'))) {
    return erroApi(403, 'Esta ação não está disponível para esta conta.');
  }
  const dados = gravacao ? jsonCanonicoConta(corpo.dados) : '{}';
  const operacao = corpo.operacao.toLowerCase();
  // Reserve espaço para reenviar o snapshot mesmo quando a revisão ganhar dígitos.
  const envelope = JSON.stringify({ conta, revisao: Number.MAX_SAFE_INTEGER - 1, operacao, dados: null });
  const tamanho = new TextEncoder().encode(dados).byteLength + envelope.length - 'null'.length;
  if (tamanho > limiteConta) return erroApi(413, 'Os dados excedem o tamanho permitido.');
  const linha = await gravarConta(env.DB, conta, corpo.revisao, dados, operacao, metodo);

  if (!linha || linha.revisao !== corpo.revisao + 1 || linha.operacao !== operacao ||
      linha.metodo !== metodo || linha.dados !== dados) {
    return erroApi(409, 'Os dados da conta mudaram. Atualize a página e confira o que foi salvo.');
  }
  return estadoConta(conta, dona, linha);
}
