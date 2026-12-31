import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  iniciarGuiada, transitarGuiada, salvarPendenciaGuiada, registrarGuiada
} from '../public/guiada-evidencia.js';
import { registrar, resumir } from '../public/evolucao.js';

const agora = new Date(2026, 11, 28, 12).getTime();
const amanha = new Date(2026, 11, 29, 12).getTime();
const cena = Object.freeze({
  id: 'balcao-sintetico', versao: 1, habilidade: 'comprar', familia: 'caderno-sintetico',
  escuta: { pergunta: 'Qual cor está disponível?', opcoes: ['Amarelo', 'Azul'], correta: 1 }
});
const respostas = { abertura: 'I need a notebook.', virada: 'Blue is fine.', confirmacao: 'The blue notebook, please.' };

function avaliar(_, etapa, texto) {
  if (texto === 'Could you repeat that?') return { estado: 'repetir', feedback: 'Você pediu para repetir.', estrategia: true };
  if (texto === 'Anything else?') return { estado: 'alternativa', feedback: 'Você pediu outra opção.', estrategia: true };
  if (texto === 'The blue one. Sorry, I mean the blue notebook.') {
    return { estado: etapa === 'confirmacao' ? 'avancar' : 'esclarecer', feedback: 'Caderno azul.', estrategia: true };
  }
  if (texto === 'Modelo de teste') return { estado: 'avancar', feedback: 'Resposta de exemplo.', copia: true };
  if (texto === respostas[etapa]) return { estado: 'avancar', feedback: 'Caderno azul.' };
  return { estado: 'esclarecer', feedback: 'Qual produto você quis dizer?' };
}

const abrir = (dados = {}, situacao = cena, opcoes) => Object.freeze(iniciarGuiada(dados, situacao, opcoes));
const acao = (estado, tipo, campos = {}, opcoes = { avaliar }) => Object.freeze(
  transitarGuiada(estado, { tipo, ...campos }, opcoes)
);
const som = (estado, token, lento = false, etapa = estado.etapa) => acao(estado, 'audio-iniciar', { etapa, token, lento });
const fecharSom = (estado, token, resultado = 'completo') => acao(estado, 'audio-terminar', { token, resultado });
const marcar = (estado, opcao = cena.escuta.correta) => acao(estado, 'escuta', { opcao });
const falar = (estado, texto = respostas[estado.etapa], modo = 'fala', etapa = estado.etapa, quando = agora) =>
  acao(estado, 'responder', { etapa, modo, texto, quando });
const praticar = (estado, etapa = estado.etapa) => acao(estado, 'praticar', { etapa, quando: agora });
const finalizar = (estado, modos = []) => falar(falar(falar(estado, undefined, modos[0]), undefined, modos[1]), undefined, modos[2]);

test('primeira escuta exige ouvir tudo e acertar na primeira escolha', () => {
  const inicial = abrir();
  assert.equal(inicial.etapa, 'abertura');
  assert.equal(inicial.escuta, 'pendente');
  assert.equal(inicial.podeResponderEscuta, false);
  assert.equal(marcar(inicial), inicial);
  const emCurso = som(inicial, 1);
  assert.equal(emCurso.audio.situacao, 'tocando');
  assert.equal(marcar(emCurso), emCurso);
  const ouviu = fecharSom(emCurso, 1);
  assert.equal(ouviu.escuta, 'pendente');
  assert.equal(ouviu.podeResponderEscuta, true);
  for (const opcao of [-1, 2, 0.5, '1']) assert.equal(marcar(ouviu, opcao), ouviu);
  const certo = marcar(ouviu);
  assert.equal(certo.escuta, 'primeira');
  assert.equal(certo.acertou, true);
  assert.equal(certo.podeResponderEscuta, false);
  assert.equal(marcar(certo, 0), certo);
  assert.equal(acao(certo, 'texto'), certo);
  const errado = marcar(ouviu, 0);
  assert.equal(errado.escuta, 'praticar');
  assert.equal(errado.acertou, false);
  assert.equal(marcar(errado), errado);
  assert.equal(marcar(fecharSom(som(errado, 2), 2)).escuta, 'repetida');
  assert.equal(emCurso.audio.situacao, 'tocando');
  assert.equal(inicial.ouviu, 0);
});

test('devagar, repetição pedida, repetição tocada e som interrompido dão escuta repetida', () => {
  assert.equal(marcar(fecharSom(som(abrir(), 1, true), 1)).escuta, 'repetida');
  const interrompido = fecharSom(som(abrir(), 1), 1, 'interrompido');
  assert.equal(interrompido.audio.situacao, 'interrompido');
  assert.equal(interrompido.escuta, 'pendente');
  assert.equal(marcar(interrompido), interrompido);
  assert.equal(marcar(fecharSom(som(interrompido, 2), 2)).escuta, 'repetida');
  const primeira = fecharSom(som(abrir(), 1), 1);
  const emCurso = som(primeira, 2);
  assert.equal(marcar(emCurso), emCurso);
  assert.equal(marcar(fecharSom(som(primeira, 2), 2)).escuta, 'repetida');
  const jaRepetiu = fecharSom(som(som(som(abrir(), 1), 2), 3), 3);
  assert.equal(acao(jaRepetiu, 'repetir').ouviu, 3);
  assert.equal(acao(marcar(primeira), 'repetir').ouviu, 1);
  const pediu = acao(primeira, 'repetir');
  assert.equal(pediu.audio, primeira.audio);
  assert.equal(pediu.estrategia, true);
  assert.equal(marcar(pediu).escuta, 'repetida');
  const encerrou = acao(primeira, 'encerrar', { quando: agora });
  assert.equal(encerrou.podeResponderEscuta, false);
  const resultado = finalizar(marcar(pediu)).resultado;
  assert.deepEqual([resultado.modo, resultado.apoio, resultado.estrategia, resultado.resolveu], ['fala', false, true, true]);
});

