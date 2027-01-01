import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inedita, lembrar, recomendar, registrar, resumir } from '../public/evolucao.js';

const dia = (d, hora = 0) => new Date(2026, 0, d, hora).getTime();
const cena = (id, tipo, habilidade = 'combinar', outros = {}) => Object.freeze({
  id, habilidade, tipo, versao: 1, ...outros
});
const base = cena('base', 'base');
const mudanca = cena('mudanca', 'mudanca');
const transferencia = cena('transferencia', 'transferencia');
const reserva = cena('reserva', 'reserva');
const compras = cena('compras', 'base', 'comprar');
const catalogo = Object.freeze([base, mudanca, transferencia, reserva, compras]);
const evidencia = (quando, campos = {}) => ({
  quando, escuta: 'primeira', modo: 'fala', resolveu: true, apoio: false,
  estrategia: false, copia: false, ...campos
});
const salvar = (dados, c, d, campos) => registrar(dados, c, evidencia(dia(d, 12), campos));
const resumo = (dados, d, cenas = catalogo) => resumir(dados, cenas, 'combinar', dia(d, 23));

test('recomenda começar sem sessão ou escolher uma habilidade do interesse', () => {
  const semDados = () => recomendar(undefined, catalogo, dia(1));
  assert.doesNotThrow(semDados);
  assert.deepEqual(semDados(), {
    cena: base, motivo: 'Comece por esta conversa e tente confirmar o combinado.', retomar: false
  });
  const escolha = recomendar({ preferencias: { interesse: 'comprar' } }, catalogo, dia(1));
  assert.equal(escolha.cena, compras);
  assert.match(escolha.motivo, /você escolheu/);
  assert.equal(recomendar({ preferencias: { interesse: 'outro' } }, catalogo, dia(1)).cena, base);
  const semCenas = () => recomendar({}, [], dia(1));
  assert.doesNotThrow(semCenas);
  assert.deepEqual(semCenas(), {
    cena: null, motivo: 'Nenhuma conversa está disponível agora.', retomar: false
  });
  const semProgresso = () => resumir(undefined, catalogo, 'comprar', dia(1));
  assert.doesNotThrow(semProgresso);
  assert.deepEqual(semProgresso(), {
    escuta: null, interacao: null, autonomia: false, orientacao: 'Comece por uma conversa desta habilidade.', total: 0
  });
});

test('o convite da cena aparece só quando a conversa abre uma habilidade', () => {
  const comConvite = cena('base', 'base', 'combinar', { convite: 'Vamos combinar um horário?' });
  const cenas = [comConvite, mudanca];
  assert.deepEqual(recomendar({}, cenas, dia(1)), {
    cena: comConvite, motivo: 'Vamos combinar um horário?', retomar: false
  });
  const outros = [
    recomendar({ preferencias: { interesse: 'combinar' } }, cenas, dia(1)),
    recomendar({ pendentes: { base: { etapa: 'virada', quando: dia(1) } } }, cenas, dia(1)),
    recomendar(salvar({}, comConvite, 1), [comConvite], dia(20)),
    recomendar(salvar({}, comConvite, 1), [comConvite], dia(1, 23))
  ];
  assert.deepEqual(outros.map(item => item.cena), Array(4).fill(comConvite));
  for (const { motivo } of outros) assert.doesNotMatch(motivo, /Vamos combinar/);
});

test('retoma pelo ponto mais recente e ignora sugestões inexistentes', () => {
  const dados = { pendentes: {
    base: Object.freeze({ etapa: 'abertura', quando: dia(2) }),
    mudanca: Object.freeze({ etapa: 'virada', quando: dia(3) }),
    compras: Object.freeze({ etapa: 'confirmacao', quando: dia(1) }),
    ausente: Object.freeze({ etapa: 'abertura', quando: dia(4) })
  } };
  const pendentes = Object.freeze(dados.pendentes);
  const escolha = recomendar(Object.freeze(dados), catalogo, dia(10));
  assert.equal(escolha.cena, mudanca);
  assert.equal(escolha.retomar, true);
  assert.match(escolha.motivo, /mudança/);
  assert.match(recomendar({ pendentes: { compras: pendentes.compras } }, catalogo, dia(10)).motivo, /confirmação/);
  assert.match(recomendar({ pendentes: { base: pendentes.base } }, catalogo, dia(10)).motivo, /primeira resposta/);
  assert.equal(recomendar({ pendentes: { base: { quando: dia(4) } } }, catalogo, dia(10)).retomar, false);

  const alterado = salvar(dados, compras, 10);
  assert.equal(alterado.pendentes.compras, undefined);
  assert.equal(alterado.pendentes.base, pendentes.base);
  assert.equal(alterado.pendentes.mudanca, pendentes.mudanca);
  assert.equal(dados.pendentes, pendentes);
});

test('separa escuta e interação e não alonga a revisão com prática antecipada ou no mesmo dia', () => {
  let dados = salvar({}, base, 1, { escuta: 'repetida', estrategia: true });
  assert.equal(resumo(dados, 1).escuta, dia(2));
  assert.equal(resumo(dados, 1).interacao, dia(4));
  assert.equal(dados.progresso[0].estrategia, true);

  dados = registrar(dados, base, evidencia(dia(1, 14)));
  assert.equal(resumo(dados, 1).escuta, dia(2));
  assert.equal(resumo(dados, 1).interacao, dia(4));
  assert.equal(resumo(dados, 1).total, 2);
  assert.equal(recomendar(dados, catalogo, dia(2)).cena, base);

  dados = salvar(dados, base, 2);
  assert.equal(resumo(dados, 2).escuta, dia(5));
  assert.equal(resumo(dados, 2).interacao, dia(4));
  assert.equal(recomendar(dados, catalogo, dia(3)).cena, compras);
  assert.equal(recomendar(dados, catalogo, dia(4)).cena, transferencia);
});

