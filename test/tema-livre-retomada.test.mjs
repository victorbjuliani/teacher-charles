import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sugerirHabilidade, sugerirResumo } from '../public/tema-livre.js';

const charles = texto => ({ papel: 'charles', texto });
const aluna = texto => ({ papel: 'aluna', texto });

function habilidade(rascunho) {
  const tema = 'Como compro sapatos?';
  return sugerirHabilidade({
    rascunho, tema, ultimaResposta: 'Quero praticar compras.', atalho: { texto: tema, id: 'comprar' }
  });
}

test('identifica a expressão pedida mesmo com pontuação dentro e contexto dos dois lados', () => {
  for (const [abre, fecha] of [['“', '”'], ['"', '"']]) {
    for (const separador of ['; ', '. ', '... ', ', ', ', but ']) {
      const pedido = 'At the train station, HOW DO I SAY ' + abre +
        'I have a hotel reservation' + separador + 'can I check in now?' + fecha + ' before boarding my train?';
      assert.equal(habilidade(pedido), 'reservas', pedido);
    }
    const pedido = 'No aeroporto, COMO DIGO ' + abre +
      'quero fazer uma reserva; posso chegar domingo?' + fecha + ' depois de sair da estação?';
    assert.equal(habilidade(pedido), 'reservas', pedido);
  }
});

test('a expressão inteira conta quando é ambígua ou contém uma recusa', () => {
  for (const [pedido, habilidadeEsperada] of [
    ['At the train station, how do I say “I have a hotel reservation; where can I shop?”', undefined],
    ['At the train station, how do I say “I have a hotel reservation, but where can I shop?”', undefined],
    ['Como digo “boa sorte; estou torcendo por você!” no hotel?', undefined],
    ['At the train station, how do I say “I will not book a room.”?', undefined],
    ['At the train station, how do I say “I don’t want to practice shopping; I have a hotel reservation”?', 'reservas'],
    ['Como digo “não quero fazer compras. Quero uma reserva no hotel” no aeroporto?', 'reservas'],
    ['Como digo “não quero fazer compras. quero uma reserva no hotel” no aeroporto?', 'reservas'],
    ['Não quero falar de hotel, mas como digo “Where can I shop?” na estação?', 'comprar'],
    ['Não quero saber como digo “I have a hotel reservation.”', undefined],
    ['Quero praticar compras; não quero saber como digo “I have a hotel reservation.”', 'comprar'],
    ['I heard "train" at the station. How do I say “I have a hotel reservation; may I check in?”', 'reservas'],
    ['How do I say "Where can I shop?" and how do I say “Can I book a hotel?”', undefined]
  ]) {
    assert.equal(habilidade(pedido), habilidadeEsperada, pedido);
  }
});

test('uma pergunta independente continua valendo ao lado de uma tradução', () => {
  for (const [traducao, pergunta, esperado] of [
    ['How do I say “good morning”?', 'Where is the train station?', 'transporte'],
    ['How do I say "I have a hotel reservation"?', 'Where can I shop?', undefined],
    ['Como digo "bom dia"?', 'Onde fica a estação de trem?', 'transporte'],
    ['Como digo “Tenho uma reserva no hotel”?', 'Onde ficam as lojas?', undefined],
    ['Como digo “Good morning; how are you?”?', 'Which platform do I use?', 'transporte'],
    ['How do I say “Tenho uma reserva no hotel”?', 'Preciso achar uma loja.', undefined]
  ]) {
    for (const pedido of [traducao + ' ' + pergunta, pergunta + ' ' + traducao]) {
      assert.equal(habilidade(pedido), esperado, pedido);
    }
  }
});

test('a intenção fora da tradução distingue pedidos, recusas e menções incidentais', () => {
  for (const [pedido, esperado] of [
    ['How do I say “good morning”; where is the train station?', 'transporte'],
    ['Como digo “Tenho uma reserva no hotel”; mas onde fica a estação de trem?', undefined],
    ['At the airport, how do I say “good morning”? I do not want to practice shopping.', undefined],
    ['O trem já chegou. Como se diz “boa sorte” no hotel?', undefined],
    ['Não quero praticar compras. O trem está parado.', undefined],
    ['O trem está parado.', 'transporte']
  ]) {
    assert.equal(habilidade(pedido), esperado, pedido);
  }
});

test('um marcador literal não torna afirmativo um pedido de tradução recusado', () => {
  const pedido = 'Não quero saber como digo “I have a hotel reservation.”; preciso saber do trem.\u00000\u0000';
  assert.equal(habilidade(pedido), 'transporte');
});

const atual = 'What time can you arrive?';
const acordo = 'Sunday is confirmed.';
const acao = 'Bring your passport.';
const perda = 'Otherwise we will give your room away.';
const contexto = 'Quero trocar de quarto.';

function resumir(falas, base = contexto, ultimaFala = atual) {
  return sugerirResumo({ contexto: base, falas, ultimaFala });
}