test('som antigo ou fora da etapa não abre escolha nem interfere na etapa seguinte', () => {
  const inicio = abrir();
  assert.equal(som(inicio, 1, false, 'virada'), inicio);
  assert.equal(som(inicio, null), inicio);
  assert.equal(fecharSom(inicio, 1), inicio);
  const somAtual = som(som(inicio, 1), 2);
  assert.equal(fecharSom(somAtual, 1), somAtual);
  assert.equal(fecharSom(somAtual, 2, 'ignorado'), somAtual);
  const concluido = fecharSom(somAtual, 2);
  assert.equal(fecharSom(concluido, 2, 'falha'), concluido);
  const virada = falar(somAtual);
  assert.equal(virada.audio, null);
  assert.equal(fecharSom(virada, 2), virada);
  const ouviuVirada = fecharSom(som(virada, 3), 3);
  assert.equal(ouviuVirada.podeResponderEscuta, false);
  assert.equal(ouviuVirada.ouviu, 2);
  assert.equal(ouviuVirada.escuta, 'pendente');
  assert.equal(fecharSom(som(virada, 3), 3, 'falha').escuta, 'pendente');
});

test('texto, tradução e pista ajudam a compreender e não fornecem a resposta', () => {
  for (const tipo of ['texto', 'traducao']) {
    const leu = acao(abrir(), tipo);
    assert.equal(leu.podeResponderEscuta, true);
    assert.equal(marcar(leu).escuta, 'texto');
    assert.equal(finalizar(marcar(leu)).resultado.apoio, false);
  }
  const comPista = acao(abrir(), 'pista');
  assert.equal(comPista.podeResponderEscuta, false);
  assert.equal(marcar(comPista), comPista);
  const ouviu = fecharSom(som(comPista, 1), 1);
  assert.equal(marcar(ouviu).escuta, 'texto');
  assert.equal(acao(ouviu, 'pista').podeResponderEscuta, true);
  const resultado = finalizar(marcar(ouviu)).resultado;
  assert.deepEqual([resultado.apoio, resultado.copia, resultado.modo, resultado.resolveu], [false, false, 'fala', true]);
});

test('gabarito e exemplo fecham a escolha antes de responder, inclusive depois de retomar', () => {
  for (const tipo of ['gabarito', 'exemplo']) {
    const ouviu = fecharSom(som(abrir(), 1), 1);
    const viu = acao(ouviu, tipo);
    assert.equal(viu.escuta, 'praticar');
    assert.equal(viu.apoio, tipo === 'exemplo');
    assert.equal(marcar(viu), viu);
    const dados = salvarPendenciaGuiada({}, viu, agora);
    const retomada = abrir(dados);
    const falhou = fecharSom(som(retomada, 8), 8, 'falha');
    assert.equal(falhou.escuta, 'praticar');
    const repetiu = fecharSom(som(falhou, 9), 9);
    assert.equal(marcar(repetiu), repetiu);
    assert.equal(acao(repetiu, 'texto'), repetiu);
  }
  const certo = marcar(fecharSom(som(abrir(), 1), 1));
  assert.equal(acao(certo, 'gabarito'), certo);
  const apoiadoNaVirada = acao(falar(certo), 'exemplo');
  assert.equal(apoiadoNaVirada.escuta, 'primeira');
  assert.equal(falar(falar(apoiadoNaVirada)).resultado.apoio, true);
});