test('intervalos independentes assumem 3, 7 e 14 dias e apoio volta a um dia no eixo afetado', () => {
  let dados = salvar({}, base, 1);
  assert.equal(resumo(dados, 1).escuta, dia(4));
  assert.equal(resumo(dados, 1).interacao, dia(4));

  dados = salvar(dados, transferencia, 4, { escuta: 'texto' });
  assert.equal(resumo(dados, 4).escuta, dia(5));
  assert.equal(resumo(dados, 4).interacao, dia(11));
  assert.equal(resumo(dados, 4).autonomia, true);

  dados = salvar(dados, reserva, 11);
  assert.equal(resumo(dados, 11).escuta, dia(14));
  assert.equal(resumo(dados, 11).interacao, dia(25));
  dados = salvar(dados, mudanca, 25, { apoio: true });
  assert.equal(resumo(dados, 25).escuta, dia(32));
  assert.equal(resumo(dados, 25).interacao, dia(26));
  assert.equal(resumo(dados, 25).autonomia, true);
});

test('uma nova revisão independente depois de 14 dias mantém intervalo de 14 dias', () => {
  let dados = salvar({}, base, 1);
  for (const d of [4, 11, 25]) dados = salvar(dados, base, d);
  assert.equal(resumo(dados, 25).escuta, dia(39));
  assert.equal(resumo(dados, 25).interacao, dia(39));
  assert.equal(resumo(dados, 25).autonomia, false);
});

test('falha técnica deixa os eixos sem avaliação e preserva datas e autonomia conquistadas', () => {
  const primeiraFalha = salvar({}, base, 1, { escuta: 'falha', modo: 'ensaio', resolveu: false });
  assert.equal(resumo(primeiraFalha, 1).escuta, null);
  assert.equal(resumo(primeiraFalha, 1).interacao, null);
  let dados = salvar({}, base, 1);
  const falhaConvincente = salvar(dados, transferencia, 4, { escuta: 'falha' });
  assert.equal(resumo(falhaConvincente, 4).autonomia, false);
  assert.equal(resumo(falhaConvincente, 4).interacao, dia(4));

  dados = salvar(dados, transferencia, 4);
  dados = salvar(dados, reserva, 7, { escuta: 'falha', modo: 'editada', resolveu: false });
  assert.equal(resumo(dados, 7).escuta, dia(11));
  assert.equal(resumo(dados, 7).interacao, dia(11));
  assert.equal(resumo(dados, 7).autonomia, true);
});

for (const [nome, atributos] of Object.entries({
  editada: { modo: 'editada' },
  escrita: { modo: 'escrita' },
  ensaio: { modo: 'ensaio' },
  apoio: { apoio: true },
  cópia: { copia: true },
  incompleta: { resolveu: false }
})) {
  test(`uma resposta ${nome} pede revisão da interação e nunca comprova fala autônoma`, () => {
    const partida = salvar({}, base, 1);
    const dados = salvar(partida, transferencia, 4, atributos);
    assert.equal(resumo(dados, 4).escuta, dia(11));
    assert.equal(resumo(dados, 4).interacao, dia(5));
    assert.equal(resumo(dados, 4).autonomia, false);
    const primeiraComApoio = salvar({}, base, 1, atributos);
    const depois = salvar(primeiraComApoio, transferencia, 4);
    assert.equal(resumo(depois, 4).autonomia, false);
  });
}

test('a revisão só comprova transferência de uma fala anterior em outro contexto inédito na data devida', () => {
  const partida = salvar({}, base, 1);
  assert.equal(resumo(salvar(partida, transferencia, 3), 3).autonomia, false);
  assert.equal(resumo(salvar(partida, transferencia, 4, { inedita: false }), 4).autonomia, false);
  assert.equal(resumo(salvar(partida, base, 4, { inedita: true }), 4).autonomia, false);
  assert.equal(resumo(salvar(partida, transferencia, 4), 4).autonomia, true);

  const apresentadaAntes = salvar(partida, transferencia, 3, { apoio: true });
  const reaberta = salvar(apresentadaAntes, transferencia, 4, { inedita: true });
  assert.equal(reaberta.progresso.at(-1).inedita, false);
  assert.equal(resumo(reaberta, 4).autonomia, false);
});

test('um novo ID não cria outro contexto da mesma família e uma versão revisada é inédita', () => {
  const original = cena('original', 'base', 'combinar', { familia: 'cafe' });
  const variante = cena('variante', 'transferencia', 'combinar', { familia: 'cafe' });
  const versaoNova = { ...original, versao: 2 };
  const partida = salvar({}, original, 1);
  assert.equal(inedita(partida, original), false);
  assert.equal(inedita(partida, variante, [original, variante]), false);
  assert.equal(inedita(partida, versaoNova), true);
  assert.equal(resumo(salvar(partida, variante, 4, { inedita: true }), 4, [original, variante]).autonomia, false);
  assert.equal(resumo(salvar(partida, versaoNova, 4), 4, [versaoNova]).autonomia, false);
  assert.equal(recomendar(partida, [original, variante, reserva], dia(4)).cena, reserva);
  assert.equal(recomendar(partida, [versaoNova, reserva], dia(4)).cena, reserva);
});

test('a novidade é capturada antes de abrir e a retomada preserva o valor salvo', () => {
  const dados = { pendentes: { transferencia: { etapa: 'confirmacao', quando: dia(4), inedita: true } } };
  assert.equal(inedita(dados, transferencia), false);
  assert.equal(salvar(dados, transferencia, 4).progresso[0].inedita, true);
  const revanche = { pendentes: { transferencia: { etapa: 'confirmacao', quando: dia(4), inedita: false } } };
  assert.equal(salvar(revanche, transferencia, 4, { inedita: true }).progresso[0].inedita, false);
  assert.equal(salvar({}, transferencia, 4, { inedita: false }).progresso[0].inedita, false);
});