test('um agradecimento com complemento mantém juntos o acordo, a ação e a consequência', () => {
  for (const [cedo, primeiro, agradecimentos, depois] of [
    [acordo, acao, [
      'Thank you for your help.', 'Thanks a lot for finding a room with a quiet view!',
      'Okay, thank you very much.', 'Thank you. Thanks for checking all of these details for the guests.',
      'Thank you for letting me know where I can leave the train ticket and for taking the time to call the front desk.'
    ], perda],
    ['Confirmo domingo.', 'Mostre o comprovante.', [
      'Muito obrigado pela ajuda.', 'Certo, obrigada por conferir os detalhes antes do horário de chegada!',
      'Obrigada. Muito obrigada pela sua atenção.',
      'Obrigada por ajudar a organizar a chegada e por reservar um tempo para conferir a documentação.'
    ], 'Caso contrário, liberaremos o quarto.']
  ]) {
    for (const agradecimento of agradecimentos) {
      const falas = [charles(cedo + ' ' + primeiro), aluna(agradecimento), charles(depois)];
      const inteiro = resumir(falas);
      assert.ok(inteiro.includes('Charles: “' + cedo + ' ' + primeiro + '”\nCharles: “' + depois + '”'), inteiro);
      const base = contexto.padEnd(260, 'x');
      const compacto = resumir(falas, base);
      assert.ok(compacto.includes('Confira as mudanças.'), compacto);
      assert.ok(!compacto.includes(cedo) || compacto.includes(primeiro) && compacto.includes(depois), compacto);
      assert.ok(!compacto.includes(depois) || compacto.includes(primeiro), compacto);
      assert.ok(compacto.includes('Agora: “' + atual + '”'), compacto);
      assert.ok(compacto.length <= 400, compacto);
    }
  }
});

test('uma informação nova depois da cortesia encerra o vínculo da ação anterior', () => {
  for (const resposta of [
    'I have a train to catch.',
    'Thank you for your help. I will take the train.',
    'Thanks for your help, now where is the station?',
    'Thanks for your help, but I cannot bring it.',
    'Thank you for checking but I cannot bring my passport.',
    'Thank you for checking and I need to book a train.',
    'Obrigada por conferir e preciso falar do trem.',
    'Muito obrigada pela ajuda. Não posso levar o passaporte.',
    'Obrigada pelo recado; agora preciso mudar de assunto.',
    'No, thank you for your help.'
  ]) {
    const obtido = resumir([charles(acao), aluna(resposta), charles(perda)]);
    assert.ok(obtido.includes(perda), obtido);
    assert.ok(!obtido.includes('Charles: “' + acao + '”'), obtido);
  }
});

test('a recusa depois do agradecimento tem prioridade quando o contexto ocupa espaço', () => {
  for (const [cedo, primeiro, resposta, depois, tamanho] of [
    [acordo, acao, "Thanks for checking because I can't bring my passport.", perda, 185],
    ['Confirmo domingo.', 'Traga o passaporte.', 'Obrigada pela orientação porque não posso levar o passaporte.',
      'Caso contrário, liberaremos o quarto.', 178],
    [acordo, acao, 'Thank you for checking because I can’t bring my passport.', perda, 181],
    [acordo, acao, 'Obrigada por conferir because I cannot bring my passport.', perda, 181]
  ]) {
    const base = 'Quero trocar de quarto e falar com a recepção. '.repeat(5).slice(0, tamanho - 1) + 'x';
    const obtido = resumir([charles(cedo + ' ' + primeiro), aluna(resposta), charles(depois)], base);
    assert.ok(obtido.includes(base), obtido);
    assert.ok(obtido.includes(resposta), obtido);
    assert.ok(obtido.includes('Agora: “' + atual + '”'), obtido);
    assert.ok(obtido.length <= 400, obtido);
  }
});

test('o agradecimento com uma correção não prolonga a exigência anterior', () => {
  for (const correcao of [
    'Thanks for checking because I meant Monday.',
    'Obrigada por conferir porque quis dizer segunda.'
  ]) {
    const obtido = resumir([charles(acao), aluna(correcao), charles(perda)]);
    assert.ok(obtido.includes(correcao), obtido);
    assert.ok(!obtido.includes('Charles: “' + acao + '”'), obtido);
  }
});

test('a consequência na fala atual conserva a exigência de uma rodada anterior', () => {
  const obtido = resumir([charles(acordo + ' ' + acao), aluna('Thank you for your help!')],
    contexto, perda + ' ' + atual);
  assert.ok(obtido.includes('Charles: “' + acordo + ' ' + acao + '”\nCharles: “' + perda + '”'), obtido);
  assert.ok(obtido.includes('Agora: “' + atual + '”'), obtido);
});

test('a cortesia junto da instrução ou da consequência mantém o vínculo', () => {
  const anterior = acao + ' Thanks for your attention.';
  const seguinte = 'Thanks for checking. ' + perda + ' Please bring your key.';
  const obtido = resumir([charles(anterior), aluna('Thank you for your help!'), charles(seguinte)]);
  assert.ok(obtido.includes('Charles: “' + anterior + '”\nCharles: “' + seguinte + '”'), obtido);
});