test('falha permite desfecho por escrito sem alterar agendas e preserva o gabarito', () => {
  const falhou = fecharSom(som(abrir(), 1), 1, 'falha');
  assert.equal(falhou.audio.situacao, 'falha');
  assert.equal(falhou.escuta, 'falha');
  assert.equal(marcar(falhou), falhou);
  const semResposta = abrir(salvarPendenciaGuiada({}, falhou, agora));
  assert.deepEqual([semResposta.acertou, semResposta.escuta], [undefined, 'falha']);
  assert.equal(acao(semResposta, 'texto').podeResponderEscuta, true);
  const leu = marcar(acao(falhou, 'texto'));
  assert.equal(leu.escuta, 'falha');
  assert.equal(leu.acertou, true);
  const jaAcertou = abrir(salvarPendenciaGuiada({}, leu, agora));
  const falhaNaRetomada = fecharSom(som(jaAcertou, 2), 2, 'falha');
  assert.deepEqual([falhaNaRetomada.acertou, falhaNaRetomada.escuta], [true, 'falha']);
  assert.equal(acao(falhaNaRetomada, 'texto'), falhaNaRetomada);
  const final = finalizar(leu, ['escrita', 'escrita', 'escrita']);
  assert.equal(final.resultado.resolveu, true);
  assert.equal(final.resultado.modo, 'escrita');
  assert.equal(final.resultado.escuta, 'falha');
  assert.ok(final.feedback.feedback);
  const antes = registrar({}, cena, finalizar(marcar(fecharSom(som(abrir(), 1), 1))).resultado);
  const retomada = abrir(antes);
  const falhaPosterior = fecharSom(som(retomada, 1), 1, 'falha');
  const porTexto = marcar(acao(falhaPosterior, 'texto'));
  const estado = falar(falar(falar(porTexto, undefined, 'escrita'), undefined, 'escrita'),
    undefined, 'escrita', 'confirmacao', amanha);
  const resumo = dados => resumir(dados, [cena], cena.habilidade, amanha);
  const posterior = registrarGuiada(antes, estado);
  const { escuta, interacao, autonomia } = resumo(antes);
  assert.deepEqual(resumo(posterior), { ...resumo(posterior), escuta, interacao, autonomia, total: 2 });
  const comGabarito = acao(falhou, 'gabarito');
  assert.equal(comGabarito.escuta, 'falha');
  const recarregou = abrir(salvarPendenciaGuiada({}, comGabarito, agora));
  assert.equal(acao(recarregou, 'texto'), recarregou);
});

for (const [nome, desfechos] of [
  ['uma falha antes', ['falha', 'completo']],
  ['falhas em sequência antes', ['falha', 'falha', 'completo']],
  ['uma falha depois', ['completo', 'falha']],
  ['falhas antes e depois', ['falha', 'completo', 'falha']]
]) {
  test(nome + ' de ouvir uma vez preserva o resultado e as datas de revisão', () => {
    const ouviu = desfechos.reduce((estado, resultado, token) =>
      fecharSom(som(estado, token), token, resultado), abrir());
    const final = finalizar(marcar(ouviu));
    const semFalhas = finalizar(marcar(fecharSom(som(abrir(), 0), 0)));
    const dados = registrarGuiada({}, final);
    const resumo = resumir(dados, [cena], cena.habilidade, agora);
    const revisaoEmTresDias = new Date(2026, 11, 31).getTime();
    assert.deepEqual([resumo.escuta, resumo.interacao, resumo.autonomia], [revisaoEmTresDias, revisaoEmTresDias, false]);
    assert.deepEqual(dados, registrarGuiada({}, semFalhas));
    assert.equal(ouviu.ouviu, 1);
    assert.equal(final.resultado.escuta, 'primeira');
  });
}

for (const [momento, preparar, etapa, escuta] of [
  ['na abertura após acerto', marcar, 'abertura', 'primeira'],
  ['na abertura após gabarito', ouviu => acao(ouviu, 'gabarito'), 'abertura', 'praticar'],
  ['na virada', ouviu => falar(marcar(ouviu)), 'virada', 'primeira'],
  ['na confirmação', ouviu => falar(falar(marcar(ouviu))), 'confirmacao', 'primeira']
]) {
  test(`falha ${momento} conserva a contagem na pendência`, () => {
    const ouviu = fecharSom(som(abrir(), 1), 1);
    const falhou = fecharSom(som(preparar(ouviu), 2), 2, 'falha');
    assert.equal(falhou.audio.situacao, 'falha');
    const pendencia = salvarPendenciaGuiada({}, falhou, agora).pendentes[cena.id];
    assert.equal(pendencia.etapa, etapa);
    assert.equal(pendencia.escuta, escuta);
    assert.equal(pendencia.ouviu, 1);
  });
}

test('a pausa após falha retém a indisponibilidade sem contar a tentativa na mesma versão', () => {
  const falhou = fecharSom(som(abrir(), 1), 1, 'falha');
  const dados = salvarPendenciaGuiada({}, falhou, agora);
  const retomou = abrir(dados);
  assert.equal(marcar(retomou), retomou);
  assert.equal(retomou.escuta, 'falha');
  assert.equal(retomou.ouviu, 0);
  const novaTentativa = som(retomou, 2);
  assert.equal(fecharSom(novaTentativa, 1), novaTentativa);
  assert.equal(marcar(novaTentativa), novaTentativa);
  const ouviu = fecharSom(novaTentativa, 2);
  assert.equal(fecharSom(ouviu, 2, 'falha'), ouviu);
  assert.equal(marcar(ouviu).escuta, 'primeira');
  assert.equal(abrir(dados, { ...cena, versao: 2 }).escuta, 'pendente');
});

test('falha não apaga pedidos de repetição feitos antes ou durante a reprodução', () => {
  for (const estado of [
    som(acao(abrir(), 'repetir'), 1),
    acao(som(abrir(), 1), 'repetir')
  ]) {
    const falhou = fecharSom(estado, 1, 'falha');
    assert.equal(falhou.estrategia, true);
    assert.equal(falhou.ouviu, 2);
    assert.equal(marcar(falhou), falhou);
    const ouviu = fecharSom(som(falhou, 2), 2);
    assert.equal(marcar(ouviu).escuta, 'repetida');
  }
});