test('uma pendência indica exposição pela família e pela versão', () => {
  const variante = cena('variante', 'transferencia', 'combinar', { familia: transferencia.id });
  const varianteV2 = { ...variante, versao: 2 };
  const cenas = [transferencia, variante, reserva];

  for (const campos of [{}, { versao: 1 }]) {
    const dados = { pendentes: { transferencia: { etapa: 'abertura', quando: dia(1), ...campos } } };
    assert.equal(inedita(dados, variante, cenas), false);
    assert.equal(inedita(dados, varianteV2, cenas), true);
    assert.equal(inedita(dados, reserva, cenas), true);
  }
  const v2 = { pendentes: { transferencia: { etapa: 'abertura', quando: dia(1), versao: 2 } } };
  assert.equal(inedita(v2, variante, cenas), true);
  assert.equal(inedita(v2, varianteV2, cenas), false);
});

test('uma pendência v1 só oferece retomada no catálogo v1', () => {
  const transferenciaV2 = { ...transferencia, versao: 2 };
  const partida = salvar({}, base, 1);
  for (const campos of [{}, { versao: 1 }]) {
    const ponto = { etapa: 'confirmacao', quando: dia(3), inedita: true, ...campos };
    const dados = { ...partida, pendentes: { transferencia: ponto } };

    const retomada = recomendar(dados, [base, transferencia, reserva], dia(4));
    assert.equal(retomada.cena, transferencia);
    assert.equal(retomada.retomar, true);
    assert.match(retomada.motivo, /confirmação/);

    const revisao = recomendar(dados, [base, transferenciaV2, reserva], dia(4));
    assert.equal(revisao.retomar, false);
    assert.equal(revisao.cena, transferenciaV2);
    assert.match(revisao.motivo, /outra situação/);
  }
});

test('uma pendência de outra versão é preservada e não comprova autonomia', () => {
  const transferenciaV2 = { ...transferencia, versao: 2 };
  const partida = salvar({}, base, 1);

  for (const [cenaAtual, campos] of [
    [transferenciaV2, {}], [transferenciaV2, { versao: 1 }], [transferencia, { versao: 2 }]
  ]) {
    const ponto = Object.freeze({ etapa: 'confirmacao', quando: dia(3), inedita: true, ...campos });
    const pendentes = Object.freeze({ transferencia: ponto });
    const dados = Object.freeze({ ...partida, pendentes });
    const cenas = [base, cenaAtual, reserva];
    const tentativa = evidencia(dia(4, 12), { inedita: false });

    const resultado = registrar(dados, cenaAtual, tentativa, cenas);
    assert.deepEqual(resultado.progresso.at(-1), { ...tentativa, id: cenaAtual.id, versao: cenaAtual.versao });
    assert.equal(resultado.pendentes.transferencia, ponto);
    assert.equal(dados.pendentes, pendentes);
    assert.equal(resumo(resultado, 4, cenas).autonomia, false);
  }
});

test('uma pendência v2 preserva a novidade e é concluída na v2', () => {
  const transferenciaV2 = { ...transferencia, versao: 2 };
  const dados = { pendentes: { transferencia: {
    etapa: 'confirmacao', quando: dia(4), inedita: true, versao: 2
  } } };

  const retomada = recomendar(dados, [transferenciaV2], dia(4));
  assert.equal(retomada.retomar, true);
  assert.match(retomada.motivo, /confirmação/);
  const resultado = salvar(dados, transferenciaV2, 4, { inedita: false });
  assert.equal(resultado.progresso[0].inedita, true);
  assert.equal(Object.hasOwn(resultado.pendentes, transferencia.id), false);
});

test('uma pendência vazia não indica exposição nem impede o registro', () => {
  const dados = { pendentes: { base: null } };
  assert.doesNotThrow(() => assert.equal(inedita(dados, base), true));
  assert.equal(recomendar(dados, [base], dia(1)).retomar, false);
  assert.doesNotThrow(() => assert.equal(salvar(dados, base, 1).progresso[0].inedita, true));
});

test('escolhe a revisão vencida mais antiga antes de considerar o interesse', () => {
  let dados = salvar({}, compras, 1);
  dados = salvar(dados, base, 2, { escuta: 'repetida' });
  dados.preferencias = { interesse: 'comprar' };
  assert.equal(recomendar(dados, catalogo, dia(3) - 1).cena, compras);
  const escolha = recomendar(dados, catalogo, dia(4));
  assert.equal(escolha.cena, base);
  assert.equal(escolha.retomar, false);
  assert.match(escolha.motivo, /já chegou.*escuta/i);

  const falaMaisAntiga = salvar({}, base, 2, { apoio: true });
  assert.match(recomendar(falaMaisAntiga, catalogo, dia(3)).motivo, /já chegou.*combinado/i);
});

test('modelo já visto leva à reserva; depois de esgotar as cenas, orienta manutenção', () => {
  const partida = salvar({}, base, 1);
  const modeloAberto = salvar(partida, transferencia, 2, { apoio: true, resolveu: false });
  assert.equal(inedita(modeloAberto, transferencia), false);
  assert.equal(recomendar(modeloAberto, catalogo, dia(4)).cena, reserva);
  let dados = salvar(modeloAberto, reserva, 3, { apoio: true, resolveu: false });
  assert.equal(recomendar(dados, catalogo, dia(4)).cena, mudanca);
  dados = salvar(dados, mudanca, 3, { apoio: true, resolveu: false });
  const escolha = recomendar(dados, catalogo, dia(4));
  assert.equal(escolha.cena, mudanca);
  assert.match(escolha.motivo, /Falta experimentar em outra situação/);
  assert.match(resumo(dados, 4).orientacao, /Falta experimentar em outra situação/);

  const manutencao = recomendar(partida, [base], dia(2));
  assert.equal(manutencao.cena, base);
  assert.match(manutencao.motivo, /revisões estão em dia/);
});

test('o histórico legado não influi nas datas, no total ou na recomendação', () => {
  const dados = {
    legado: { importado: true, tentativas: [
      { id: base.id, quando: dia(1), rever: dia(4), escuta: true, fala: 2, dias: 3 }
    ] }
  };
  assert.equal(inedita(dados, base), true);
  assert.equal(resumo(dados, 10).total, 0);
  assert.equal(resumo(dados, 10).autonomia, false);
  assert.equal(resumo(dados, 10).escuta, null);
  assert.equal(recomendar(dados, catalogo, dia(10)).cena, base);
});