test('falha técnica só descarta a tentativa atual e preserva os limites da contagem', () => {
  const maximo = Number.MAX_SAFE_INTEGER;
  const dados = { pendentes: { [cena.id]: { ouviu: maximo } } };
  const retomou = abrir(dados);
  assert.equal(fecharSom(som(retomou, 1), 1).ouviu, maximo);
  const falhou = fecharSom(acao(som(retomou, 1), 'repetir'), 1, 'falha');
  assert.equal(falhou.ouviu, maximo);

  const interrompeu = fecharSom(som(abrir(), 1), 1, 'interrompido');
  const repetiu = fecharSom(som(interrompeu, 2), 2, 'falha');
  assert.equal(repetiu.ouviu, 1);
  assert.equal(marcar(repetiu), repetiu);
  assert.equal(marcar(fecharSom(som(repetiu, 3), 3)).escuta, 'repetida');

  const viu = acao(som(abrir(), 1), 'gabarito');
  const falhaAposGabarito = fecharSom(viu, 1, 'falha');
  assert.equal(falhaAposGabarito.ouviu, 0);
  assert.equal(falhaAposGabarito.escuta, 'praticar');
  assert.equal(marcar(falhaAposGabarito), falhaAposGabarito);
});

for (const pausar of [false, true]) {
  test('erro por texto com falha de áudio permite nova escuta' + (pausar ? ' após pausa' : ''), () => {
    const falhou = fecharSom(som(abrir(), 1), 1, 'falha');
    const errou = marcar(acao(falhou, 'texto'), 0);
    assert.deepEqual([errou.acertou, errou.escuta, errou.podeResponderEscuta], [false, 'falha', false]);
    const estado = pausar ? abrir(salvarPendenciaGuiada({}, errou, agora)) : errou;
    assert.deepEqual([estado.acertou, estado.escuta], [false, 'falha']);
    assert.equal(acao(estado, 'texto').podeResponderEscuta, true);
    const falhouDeNovo = fecharSom(som(estado, 2), 2, 'falha');
    assert.equal(acao(falhouDeNovo, 'texto').podeResponderEscuta, true);
    const ouviu = fecharSom(som(falhouDeNovo, 3), 3);
    assert.equal(ouviu.podeResponderEscuta, true);
    assert.equal(marcar(ouviu).escuta, 'texto');
  });
}

test('pausa após recuperar o áudio conserva a escolha errada e permite acertar pelo texto', () => {
  const falhou = fecharSom(som(abrir(), 1), 1, 'falha');
  const errou = marcar(acao(falhou, 'texto'), 0);
  const recuperou = fecharSom(som(errou, 2), 2);
  const dados = JSON.parse(JSON.stringify(salvarPendenciaGuiada({}, recuperou, agora)));
  const retomou = abrir(dados);
  assert.equal(marcar(acao(recuperou, 'texto')).escuta, 'texto');
  assert.equal(marcar(acao(retomou, 'texto')).escuta, 'texto');
  assert.deepEqual([retomou.escuta, retomou.acertou], ['praticar', false]);
  assert.equal(retomou.podeResponderEscuta, false);
  assert.equal(retomou.audio, null);
  assert.equal(retomou.ritmoOuvido, null);
  assert.equal(finalizar(retomou).resultado.escuta, 'praticar');
});

test('erro ao ouvir continua aberto quando o áudio falha na retomada', () => {
  const errou = marcar(fecharSom(som(abrir(), 1), 1), 0);
  assert.deepEqual([errou.acertou, errou.escuta], [false, 'praticar']);
  const retomou = abrir(salvarPendenciaGuiada({}, errou, agora));
  assert.deepEqual([retomou.acertou, retomou.escuta], [false, 'praticar']);
  const falhou = fecharSom(som(retomou, 2), 2, 'falha');
  assert.deepEqual([falhou.acertou, falhou.escuta], [false, 'falha']);
  const retomouDeNovo = abrir(salvarPendenciaGuiada({}, falhou, amanha));
  assert.deepEqual([retomouDeNovo.acertou, retomouDeNovo.escuta, retomouDeNovo.texto], [false, 'falha', false]);
  const ouviu = fecharSom(som(retomouDeNovo, 3), 3);
  assert.equal(ouviu.podeResponderEscuta, true);
  assert.equal(marcar(ouviu).escuta, 'repetida');
  assert.equal(finalizar(falhou).resultado.escuta, 'falha');
});

test('gabarito fecha a escolha após erro por texto, com falha de áudio ou após retomar', () => {
  const falhou = fecharSom(som(abrir(), 1), 1, 'falha');
  const errou = marcar(acao(falhou, 'texto'), 0);
  const viu = acao(errou, 'gabarito');
  assert.notEqual(viu, errou);
  for (const estado of [viu, abrir(salvarPendenciaGuiada({}, viu, agora))]) {
    assert.equal(estado.acertou, undefined);
    const falhaNaRepeticao = fecharSom(som(estado, 2), 2, 'falha');
    const ouviu = fecharSom(som(falhaNaRepeticao, 3), 3);
    assert.equal(ouviu.podeResponderEscuta, false);
    assert.equal(ouviu.escuta, 'falha');
    assert.equal(marcar(ouviu), ouviu);
    assert.equal(acao(ouviu, 'texto'), ouviu);
  }
});