test('recomenda a mudança de uma habilidade escolhida com as revisões em dia', () => {
  const dados = { ...salvar({}, base, 1), preferencias: { interesse: 'combinar' } };
  assert.equal(recomendar(dados, catalogo, dia(2)).cena, mudanca);
  const conhecidas = salvar(dados, mudanca, 2);
  assert.equal(recomendar(conhecidas, catalogo, dia(3)).cena, compras);
});

test('ignora registros sem cena, inválidos ou futuros e organiza evidências por data', () => {
  const partida = salvar({}, base, 1);
  const segunda = salvar(partida, transferencia, 4);
  const primeira = segunda.progresso[0];
  const posterior = segunda.progresso[1];
  const dados = Object.freeze({ progresso: Object.freeze([
    Object.freeze(posterior),
    Object.freeze(primeira),
    Object.freeze({ ...primeira, quando: dia(50) }),
    Object.freeze({ ...primeira, quando: -1 }),
    Object.freeze({ ...primeira, id: 'fora-do-catalogo' }),
    Object.freeze({ ...primeira, id: compras.id }),
    null
  ]) });
  assert.equal(resumo(dados, 4).total, 2);
  assert.equal(resumo(dados, 4).autonomia, true);
  assert.equal(resumo(dados, 4).escuta, dia(11));
  assert.equal(resumir(dados, catalogo, 'combinar', posterior.quando).total, 2);
  assert.equal(dados.progresso[0], posterior);
});

test('data local cruza o mês à meia-noite em São Paulo e o horário de verão em Nova York', () => {
  const fuso = process.env.TZ;
  try {
    for (const [zona, ano, mes, diaAnterior, mesDevido, diaDevido] of [
      ['America/Sao_Paulo', 2026, 11, 30, 0, 2],
      ['America/New_York', 2026, 2, 6, 2, 9],
      ['America/New_York', 2026, 9, 30, 10, 2],
      ['America/Sao_Paulo', 2018, 10, 4, 10, 7]
    ]) {
      process.env.TZ = zona;
      const quando = new Date(ano, mes, diaAnterior, 23, 59).getTime();
      const vencimento = new Date(ano + Number(mes === 11 && mesDevido === 0), mesDevido, diaDevido).getTime();
      const dados = registrar({}, base, evidencia(quando));
      const antes = vencimento - 1;
      assert.equal(resumir(dados, catalogo, 'combinar', antes).escuta, vencimento, zona);
      assert.equal(resumir(dados, catalogo, 'combinar', antes).interacao, vencimento, zona);
      assert.equal(recomendar(dados, catalogo, antes).cena, compras, zona);
      assert.equal(recomendar(dados, catalogo, vencimento).cena, transferencia, zona);
    }
  } finally {
    if (fuso === undefined) delete process.env.TZ;
    else process.env.TZ = fuso;
  }
});

test('registrar preserva preferências e caderno, guarda só os campos contratados e é idempotente', () => {
  const preferencias = Object.freeze({ interesse: 'combinar' });
  const frases = Object.freeze([Object.freeze({ id: 'sintetica', en: 'Yes', pt: 'Sim', origem: 'cena' })]);
  const dados = Object.freeze({ preferencias, frases, progresso: Object.freeze([]) });
  const tentativa = Object.freeze(evidencia(dia(1), {
    id: 'adulterado', versao: 99, transcricao: 'frase de teste', resposta: 'texto de teste'
  }));
  const resultado = registrar(dados, base, tentativa);
  assert.equal(resultado.preferencias, preferencias);
  assert.equal(resultado.frases, frases);
  assert.deepEqual(resultado.progresso, [{
    id: base.id, versao: 1, quando: dia(1), escuta: 'primeira', modo: 'fala',
    resolveu: true, apoio: false, estrategia: false, copia: false, inedita: true
  }]);
  assert.deepEqual(dados.progresso, []);
  assert.equal(registrar(resultado, base, tentativa), resultado);
  const novaVersao = registrar(resultado, { ...base, versao: 2 }, tentativa);
  assert.equal(novaVersao.progresso.length, 2);
  assert.equal(novaVersao.progresso[1].versao, 2);
  assert.equal(registrar(novaVersao, compras, tentativa).progresso.length, 3);
});

test('um registro atrasado ou duplicado não encerra a pendência de uma tentativa mais nova', () => {
  const resultado = salvar({}, base, 1);
  const pendencia = Object.freeze({ etapa: 'abertura', quando: dia(3), inedita: false });
  const dados = Object.freeze({
    ...resultado, progresso: Object.freeze(resultado.progresso), pendentes: Object.freeze({ base: pendencia })
  });
  assert.equal(salvar(dados, base, 1), dados);
  const comAtraso = salvar(dados, base, 2);
  assert.equal(comAtraso.progresso.length, 2);
  assert.equal(comAtraso.pendentes.base, pendencia);
});

test('registra 512 evidências sem descarte e sinaliza a próxima antes de remover uma pendência', () => {
  const quando = dia(1);
  const registros = Array.from({ length: 511 }, (_, n) => Object.freeze({
    ...evidencia(quando + n), id: base.id, versao: base.versao, inedita: n === 0
  }));
  const dados = Object.freeze({ progresso: Object.freeze(registros) });
  const gravarUltima = () => salvar(dados, base, 2);
  assert.doesNotThrow(gravarUltima);
  const ateLimite = gravarUltima();
  assert.equal(ateLimite.progresso.length, 512);
  assert.equal(ateLimite.progresso[0], registros[0]);
  const cheia = Object.freeze({ ...ateLimite, pendentes: Object.freeze({ base: Object.freeze({
    etapa: 'confirmacao', quando: dia(3)
  }) }) });
  assert.equal(salvar(cheia, base, 2), cheia);
  assert.throws(() => salvar(cheia, base, 3), { name: 'RangeError', message: /histórico chegou ao limite/ });
  assert.equal(cheia.progresso.length, 512);
  assert.equal(cheia.pendentes.base.etapa, 'confirmacao');
});

test('mede o envelope PUT em bytes UTF-8, aceita 128 KiB e recusa um byte a mais', () => {
  const tentativa = evidencia(dia(1), { modo: 'ensaio', ensaiou: false, resolveu: false });
  const registro = registrar({}, base, tentativa).progresso[0];
  const grande = '漢'.repeat(400);
  const frases = Array.from({ length: 53 }, (_, n) => Object.freeze({
    id: String(n), en: grande, pt: grande, origem: 'cena'
  }));
  Object.freeze(frases);
  const dados = { frases, tema: '', progresso: [], pendentes: {
    base: { etapa: 'confirmacao', quando: dia(1), inedita: true }
  } };
  const tamanho = tema => Buffer.byteLength(JSON.stringify({
    conta: 'c'.repeat(64), revisao: Number.MAX_SAFE_INTEGER - 1, operacao: '12345678-1234-4234-8234-123456789abc',
    dados: { ...dados, progresso: [registro], pendentes: {}, tema }
  }));
  const bytesLivres = 128 * 1024 - tamanho('');
  assert.ok(bytesLivres > 0 && bytesLivres < 1200);
  const tema = '漢'.repeat(Math.floor(bytesLivres / 3)) + 'a'.repeat(bytesLivres % 3);
  assert.ok(tema.length <= 399);
  assert.equal(tamanho(tema), 128 * 1024);
  const gravarNoLimite = () => registrar({ ...dados, tema }, base, tentativa);
  assert.doesNotThrow(gravarNoLimite);
  assert.equal(gravarNoLimite().tema, tema);
  const excede = Object.freeze({ ...dados, tema: tema + 'a' });
  assert.throws(() => registrar(excede, base, tentativa), { name: 'RangeError', message: /armazenamento/ });
  assert.equal(excede.pendentes.base.etapa, 'confirmacao');
  assert.deepEqual(excede.progresso, []);
});

test('registro incompleto ou com categorias desconhecidas não apaga o ponto salvo', () => {
  const ponto = Object.freeze({ etapa: 'virada', quando: dia(1) });
  const dados = Object.freeze({ pendentes: Object.freeze({ base: ponto }) });
  for (const campo of [
    { quando: -1 }, { quando: 8.64e15 }, { quando: NaN }, { quando: 1.5 },
    { escuta: 'desconhecida' }, { modo: 'texto' }, { apoio: undefined }, { copia: 'não' }
  ]) {
    assert.throws(() => salvar(dados, base, 1, campo), { name: 'TypeError' });
    assert.equal(dados.pendentes.base, ponto);
  }
});

test('familiaridade e ajuste por apoio ficam limitados ao contexto e ao eixo praticado', () => {
  const pendentes = { compras: { etapa: 'abertura', quando: dia(1) } };
  assert.equal(inedita({ pendentes }, base), true);
  const partida = salvar({}, base, 1);
  const apoiada = salvar(partida, base, 2, { escuta: 'praticar', apoio: true });
  assert.equal(resumo(apoiada, 2).escuta, dia(3));
  assert.equal(resumo(apoiada, 2).interacao, dia(3));
  assert.match(resumo(apoiada, 2).orientacao, /entender a informação/);
});

test('um eixo sem avaliação não aparece como revisão devida nem como orientação', () => {
  const apenasInteracao = salvar({}, base, 1, { escuta: 'pendente' });
  const primeira = resumo(apenasInteracao, 2);
  assert.equal(primeira.escuta, null);
  assert.match(primeira.orientacao, /Na revisão.*outra situação/);
  assert.doesNotMatch(recomendar(apenasInteracao, catalogo, dia(4)).motivo, /repetir ou ler/);
  assert.equal(recomendar(apenasInteracao, catalogo, dia(2)).cena, compras);

  const apenasEscuta = { progresso: [{
    id: base.id, versao: 1, quando: dia(1), escuta: 'primeira'
  }] };
  assert.equal(resumo(apenasEscuta, 1).interacao, null);
  assert.match(resumo(apenasEscuta, 1).orientacao, /entender a informação/);
  assert.doesNotMatch(recomendar(apenasEscuta, catalogo, dia(4)).motivo, /confirme o combinado/);
  assert.equal(recomendar(apenasEscuta, catalogo, dia(2)).cena, compras);
});

test('respostas assistidas, ensaio e calendário recebem orientações diferentes', () => {
  const apoiada = salvar({}, base, 1, { escuta: 'pendente', apoio: true });
  assert.match(resumo(apoiada, 1).orientacao, /antes de abrir o exemplo/);
  assert.equal(recomendar(apoiada, catalogo, dia(2)).cena, base);

  const ensaio = salvar({}, base, 1, { modo: 'ensaio', resolveu: false });
  assert.match(resumo(ensaio, 1).orientacao, /Você praticou em voz alta/);

  const partida = salvar({}, base, 1);
  const pratica = salvar(partida, base, 2, { apoio: true });
  assert.match(resumo(pratica, 2).orientacao, /Na revisão.*outra situação/);
  assert.match(resumo(pratica, 3).orientacao, /antes de abrir o exemplo/);
  assert.doesNotMatch(recomendar(pratica, catalogo, dia(3)).motivo, /repetir ou ler/);
  assert.match(recomendar(partida, catalogo, dia(4)).motivo, /repetir ou ler/);
});