test('pendência anterior com falha e gabarito segue sem crédito ao retomar', () => {
  const dados = { pendentes: { [cena.id]: { etapa: 'abertura', escuta: 'falha', acertou: false, quando: agora } } };
  const retomou = abrir(dados);
  const ouviu = fecharSom(som(retomou, 1), 1);
  assert.equal(marcar(ouviu), ouviu);
  assert.deepEqual([ouviu.escuta, ouviu.acertou], ['falha', undefined]);
});

test('encerrar durante a reprodução descarta o som ativo e ignora seu retorno', () => {
  const tocando = som(abrir(), 1);
  const encerrou = acao(tocando, 'encerrar', { quando: agora });
  assert.equal(tocando.audio.situacao, 'tocando');
  assert.equal(encerrou.encerrada, true);
  assert.equal(encerrou.audio, null);
  assert.equal(encerrou.resultado.resolveu, false);
  assert.equal(fecharSom(encerrou, 1), encerrou);
});

test('repetir e pedir alternativa mantêm a etapa, e só a confirmação aceita resolve', () => {
  const iniciou = fecharSom(som(abrir(), 1), 1);
  const pediu = falar(iniciou, 'Could you repeat that?');
  assert.equal(pediu.etapa, 'abertura');
  assert.equal(pediu.feedback.estado, 'repetir');
  assert.equal(pediu.estrategia, true);
  assert.equal(marcar(pediu).escuta, 'repetida');
  const virada = falar(pediu);
  assert.equal(virada.etapa, 'virada');
  assert.equal(virada.resultado, null);
  assert.equal(falar(virada, respostas.abertura, 'fala', 'abertura'), virada);
  const alternativa = falar(virada, 'Anything else?');
  assert.equal(alternativa.feedback.estado, 'alternativa');
  assert.equal(alternativa.etapa, 'virada');
  assert.equal(alternativa.estrategia, true);
  assert.equal(falar(abrir(), 'Anything else?').estrategia, true);
  const confirmou = falar(alternativa);
  assert.equal(confirmou.etapa, 'confirmacao');
  assert.equal(confirmou.resultado, null);
  const incerta = falar(confirmou, 'The notebook.');
  assert.equal(incerta.feedback.estado, 'esclarecer');
  assert.equal(incerta.resultado, null);
  const final = falar(incerta, 'The blue one. Sorry, I mean the blue notebook.');
  assert.equal(final.resultado.resolveu, true);
  assert.equal(final.resultado.estrategia, true);
  assert.equal(final.resultado.quando, agora);
  assert.equal(final.encerrada, true);
  assert.equal(falar(final), final);
  assert.equal(praticar(final), final);
  for (const dados of [{ modo: 'ensaio', texto: respostas.abertura }, { modo: 'fala', texto: 10 }, { modo: 'fala', texto: ' ' }]) {
    assert.equal(acao(iniciou, 'responder', { ...dados, etapa: 'abertura' }), iniciou);
  }
  assert.equal(acao(iniciou, 'desconhecido'), iniciou);
});

test('escrita, edição e cópia em qualquer etapa decisiva não viram fala independente', () => {
  const inicio = abrir();
  for (const etapa of [0, 1, 2]) {
    for (const modo of ['escrita', 'editada']) {
      const modos = [];
      modos[etapa] = modo;
      const resultado = finalizar(inicio, modos).resultado;
      assert.equal(resultado.modo, modo);
      assert.equal(resultado.resolveu, true);
    }
  }
  assert.equal(finalizar(inicio, ['escrita', 'editada', 'fala']).resultado.modo, 'editada');
  const copiou = falar(inicio, 'Modelo de teste');
  assert.equal(falar(falar(copiou)).resultado.copia, true);
  const ensaiou = acao(inicio, 'ensaio', {}, { avaliar: () => assert.fail('Ensaio não avalia fala') });
  assert.equal(ensaiou.ensaiou, true);
  assert.equal(ensaiou.etapa, 'abertura');
  assert.equal(ensaiou.resultado, null);
  const depoisDoEnsaio = finalizar(ensaiou).resultado;
  assert.equal(depoisDoEnsaio.modo, 'fala');
  assert.equal(Object.hasOwn(depoisDoEnsaio, 'ensaiou'), false);
  const porEscrito = falar(inicio, 'Uma formulação não reconhecida.', 'escrita');
  assert.equal(finalizar(porEscrito).resultado.modo, 'fala');
  assert.equal(acao(porEscrito, 'encerrar', { quando: agora }).resultado.modo, 'escrita');
  assert.equal(acao(ensaiou, 'encerrar', { quando: agora }).resultado.modo, 'ensaio');
});

test('só o ensaio explícito distingue a prática sem avaliação, mesmo depois de retomar', () => {
  const inicio = abrir();
  const encerrar = estado => acao(estado, 'encerrar', { quando: agora }).resultado;
  const ouvido = marcar(fecharSom(som(inicio, 1), 1));
  for (const estado of [inicio, ouvido]) {
    assert.equal(encerrar(estado).ensaiou, false);
    assert.equal(encerrar(estado).resolveu, false);
  }
  const pausaAntes = salvarPendenciaGuiada({}, praticar(ouvido), agora);
  assert.equal(Object.hasOwn(pausaAntes.pendentes[cena.id], 'ensaiou'), false);
  assert.equal(abrir(pausaAntes).ensaiou, false);
  assert.equal(encerrar(abrir(pausaAntes)).ensaiou, false);

  const ensaio = acao(abrir(pausaAntes), 'ensaio');
  const pausaDepois = salvarPendenciaGuiada(pausaAntes, ensaio, amanha);
  assert.equal(pausaDepois.pendentes[cena.id].ensaiou, true);
  const retomada = abrir(pausaDepois);
  assert.equal(retomada.ensaiou, true);
  const final = falar(falar(retomada, undefined, 'editada'));
  assert.deepEqual(
    [final.resultado.modo, final.resultado.ensaiou, final.resultado.escuta, final.resultado.resolveu],
    ['ensaio', true, 'primeira', false]
  );
  assert.equal(abrir(pausaDepois, { ...cena, versao: 2 }).ensaiou, false);
  assert.equal(abrir({ pendentes: { [cena.id]: { ...pausaDepois.pendentes[cena.id], ensaiou: false } } }).ensaiou, false);
});

test('continuar sem crédito não pula duas etapas e não vira resolução após a pausa', () => {
  const tentativa = falar(abrir(), 'Anything else?');
  const semCredito = praticar(tentativa);
  assert.equal(semCredito.etapa, 'virada');
  assert.equal(semCredito.feedback, null);
  assert.equal(praticar(semCredito, 'abertura'), semCredito);
  const retomada = abrir(salvarPendenciaGuiada({}, semCredito, agora));
  const final = falar(falar(retomada));
  assert.equal(final.resultado.resolveu, false);
  assert.equal(final.resultado.modo, 'ensaio');
  assert.equal(final.resultado.ensaiou, false);
  assert.equal(final.feedback, null);
  const encerrar = acao(retomada, 'encerrar', { quando: agora });
  assert.equal(encerrar.resultado.resolveu, false);
  assert.equal(encerrar.encerrada, true);
  assert.equal(praticar(falar(falar(abrir()))).resultado.resolveu, false);
});

test('retomada preserva etapa, escuta, novidade e a ajuda usada, sem gravar texto nem tokens', () => {
  const dados = Object.freeze({ pendentes: Object.freeze({ outra: { etapa: 'abertura' } }), preferencias: { grande: true } });
  const previa = abrir(dados, cena, { cenas: [cena], inedita(antes, recebida, catalogo) {
    assert.equal(antes, dados);
    assert.equal(recebida, cena);
    assert.deepEqual(catalogo, [cena]);
    return true;
  } });
  const exemplo = acao(previa, 'exemplo');
  const copiou = falar(falar(exemplo, 'Could you repeat that?'), 'Modelo de teste', 'editada');
  const tocando = som(copiou, 'TOKEN PRIVADO SINTÉTICO');
  const salvo = salvarPendenciaGuiada(dados, tocando, agora);
  assert.deepEqual(salvo.pendentes[cena.id], {
    versao: 1, etapa: 'virada', quando: agora, escuta: 'praticar', apoio: true,
    estrategia: true, copia: true, ouviu: 0, texto: false, inedita: true, modo: 'editada'
  });
  assert.doesNotMatch(JSON.stringify(salvo), /TOKEN|Modelo de teste|repeat that|feedback/);
  assert.equal(salvo.pendentes.outra, dados.pendentes.outra);
  assert.equal(salvo.preferencias, dados.preferencias);
  assert.equal(dados.pendentes[cena.id], undefined);
  const retomada = abrir(salvo, cena, { inedita: () => assert.fail('A novidade já foi calculada') });
  assert.equal(retomada.inedita, true);
  assert.equal(retomada.apoio, true);
  assert.equal(retomada.copia, true);
  assert.equal(retomada.estrategia, true);
  assert.equal(retomada.audio, null);
  assert.equal(retomada.feedback, null);
  assert.equal(retomada.etapa, 'virada');
  const final = falar(falar(retomada), undefined, 'fala', 'confirmacao', amanha);
  const novas = registrarGuiada(salvo, final);
  assert.deepEqual(novas.progresso, [{
    id: cena.id, versao: 1, quando: amanha, escuta: 'praticar', modo: 'editada',
    resolveu: true, apoio: true, estrategia: true, copia: true, inedita: true
  }]);
  assert.deepEqual(novas.pendentes, { outra: dados.pendentes.outra });
  assert.equal(registrarGuiada(novas, final), novas);
});