test('distingue conversa sem confirmação de ensaio explícito e legado, com o mesmo calendário', () => {
  const campos = { modo: 'ensaio', resolveu: false };
  const semConfirmacao = salvar({}, base, 1, { ...campos, ensaiou: false });
  const ensaio = salvar({}, base, 1, { ...campos, ensaiou: true });
  const legado = salvar({}, base, 1, campos);
  assert.equal(semConfirmacao.progresso[0].ensaiou, false);
  assert.equal(ensaio.progresso[0].ensaiou, true);
  assert.equal(Object.hasOwn(legado.progresso[0], 'ensaiou'), false);
  assert.deepEqual(resumo(semConfirmacao, 1), {
    escuta: dia(4), interacao: dia(2), autonomia: false, total: 1,
    orientacao: 'A conversa ficou sem confirmação. Tente confirmar uma resposta em outra conversa.'
  });
  assert.match(resumo(ensaio, 1).orientacao, /^Você praticou em voz alta\./);
  assert.deepEqual(resumo(legado, 1), resumo(ensaio, 1));
  assert.deepEqual(recomendar(semConfirmacao, catalogo, dia(2)), recomendar(legado, catalogo, dia(2)));

  for (const ensaiou of [null, 1, 'true', {}]) {
    assert.throws(() => salvar({}, base, 1, { ...campos, ensaiou }), TypeError);
  }
});

test('orienta a próxima revisão quando escuta e conversa foram confirmadas de forma independente', () => {
  const dados = salvar({}, base, 1);
  const estado = resumo(dados, 1);
  assert.deepEqual(estado, {
    escuta: dia(4), interacao: dia(4), autonomia: false, total: 1,
    orientacao: 'Na próxima revisão, tente de novo entender de primeira e confirmar o combinado.'
  });
  const escutaRepetida = salvar({}, base, 1, { escuta: 'repetida' });
  const falaApoiada = salvar({}, base, 1, { apoio: true });
  assert.match(resumo(escutaRepetida, 1).orientacao, /entender a informação/);
  assert.match(resumo(falaApoiada, 1).orientacao, /antes de abrir o exemplo/);
  assert.equal(recomendar(dados, catalogo, dia(4)).cena, transferencia);
});

test('nova versão de outra família pode comprovar transferência, modelo da mesma versão impede', () => {
  let dados = salvar({}, base, 1);
  dados = salvar(dados, transferencia, 2, { apoio: true, resolveu: false });
  const v2 = { ...transferencia, versao: 2 };
  const outroCatalogo = [base, v2, reserva];
  const mesmasEvidencias = { progresso: [...dados.progresso, {
    ...evidencia(dia(3, 12), { inedita: true }), id: transferencia.id, versao: 1
  }] };
  assert.equal(resumo(mesmasEvidencias, 3, outroCatalogo).autonomia, false);
  assert.equal(resumo(salvar(dados, v2, 3), 3, outroCatalogo).autonomia, true);
});

test('mudança de versão do mesmo contexto não substitui uma situação diferente', () => {
  const dados = salvar({}, base, 1);
  const baseV2 = { ...base, tipo: 'transferencia', versao: 2 };
  assert.equal(recomendar(dados, [baseV2, reserva], dia(4)).cena, reserva);
  assert.match(recomendar(dados, [baseV2], dia(3)).motivo, /Falta experimentar em outra situação/);
  assert.match(resumo(dados, 3, [baseV2]).orientacao, /Falta experimentar em outra situação/);
});

test('quando a autonomia já foi demonstrada a manutenção orienta praticar sem anunciar falta de contexto', () => {
  const partida = salvar({}, base, 1);
  const dados = salvar(partida, transferencia, 4);
  const cenas = [base, transferencia];
  assert.doesNotMatch(resumo(dados, 5, cenas).orientacao, /Falta experimentar/);
  assert.doesNotMatch(recomendar(dados, cenas, dia(5)).motivo, /Falta experimentar/);
  assert.doesNotMatch(recomendar(dados, cenas, dia(11)).motivo, /Falta experimentar/);

  const comApoio = salvar(dados, base, 5, { apoio: true });
  assert.match(resumo(comApoio, 5, cenas).orientacao, /antes de abrir o exemplo/);
});

test('uma pendência herdada ou com data inválida não é retomada', () => {
  const ponto = { etapa: 'virada', quando: dia(1) };
  assert.equal(recomendar({ pendentes: Object.create({ base: ponto }) }, catalogo, dia(1)).retomar, false);
  assert.equal(recomendar({ pendentes: { base: { ...ponto, quando: -1 } } }, catalogo, dia(1)).retomar, false);
});

test('a ordem do catálogo e a familiaridade definem a primeira sugestão sem avaliações disponíveis', () => {
  assert.equal(recomendar({}, [reserva, base], dia(1)).cena, base);
  const futuro = salvar({}, transferencia, 2);
  assert.equal(recomendar(futuro, [transferencia, reserva], dia(1)).cena, reserva);
  assert.equal(recomendar(futuro, [transferencia], dia(1)).cena, transferencia);
});

test('manutenção revisita a última cena e informa quando todo o catálogo já foi visto', () => {
  const partida = salvar({}, base, 1);
  const dados = salvar(partida, transferencia, 2);
  const escolha = recomendar(dados, [base, transferencia], dia(3));
  assert.equal(escolha.cena, transferencia);
  assert.match(escolha.motivo, /Falta experimentar em outra situação/);
});

test('pendência antiga sem metadados modernos pode ser concluída sem ganhar novidade', () => {
  const dados = { pendentes: { base: { etapa: 'confirmacao' } } };
  const resultado = salvar(dados, base, 1);
  assert.equal(resultado.pendentes.base, undefined);
  assert.equal(resultado.progresso[0].inedita, false);
});

const falarNaRevisao = 'Com o combinado confirmado, na próxima revisão tente responder falando.';
const falarSemEditar = 'Com o combinado confirmado, na próxima revisão tente falar sem editar a transcrição.';
const orientacaoDeSempre = 'Dê a informação principal e confirme o combinado antes de abrir o exemplo.';

test('resolver por escrito, sem ajuda nem cópia, reconhece o combinado e propõe falar', () => {
  for (const escuta of ['primeira', 'pendente', 'falha']) {
    const dados = salvar({}, base, 1, { modo: 'escrita', escuta });
    assert.equal(resumo(dados, 1).orientacao, falarNaRevisao, escuta);
  }
});

test('falar e editar a transcrição, sem ajuda nem cópia, propõe falar sem editar', () => {
  const dados = salvar({}, base, 1, { modo: 'editada' });
  assert.equal(resumo(dados, 1).orientacao, falarSemEditar);
});