test('versão nova recomeça e pendência antiga sem versão pertence somente à v1', () => {
  const pendencia = { etapa: 'confirmacao', quando: agora, modo: 'escrita', apoio: true, escuta: 'repetida' };
  const dados = { pendentes: { [cena.id]: pendencia } };
  const v2 = { ...cena, versao: 2 };
  const antiga = abrir(dados);
  assert.equal(antiga.etapa, 'confirmacao');
  assert.equal(antiga.inedita, false);
  const nova = abrir(dados, v2);
  assert.deepEqual([nova.etapa, nova.modo, nova.apoio, nova.escuta, nova.inedita], ['abertura', undefined, false, 'pendente', true]);
  const final = finalizar(nova);
  assert.equal(registrarGuiada(dados, final).pendentes[cena.id], pendencia);
  const novaPausa = salvarPendenciaGuiada(dados, falar(nova), amanha);
  assert.equal(abrir(novaPausa, v2).etapa, 'virada');
  assert.notEqual(salvarPendenciaGuiada(dados, nova, agora - 1), dados);
  assert.equal(abrir(novaPausa).etapa, 'abertura');
  assert.equal(salvarPendenciaGuiada(novaPausa, antiga, amanha), novaPausa);
  assert.equal(salvarPendenciaGuiada(novaPausa, nova, agora), novaPausa);
  assert.notEqual(salvarPendenciaGuiada(novaPausa, falar(nova), amanha), novaPausa);
  assert.equal(registrarGuiada(novaPausa, falar(antiga)).pendentes[cena.id].versao, 2);
  const legadaSemModo = abrir({ pendentes: { [cena.id]: { etapa: 'confirmacao' } } });
  assert.equal(falar(legadaSemModo).resultado.resolveu, false);
});

function concluidaComRelogioAtras(pausa = {}) {
  const pendencia = { versao: 1, etapa: 'confirmacao', quando: agora + 120_000, modo: 'fala', inedita: false, ...pausa };
  const dados = { progresso: [], pendentes: { [cena.id]: pendencia } };
  return { dados, pendencia, final: finalizar(abrir()) };
}

test('resultado com o relógio atrás encerra a pausa da própria tentativa e herda a novidade dela', () => {
  const { dados, pendencia, final } = concluidaComRelogioAtras();
  assert.equal(final.resultado.inedita, true);
  const novas = registrarGuiada(dados, final, { cenas: [cena], relogio: pendencia.quando });
  assert.deepEqual(novas.pendentes, {});
  assert.equal(novas.progresso.length, 1);
  assert.equal(novas.progresso[0].quando, agora);
  assert.equal(novas.progresso[0].inedita, false);
  assert.equal(dados.pendentes[cena.id], pendencia);
  assert.equal(pendencia.quando, agora + 120_000);
});

test('resultado com o relógio atrás mantém a pausa de outra tentativa, de outra versão ou sem o relógio', () => {
  const { dados, pendencia, final } = concluidaComRelogioAtras();
  for (const opcoes of [{ relogio: pendencia.quando - 1 }, {}, undefined]) {
    const novas = registrarGuiada(dados, final, opcoes);
    assert.equal(novas.pendentes[cena.id], pendencia);
    assert.equal(novas.progresso.length, 1);
  }
  const outra = concluidaComRelogioAtras({ versao: 2 });
  const novas = registrarGuiada(outra.dados, outra.final, { relogio: outra.pendencia.quando });
  assert.equal(novas.pendentes[cena.id], outra.pendencia);
  assert.equal(novas.progresso.length, 1);
});

test('o relógio da tentativa só muda o que chega ao registro quando a pausa está adiante do resultado', () => {
  for (const [quando, igual] of [[agora - 1, true], [agora, true], [agora + 1, false]]) {
    const { dados, pendencia, final } = concluidaComRelogioAtras({ quando });
    let recebidos;
    registrarGuiada(dados, final, { relogio: agora + 1, registrar(origem) { recebidos = origem; return origem; } });
    assert.equal(recebidos === dados, igual);
    assert.deepEqual(recebidos.pendentes[cena.id], { ...pendencia, quando: Math.min(quando, agora) });
  }
});

test('repetir com o relógio atrás um resultado já registrado devolve os mesmos dados', () => {
  const { dados, pendencia, final } = concluidaComRelogioAtras();
  const comResultado = { ...dados, progresso: [final.resultado] };
  assert.equal(registrarGuiada(comResultado, final, { relogio: pendencia.quando }), comResultado);
});

test('com o relógio atrás, uma conversa aparentada do histórico ainda tira a novidade da pausa', () => {
  const aparentada = { ...cena, id: 'outro-balcao' };
  const { dados, pendencia, final } = concluidaComRelogioAtras({ inedita: true });
  const { progresso } = registrar({}, aparentada, { ...final.resultado, quando: agora - 60_000 });
  const novas = registrarGuiada({ ...dados, progresso }, final, { cenas: [cena, aparentada], relogio: pendencia.quando });
  assert.deepEqual(novas.pendentes, {});
  const salvo = novas.progresso.find(item => item.id === cena.id);
  assert.deepEqual([salvo?.quando, salvo?.inedita], [agora, false]);
});

test('novidade vem do catálogo e uma escuta interrompida continua sem crédito ao retomar', () => {
  const aparentada = { ...cena, id: 'outro-balcao' };
  const vistos = { pendentes: { [aparentada.id]: { versao: 1, etapa: 'abertura', quando: agora } } };
  const inicial = abrir(vistos, cena, { cenas: [cena, aparentada] });
  assert.equal(inicial.inedita, false);
  const interrompido = fecharSom(som(inicial, 1), 1, 'interrompido');
  const estado = abrir(salvarPendenciaGuiada(vistos, interrompido, agora));
  assert.equal(estado.inedita, false);
  assert.equal(estado.ouviu, 1);
  assert.equal(estado.podeResponderEscuta, false);
  assert.equal(marcar(fecharSom(som(estado, 2), 2)).escuta, 'repetida');
  const leu = acao(inicial, 'texto');
  const comTexto = abrir(salvarPendenciaGuiada(vistos, leu, agora));
  assert.equal(comTexto.texto, true);
  assert.equal(comTexto.podeResponderEscuta, false);
  assert.equal(marcar(fecharSom(som(comTexto, 2), 2)).escuta, 'texto');
});

test('persistência respeita capacidades, não grava resultado parcial e propaga erro do motor', () => {
  const inicio = abrir();
  const final = finalizar(inicio);
  const dados = {};
  assert.equal(registrarGuiada(dados, inicio), dados);
  assert.equal(salvarPendenciaGuiada(dados, final, agora), dados);
  const soInicio = salvarPendenciaGuiada(dados, inicio, agora);
  assert.equal(Object.hasOwn(soInicio.pendentes[cena.id], 'modo'), false);
  assert.equal(Object.hasOwn(soInicio.pendentes[cena.id], 'acertou'), false);
  for (const invalido of [null, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => salvarPendenciaGuiada(dados, inicio, invalido), TypeError);
    assert.throws(() => acao(inicio, 'encerrar', { quando: invalido }), TypeError);
  }
  const quaseCheia = { pendentes: Object.fromEntries(
    Array.from({ length: 47 }, (_, i) => ['cena-' + i, { etapa: 'abertura' }])
  ) };
  const cheia = salvarPendenciaGuiada(quaseCheia, inicio, agora);
  assert.equal(Object.keys(cheia.pendentes).length, 48);
  assert.throws(() => salvarPendenciaGuiada(cheia, abrir({}, { ...cena, id: 'nova' }), agora), RangeError);
  assert.equal(Object.keys(salvarPendenciaGuiada(cheia, inicio, agora).pendentes).length, 48);
  const maxOuviu = abrir({ pendentes: { [cena.id]: { ouviu: Number.MAX_SAFE_INTEGER } } });
  assert.equal(salvarPendenciaGuiada({}, som(maxOuviu, 1), agora).pendentes[cena.id].ouviu, Number.MAX_SAFE_INTEGER);
  const historicoCheio = { progresso: Array.from({ length: 512 }, (_, i) => ({ id: cena.id, quando: i, versao: 1 })) };
  assert.throws(() => registrarGuiada(historicoCheio, final), RangeError);
  const opcoes = { cenas: [cena], registrar(origem, situacao, evidencia, catalogo) {
    assert.equal(origem, dados);
    assert.equal(situacao, cena);
    assert.equal(evidencia, final.resultado);
    assert.equal(catalogo, opcoes.cenas);
    return { confirmado: true };
  } };
  assert.deepEqual(registrarGuiada(dados, final, opcoes), { confirmado: true });
});

test('fala independente e escuta repetida têm calendários distintos e permitem transferência', () => {
  const hoje = new Date(2026, 11, 28, 12).getTime();
  const inicioRevisao = new Date(2026, 11, 31).getTime();
  const segundoContexto = { ...cena, id: 'loja-sintetica', familia: 'loja', tipo: 'transferencia' };
  const catalogo = [cena, segundoContexto];
  const pediu = acao(abrir(), 'repetir');
  const repetida = marcar(fecharSom(som(pediu, 1), 1));
  const primeira = registrarGuiada({}, finalizar(repetida), { cenas: catalogo });
  const antes = resumir(primeira, catalogo, cena.habilidade, hoje);
  assert.deepEqual([antes.escuta, antes.interacao, antes.autonomia],
    [new Date(2026, 11, 29).getTime(), inicioRevisao, false]);
  const nova = abrir(primeira, segundoContexto, { cenas: catalogo });
  const confirmacao = falar(falar(nova));
  const escrito = falar(confirmacao, undefined, 'escrita', 'confirmacao', inicioRevisao);
  const falado = falar(confirmacao, undefined, 'fala', 'confirmacao', inicioRevisao);
  const apoiado = falar(acao(confirmacao, 'exemplo'), undefined, 'fala', 'confirmacao', inicioRevisao);
  for (const [estado, autonomia] of [[escrito, false], [falado, true], [apoiado, false]]) {
    const dados = registrarGuiada(primeira, estado, { cenas: catalogo });
    assert.equal(resumir(dados, catalogo, cena.habilidade, inicioRevisao).autonomia, autonomia);
  }
});