test('pista, exemplo, cópia ou combinado em aberto mantêm a orientação de sempre', () => {
  for (const modo of ['escrita', 'editada']) {
    for (const campos of [{ apoio: true }, { copia: true }, { resolveu: false }]) {
      const dados = salvar({}, base, 1, { modo, ...campos });
      assert.equal(resumo(dados, 1).orientacao, orientacaoDeSempre, modo + JSON.stringify(campos));
    }
    // Um registro incompleto não prova que a pessoa dispensou a ajuda.
    const { progresso: [registro] } = salvar({}, base, 1, { modo });
    for (const campo of ['resolveu', 'apoio', 'copia']) {
      const { [campo]: _, ...incompleto } = registro;
      assert.equal(resumo({ progresso: [incompleto] }, 1).orientacao, orientacaoDeSempre, modo + ' sem ' + campo);
    }
  }
  const falada = salvar({}, base, 1, { escuta: 'pendente' });
  assert.equal(resumo(falada, 4).orientacao, orientacaoDeSempre);
  // A conta aceita um registro sem o modo da resposta.
  const { progresso: [{ modo: _, ...semModo }] } = salvar({}, base, 1, { modo: 'escrita', escuta: 'pendente' });
  assert.equal(resumo({ progresso: [semModo] }, 1).orientacao, orientacaoDeSempre);
});

test('o convite para falar não muda a próxima conversa, as datas nem a autonomia', () => {
  for (const modo of ['escrita', 'editada']) {
    const dados = salvar({}, base, 1, { modo });
    const { orientacao, ...agenda } = resumo(dados, 1);
    assert.deepEqual(agenda, { escuta: dia(4), interacao: dia(2), autonomia: false, total: 1 }, modo);
    assert.deepEqual(recomendar(dados, catalogo, dia(2)), {
      cena: base, motivo: 'Já chegou o dia de revisar a conversa. ' + orientacaoDeSempre, retomar: false
    }, modo);
  }
});

test('escuta devida, outra situação e catálogo esgotado continuam antes do convite para falar', () => {
  for (const modo of ['escrita', 'editada']) {
    const repetida = salvar({}, base, 1, { modo, escuta: 'repetida' });
    assert.equal(resumo(repetida, 1).orientacao, 'Tente entender a informação principal antes de repetir ou ler.');
    const depoisDeFalar = salvar(salvar({}, base, 1), base, 2, { modo });
    assert.equal(resumo(depoisDeFalar, 2).orientacao, 'Na revisão, tente confirmar o combinado em outra situação.');
    const unica = salvar({}, base, 1, { modo });
    assert.equal(resumo(unica, 1, [base]).orientacao,
      'Falta experimentar em outra situação. Continue praticando em uma conversa conhecida.');
  }
});

const cafe = cena('cafe', 'base', 'combinar', { titulo: 'Vamos tomar um café?' });
const parque = cena('parque', 'mudanca', 'combinar', { titulo: 'Caminhada no parque' });
const trem = cena('trem', 'base', 'transporte', { titulo: 'Uma passagem de trem' });
const doPlano = Object.freeze([cafe, parque, trem]);
// Sem campos, a conversa foi independente e revisa em 3 dias. Com `apoio`, no dia seguinte.
const feito = (c, quando, campos) => Object.freeze({ id: c.id, versao: 1, ...evidencia(quando, campos) });
const semData = { escuta: 'falha' };
const ajuda = { apoio: true };
const lembranca = (c, passados, faltam = null) => ({ titulo: c.titulo, passados, faltam });
const lembrado = (progresso, agora, dados = {}) =>
  lembrar(Object.freeze({ ...dados, progresso: Object.freeze(progresso) }), doPlano, agora);

for (const [situacao, progresso, agora, esperado, dados] of [
  ['nenhuma conversa concluída', [], dia(10), null,
    { pendentes: { cafe: { etapa: 'virada', quando: dia(9) } }, legado: { tentativas: [{ id: 'cafe', quando: dia(9) }] } }],
  ['feita hoje, revisão amanhã', [feito(cafe, dia(10, 12), ajuda)], dia(10, 20), lembranca(cafe, 0, 1)],
  ['feita hoje, revisão em 3 dias', [feito(cafe, dia(10, 12))], dia(10, 20), lembranca(cafe, 0, 3)],
  ['feita ontem, revisão em 2 dias', [feito(cafe, dia(10, 12))], dia(11, 8), lembranca(cafe, 1, 2)],
  ['feita ontem, revisão hoje', [feito(cafe, dia(10, 12), ajuda)], dia(11, 8), lembranca(cafe, 1)],
  // A segunda independente, já na data, alonga o intervalo para 7 dias.
  ['feita há 3 dias, revisão em 4 dias', [feito(cafe, dia(4, 12)), feito(cafe, dia(7, 12))], dia(10, 8),
    lembranca(cafe, 3, 4)],
  ['feita há 2 dias, revisão atrasada', [feito(cafe, dia(10, 12), ajuda)], dia(12, 8), null],
  ['feita há 3 dias, revisão hoje', [feito(cafe, dia(10, 12))], dia(13, 8), null],
  ['feita hoje, sem data de revisão', [feito(cafe, dia(10, 12), semData)], dia(10, 20), lembranca(cafe, 0)],
  ['feita ontem, sem data de revisão', [feito(cafe, dia(10, 12), semData)], dia(11, 8), lembranca(cafe, 1)],
  ['feita há 2 dias, sem data de revisão', [feito(cafe, dia(10, 12), semData)], dia(12, 8), null],
  ['feita hoje, com revisão devida hoje em outra habilidade',
    [feito(trem, dia(9, 12), ajuda), feito(cafe, dia(10, 12))], dia(10, 20), lembranca(cafe, 0)],
  ['feita ontem, com revisão atrasada em outra habilidade',
    [feito(trem, dia(7, 12), ajuda), feito(cafe, dia(10, 12))], dia(11, 8), lembranca(cafe, 1)],
  ['feita há 2 dias, com revisão devida em outra habilidade',
    [feito(trem, dia(7, 12), ajuda), feito(cafe, dia(10, 12))], dia(12, 8), null],
  // `parque` marcou a revisão da habilidade para o dia 12, e praticar antes dela não a adia.
  ['várias concluídas', [feito(trem, dia(8, 12)), feito(parque, dia(9, 12)), feito(cafe, dia(10, 12))], dia(10, 20),
    lembranca(cafe, 0, 2)],
  ['uma conversa pausada e outra concluída', [feito(cafe, dia(10, 12))], dia(11, 8), lembranca(cafe, 1, 2),
    { pendentes: { trem: { etapa: 'virada', quando: dia(11, 7) } } }],
  ['registro no futuro', [feito(cafe, dia(9, 12)), feito(parque, dia(10, 21))], dia(10, 20), lembranca(cafe, 1, 2)],
  ['cena fora do catálogo', [feito(cafe, dia(9, 12)), feito(base, dia(10, 12))], dia(10, 20), lembranca(cafe, 1, 2)]
]) {
  test(`a linha do plano segue a regra: ${situacao}`, () => {
    assert.deepEqual(lembrado(progresso, agora, dados), esperado);
  });
}

test('a linha do plano escolhe a conversa pela data do registro, não pela posição', () => {
  const antes = feito(parque, dia(9, 12));
  const depois = feito(cafe, dia(10, 12));
  for (const progresso of [[antes, depois], [depois, antes]]) {
    assert.equal(lembrado(progresso, dia(10, 20)).titulo, cafe.titulo);
  }
});

test('a linha do plano conta o registro gravado neste instante e passa por cima dos inválidos', () => {
  assert.deepEqual(lembrado([feito(cafe, dia(10, 12))], dia(10, 12)), lembranca(cafe, 0, 3));
  const invalidos = [null, feito(cafe, dia(9, 12)), feito(parque, dia(10, 12) + .5)];
  assert.deepEqual(lembrado(invalidos, dia(10, 20)), lembranca(cafe, 1, 2));
  assert.equal(lembrar(undefined, doPlano, dia(10)), null);
  assert.equal(lembrar({}, doPlano, dia(10)), null);
});

test('a linha do plano não deixa um registro no futuro mudar a data da revisão', () => {
  const progresso = [feito(cafe, dia(9, 12)), feito(parque, dia(10, 21), ajuda)];
  assert.deepEqual(lembrado(progresso, dia(10, 20)), lembranca(cafe, 1, 2));
});

test('a linha do plano mantém uma conversa antiga enquanto a revisão está por vir', () => {
  // Três conversas independentes, cada uma já na data, levam o intervalo a 14 dias.
  const progresso = [1, 4, 11].map(d => feito(cafe, dia(d, 12)));
  assert.deepEqual(lembrado(progresso, dia(21, 8)), lembranca(cafe, 10, 4));
});

test('a linha do plano usa a revisão mais próxima da habilidade da última conversa', () => {
  const agora = dia(10, 20);
  assert.equal(lembrado([feito(cafe, dia(10, 12), { escuta: 'repetida' })], agora).faltam, 1, 'escuta antes');
  assert.equal(lembrado([feito(cafe, dia(10, 12), ajuda)], agora).faltam, 1, 'conversa antes');
  const outraAntes = [feito(trem, dia(10, 8), ajuda), feito(cafe, dia(10, 12))];
  assert.deepEqual(lembrado(outraAntes, agora), lembranca(cafe, 0, 3));
  const outraDepois = [feito(trem, dia(10, 8)), feito(cafe, dia(10, 12), ajuda)];
  assert.deepEqual(lembrado(outraDepois, agora), lembranca(cafe, 0, 1));
});

test('a linha do plano conta o ensaio como conversa feita, com ou sem confirmação', () => {
  for (const ensaiou of [true, false]) {
    // A conversa guiada grava todo ensaio sem resolver.
    const ensaio = feito(cafe, dia(10, 12), { modo: 'ensaio', resolveu: false, ensaiou });
    assert.deepEqual(lembrado([ensaio], dia(10, 20)), lembranca(cafe, 0, 1));
  }
});

function noFuso(t, zona) {
  const fuso = process.env.TZ;
  t.after(() => {
    if (fuso === undefined) delete process.env.TZ;
    else process.env.TZ = fuso;
  });
  process.env.TZ = zona;
}

test('a linha do plano conta dias de meia-noite a meia-noite no fuso do aparelho', t => {
  noFuso(t, 'America/Sao_Paulo');
  // Às 23h em São Paulo o dia já virou em UTC, e até as 8h passam só 9 horas.
  assert.deepEqual(lembrado([feito(cafe, dia(10, 23))], dia(11, 8)), lembranca(cafe, 1, 2));
});

test('a linha do plano conta dias inteiros quando o horário de verão muda', t => {
  noFuso(t, 'America/New_York');
  const local = (mes, d) => new Date(2026, mes, d, 12).getTime();
  // Em 8 de março o dia tem 23 horas; em 1º de novembro, 25.
  const marco = [feito(cafe, local(2, 7))];
  assert.deepEqual(lembrado(marco, local(2, 7)), lembranca(cafe, 0, 3));
  assert.deepEqual(lembrado(marco, local(2, 9)), lembranca(cafe, 2, 1));
  assert.deepEqual(lembrado([feito(cafe, local(9, 31))], local(10, 2)), lembranca(cafe, 2, 1));
});

test('a linha do plano conta a revisão por dias na primeira hora de um dia de 25 horas', t => {
  noFuso(t, 'America/New_York');
  const progresso = [feito(cafe, new Date(2026, 9, 30, 12).getTime())];
  // À 0h30 de 1º de novembro faltam 24 h 30 min para o dia da revisão, que é o seguinte.
  const agora = new Date(2026, 10, 1, 0, 30).getTime();
  assert.deepEqual(lembrado(progresso, agora), lembranca(cafe, 2, 1));
});
