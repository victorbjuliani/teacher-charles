import assert from 'node:assert/strict';
import test from 'node:test';
import { cenas, habilidades } from '../public/cenas.js';
import { avaliar } from '../public/avaliar.js';

const etapas = ['abertura', 'virada', 'confirmacao'];
const casos = {
  cafe: [
    ['Friday at ten works for me.', 'Eleven works for me.', 'See you Friday at eleven.'],
    'Friday at ten.', 'At eleven.', 'Friday at ten or eleven.', 'Sexta às onze.'
  ],
  caminhada: [
    ["I'm free on Saturday.", "Let's meet inside the station.", "We'll meet inside the station on Saturday."],
    'Saturday outside the station.', 'Inside the station.', 'Saturday inside or outside the station.', 'Sábado dentro da estação.'
  ],
  'visita-museu': [
    ['Sunday morning works for me.', 'Half past twelve is fine.', 'See you Sunday at 12:30.'],
    'Sunday at twelve.', 'Sunday.', 'Sunday at twelve or half past twelve.', 'Domingo às doze e meia.'
  ],
  'video-chamada': [
    ['Tuesday is great.', '7 p.m. works for me.', 'Call me Tuesday at seven in the evening.'],
    'Tuesday at seven am.', 'Tuesday at seven.', 'Tuesday or Thursday at seven pm.', 'Terça às sete da noite.'
  ],
  'cha-padaria': [
    ['Can I have black tea to take away?', 'A small cup is fine.', 'Three pounds for a small black tea.'],
    'Three pounds for a large black tea.', 'Small black tea.', 'Small black tea for three or four pounds.', 'Chá preto pequeno por três libras.'
  ],
  'fruta-feira': [
    ['Could I have two apples?', 'No, I asked for two apples.', "I'm paying for two apples."],
    'Three apples.', 'Apples.', 'Two or three apples.', 'Duas maçãs.'
  ],
  sanduba: [
    ["I'll take the chicken sandwich.", 'Could you leave the cheese out?', 'Chicken sandwich with no cheese.'],
    'Chicken sandwich with cheese.', 'Chicken sandwich.', 'Chicken sandwich with or without cheese.', 'Sanduíche de frango sem queijo.'
  ],
  cachecol: [
    ["I'd like the blue one.", 'The green one is fine.', 'Fifteen pounds for the green one.'],
    'The blue scarf for fifteen pounds.', 'Green scarf.', 'The green or blue one for fifteen pounds.', 'Cachecol verde por quinze libras.'
  ],
  aeroporto: [
    ['Could I have an aisle seat?', 'An aisle seat near the front works for me.', 'Yes, an aisle seat near the front.'],
    'A window seat near the front.', 'An aisle seat.', 'An aisle or window seat near the front.', 'Assento de corredor perto da frente.'
  ],
  'trem-oxford': [
    ['Can I buy a ticket to Oxford?', 'I heard platform four.', 'Platform four for the train to Oxford.'],
    'Train to Oxford from platform three.', 'Platform four.', 'Oxford from platform four or five.', 'Oxford na plataforma quatro.'
  ],
  'onibus-centro': [
    ['I need to go downtown.', "I'll catch the number eight.", "I'll take bus number eight to the city center."],
    'Bus number six downtown.', 'Bus eight.', 'Bus number six or eight downtown.', 'Ônibus oito para o centro.'
  ],
  'metro-a-pe': [
    ["I'm looking for another tube station.", 'The station is on King Street.', "I'll turn left onto King Street."],
    'Turn right on King Street.', 'King Street.', 'Left or right at King Street.', 'Viro à esquerda na King Street.'
  ],
  hotel: [
    ['The booking is under Ana Lima.', 'Three is fine.', "I'll pick up my key at three."],
    'I will collect the key at two.', 'The key.', 'The key at two or three.', 'Vou pegar a chave às três.'
  ],
  'mesa-restaurante': [
    ['We have a booking for two people.', 'Inside works for us.', 'A table inside for two people.'],
    'A table for two outside.', 'A table inside.', 'A table for two or three inside.', 'Uma mesa para duas do lado de dentro.'
  ],
  'passeio-barco': [
    ["I am booked on the ten o'clock tour.", "I'll go to pier three.", "Ten o'clock from pier three."],
    'Ten from pier two.', 'Pier three.', 'Ten from pier two or three.', 'Dez horas no píer três.'
  ],
  biblioteca: [
    ['The book is on hold for Ana Lima.', "I'll pick up the book upstairs.", 'Upstairs at the information desk.'],
    'The returns desk upstairs.', 'Upstairs.', 'At the returns or information desk upstairs.', 'No balcão de informações lá em cima.'
  ],
  'troca-blusa': [
    ['This blouse is too small.', "I'll take a medium one.", "I'll swap it for a medium."],
    "I'm exchanging it for a large.", 'Exchange it.', 'Exchange it for a large or a medium.', 'Vou trocar pelo médio.'
  ],
  'bagagem-atrasada': [
    ['My suitcase has not arrived.', 'Could you deliver it to my hotel?', 'Deliver the bag to my hotel tomorrow.'],
    'Deliver it to my hotel today.', 'Tomorrow.', 'To my hotel tomorrow or Friday.', 'Entregue a mala no meu hotel amanhã.'
  ],
  'chave-quarto': [
    ["My room key card isn't working.", 'I can wait here at reception.', 'I will wait at reception.'],
    "I'll wait in my room.", "I'll wait.", 'At reception or upstairs.', 'Vou esperar na recepção.'
  ],
  'cobranca-cafe': [
    ['You charged me twice for my coffee.', 'Could you refund one to my card?', 'Refund just one charge back to my card.'],
    'Refund two charges to my card.', 'Refund one charge.', 'Refund one charge to my card or in cash.', 'Estorne uma cobrança no meu cartão.'
  ],
  cinema: [
    ['The ending surprised me.', 'I liked the music.', 'Yes, I liked the music, and I’d watch it again.'],
    "I'd watch it again because of the ending.", "I'd watch it again.", 'Maybe I would watch it again because of the music.', 'Eu veria de novo por causa da música.'
  ],
  'livro-clube': [
    ['I enjoy reading crime novels.', 'I would like to try a travel guide.', "I'll read a travel guide to discover new places."],
    'I would read a crime novel to discover new places.', "I'll read a travel book.", 'I would read a travel book or a crime book.', 'Vou ler um livro de viagens para descobrir lugares novos.'
  ],
  'viagem-de-trem': [
    ['I have traveled by train before.', 'The scenery was beautiful.', "I'd take the train again because of the view."],
    'I would take a bus again because of the view.', "I'd take the train again.", 'I might take the train again for the view.', 'Pegaria o trem de novo pela paisagem.'
  ],
  'cozinhar-juntas': [
    ['I enjoy cooking soup.', "Let's cook carrot soup.", "We're making carrot soup because we ran out of tomatoes."],
    "We're making tomato soup because we ran out of tomatoes.", "Let's make carrot soup.", "Let's make carrot or tomato soup.", 'Vamos fazer sopa de cenoura porque acabaram os tomates.'
  ]
};

test('catálogo tem quatro situações inéditas e com versão por habilidade', () => {
  assert.deepEqual(habilidades.map(habilidade => habilidade.id),
    ['combinar', 'comprar', 'transporte', 'reservas', 'problemas', 'conversar']);
  assert.equal(cenas.length, 24);
  assert.deepEqual(cenas.map(cena => cena.id).sort(), Object.keys(casos).sort());
  assert.equal(new Set(cenas.map(cena => `${cena.id}@${cena.versao}`)).size, 24);
  assert.equal(new Set(cenas.map(cena => cena.abertura.en)).size, 24);
  assert.deepEqual(cenas[0].tarefas, {
    abertura: 'Diga se você pode encontrar Charles no horário que ele propôs.',
    virada: 'Responda à nova proposta de horário.',
    confirmacao: 'Confirme o dia e a hora do encontro.'
  });
  const grupos = ['Dia a dia', 'Viagens', 'Outras conversas'];
  for (const [indice, habilidade] of habilidades.entries()) {
    assert.ok(grupos.includes(habilidade.grupo));
    assert.ok(habilidade.titulo && habilidade.descritor && habilidade.fonte);
    const itens = cenas.filter(cena => cena.habilidade === habilidade.id);
    assert.deepEqual(itens.map(cena => cena.tipo), ['base', 'mudanca', 'transferencia', 'reserva']);
    assert.deepEqual(itens.map(cena => cena.id), Object.keys(casos).slice(indice * 4, indice * 4 + 4));
    for (const cena of itens) {
      assert.equal(cena.versao, 1);
      assert.ok(['cafe', 'viagem', 'cinema', 'charles'].includes(cena.arte));
      assert.ok(cena.titulo && cena.objetivo && cena.papel && cena.pista && cena.desfecho);
      assert.equal(cena.descritor, habilidade.descritor);
      assert.equal(cena.fonte, habilidade.fonte);
      assert.ok(cena.escuta.pergunta && cena.escuta.opcoes[cena.escuta.correta]);
      assert.equal(new Set(cena.escuta.opcoes).size, 3);
      for (const etapa of [...etapas, 'exemplo']) {
        assert.ok(cena[etapa].en && cena[etapa].pt);
        assert.notEqual(cena[etapa].en, cena[etapa].pt);
      }
      assert.ok(etapas.every(etapa => cena.tarefas[etapa]));
    }
  }
});

for (const cena of cenas) {
  const [[abertura, virada, confirmacao], contradicao, omissao, ambiguidade, portugues] = casos[cena.id];
  for (const [etapa, resposta] of Object.entries({ abertura, virada, confirmacao })) {
    test(`cena ${cena.id} ${etapa}`, () => {
      const esperado = etapa === 'confirmacao' ? cena.desfecho : 'Certo. Vamos continuar.';
      const resultado = avaliar(cena, etapa, resposta);
      assert.equal(resultado.estado, 'avancar', resposta);
      assert.equal(resultado.feedback, esperado);
      assert.equal(resultado.estrategia, false);

      assert.equal(avaliar(cena, etapa, `Not ${resposta.replace(/[.?!]+$/, '')}.`).estado, 'esclarecer');
      assert.equal(avaliar(cena, etapa, 'Não entendi, pode repetir?').estado, 'esclarecer');
      const alternativa = avaliar(cena, etapa, 'No, could I have another option?');
      assert.equal(alternativa.estado, 'alternativa');
      assert.equal(alternativa.estrategia, true);
      assert.ok(alternativa.feedback.includes(cena.tarefas[etapa]));
    });
  }

  test(`cena ${cena.id} dúvidas e retomada`, () => {
    for (const resposta of [contradicao, omissao, ambiguidade, portugues, `${confirmacao} ${contradicao}`]) {
      assert.equal(avaliar(cena, 'confirmacao', resposta).estado, 'esclarecer', resposta);
    }
    assert.equal(avaliar(cena, 'confirmacao', `${contradicao} Sorry, I mean ${confirmacao}`).estado, 'avancar');
    assert.equal(avaliar(cena, 'confirmacao', `${confirmacao} Actually, ${contradicao}`).estado, 'esclarecer');
    assert.equal(avaliar(cena, 'confirmacao', `${confirmacao} I mean`).estado, 'esclarecer');
    const copia = avaliar(cena, 'abertura', cena.exemplo.en);
    assert.equal(copia.estado, 'avancar');
    assert.equal(copia.copia, true);
    assert.equal(avaliar(cena, 'abertura', cena.exemplo.pt).estado, 'esclarecer');
  });
}

const cena = id => cenas.find(item => item.id === id);

test('avaliador aceita paráfrases naturais sem aceitar uma pergunta como confirmação', () => {
  const aeroporto = cena('aeroporto');
  for (const frase of ['Can I sit in the aisle instead?', 'Is there an aisle seat?', "I'd prefer an aisle seat.",
    'No, could I have an aisle seat?', 'An aisle seat, please.', 'An aisle, please.']) {
    assert.equal(avaliar(aeroporto, 'abertura', frase).estado, 'avancar', frase);
  }
  assert.equal(avaliar(aeroporto, 'confirmacao', "I'll take an aisle seat up front.").estado, 'avancar');
  assert.equal(avaliar(aeroporto, 'confirmacao', 'An aisle seat near the front?').estado, 'esclarecer');
  assert.equal(avaliar(cena('cafe'), 'confirmacao', 'See you on Friday at 11:00.').estado, 'avancar');
  for (const pergunta of ['See you Friday at eleven?', 'Friday at eleven?!', 'Friday at eleven？',
    'Friday at eleven?…', 'Friday at eleven⁇', 'Friday at eleven?,', 'Friday at eleven?;',
    'Friday at eleven? …']) {
    const resultado = avaliar(cena('cafe'), 'confirmacao', pergunta);
    assert.equal(resultado.estado, 'esclarecer');
    assert.equal(resultado.estrategia, false);
  }
  assert.equal(avaliar(cena('troca-blusa'), 'abertura', "My blouse's too small.").estado, 'avancar');
  assert.equal(avaliar(cena('sanduba'), 'virada', 'No cheese on the chicken sandwich, please.').estado, 'avancar');
  const cafe = cena('cafe');
  assert.equal(avaliar(cafe, 'confirmacao', 'Friday   at eleven.').estado, 'avancar');
  assert.equal(avaliar(cafe, 'abertura', 'Friday at ten works for me?').estado, 'esclarecer');
  const pedido = { ...cafe, criterios: { confirmacao: /could i have another coffee/ } };
  assert.equal(avaliar(pedido, 'confirmacao', 'Could I have another coffee?').estado, 'esclarecer');
  assert.equal(avaliar(cena('cinema'), 'confirmacao', "I wouldn't watch it again even though I liked the music.").estado, 'avancar');
});

test('avaliador mantém a confirmação aberta com interrogação e exclamação de largura inteira', () => {
  const resultado = avaliar(cena('cafe'), 'confirmacao', 'Friday at eleven？！');
  assert.equal(resultado.estado, 'esclarecer');
  assert.equal(resultado.estrategia, false);
});

test('avaliador preserva opções de opinião e formulações simples que mantêm o sentido', () => {
  for (const [id, etapa, frase] of [
    ['cinema', 'abertura', 'I guessed the ending.'],
    ['livro-clube', 'abertura', 'I like biographies.'],
    ['cozinhar-juntas', 'abertura', 'I like to cook pasta.'],
    ['aeroporto', 'confirmacao', 'Aisle seat near front.'],
    ['cha-padaria', 'confirmacao', 'Small black tea for £3.'],
    ['cachecol', 'confirmacao', '£15 for the green scarf.']
  ]) {
    assert.equal(avaliar(cena(id), etapa, frase).estado, 'avancar', frase);
  }
});

test('avaliador aceita concordância com oferta única e pede os dados ao fechar', () => {
  const ofertasAbertura = ['cafe', 'caminhada', 'visita-museu', 'video-chamada', 'cachecol'];
  const ofertasVirada = [...ofertasAbertura, 'cha-padaria', 'aeroporto', 'hotel', 'mesa-restaurante', 'biblioteca',
    'troca-blusa', 'bagagem-atrasada', 'chave-quarto', 'cobranca-cafe', 'livro-clube', 'cozinhar-juntas'];
  for (const item of cenas) {
    for (const etapa of etapas) {
      const ofertas = etapa === 'abertura' ? ofertasAbertura : etapa === 'virada' ? ofertasVirada : [];
      const espera = ofertas.includes(item.id) ? 'avancar' : 'esclarecer';
      assert.equal(avaliar(item, etapa, 'Yes, that works for me.').estado, espera, `${item.id} ${etapa}`);
    }
  }
  const aeroporto = cena('aeroporto');
  for (const frase of ['Yes, thank you.', 'Yes, that’s fine.', 'The front is fine.']) {
    assert.equal(avaliar(aeroporto, 'virada', frase).estado, 'avancar', frase);
    assert.equal(avaliar(aeroporto, 'confirmacao', frase).estado, 'esclarecer', frase);
  }
  for (const frase of ['Yes.', 'Yes, thanks!', 'Sure, see you then.', 'Friday at ten is perfect.']) {
    assert.equal(avaliar(cena('cafe'), 'abertura', frase).estado, 'avancar', frase);
  }
  for (const frase of ['Yes.', 'Yes, thank you.']) {
    assert.equal(avaliar(aeroporto, 'abertura', frase).estado, 'esclarecer', frase);
    assert.equal(avaliar(cena('cha-padaria'), 'abertura', frase).estado, 'esclarecer', frase);
  }
  for (const frase of ['No, thank you.', 'No, that’s fine.', 'Yes, no.', 'Yes, I can’t do that.']) {
    assert.equal(avaliar(aeroporto, 'virada', frase).estado, 'esclarecer', frase);
  }
  assert.equal(avaliar(cena('cafe'), 'virada', 'That works for me?').estado, 'esclarecer');
  const fimComOferta = { ...cena('cafe'), oferta: ['confirmacao'] };
  assert.equal(avaliar(fimComOferta, 'confirmacao', 'That works for me.').estado, 'esclarecer');
});

test('avaliador aceita “See you then” só para um encontro ou uma chamada', () => {
  const encontros = ['cafe', 'caminhada', 'visita-museu', 'video-chamada'];
  for (const item of cenas) {
    for (const etapa of etapas) {
      const encontro = encontros.includes(item.id) && etapa !== 'confirmacao';
      const voltaAoHotel = item.id === 'hotel' && etapa === 'virada';
      const esperado = encontro || voltaAoHotel ? 'avancar' : 'esclarecer';
      assert.equal(avaliar(item, etapa, 'Sure, see you then.').estado, esperado, `${item.id} ${etapa}`);
    }
  }
  assert.equal(avaliar(cena('cafe'), 'virada', 'See you then?').estado, 'esclarecer');
  assert.equal(avaliar(cena('cafe'), 'virada', 'Thanks, see you soon.').estado, 'esclarecer');
});

test('avaliador registra estratégia de escuta sem avançar por dúvida', () => {
  const cafe = cena('cafe');
  for (const frase of ['Could you say that again, please?', 'Please, could you speak more slowly?', 'I didn’t catch that.',
    'Did you say eleven?', 'Do you mean Friday?', 'Was that eleven?', 'Can you speak slower?', 'Could you repeat the question?']) {
    const resultado = avaliar(cafe, 'confirmacao', frase);
    assert.deepEqual(resultado, {
      estado: 'repetir', feedback: 'Ouça essa parte de novo. Depois, responda quando quiser.',
      estrategia: true, copia: false
    }, frase);
  }
  const repetir = avaliar(cena('aeroporto'), 'abertura', 'I don’t understand. Can you say that again?');
  assert.equal(repetir.estado, 'repetir');
  assert.equal(repetir.estrategia, true);
  assert.equal(avaliar(cafe, 'confirmacao', 'Pode falar mais devagar?').estrategia, false);
  assert.equal(avaliar(cafe, 'confirmacao', 'Yes. No.').estrategia, false);
  assert.equal(avaliar(cafe, 'confirmacao', 'Could you say that again? Friday at eleven.').estado, 'esclarecer');
  assert.equal(avaliar(cafe, 'confirmacao', 'Just to confirm: Friday at eleven?').estrategia, true);
  assert.equal(avaliar(cafe, 'confirmacao', 'Just to confirm: Friday at eleven?').estado, 'esclarecer');
  assert.equal(avaliar(cafe, 'confirmacao', 'Just to confirm: Friday at ten?').estrategia, false);
  const confirmado = avaliar(cafe, 'confirmacao', 'Just to confirm, Friday at eleven.');
  assert.equal(confirmado.estado, 'avancar');
  assert.equal(confirmado.estrategia, true);
});

test('avaliador mantém pedidos de alternativa em aberto até resolver a etapa', () => {
  const cafe = cena('cafe');
  for (const frase of ['No, that doesn’t work for me. Do you have a different time?', 'Could we meet at twelve instead?',
    'How about Saturday instead?', 'Is there a later time?', 'What else is available?', 'Any other days?']) {
    const alternativa = avaliar(cafe, 'virada', frase);
    assert.equal(alternativa.estado, 'alternativa', frase);
    assert.equal(alternativa.estrategia, true);
  }
  for (const frase of ["I'd prefer a window seat.", 'Could I sit near the back instead?', 'No, I would prefer a seat near the back.']) {
    assert.equal(avaliar(cena('aeroporto'), 'virada', frase).estado, 'alternativa');
  }
  assert.equal(avaliar(cafe, 'virada', 'No.').estado, 'esclarecer');
  assert.equal(avaliar(cafe, 'virada', 'Could we meet on sexta instead?').estado, 'esclarecer');
  assert.equal(avaliar(cafe, 'virada', 'Could we try a different time and a different day?').estado, 'esclarecer');
  assert.equal(avaliar(cafe, 'virada', 'Eleven works for me.').estado, 'avancar');
});

test('avaliador distingue cópia, palavras próprias e texto de outra etapa', () => {
  const aeroporto = cena('aeroporto');
  assert.equal(avaliar(aeroporto, 'abertura', '  Could I have an AISLE seat, please?  ').copia, true);
  assert.equal(avaliar(aeroporto, 'abertura', 'Can I have an aisle seat?').copia, false);
  for (const [id, etapa, frase, copia, estado = 'avancar'] of [
    ['aeroporto', 'abertura', 'No, could I have an aisle seat?', true],
    ['aeroporto', 'abertura', 'No, could I have an aisle seat, please?', true],
    ['aeroporto', 'abertura', 'No, please, could I have an aisle seat?', true, 'esclarecer'],
    ['aeroporto', 'abertura', 'No, can I have an aisle seat?', false],
    ['fruta-feira', 'virada', "No, I'd like two apples.", true],
    ['fruta-feira', 'virada', "No, I'd like just two apples.", false]
  ]) {
    const resultado = avaliar(cena(id), etapa, frase);
    assert.equal(resultado.estado, estado, frase);
    assert.equal(resultado.copia, copia, frase);
  }
  const recusaSemPedido = avaliar(aeroporto, 'abertura', 'No, an aisle seat?');
  assert.equal(recusaSemPedido.estado, 'esclarecer');
  assert.equal(recusaSemPedido.copia, false);
  assert.equal(avaliar(cena('cafe'), 'confirmacao', 'No, Friday at eleven.').estado, 'esclarecer');
  const copiaComIntroducao = avaliar(cena('cafe'), 'abertura', 'Just to confirm, I can meet on Friday at ten.');
  assert.equal(copiaComIntroducao.copia, true);
  assert.equal(copiaComIntroducao.estado, 'avancar');
  assert.equal(avaliar(aeroporto, 'abertura', 'Ｃｏｕｌｄ Ｉ have an aisle seat？').copia, true);
  const respostaDeslocada = avaliar(aeroporto, 'confirmacao', aeroporto.exemplo.en);
  assert.equal(respostaDeslocada.copia, true);
  assert.equal(respostaDeslocada.estado, 'esclarecer');
  assert.equal(avaliar(cena('cinema'), 'abertura', 'I DIDN’T expect that ending!').copia, true);
});

test('avaliador usa só a correção explícita e preserva o sentido dos números', () => {
  const cafe = cena('cafe');
  for (const frase of ['Friday at ten. Sorry, Friday at eleven.', 'Friday at ten. Actually, Friday at eleven.',
    'Friday at ten? Actually, Friday at eleven.', 'Friday at ten! Actually, Friday at eleven.',
    'Friday at ten, Actually, Friday at eleven.', 'Friday at ten; Correction: Friday at eleven.',
    'Friday at ten I mean Friday at eleven.', 'Friday at ten I  mean: Friday at eleven.',
    'Friday at ten I mean : Friday at eleven.',
    'Friday at nine I mean Friday at ten I mean Friday at eleven.',
    'Friday at ten, I mean Friday at eleven.', 'Friday at ten. Correction: Friday at eleven.',
    'Friday at ten. Actually, I mean Friday at eleven.', 'Friday at ten; sorry, I mean Friday at eleven.',
    'Friday at ten; sorry I mean Friday at eleven.', 'Friday at ten! Sorry, Friday at eleven.',
    'Actually, Friday at eleven.', 'Sorry, Friday at eleven.', 'I mean, Friday at eleven.',
    "I'm not sure. Actually, Friday at eleven."]) {
    assert.equal(avaliar(cafe, 'confirmacao', frase).estado, 'avancar', frase);
  }
  for (const frase of ['Friday at ten. Friday at eleven.', 'I do not mean Friday at eleven.',
    'Friday at ten I meanFriday at eleven.', 'Friday at tenI mean Friday at eleven.',
    "I'm not sure, sorry, Friday at eleven.", 'I am not sure if I mean Friday at eleven.',
    "I'm not sure. Sorry, Friday at eleven.", "I'm not quite sure. Sorry, Friday at eleven.",
    "I'm not really very certain. Sorry, Friday at eleven.", "I'm not 100% sure. Sorry, Friday at eleven.",
    "I'm not, like, sure. Sorry, Friday at eleven.",
    'Friday at ten. Actually, maybe Friday at eleven.',
    'Friday at ten. I mean Friday at eleven?…', "I don't know. Sorry, Friday at eleven.",
    'Friday at ten?! Sorry, Friday at eleven.', 'Friday at ten, sorry, Friday at eleven.',
    'Friday at ten? Sorry, Friday at eleven.',
    'I do not know. Sorry, Friday at eleven.', 'Maybe ten. Sorry, Friday at eleven.',
    'Perhaps ten. Sorry, Friday at eleven.', 'It might be ten. Sorry, Friday at eleven.',
    'I think ten. Sorry, Friday at eleven.', 'I guess ten. Sorry, Friday at eleven.',
    'I am unsure. Sorry, Friday at eleven.', 'I am not certain. Sorry, Friday at eleven.',
    'Could you repeat that, sorry, Friday at eleven.',
    "Friday at ten. Actually, I'm not sure if I mean Friday at eleven."]) {
    assert.equal(avaliar(cafe, 'confirmacao', frase).estado, 'esclarecer', frase);
  }
  assert.equal(avaliar(cena('cha-padaria'), 'confirmacao', 'Small black tea for 3:00 pounds.').estado, 'esclarecer');
  assert.equal(avaliar(cena('fruta-feira'), 'confirmacao', '2:00 apples.').estado, 'esclarecer');
});

test('avaliador mantém a pausa depois de p.m. ao interpretar uma correção', () => {
  const chamada = cena('video-chamada');
  for (const frase of ['Tuesday at six p.m. Actually, Tuesday at seven p.m.',
    'Tuesday at six p.m. I mean Tuesday at seven p.m.']) {
    assert.equal(avaliar(chamada, 'confirmacao', frase).estado, 'avancar', frase);
  }
  assert.equal(avaliar(chamada, 'confirmacao', 'Tuesday at six pm Actually, Tuesday at seven p.m.').estado, 'esclarecer');
  assert.equal(avaliar(chamada, 'confirmacao', 'Tuesday at six p.m. Actually, Tuesday at seven p.m.?').estado, 'esclarecer');
  assert.equal(avaliar(chamada, 'confirmacao', "I'm not quite sure about six p.m. Sorry, Tuesday at seven p.m.").estado, 'esclarecer');
  assert.equal(avaliar(chamada, 'virada', '7 p.m., works for me.').estado, 'avancar');
});

test('avaliador distingue correção, dúvida e recusa nas 72 etapas', () => {
  for (const item of cenas) {
    for (const [indice, etapa] of etapas.entries()) {
      const certa = casos[item.id][0][indice];
      const resposta = certa[0].toLowerCase() + certa.slice(1);
      for (const [inicio, esperado] of [
        ['Wait I mean ', 'avancar'],
        ["I'm not quite sure. Actually, ", 'avancar'],
        ["I'm not quite sure. Sorry, ", 'esclarecer'],
        ['I am not sure if I mean ', 'esclarecer'],
        ['Do you know what I mean ', 'esclarecer'],
        ["I don't think I mean ", 'esclarecer'],
        ['How can you be sure I mean ', 'esclarecer'],
        ['How can you be sure, I mean ', 'esclarecer'],
        ['No. Sorry, ', 'esclarecer'],
        ["No, I can't make it. Sorry, ", 'esclarecer'],
        ["No, I can't make it. Actually, ", 'avancar'],
        ['No, maybe ', 'esclarecer']
      ]) {
        const frase = inicio + resposta;
        assert.equal(avaliar(item, etapa, frase).estado, esperado, `${item.id} ${etapa}: ${frase}`);
      }
    }
  }
  const cafe = cena('cafe');
  for (const frase of ['No. Sorry, that works for me.', 'No! Sorry, that works for me.',
    'No, thanks. Sorry, that works for me.', 'No thank you. Sorry, that works for me.',
    "No, I can't make it. Sorry, that works for me.", "I can't make it. Sorry, that works for me.",
    'That does not work for me. Sorry, that works for me.',
    'If I mean eleven works for me.', 'Let me check whether I mean eleven works for me.']) {
    assert.equal(avaliar(cafe, 'virada', frase).estado, 'esclarecer', frase);
  }
  assert.equal(avaliar(cafe, 'virada', 'No. Actually, that works for me.').estado, 'avancar');
  assert.equal(avaliar(cafe, 'virada', "No, I can't make it. Actually, that works for me.").estado, 'avancar');
});

test('avaliador distingue revisão, dúvida e recusa nas falas do parecer', () => {
  const cafe = cena('cafe');
  const casos = [
    ['confirmacao', "I don't think I mean Friday at eleven.", 'esclarecer'],
    ['confirmacao', 'How can you be sure I mean Friday at eleven', 'esclarecer'],
    ['confirmacao', 'Maybe Friday at ten I mean Friday at eleven.', 'avancar'],
    ['virada', "No, I can't make it. Sorry, that works for me.", 'esclarecer']
  ];
  assert.deepEqual(casos.map(([etapa, fala]) => [fala, avaliar(cafe, etapa, fala).estado]),
    casos.map(([, fala, esperado]) => [fala, esperado]));
});

test('avaliador exige uma proposta reconhecível para corrigir com I mean em fala corrida', () => {
  const cafe = cena('cafe');
  for (const [anterior, esperado] of [
    ['Maybe Friday at ten', 'avancar'],
    ['Maybe Friday at ten.', 'avancar'],
    ['Perhaps on Friday at 10:30', 'avancar'],
    ['Friday at ten am', 'avancar'],
    ["Friday at ten o'clock", 'avancar'],
    ['At ten', 'avancar'],
    ['See you Friday at eleven', 'avancar'],
    ["I'm not sure;", 'avancar'],
    ["I'm not sure.", 'avancar'],
    ["I'm not sure!", 'avancar'],
    ['How can you be sure?', 'avancar'],
    ["I don't think", 'esclarecer'],
    ['How can you be sure', 'esclarecer'],
    ['Are you sure about Friday at ten', 'esclarecer'],
    ['Do you think I meant Friday at ten', 'esclarecer'],
    ['Friday at ten or twelve', 'esclarecer'],
    ['Wait for me', 'esclarecer']
  ]) {
    const frase = `${anterior} I mean Friday at eleven.`;
    assert.equal(avaliar(cafe, 'confirmacao', frase).estado, esperado, frase);
  }
  for (const [id, etapa, frase, esperado] of [
    ['fruta-feira', 'abertura', 'Maybe three apples I mean two, please.', 'avancar'],
    ['fruta-feira', 'abertura', 'Only 3 apples I mean two, please.', 'avancar'],
    ['fruta-feira', 'abertura', '2:00 apples I mean two, please.', 'esclarecer'],
    ['fruta-feira', 'virada', 'No, just three I mean no, two, please.', 'avancar'],
    ['fruta-feira', 'virada', 'I think there are three apples I mean no, two, please.', 'esclarecer'],
    ['mesa-restaurante', 'abertura', 'Four people I mean two, please.', 'avancar'],
    ['mesa-restaurante', 'confirmacao', 'Four people I mean two, please.', 'esclarecer'],
    ['video-chamada', 'confirmacao', 'Tuesday at six pm I mean Tuesday at seven p.m.', 'avancar'],
    ['cafe', 'confirmacao', 'Friday at ten actually Friday at eleven.', 'esclarecer'],
    ['cafe', 'confirmacao', 'Friday at ten I mean Friday at eleven?', 'esclarecer'],
    ['cafe', 'confirmacao', 'Maybe Friday at ten I mean perhaps Friday at eleven.', 'esclarecer']
  ]) {
    assert.equal(avaliar(cena(id), etapa, frase).estado, esperado, frase);
  }
});

test('pedido de desculpa mantém recusa e proposta contraditória em aberto', () => {
  for (const item of cenas) {
    for (const etapa of item.oferta ?? []) {
      for (const recusa of ['No', 'No, thanks', "No, I can't make it", 'That does not work for me']) {
        for (const pausa of ['. ', '! ', '? ', '; ', ', ', ' ']) {
          for (const proposta of ['ten', '12', 'just three', 'only 4 apples']) {
            for (const aceite of ['that works for me', 'yes']) {
              const frase = `${recusa}${pausa}${proposta}. Sorry, ${aceite}.`;
              assert.equal(avaliar(item, etapa, frase).estado, 'esclarecer', `${item.id} ${etapa}: ${frase}`);
            }
          }
        }
      }
    }
  }
  for (const [marcador, esperado] of [['Sorry', 'esclarecer'], ['Actually', 'esclarecer'], ['I mean', 'esclarecer']]) {
    const frase = `No. Ten. ${marcador}, that works for me.`;
    assert.equal(avaliar(cena('cafe'), 'virada', frase).estado, esperado, frase);
  }
  for (const anterior of ['No. Three,', 'No! 3 apples,', 'No; just three,']) {
    const frase = `${anterior} I mean no, just two.`;
    assert.equal(avaliar(cena('fruta-feira'), 'virada', frase).estado, 'esclarecer', frase);
  }
});

test('I mean revisa proposta inteira, inclusive com valor errado e cortesia', () => {
  const enquadramentos = [
    ['cafe', 'confirmacao', 'Friday at eleven',
      ['Friday at ten', "Let's meet Friday at ten", "We'll meet on Saturday at 8", 'We will meet at twelve',
        'See you Friday at 9:30', "I'm free on Friday at 10", 'I am free on Saturday', 'Wednesday morning',
        "Let's make it at 10", 'Friday at ten works for me', 'Thursday at nine is perfect', 'I can do Friday at 9',
        "I'll meet on Saturday at 10", "I can meet Friday at ten o'clock"]],
    ['video-chamada', 'confirmacao', 'Tuesday at seven p.m',
      ['Tuesday at six pm', 'Call me on Monday at 6 p.m.', "Let's talk Tuesday at six", 'I can call at 5 am',
        'I will speak at six in the evening on Monday', 'We can talk at 5 pm']],
    ['visita-museu', 'confirmacao', 'Sunday at twelve thirty',
      ['I can go on Saturday morning', 'See you at half past ten on Saturday', 'Eleven thirty on Sunday is fine', 'Sunday at ten is good', 'Ten thirty is great']],
    ['fruta-feira', 'abertura', 'two, please',
      ["I'd like three apples", 'I would like only 4 apples', 'I want five apples', 'Could I have just 3 apples', 'Can I have 5 apples']],
    ['fruta-feira', 'virada', 'no, just two',
      ['No, just three', 'No, only 4 apples', 'I asked for six apples', 'I said only 4',
        'No, I only wanted seven apples', "No, I'd like just 5 apples"]],
    ['fruta-feira', 'confirmacao', 'two apples', ["I'm paying for five apples", "I'll take three apples"]],
    ['mesa-restaurante', 'abertura', 'two, please',
      ['Four people', 'A table for four', 'We have a reservation for five people', "We're six people", 'No, only twelve',
        'I have a booking for 14', "It's for three", 'Table for 15']]
  ];
  const formas = [
    ['', ''], ['', ', please,'], ['Okay, ', ', thanks,'], ['Sure, ', ', thank you,'], ['Maybe ', ''], ['Perhaps ', '']
  ];
  for (const [id, etapa, resposta, propostas] of enquadramentos) {
    const item = cena(id);
    for (const proposta of propostas) {
      for (const [abertura, cortesia] of formas) {
        const inicio = `${abertura}${proposta}${cortesia} I mean`;
        for (const [final, esperado] of [[`${resposta}.`, 'avancar'], [`${resposta}?`, 'esclarecer'], [`maybe ${resposta}.`, 'esclarecer']]) {
          const frase = `${inicio} ${final}`;
          assert.equal(avaliar(item, etapa, frase).estado, esperado, `${id} ${etapa}: ${frase}`);
        }
      }
      for (const inicio of ['Do you think ', 'I don’t know if ', 'Are you sure ', 'I never said ']) {
        const frase = `${inicio}${proposta.replace(/\.$/, '')} I mean ${resposta}.`;
        assert.equal(avaliar(item, etapa, frase).estado, 'esclarecer', `${id} ${etapa}: ${frase}`);
      }
    }
  }

  for (const [id, etapa, frase] of [
    ['metro-a-pe', 'virada', 'The station is on King Street I mean I need to go to King Street.'],
    ['trem-oxford', 'virada', 'Three, please, I mean four.']
  ]) {
    assert.equal(avaliar(cena(id), etapa, frase).estado, 'avancar', frase);
  }
  for (const [id, etapa, anterior, resposta] of [
    ['cafe', 'confirmacao', "I'd like three apples", 'Friday at eleven'],
    ['fruta-feira', 'abertura', "Let's meet Friday at ten", 'two apples'],
    ['fruta-feira', 'abertura', "I'd like 3:00 apples", 'two apples'],
    ['fruta-feira', 'abertura', 'Can I have three or four apples', 'two apples'],
    ['mesa-restaurante', 'abertura', 'A table for four or six', 'two people'],
    ['cafe', 'confirmacao', "Let's meet Friday at ten or twelve", 'Friday at eleven'],
    ['cafe', 'confirmacao', 'Friday at ten on Saturday', 'Friday at eleven'],
    ['cafe', 'confirmacao', "Let's meet Friday at ten works for me", 'Friday at eleven'],
    ['fruta-feira', 'abertura', 'Three apples tomorrow', 'two apples'],
    ['trem-oxford', 'virada', 'How can you be sure', 'platform four']
  ]) {
    const frase = `${anterior} I mean ${resposta}.`;
    assert.equal(avaliar(cena(id), etapa, frase).estado, 'esclarecer', `${id} ${etapa}: ${frase}`);
  }
});

test('I mean corrige uma proposta após pausa e cortesia', () => {
  const casos = [
    ['cafe', 'confirmacao', 'Friday at ten', 'Friday at eleven'],
    ['video-chamada', 'confirmacao', 'Tuesday at 6:30 p.m.', 'Tuesday at seven p.m.'],
    ['visita-museu', 'confirmacao', 'Sunday at half past ten', 'Sunday at twelve thirty'],
    ['fruta-feira', 'abertura', 'Three apples', 'two, please'],
    ['mesa-restaurante', 'abertura', 'A table for five', 'two people'],
    ['trem-oxford', 'virada', 'Three', 'four'],
    ['metro-a-pe', 'virada', 'The station is on King Street', 'I need to go to King Street']
  ];
  for (const [id, etapa, proposta, correcao] of casos) {
    for (const pausa of ['. ', '! ', '? ', '; ', ', ']) {
      for (const cortesia of ['Okay,', 'Yes', 'please,', 'Thank you.', 'Okay. Thank you,']) {
        for (const marcador of ['I mean', 'Sorry, I mean']) {
          const inicio = `${proposta}${pausa}${cortesia} ${marcador}`;
          for (const [final, esperado] of [[`${correcao}.`, 'avancar'], [`${correcao}?`, 'esclarecer'],
            [`maybe ${correcao}.`, 'esclarecer']]) {
            const texto = `${inicio} ${final}`;
            assert.equal(avaliar(cena(id), etapa, texto).estado, esperado, `${id}/${etapa}: ${texto}`);
          }
        }
      }
    }
  }
  for (const inicio of [
    'No. Friday at ten.', 'No! Friday at ten!', 'No; Friday at ten;',
    "I can't make it. Friday at ten.", "I'm not sure if Friday at ten.", 'Do you think Friday at ten?',
    'Friday at ten or twelve.', 'Friday at ten. I am not sure.'
  ]) {
    const texto = `${inicio} Okay, I mean Friday at eleven.`;
    assert.equal(avaliar(cena('cafe'), 'confirmacao', texto).estado, 'esclarecer', texto);
  }
  for (const texto of [
    'No. Three. Okay, I mean no, two.', 'No! Three! Okay, I mean no, two.',
    'No; Three; Okay, I mean no, two.', 'Threeokay, I mean no, two.',
    'Three . Okay, apples I mean no, two.'
  ]) {
    assert.equal(avaliar(cena('fruta-feira'), 'virada', texto).estado, 'esclarecer', texto);
  }
  for (const [texto, esperado] of [
    ['Friday at ten.Okay, I mean Friday at eleven.', 'avancar'],
    ['Friday at ten. Okay, yes, I mean Friday at eleven.', 'avancar'],
    ['Friday at ten. Okay,yeah, I mean Friday at eleven.', 'avancar'],
    ['Friday at ten!,Okay, I mean Friday at eleven.', 'avancar'],
    ['Friday at ten.Okay, Yes .! I mean Friday at eleven.', 'avancar'],
    ['Wait. Okay, I mean Friday at eleven.', 'avancar'],
    ['Friday at ten. Okay, I mean Friday at nine! Thanks, I mean Friday at eleven.', 'avancar'],
    ['Maybe Friday at ten. Okay, I mean Friday at eleven.', 'avancar'],
    ['No. Actually, Friday at eleven.', 'avancar']
  ]) {
    assert.equal(avaliar(cena('cafe'), 'confirmacao', texto).estado, esperado, texto);
  }
});

test('Sorry seguido de anuência simples mantém o conflito da proposta', () => {
  for (const [id, etapa, horas] of [
    ['cafe', 'virada', ['Half past ten', 'Ten thirty', '10:30', 'Friday at ten', 'Ten o’clock', 'Ten a.m.', '10:30 AM', 'At 10:30 on Friday']],
    ['mesa-restaurante', 'virada', ['Half past eight', 'Eight thirty', '8:30', 'At eight in the evening', '8:30 p.m.']],
    ['visita-museu', 'virada', ['Twelve', 'Half past ten', '10:30', 'Sunday at 10:30']],
    ['video-chamada', 'virada', ['Six in the evening', 'Six a.m.', '6:30 p.m.']],
    ['cafe', 'abertura', ['Friday at eleven', 'Half past nine', '9:30 am']],
    ['hotel', 'virada', ['Four', '4:30', 'Half past four']]
  ]) {
    for (const hora of horas) {
      for (const pausa of ['.', '!', '?', '?!', ',', ';', '']) {
        for (const anuencia of ['Yes', 'Okay, thanks', 'That works for me', 'I can make it', 'See you then']) {
          for (const desculpa of ['Sorry, ', 'Sorry, sorry, ']) {
            const texto = `${hora.replace(/\.$/, '')}${pausa} ${desculpa}${anuencia}.`;
            assert.equal(avaliar(cena(id), etapa, texto).estado, 'esclarecer', `${id}/${etapa}: ${texto}`);
          }
        }
      }
    }
  }
  for (const [id, etapa, texto, esperado] of [
    ['cafe', 'virada', 'Half past ten. Okay, I mean yes.', 'esclarecer'],
    ['cafe', 'virada', '10:30 a.m. Okay, I mean yes.', 'esclarecer'],
    ['cafe', 'virada', 'Half past ten. Okay, I mean eleven works for me.', 'avancar'],
    ['cafe', 'virada', 'Wait. Okay, I mean yes.', 'avancar'],
    ['cafe', 'virada', 'Ten. I mean yes.', 'esclarecer'],
    ['cafe', 'virada', 'No. Okay. Actually, yes.', 'avancar'],
    ['cafe', 'virada', 'Ten. Okay. I mean yes.', 'esclarecer'],
    ['cafe', 'virada', 'Ten. Okay! I mean yes.', 'esclarecer'],
    ['cafe', 'virada', 'Ten. Okay? I mean yes.', 'esclarecer'],
    ['cafe', 'virada', 'Ten. Okay; I mean yes.', 'esclarecer'],
    ['cafe', 'virada', 'Ten. Okay ,! I mean yes.', 'esclarecer'],
    ['cafe', 'virada', 'Ten. Okay, I mean yes.', 'esclarecer'],
    ['cafe', 'virada', 'Half past ten. Sorry, eleven works for me.', 'avancar'],
    ['cafe', 'virada', '10:30 a.m. Sorry, let’s make it 11:00.', 'avancar'],
    ['cafe', 'virada', '10:30 a.m. Sorry, sorry, eleven works for me.', 'avancar'],
    ['cafe', 'virada', '10:30 a.m. Sorry, eleven works for me?', 'esclarecer'],
    ['cafe', 'virada', '10:30 a.m. Sorry, ten works for me.', 'esclarecer'],
    ['cafe', 'virada', '10:30 a.m. Sorry, maybe eleven works for me.', 'esclarecer'],
    ['cafe', 'virada', '10:30 a.m. Sorry, could you repeat the time?', 'repetir'],
    ['cafe', 'virada', '10:30 a.m. Sorry, could we meet at twelve instead?', 'alternativa'],
    ['cafe', 'virada', '10:30 a.m. Sorry, actually, yes.', 'esclarecer'],
    ['cafe', 'virada', '10:30 a.m. Sorry, twelve. Actually, yes.', 'esclarecer'],
    ['cafe', 'virada', '10:30 a.m. Sorry, no. Ten. Sorry, yes.', 'esclarecer'],
    ['cafe', 'virada', 'No. Ten. Sorry, yes.', 'esclarecer'],
    ['cafe', 'virada', "I'm not sure. Sorry, eleven works for me.", 'esclarecer'],
    ['cafe', 'virada', 'Sorry, yes.', 'avancar'],
    ['visita-museu', 'virada', 'Half past ten. Sorry, half past twelve is fine.', 'avancar'],
    ['video-chamada', 'virada', '6:30 p.m. Sorry, seven in the evening is fine.', 'avancar']
  ]) {
    assert.equal(avaliar(cena(id), etapa, texto).estado, esperado, `${id}/${etapa}: ${texto}`);
  }
});

test('anuência genérica conserva a comparação com o horário de cada oferta', () => {
  const ofertas = [
    ['cafe', 'abertura',
      ['Friday at ten', 'At 10:00', 'Ten', 'On Friday', 'Friday morning', '10a.m.', '10 a.m.', 'Ten in the morning', '10:00 on Friday'],
      ['Friday at eleven', 'Half past ten', 'Sunday at ten', 'On Sunday', 'Friday evening', '10 p.m.', '10pm', 'Ten at night', '10:01']],
    ['cafe', 'virada',
      ['Friday at eleven', 'At 11:00', 'At eleven', 'Eleven o’clock', 'At 11 in the morning on Friday', 'I can make it at eleven', 'Eleven o’clock in the morning', 'Eleven zero'],
      ['Ten', 'Half past ten', '11:30', 'Thursday at eleven', 'At eleven in the evening', 'At eleven p.m.', 'Ten works for me', 'I can make it at ten', 'Quarter past ten', 'A quarter to eleven', 'Eleven fifteen', 'Eleven eighteen', 'Eleven twenty-five', 'Eleven oh five']],
    ['visita-museu', 'virada',
      ['Sunday at twelve thirty', '12:30', 'Half past twelve', 'Half past noon', 'Half past midday', '12.30', '12:30 pm', 'Half past twelve in the afternoon'],
      ['Twelve', 'Noon', 'Midday', 'Half past midnight', '12:00', '12:30 a.m.', 'Sunday morning', 'Half past eleven', 'Half past twelve thirty', 'Saturday at twelve thirty']],
    ['video-chamada', 'virada',
      ['Tuesday at seven in the evening', 'At seven p.m.', '7 pm', '19:00', 'I can call at seven'],
      ['Tuesday at six', 'Tuesday in the morning', 'At seven, Monday', 'At seven am', 'Seven in the morning', 'Half past seven', 'Monday at seven pm', 'I can call at eight', '19 p.m.']],
    ['hotel', 'virada',
      ['At three', '3:00', 'Three', '15:00', 'Three in the afternoon', "I'll come back at three"],
      ['At four', 'Two thirty', '2:00', 'Half past three', '03:00 am', 'At three a.m.', 'Three in the evening', "I'll come back at four"]],
    ['mesa-restaurante', 'virada',
      ['At seven', '7:00', 'Seven in the evening', 'Seven at night', 'At 7 p.m.', '19:00'],
      ['At eight', 'Half past eight', 'Seven thirty', 'At seven am', '07:00 in the morning', '20:00']]
  ];
  for (const [id, etapa, certas, erradas] of ofertas) {
    const item = cena(id);
    for (const hora of [...certas, ...erradas]) {
      for (const marcador of ['Sorry,', 'Sorry, I mean', 'I mean', 'Okay, I mean',
        'Sorry, actually,', 'Actually,', 'Correction:', 'Sorry, sorry,',
        'Actually. Sorry,', 'Sorry; I mean', 'I mean! Sorry,', 'Sorry, Okay, I mean']) {
        for (const aceite of ['yes.', 'that works for me.', 'okay.', 'I can make it.']) {
          const texto = hora.replace(/\.$/, '') + '. ' + marcador + ' ' + aceite;
          assert.equal(avaliar(item, etapa, texto).estado, certas.includes(hora) ? 'avancar' : 'esclarecer', texto);
        }
        const texto = hora.replace(/\.$/, '') + '. ' + marcador + ' could you repeat that?';
        assert.equal(avaliar(item, etapa, texto).estado, 'repetir', texto);
      }
    }
  }
});

test('anuência mantém a pergunta sobre o horário em aberto', () => {
  for (const [id, etapa, horario, correcao] of [
    ['cafe', 'abertura', 'Friday at ten', "I'm free Friday at ten."],
    ['cafe', 'virada', 'At eleven', 'Eleven works for me.'],
    ['visita-museu', 'virada', 'Sunday at twelve thirty', 'Half past twelve is fine.'],
    ['video-chamada', 'virada', 'Tuesday at seven p.m.', '7 p.m. works for me.'],
    ['hotel', 'virada', 'At three', 'Three is fine.'],
    ['mesa-restaurante', 'virada', 'At seven', 'Inside works for us.']
  ]) {
    for (const cortesia of ['Okay, I mean', 'Thank you. I mean', 'Actually,', 'Okay, I mean actually,']) {
      for (const pergunta of ['?', '?!', '？！', '?,']) {
        const anterior = `${horario}${pergunta} ${cortesia}`;
        for (const [resposta, esperado] of [
          ['yes.', 'esclarecer'], ['that works for me.', 'esclarecer'],
          ['could you repeat the time?', 'repetir'], [correcao, 'avancar']
        ]) {
          const texto = `${anterior} ${resposta}`;
          assert.equal(avaliar(cena(id), etapa, texto).estado, esperado, texto);
        }
      }
      const texto = `${horario.replace(/\.$/, '')}. ${cortesia} yes.`;
      assert.equal(avaliar(cena(id), etapa, texto).estado, 'avancar', texto);
    }
  }
});

test('anuência exige compatibilidade de todos os dados da proposta de horário', () => {
  for (const [id, etapa, certas, erradas, correcao] of [
    ['cafe', 'abertura', ['Friday morning at ten sharp', 'Exactly ten on Friday'], ['Friday evening at ten', 'Friday morning at ten p.m.'], "I'm free Friday at ten."],
    ['cafe', 'virada', ['At eleven sharp', 'Friday morning at exactly eleven', 'At eleven sharp in the morning', 'It starts at eleven', 'I meant eleven', 'I prefer eleven'],
      ['At ten sharp', 'At exactly ten', 'Thursday morning at eleven', 'Friday morning at eleven in the evening',
        'At eleven on Thursday morning', 'At eleven or twelve', 'At eleven or at twelve sharp', 'At eleven, at ten',
        'Around ten', 'Around eleven', 'By eleven', 'At about eleven', 'Before eleven', 'Ten minutes after eleven',
        'At eleven. At ten sharp', 'It starts at ten', 'At eleven tonight', 'At 10.15 sharp', 'At eleven at night',
        'No, at eleven', 'Maybe at eleven', 'I meant ten', 'I prefer ten', "The time I had in mind was ten",
        'Tenish', 'Around half past ten', 'It is ten past ten', 'At eleven sharp, maybe ten instead',
        'I had ten in mind', 'I thought thirteen', 'I thought of 10:00', 'I thought Friday afternoon', 'It would be midnight',
        'It would be tomorrow', 'I thought it was tonight', 'One hour later', 'Only in the am',
        'I thought it would be Thursday', 'I thought it would be midafternoon', 'It would be after lunch',
        'It would be at dawn', 'It would be next week'], 'Eleven works for me.'],
    ['visita-museu', 'virada', ['Sunday afternoon at half past twelve'], ['Saturday afternoon at half past twelve', 'Sunday afternoon at twelve sharp'], 'Half past twelve is fine.'],
    ['video-chamada', 'virada', ['On Tuesday evening at exactly seven', 'At seven p.m. sharp on Tuesday'],
      ['Tuesday morning at seven p.m.', 'Tuesday evening at seven a.m.', 'Tuesday evening at seven in the afternoon', 'At seven p.m. or eight', 'At seven p.m. on Monday'], '7 p.m. works for me.'],
    ['hotel', 'virada', ['At exactly three', 'I can return at three sharp'], ['At three tomorrow', 'At four sharp', 'On Monday at three'], 'Three is fine.'],
    ['mesa-restaurante', 'virada', ['At seven sharp in the evening', 'At seven in the night'], ['At seven in the afternoon', 'At seven sharp in the morning', 'At seven or eight'], 'Inside works for us.']
  ]) {
    for (const [afirmacoes, esperado] of [[certas, 'avancar'], [erradas, 'esclarecer']]) {
      for (const afirmacao of afirmacoes) {
        for (const marcador of ['Actually,', 'Correction:', 'Okay, I mean', 'Actually, sorry, I mean']) {
          const anterior = `${afirmacao}. ${marcador}`;
          const texto = `${anterior} that works for me.`;
          assert.equal(avaliar(cena(id), etapa, texto).estado, esperado, texto);
          if (marcador === 'Actually,') {
            assert.equal(avaliar(cena(id), etapa, `${anterior} ${correcao}`).estado, 'avancar', anterior);
            assert.equal(avaliar(cena(id), etapa, `${anterior} could you repeat the time?`).estado, 'repetir', anterior);
          }
        }
      }
    }
  }
});

test('anuência considera o horário dentro de uma fala com outros detalhes', () => {
  for (const [id, etapa, correta, errada] of [
    ['cafe', 'abertura', 'I can meet at ten in the park', 'I can meet at nine in the park'],
    ['cafe', 'virada', 'I can meet at eleven outside the café', 'I can meet at ten outside the café'],
    ['visita-museu', 'virada', 'I can meet at half past twelve outside the museum', 'I can meet at half past two outside the museum'],
    ['video-chamada', 'virada', 'I can call at seven p.m. from my hotel', 'I can call at seven a.m. from my hotel'],
    ['hotel', 'virada', 'I can come back at three to pick up the key', 'I can come back at four to pick up the key'],
    ['mesa-restaurante', 'virada', 'There are two of us', 'There are two of us and we can be there at eight']
  ]) {
    for (const marcador of ['Actually,', 'Correction:', ...(id === 'mesa-restaurante' ? [] : ['Sorry,', 'Okay, I mean'])]) {
      for (const [trecho, esperado] of [[correta, 'avancar'], [errada, 'esclarecer']]) {
        const texto = `${trecho}. ${marcador} yes.`;
        assert.equal(avaliar(cena(id), etapa, texto).estado, esperado, texto);
      }
    }
  }
  for (const detalhe of ['I have two bags', 'We have 12 tickets', 'My room is on floor four', 'I have three questions']) {
    const texto = `${detalhe}. Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', texto).estado, 'avancar', texto);
  }
  for (const complemento of [
    'I can meet at eleven by the café with two friends',
    'I can meet at eleven, and I have no bags', 'I can meet at eleven and maybe bring a friend'
  ]) {
    const texto = `${complemento}. Actually, yes.`;
    assert.equal(avaliar(cena('cafe'), 'virada', texto).estado, 'avancar', texto);
  }
  const texto = 'I can call at seven p.m. from my hotel. Monday is better. Actually, yes.';
  assert.equal(avaliar(cena('video-chamada'), 'virada', texto).estado, 'esclarecer', texto);
});

test('anuência preserva as restrições, alternativas e referências temporais indefinidas', () => {
  for (const detalhe of [
    'I meant the next day', 'I meant the next   day', 'I meant the 13th', 'The following day would be better', 'Maybe on the previous day', 'The day after is better',
    'At lunch', 'During school', 'I can only meet after work', 'I can only meet after   work', 'I can only meet when class finishes', 'I can only meet if my class ends early', "I won't be free until my class finishes",
    'I can only come after my appointment', 'I can only meet unless my class runs late', 'I can meet right before school', 'I can only meet after I get home',
    'I can meet at eleven or after work', 'I can meet at eleven or at ten by the station',
    'At eleven by the Station or at twelve outside the café', 'At eleven or Friday', 'At eleven, but not at ten',
    'At eleven. At ten to pick up the key', 'I can meet at eleven after my class', 'I can meet at eleven once my flight lands',
    'Eleven-ish', '11ish', 'Almost eleven', 'Between ten and twelve', 'At exactly ten people can join us',
    'I think eleven', 'I can probably meet at eleven', "I can't meet at eleven outside the café", 'I can meet from eleven'
  ]) {
    for (const [fim, esperado] of [
      ['yes.', 'esclarecer'], ['eleven works for me.', 'avancar'],
      ['could you repeat the time?', 'repetir'], ['could we meet at twelve instead?', 'alternativa']
    ]) {
      const texto = `${detalhe}. Actually, ${fim}`;
      assert.equal(avaliar(cena('cafe'), 'virada', texto).estado, esperado, texto);
    }
  }
});

test('anuência distingue perguntas sobre a oferta de perguntas sobre outros assuntos', () => {
  const hotel = cena('hotel');
  for (const [conversa, esperado] of [
    ['Can I leave my bag here?', 'avancar'],
    ['Can I leave two bags here? Where is the lift?', 'avancar'],
    ['Can I drop my bags off? Is the lift working?', 'avancar'],
    ['Can I call reception?', 'avancar'],
    ['Where can I return the key?', 'avancar'],
    ['At three. Can I leave my bag here?', 'avancar'],
    ['At four. Can I leave my bag here?', 'esclarecer'],
    ['At three? Can I leave my bag here?', 'esclarecer'],
    ['Can I leave my bag here? At three?', 'esclarecer'],
    ['Do I need to come back?', 'esclarecer'],
    ['Could we do that?', 'esclarecer'],
    ['Could we come back at three.', 'esclarecer'],
    ['Do you mean that?', 'esclarecer'],
    ['Is that right?', 'esclarecer'],
    ['When should I come back?', 'esclarecer'],
    ['Can I come back at three after work?', 'esclarecer']
  ]) {
    const texto = `${conversa} Actually, yes.`;
    assert.equal(avaliar(hotel, 'virada', texto).estado, esperado, texto);
  }
  for (const conversa of ['At three? Can I leave my bag here?', 'Can I leave my bag here? At three?']) {
    for (const [fim, esperado] of [
      ['yes.', 'esclarecer'], ['three is fine.', 'avancar'], ['could you repeat the time?', 'repetir']
    ]) {
      const texto = `${conversa} Okay, I mean ${fim}`;
      assert.equal(avaliar(hotel, 'virada', texto).estado, esperado, texto);
    }
  }
  const perguntaSemSinal = 'Can I come back at three. Can I leave my bag here? Okay, I mean three is fine.';
  assert.equal(avaliar(hotel, 'virada', perguntaSemSinal).estado, 'avancar', perguntaSemSinal);
  const incerta = 'How can you be sure? Okay, I mean three is fine.';
  assert.equal(avaliar(hotel, 'virada', incerta).estado, 'esclarecer', incerta);
  const texto = 'At seven p.m. from my hotel? Actually, yes.';
  assert.equal(avaliar(cena('video-chamada'), 'virada', texto).estado, 'esclarecer', texto);
  assert.equal(avaliar(cena('cafe'), 'confirmacao', 'Can I leave my bag here? Actually, yes.').estado, 'esclarecer');
  const feira = 'At eleven? Can I store my bag here? Okay, I mean two, please.';
  assert.equal(avaliar(cena('fruta-feira'), 'abertura', feira).estado, 'esclarecer', feira);
});

test('anuência conserva outra data e pedidos de mudança sem uma alternativa aceita', () => {
  const cafe = cena('cafe');
  for (const anterior of [
    'I meant another day.', 'I meant another week.', 'I wanted a different day.',
    'I was thinking of a different slot.', 'I meant another date.',
    'Can we reschedule?', 'Can we change it?', 'Can you move it to another day?',
    'I need to reschedule.', 'I need to move the meeting.', 'I need to postpone.',
    'I need to change it.', 'I need to change the meeting.',
    'Could we rearrange it?', 'Would a different day work for you?',
    'Is this the only option?', 'Does it have to be then?', 'Must we do that.',
    'Can we meet by the parking lot?', 'Could we do that from reception?', "I'm not sure.", 'When can we meet.'
  ]) {
    for (const [resposta, esperado] of [
      ['yes.', 'esclarecer'], ['that works for me.', 'esclarecer'],
      ['eleven works for me.', 'avancar'], ['could you repeat the time?', 'repetir']
    ]) {
      const frase = `${anterior} Actually, ${resposta}`;
      assert.equal(avaliar(cafe, 'virada', frase).estado, esperado, frase);
    }
  }
});

test('anuência separa perguntas paralelas de pendências sobre o compromisso', () => {
  for (const [id, anteriores, certa] of [
    ['hotel', ["I can't come back. Can I leave my bag here?", "I can't come back, but can I leave my bag here?",
      "I can't come back, but I can leave my bag here.", 'I cannot come, but I can leave my bag here.',
      'That does not work for me, but can I leave my bag here?',
      'Do I have to return to the hotel?', 'Must I come back?', 'Is it necessary to come back?',
      'I am not available then.', 'Can I leave my bag here? I am unavailable.',
      'Can I leave my bag here? Must I come back?', 'Can I get my key another way?',
      "I couldn't return.", "I wouldn't be able to return.", 'No. Is parking free?'], 'three is fine.'],
    ['cafe', ["At eleven works for me. I can't meet.", "I can't meet. Is parking free?",
      "I can't make it. Can you repeat that?", 'I cannot come.', 'We are not able to meet.', 'That does not work for me.',
      "No, I can't make it. Is parking free?"], 'eleven works for me.'],
    ['visita-museu', ["I can't get there. Is the museum open?"], 'half past twelve is fine.']
  ]) {
    for (const anterior of anteriores) {
      for (const [resposta, esperado] of [
        ['yes.', 'esclarecer'], [certa, 'avancar'], ['could you repeat the time?', 'repetir']
      ]) {
        const frase = `${anterior} Correction: ${resposta}`;
        assert.equal(avaliar(cena(id), 'virada', frase).estado, esperado, frase);
      }
    }
  }
  for (const anterior of [
    'Can I leave my bag here?', 'I can return at three. Can I leave my bag here?',
    'How much does parking cost?', 'What does the call cost?', 'Is there a charge for the locker?',
    "I'm not sure where the lift is.",
    'Does parking cost ten pounds?', 'Does parking cost ten dollars?', 'Does parking cost ten euros?',
    'There are two of us. Thanks.', 'Where can I return the room key?', 'Can I call the front desk?'
  ]) {
    const frase = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', frase).estado, 'avancar', frase);
  }
});

test('a retratação direta conserva o aceite e exige resolução depois de uma oração intermediária', () => {
  const cafe = cena('cafe');
  for (const [frase, esperado] of [
    ['No. Actually, that works for me.', 'avancar'],
    ['No. Okay. Actually, yes.', 'avancar'],
    ["No, I can't make it. Actually, that works for me.", 'avancar'],
    ["No, I can't make it. Correction: yes.", 'avancar'],
    ["No, I can't make it. Is parking free? Actually, yes.", 'esclarecer'],
    ["No, I can't make it. Can we reschedule? Actually, yes.", 'esclarecer'],
    ["No, I can't make it. Actually, at ten. Correction: yes.", 'esclarecer'],
    ["No, I can't make it. Actually, I have my bag. Correction: yes.", 'esclarecer'],
    ['No. Is parking free? Actually, yes.', 'esclarecer'],
    ['No. Can we reschedule? Actually, yes.', 'esclarecer'],
    ['No. Can we reschedule? Actually, eleven works for me.', 'avancar']
  ]) {
    assert.equal(avaliar(cafe, 'virada', frase).estado, esperado, frase);
  }
});

test('a interrogação depois de um meridiano pertence à oração inteira', () => {
  for (const [id, hora, perguntaParalela, certa] of [
    ['video-chamada', 'At seven p.m.', 'Can I call reception?', '7 p.m. works for me.'],
    ['cafe', 'At eleven a.m.', 'Is parking free?', 'eleven works for me.']
  ]) {
    for (const complemento of ['sharp', 'near the cinema', 'from my hotel', 'by the cinema', 'near the lift', 'by the parking lot', 'exactly', 'with my family']) {
      for (const [pausa, esperado] of [['.', 'avancar'], ['?', 'esclarecer'], ['？!', 'esclarecer']]) {
        const frase = `${hora} ${complemento}${pausa} Actually, yes.`;
        assert.equal(avaliar(cena(id), 'virada', frase).estado, esperado, frase);
      }
      for (const [resposta, esperado] of [[certa, 'avancar'], ['could you repeat the time?', 'repetir']]) {
        const frase = `${hora} ${complemento}? Actually, ${resposta}`;
        assert.equal(avaliar(cena(id), 'virada', frase).estado, esperado, frase);
      }
    }
    for (const [anterior, esperado] of [
      [`${hora} ${perguntaParalela}`, 'avancar'],
      [`${hora} Is the parking free?`, 'avancar'],
      [`${hora} I can leave my bag here?`, 'avancar'],
      [`${hora} sharp? ${perguntaParalela}`, 'esclarecer'],
      [`${perguntaParalela} ${hora} sharp?`, 'esclarecer'],
      [`${hora} Can we reschedule?`, 'esclarecer'],
      [`${hora} I can't make it.`, 'esclarecer']
    ]) {
      const frase = `${anterior} Actually, yes.`;
      assert.equal(avaliar(cena(id), 'virada', frase).estado, esperado, frase);
    }
  }
});

test('um modificador de data preserva a dúvida sobre qual ocorrência do período', () => {
  for (const [id, etapa, periodo, outroPeriodo, certa] of [
    ['cafe', 'abertura', 'morning', 'another Friday', 'Friday at ten works for me.'],
    ['cafe', 'virada', 'morning', 'a different weekday', 'Eleven works for me.'],
    ['visita-museu', 'virada', 'afternoon', 'another Sunday afternoon', 'Half past twelve is fine.'],
    ['video-chamada', 'virada', 'evening', 'a different Tuesday evening', '7 p.m. works for me.'],
    ['hotel', 'virada', 'afternoon', 'another appointment', 'Three is fine.'],
    ['mesa-restaurante', 'virada', 'night', 'a different evening', 'Inside works for us.']
  ]) {
    for (const anterior of [`I meant a different ${periodo}.`, `I meant another ${periodo}.`, `I meant ${outroPeriodo}.`]) {
      for (const [fim, estado] of [['yes.', 'esclarecer'], [certa, 'avancar'], ['could you repeat the time?', 'repetir']]) {
        const fala = `${anterior} Actually, ${fim}`;
        assert.equal(avaliar(cena(id), etapa, fala).estado, estado, fala);
      }
    }
    const fala = `In the ${periodo}. Actually, yes.`;
    assert.equal(avaliar(cena(id), etapa, fala).estado, 'avancar', fala);
  }
});

test('a ação e o alvo indicam se a pergunta incide sobre a oferta', () => {
  for (const [id, etapa, ligada, paralela] of [
    ['cafe', 'abertura', 'When can we meet by the parking lot?', 'Can I go to the parking lot first?'],
    ['cafe', 'virada', 'Can we meet near the lift?', 'Can I go to the lift with my bag?'],
    ['visita-museu', 'virada', 'Can we get there with our bags?', 'Can I go to the lockers with my bag?'],
    ['video-chamada', 'virada', 'When do I need to join the call from reception?', 'Can I call reception first?'],
    ['hotel', 'virada', 'When can I pick up my key from reception?', 'Can I go to the lift with my bag?'],
    ['mesa-restaurante', 'virada', 'When can we arrive with our bags?', 'Can we go to the elevator with our bags?']
  ]) {
    for (const [antes, estado] of [[ligada, 'esclarecer'], [paralela, 'avancar']]) {
      for (const marcador of ['Actually,', 'Correction:']) {
        const fala = `${antes} ${marcador} yes.`;
        assert.equal(avaliar(cena(id), etapa, fala).estado, estado, fala);
      }
    }
  }
  for (const [id, antes, esperado] of [
    ['hotel', 'When can I arrive at reception?', 'esclarecer'],
    ['hotel', 'When can I arrive at reception with my bags?', 'esclarecer'],
    ['hotel', 'When can I check in at the front desk?', 'esclarecer'],
    ['hotel', 'When can I check in with my bag?', 'esclarecer'],
    ['hotel', 'When do you need me at reception?', 'esclarecer'],
    ['hotel', 'Is the front desk expecting me?', 'esclarecer'],
    ['hotel', 'Can I go to reception with my bag?', 'esclarecer'],
    ['hotel', 'Can I arrive at the parking lot first?', 'avancar'],
    ['hotel', 'Can I go to parking first?', 'avancar'],
    ['hotel', 'Can I go to the locker with my bag?', 'avancar'],
    ['hotel', 'Can I go to the lifts with my bag?', 'avancar'],
    ['hotel', 'Can I go to the elevators with my bag?', 'avancar'],
    ['hotel', 'Can I pick up our keys from the locker?', 'esclarecer'],
    ['hotel', 'Can I collect room keys with my bags?', 'esclarecer'],
    ['hotel', 'Where can I return your room key?', 'avancar'],
    ['hotel', 'Is the parking busy?', 'avancar'],
    ['hotel', 'The ticket costs ten euros?', 'avancar'],
    ['hotel', 'What does the ticket cost?', 'avancar'],
    ['hotel', 'Can I pick up the room key after I leave my bag?', 'esclarecer'],
    ['hotel', 'Where can I collect the room key with my bags?', 'esclarecer'],
    ['hotel', 'When can I get my key with my bags?', 'esclarecer'],
    ['hotel', 'Where can I collect my bags at reception?', 'avancar'],
    ['hotel', 'Where can I get my bags at reception?', 'avancar'],
    ['hotel', 'Where can I return the room key?', 'avancar'],
    ['video-chamada', 'When can I join the video call from the parking lot?', 'esclarecer'],
    ['video-chamada', 'Can I join our call from the parking lot?', 'esclarecer'],
    ['video-chamada', 'Can I speak from the parking lot?', 'esclarecer'],
    ['video-chamada', 'Can we video call from the parking lot?', 'esclarecer'],
    ['video-chamada', 'What does the video call cost?', 'avancar'],
    ['video-chamada', 'Can I get on the call from the parking lot?', 'esclarecer'],
    ['video-chamada', 'Can I take the call from the parking lot?', 'esclarecer'],
    ['video-chamada', 'Can I take my bag to the lift before we start?', 'avancar'],
    ['mesa-restaurante', 'Can we take the table inside near the lift?', 'esclarecer'],
    ['mesa-restaurante', 'Can we take a table near the lift?', 'esclarecer'],
    ['mesa-restaurante', 'Can we take our bags to the table inside?', 'avancar']
  ]) {
    const fala = `${antes} Actually, yes.`;
    assert.equal(avaliar(cena(id), 'virada', fala).estado, esperado, fala);
  }
});

test('uma oração paralela não resolve recusa ou pedido de mudar o combinado', () => {
  for (const [id, anterior, certa] of [
    ['hotel', "I can't pick up the key. Can I leave my bag here?", 'Three is fine.'],
    ['hotel', "I can't pick my key up. Can I leave my bag here?", 'Three is fine.'],
    ['hotel', "I'm not going to pick up my key.", 'Three is fine.'],
    ['hotel', "I don't want to pick up the key.", 'Three is fine.'],
    ['hotel', 'I do not plan to pick up the key.', 'Three is fine.'],
    ['hotel', "I don't think I can pick up my key with my bags.", 'Three is fine.'],
    ['hotel', 'I do not think I can pick up my key with my bags.', 'Three is fine.'],
    ['hotel', "I won't be able to pick up the key.", 'Three is fine.'],
    ['hotel', "I can't collect the room key with my bag.", 'Three is fine.'],
    ['hotel', "I can't get my key at the front desk.", 'Three is fine.'],
    ['hotel', "I can't check in at reception.", 'Three is fine.'],
    ['hotel', "I can't return to reception with my bag.", 'Three is fine.'],
    ['hotel', 'I need to rebook the reservation.', 'Three is fine.'],
    ['video-chamada', "I won't join the call from reception.", '7 p.m. works for me.'],
    ['video-chamada', "I can't take the call from the parking lot.", '7 p.m. works for me.'],
    ['cafe', 'I need to cancel the meeting.', 'Eleven works for me.'],
    ['cafe', 'A different arrangement, please.', 'Eleven works for me.'],
    ['cafe', 'I am busy then.', 'Eleven works for me.'],
    ['cafe', "I'm busy then.", 'Eleven works for me.'],
    ['cafe', 'We are busy then.', 'Eleven works for me.'],
    ['cafe', "We're busy then.", 'Eleven works for me.'],
    ['cafe', 'I am free at eleven, but I have another appointment.', 'Eleven works for me.'],
    ['cafe', "I'm not sure I can meet by the parking lot.", 'Eleven works for me.'],
    ['mesa-restaurante', "We can't take the table near the lift.", 'Inside works for us.']
  ]) {
    for (const [fim, esperado] of [['yes.', 'esclarecer'], [certa, 'avancar'], ['could you repeat the time?', 'repetir']]) {
      const fala = `${anterior} Actually, ${fim}`;
      assert.equal(avaliar(cena(id), 'virada', fala).estado, esperado, fala);
    }
  }
  for (const [anterior, fim, esperado] of [
    ['When can I pick up my key from reception?', 'three is fine.', 'avancar'],
    ['When can I pick up my key from reception?', 'could you repeat the time?', 'repetir'],
    ['Can we reschedule?', 'could we meet on Thursday instead?', 'alternativa']
  ]) {
    const id = anterior.includes('key') ? 'hotel' : 'cafe';
    const fala = `${anterior} Actually, ${fim}`;
    assert.equal(avaliar(cena(id), 'virada', fala).estado, esperado, fala);
  }
});

test('uma nova oração após a abreviação pode começar pelo sujeito', () => {
  for (const [id, etapa, horario] of [
    ['cafe', 'abertura', 'At ten a.m.'],
    ['cafe', 'virada', 'At eleven a.m.'],
    ['visita-museu', 'virada', 'At twelve thirty p.m.'],
    ['video-chamada', 'virada', 'At seven p.m.'],
    ['hotel', 'virada', 'I can come back at three p.m.'],
    ['mesa-restaurante', 'virada', 'At seven p.m.']
  ]) {
    for (const paralelo of [
      'Parking is free?', 'The parking lot is open?', 'Parking lot is open?', 'The locker costs ten euros?',
      'A parking spot is open?', 'An accessible lift is available?', 'Any nearby lockers are free?',
      'My small bag can stay here?', 'Our heavy bags can stay here?', 'Your guest parking is available?',
      'Parking has a charge?', 'The lockers have space?', 'Parking had a charge?',
      'Parking opens on request?', 'The lockers close soon?', 'My bags stay here?', 'The elevator works?',
      "I'm keeping my bag here?", "The lift's open?", "We're near the lift?",
      "I'll leave my bag here?", "I've got my bag?", "I'd leave my bag here?"
    ]) {
      const fala = `${horario} ${paralelo} Actually, yes.`;
      assert.equal(avaliar(cena(id), etapa, fala).estado, 'avancar', fala);
    }
    for (const pendencia of ['near the lift?', 'sharp?', 'from reception?', 'there?', 'this evening?', 'that evening?',
      'The time is right?', 'Parking is free? Is that the time?']) {
      const fala = `${horario} ${pendencia} Actually, yes.`;
      assert.equal(avaliar(cena(id), etapa, fala).estado, 'esclarecer', fala);
    }
  }
  const fala = 'At seven p.m. by the parking lot. Actually, yes.';
  assert.equal(avaliar(cena('video-chamada'), 'virada', fala).estado, 'avancar', fala);
});

test('um agradecimento na recusa curta permite a retratação direta', () => {
  for (const recusa of ['No thanks.', 'No   thanks.', 'No, thanks.', 'No thank you.', 'No, thank you.', "No, I can't make it, thanks."]) {
    for (const [fim, estado] of [
      ['Actually, yes.', 'avancar'],
      ['Correction: that works for me.', 'avancar'],
      ['Sorry, yes.', 'esclarecer'],
      ['Is parking free? Actually, yes.', 'esclarecer'],
      ['Actually, at ten. Correction: yes.', 'esclarecer']
    ]) {
      const fala = `${recusa} ${fim}`;
      assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, estado, fala);
    }
  }
  const fala = 'No thanks, actually yes.';
  assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, 'avancar', fala);
});

test('cortesia e pedidos de alternativa mantêm o significado na resposta completa', () => {
  const cafe = cena('cafe');
  assert.equal(avaliar(cafe, 'virada', 'Okay, eleven works for me, thank you.').estado, 'avancar');
  for (const frase of [
    'Could we try another option?',
    'Is there an earlier time?',
    'What else is available?',
    'Could we meet on Thursday instead?',
    "I'd prefer a later time."
  ]) {
    assert.equal(avaliar(cafe, 'virada', frase).estado, 'alternativa', frase);
  }
  assert.equal(avaliar(cafe, 'virada', 'Maybe could we try another option?').estado, 'esclarecer');
  assert.equal(avaliar(cafe, 'virada', 'Could we try another option or give up?').estado, 'esclarecer');
});

test('near preserva o horário antes de um pedido de desculpa ou autocorreção', () => {
  for (const [anterior, esperado] of [
    ['I can meet at eleven near the café.', 'avancar'],
    ['I can meet at ten near the café.', 'esclarecer'],
    ['I can meet at eleven near the café?', 'esclarecer']
  ]) {
    for (const marcador of ['Sorry,', 'I mean', 'Okay, I mean']) {
      const frase = `${anterior} ${marcador} yes.`;
      assert.equal(avaliar(cena('cafe'), 'virada', frase).estado, esperado, frase);
    }
  }
});

test('uma indicação de tempo sem correspondência no horário impede a anuência', () => {
  const item = cena('cafe');
  for (const detalhe of [
    'Thursday', 'the afternoon', 'ten', 'thirteen', 'tenish', 'pm', 'in the am', 'noon', 'midday', 'midnight',
    'dawn', 'dusk', 'yesterday', 'today', 'tomorrow', 'tonight', 'some time', 'several minutes', 'an hour',
    "o'clock", 'earlier', 'later', 'next weekend', 'after dinner'
  ]) {
    const texto = `I was thinking of ${detalhe}. Actually, that works for me.`;
    assert.equal(avaliar(item, 'virada', texto).estado, 'esclarecer', texto);
  }
});

test('só a correção explícita resolve um horário conflitante', () => {
  const item = cena('cafe');
  for (const [texto, esperado] of [
    ['Half past ten. Sorry, I mean yes.', 'esclarecer'],
    ['Friday at eleven. Sorry, I mean yes.', 'avancar'],
    ['At eleven. Sorry, that works for me.', 'avancar'],
    ['At eleven, sorry, yes.', 'avancar'],
    ['At ten, sorry, yes.', 'esclarecer'],
    ['At eleven? Sorry, yes.', 'esclarecer'],
    ['At eleven. Actually? Sorry, yes.', 'esclarecer'],
    ['At eleven. Okay. Sorry, yes.', 'avancar'],
    ['At eleven. Actually. Sorry, yes.', 'avancar'],
    ['At eleven. Actually! Sorry, yes.', 'avancar'],
    ['At eleven. Actually; Sorry, yes.', 'avancar'],
    ['Maybe at eleven. Sorry, yes.', 'esclarecer'],
    ['No, at eleven. Sorry, yes.', 'esclarecer'],
    ['No, at ten. Actually, yes.', 'esclarecer'],
    ["I can meet at eleven outside, but that doesn't work after all. Sorry, eleven works for me.", 'esclarecer'],
    ['Maybe at ten. Actually, yes.', 'esclarecer'],
    ['Okay, at ten, thanks. Actually, yes.', 'esclarecer'],
    ['I am not sure. At eleven. Sorry, yes.', 'esclarecer'],
    ['At ten. Actually, at nine. Correction: yes.', 'esclarecer'],
    ['At ten. At eleven. Actually, yes.', 'esclarecer'],
    ['At ten! No! Actually, yes.', 'esclarecer'],
    ['At ten? No? Actually, yes.', 'esclarecer'],
    ['At ten; No; Actually, yes.', 'esclarecer'],
    ['It was episode ten. Actually, yes.', 'avancar'],
    ['It was episode thirteen on page 11. Actually, yes.', 'avancar'],
    ['The note lists chapter two, room 12, table 3 and platform four. Actually, yes.', 'avancar'],
    ['I am free. Actually, yes.', 'avancar'],
    ['The tenant called. Actually, yes.', 'avancar'],
    ['At ten or eleven. Actually, yes.', 'esclarecer'],
    ['At ten a.m. No. Actually, yes.', 'esclarecer'],
    ['At eleven a.m. Okay. Actually, yes.', 'avancar'],
    ['Friday at ten. Okay. Actually, yes.', 'esclarecer'],
    ['At ten. Sorry, at nine. Actually, eleven works for me.', 'avancar'],
    ['At ten. Sorry, I mean could you repeat the time?', 'repetir'],
    ['At ten. Sorry, actually, could we meet at twelve instead?', 'alternativa'],
    ['No. Actually, yes.', 'avancar'],
    ['No. Sorry, yes.', 'esclarecer'],
    ['Three apples. Sorry, yes.', 'esclarecer'],
    ['At eleven. Please, I mean yes?', 'esclarecer']
  ]) {
    assert.equal(avaliar(item, 'virada', texto).estado, esperado, texto);
  }
  assert.equal(avaliar(cena('mesa-restaurante'), 'virada', 'At seven. Sorry, that works for me.').estado, 'avancar');
  assert.equal(avaliar(cena('mesa-restaurante'), 'virada', 'At eight. Sorry, the table inside works for us.').estado, 'avancar');
  assert.equal(avaliar(cena('mesa-restaurante'), 'virada', 'At eight. Sorry, that works for us.').estado, 'esclarecer');
  assert.equal(avaliar(cena('video-chamada'), 'confirmacao', 'Tuesday at 7pm.').estado, 'esclarecer');
});

test('meridianos com e sem pontos preservam a pausa antes da autocorreção', () => {
  for (const item of [cena('cafe'), cena('video-chamada')]) {
    const inicio = item.id === 'cafe' ? 'Friday' : 'Tuesday';
    const resposta = item.id === 'cafe' ? 'Friday at eleven' : 'Tuesday at seven p.m';
    for (const hora of ['ten', '10:30']) {
      for (const meridiano of ['am', 'pm', 'a.m', 'p.m']) {
        const anterior = `${inicio} at ${hora} ${meridiano}`;
        for (const [pausa, marcador, esperado] of [
          ['.', 'Sorry', 'avancar'],
          ['!', 'Sorry', 'avancar'],
          ['?', 'Sorry', 'esclarecer'],
          ['?!', 'Sorry', 'esclarecer'],
          [',', 'Sorry', 'esclarecer'],
          ['', 'Sorry', 'esclarecer'],
          ['.', 'Actually', 'avancar'],
          ['', 'Actually', 'esclarecer'],
          ['', 'I mean', 'avancar']
        ]) {
          const frase = `${anterior}${pausa} ${marcador}, ${resposta}.`;
          assert.equal(avaliar(item, 'confirmacao', frase).estado, esperado, frase);
        }
      }
    }
  }
  assert.equal(avaliar(cena('video-chamada'), 'confirmacao', 'Tuesday at seven a.m.').estado, 'esclarecer');
});

const respostasCurtas = [
  ['fruta-feira', 'abertura', 'Two, please.', 'Three, please.'],
  ['fruta-feira', 'virada', 'No, just two, please.', 'No, just three, please.'],
  ['fruta-feira', 'virada', 'No, two, please.', 'No, two or three, please.'],
  ['fruta-feira', 'virada', 'No, 2 apples.', 'No, 3 apples.'],
  ['fruta-feira', 'virada', 'No, three I mean no two, please.', 'Two, please.'],
  ['fruta-feira', 'confirmacao', 'Two, please.', 'Three, please.'],
  ['trem-oxford', 'virada', 'Four.', 'Five.'],
  ['onibus-centro', 'virada', 'Eight.', 'Six.'],
  ['mesa-restaurante', 'abertura', 'Two people.', 'Three people.'],
  ['mesa-restaurante', 'abertura', 'Two, please.', 'No, two, please.'],
  ['mesa-restaurante', 'abertura', '2, please.', '3, please.'],
  ['mesa-restaurante', 'confirmacao', 'Two inside.', 'Two, please.'],
  ['passeio-barco', 'virada', 'Three.', 'Two.'],
  ['biblioteca', 'abertura', 'Ana Lima.', 'Ana.'],
  ['troca-blusa', 'confirmacao', 'Medium, please.', 'Large, please.'],
  ['chave-quarto', 'confirmacao', 'Reception.', 'My room.']
];

for (const [id, etapa, certa, errada] of respostasCurtas) {
  test(`resposta curta em ${id} ${etapa}`, () => {
    assert.equal(avaliar(cena(id), etapa, certa).estado, 'avancar', certa);
    assert.equal(avaliar(cena(id), etapa, errada).estado, 'esclarecer', errada);
    const pergunta = certa.replace(/\.$/, '?');
    assert.equal(avaliar(cena(id), etapa, pergunta).estado, 'esclarecer', pergunta);
  });
}

test('avaliador orienta resposta ausente, cena inválida e etapa inexistente', () => {
  const cafe = cena('cafe');
  for (const texto of ['', ' ', null, 11]) {
    const resposta = avaliar(cafe, 'confirmacao', texto);
    assert.deepEqual(resposta, {
      estado: 'esclarecer', feedback: cafe.tarefas.confirmacao, estrategia: false, copia: false
    });
  }
  assert.deepEqual(avaliar(undefined, 'abertura', 'Hi.'), {
    estado: 'esclarecer', feedback: 'Diga em inglês o que você entendeu ou o que precisa.',
    estrategia: false, copia: false
  });
  assert.equal(avaliar({}, 'abertura', 'Hi.').estado, 'esclarecer');
  assert.equal(avaliar(cafe, 'escuta', 'Friday at ten.').estado, 'esclarecer');
  assert.equal(avaliar(cafe, 'toString', 'Friday at ten.').estado, 'esclarecer');
});

test('catálogo cobra da escuta o período da compra ou o total de voos atrasados', () => {
  for (const [id, en, pt, pergunta, correta, distratores] of [
    ['cobranca-cafe', /card payments from this morning/, /pagamentos no cartão feitos hoje de manhã/,
      'De que período o caixa pode conferir os pagamentos?', 'Hoje de manhã', ['Ontem à tarde', 'Ontem à noite']],
    ['bagagem-atrasada', /two late flights today/, /dois voos atrasados hoje/,
      'Quantos voos atrasaram hoje?', 'Dois', ['Um', 'Três']]
  ]) {
    const item = cena(id);
    assert.match(item.abertura.en, en, id);
    assert.match(item.abertura.pt, pt, id);
    assert.equal(item.escuta.pergunta, pergunta);
    assert.equal(item.escuta.opcoes[item.escuta.correta], correta);
    assert.deepEqual(item.escuta.opcoes.filter(opcao => opcao !== correta).sort(), distratores.sort());
  }
});

test('catálogo reserva para a escuta os dados que a aluna precisa descobrir', () => {
  for (const [id, segredo] of [
    ['cafe', /sexta|dez|10|manhã/i],
    ['visita-museu', /domingo|meio.dia|manhã|hora da abertura/i],
    ['video-chamada', /terça|sete|\b7\b/i],
    ['mesa-restaurante', /sete|\b7\b|troca|dentro|fora/i],
    ['metro-a-pe', /fechad|abre mais tarde/i],
    ['chave-quarto', /recepção|reception/i],
    ['bagagem-atrasada', /dois|duas|\b2\b/i],
    ['cobranca-cafe', /manhã|tarde|noite|morning/i],
    ['livro-clube', /policiais|detetive|detective/i],
    ['passeio-barco', /dez|\b10\b|píer (?:três|3)/i]
  ]) {
    const { titulo, objetivo, tarefas } = cena(id);
    assert.doesNotMatch(`${titulo} ${objetivo} ${tarefas.abertura}`, segredo, id);
  }

  for (const [id, etapa, segredo] of [
    ['aeroporto', 'pista', /frente|front/i],
    ['cachecol', 'pista', /verde|green/i],
    ['cozinhar-juntas', 'pista', /tomate|tomato|cenoura|carrot/i],
    ['caminhada', 'pista', /do lado de dentro|inside/i],
    ['visita-museu', 'pista', /half past|e meia/i],
    ['biblioteca', 'pista', /andar de cima|upstairs/i],
    ['chave-quarto', 'virada', /recepção|reception/i],
    ['chave-quarto', 'confirmacao', /recepção|reception/i],
    ['bagagem-atrasada', 'virada', /hotel|amanhã/i],
    ['sanduba', 'virada', /queijo|cheese/i]
  ]) {
    const item = cena(id);
    assert.doesNotMatch(etapa === 'pista' ? item.pista : item.tarefas[etapa], segredo, `${id} ${etapa}`);
  }
});

test('catálogo enquadra experiências e preferências como fatos do papel', () => {
  assert.match(cena('cinema').tarefas.abertura, /Na cena, você acabou de ver o filme/);
  assert.match(cena('cinema').tarefas.virada, /Na cena, você gostou da música/);
  assert.match(cena('livro-clube').tarefas.abertura, /No seu papel, você gosta de ler/);
  assert.match(cena('livro-clube').tarefas.confirmacao, /Na cena, você quer conhecer lugares novos/);
  assert.match(cena('viagem-de-trem').tarefas.abertura, /Na cena, você já viajou de trem/);
  assert.match(cena('viagem-de-trem').tarefas.virada, /Nessa viagem, você gostou da paisagem/);
});

test('uma negativa sobre a retirada continua pendente com modificadores e verbos contínuos', () => {
  for (const anterior of [
    "I can't pick up the hotel key. Can I leave my bag here?",
    "I can't pick my front door key up. Can I leave my bag here?",
    "I won't be picking up my key. Can I leave my bag here?",
    "I won't be picking the front door key up. Can I leave my bag here?",
    "I won't be collecting the spare key. Can I leave my bag here?",
    "I won't be getting my new key. Can I leave my bag here?",
    'When can I get my spare hotel room key with my bags?',
    'When can I collect the front-door key with my bags?'
  ]) {
    for (const [fim, esperado] of [['yes.', 'esclarecer'], ['three is fine.', 'avancar'], ['could you repeat the time?', 'repetir']]) {
      const fala = `${anterior} Actually, ${fim}`;
      assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
    }
  }
  for (const pergunta of [
    'Can I get my bag with the key?', 'Can I collect bags and return keys?',
    'Can I get bags or return keys?', 'Can I get my bag to the key desk?',
    'Can I get my bag for the key deposit?', 'Can I get my bag from the key desk?'
  ]) {
    const fala = `${pergunta} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, 'avancar', fala);
  }
});

test('uma condição ligada ao horário fica em aberto depois de a.m. ou p.m.', () => {
  for (const [id, proposta, outraOracao, certa] of [
    ['hotel', 'I can come back at three p.m.', 'Is reception open?', 'Three is fine.'],
    ['cafe', 'I can meet at eleven a.m.', 'Is parking free?', 'Eleven works for me.']
  ]) {
    for (const conjuncao of ['if', 'only if', 'unless', 'provided', 'as long as']) {
      for (const ponto of ['?', '.']) {
        for (const [fim, esperado] of [['yes.', 'esclarecer'], [certa, 'avancar'], ['could you repeat the time?', 'repetir']]) {
          const fala = `${proposta} ${conjuncao} parking is free${ponto} Actually, ${fim}`;
          assert.equal(avaliar(cena(id), 'virada', fala).estado, esperado, fala);
        }
      }
    }
    const fala = `${proposta} ${outraOracao} Actually, yes.`;
    assert.equal(avaliar(cena(id), 'virada', fala).estado, 'avancar', fala);
  }
  for (const horario of ['At three p.m.', 'At three pm', 'At three p.m.,']) {
    const fala = `${horario} if parking is free. Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, 'esclarecer', fala);
  }
});

test('perguntar sobre o funcionamento ou a localização do balcão pode acompanhar o aceite', () => {
  for (const [pergunta, esperado] of [
    ['Is reception open?', 'avancar'],
    ['Is the front desk on the ground floor?', 'avancar'],
    ['Is the hotel reception open now?', 'avancar'],
    ['Is the front desk closed?', 'avancar'],
    ['When does reception open?', 'avancar'],
    ['When is the front desk open?', 'avancar'],
    ['When does the front desk close?', 'avancar'],
    ['Is the front desk expecting me?', 'esclarecer'],
    ['Is reception opening the door for me?', 'esclarecer'],
    ['When do you need me at reception, is the front desk open?', 'esclarecer'],
    ['When can I pick up my hotel key from reception?', 'esclarecer']
  ]) {
    for (const prefixo of ['', 'I can come back at three p.m. ']) {
      const fala = `${prefixo}${pergunta} Actually, yes.`;
      assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
    }
  }
});

test('uma ocupação no momento da fala não impede o horário oferecido', () => {
  for (const [anterior, esperado] of [
    ["I'm busy packing my bag right now.", 'avancar'],
    ['I am busy right now.', 'avancar'],
    ['I am busy now, packing my bag.', 'avancar'],
    ['We are busy packing at the moment.', 'avancar'],
    ["We're busy at the moment.", 'avancar'],
    ["I'm busy packing my bag.", 'esclarecer'],
    ["I'm busy then, and my bag is here right now.", 'esclarecer'],
    ["I'm busy unpacking then, and my bag is here right now.", 'esclarecer'],
    ["I'm busy unpacking my bag, but I am free right now.", 'esclarecer'],
    ["I'm busy at eleven.", 'esclarecer'],
    ["I'm busy right now at eleven.", 'esclarecer'],
    ["I'm busy packing my bag at eleven and getting things ready right now.", 'esclarecer'],
    ["I'm busy packing my bag then and getting things ready right now.", 'esclarecer'],
    ["I'm busy packing my bag at home right now.", 'avancar'],
    ["I'm busy right now. I can't meet at eleven.", 'esclarecer']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, esperado, fala);
  }
});

test('o objeto do pedido distingue a chave do armário da chave do quarto', () => {
  for (const [pergunta, esperado] of [
    ['Can I get a key for the luggage locker?', 'avancar'],
    ['Can I collect the key for a storage locker?', 'avancar'],
    ['Can I pick up a key for the locker?', 'avancar'],
    ['Can I get a key for the luggage lockers?', 'avancar'],
    ['Can I get a key for luggage lockers?', 'avancar'],
    ['Can I get a key for your luggage locker?', 'avancar'],
    ['Can I get a key for my suitcase locker?', 'avancar'],
    ['Can I get a key for the room with my bag?', 'esclarecer'],
    ['Can I get a key for the lockerless room with my bag?', 'esclarecer'],
    ['Can I pick up my hotel key with my bag?', 'esclarecer']
  ]) {
    const fala = `${pergunta} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
  }
});

test('uma pergunta condicional completa pode ser outra oração depois da hora abreviada', () => {
  for (const [proposta, id, pergunta, esperado] of [
    ['I can come back at three p.m.', 'hotel', 'If I can park here, can I leave my bag in the car?', 'avancar'],
    ['I can come back at three p.m.', 'hotel', 'Unless it rains, can I leave my bag in the car?', 'avancar'],
    ['I can come back at three p.m.', 'hotel', 'Provided I can park here, can I leave my bag in the car?', 'avancar'],
    ['I can meet at eleven a.m.', 'cafe', 'As long as there is space, where can I leave my bag?', 'avancar'],
    ['I can come back at three p.m.', 'hotel', 'If I can park here, can I pick up the room key?', 'esclarecer'],
    ['I can come back at three p.m.', 'hotel', 'If I can park here, is parking free?', 'avancar'],
    ['I can come back at three p.m.', 'hotel', 'If I can park here,can I leave my bag in the car?', 'avancar'],
    ['I can come back at three p.m.', 'hotel', 'If I can park here, is reception open?', 'avancar'],
    ['I can come back at three p.m.', 'hotel', 'If parking is free, does that work?', 'esclarecer'],
    ['I can come back at three p.m.', 'hotel', 'if I can park here?', 'esclarecer'],
    ['I can come back at three p.m.', 'hotel', 'if I can park here, please?', 'esclarecer']
  ]) {
    const fala = `${proposta} ${pergunta} Actually, yes.`;
    assert.equal(avaliar(cena(id), 'virada', fala).estado, esperado, fala);
  }
});

test('a pergunta completa sobre recepção distingue abertura ou local de retirada', () => {
  for (const [pergunta, esperado] of [
    ['Is reception open for key pickup then?', 'esclarecer'],
    ['Is the front desk open for key collection when I leave my bags?', 'esclarecer'],
    ['Is reception open for key pickup if parking is free?', 'esclarecer'],
    ['Is reception open for the key pickup if parking is free?', 'esclarecer'],
    ['Is the front desk on the ground floor for key pickup?', 'esclarecer'],
    ['Is reception open then?', 'esclarecer'],
    ['Is reception open here?', 'avancar'],
    ['Is reception open right now?', 'avancar'],
    ['Is reception open?', 'avancar'],
    ['Is the front desk on the ground floor?', 'avancar']
  ]) {
    const fala = `${pergunta} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
  }
});

test('a indicação de ocupação agora vale dentro da oração que a contém', () => {
  for (const [anterior, esperado] of [
    ["I'm busy working all day Friday and I'm on a break right now.", 'esclarecer'],
    ["I'm busy packing and I'm on a break right now.", 'esclarecer'],
    ["I'm busy packing but the hotel staff is free right now.", 'esclarecer'],
    ["I'm busy packing or I am waiting in the lobby right now.", 'esclarecer'],
    ["I'm busy working Friday right now.", 'esclarecer'],
    ["I'm busy packing my bag for Friday right now.", 'avancar'],
    ["I'm busy working at eleven right now.", 'esclarecer'],
    ["I'm busy packing my bag and cleaning right now.", 'avancar'],
    ["I'm busy packing my bag right now.", 'avancar']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, esperado, fala);
  }
});

test('o pedido conserva a chave do quarto entre os objetos coordenados', () => {
  for (const [anterior, esperado] of [
    ['Can I get the key for the luggage locker and the room key?', 'esclarecer'],
    ["I can't pick up the key for the locker or the room key.", 'esclarecer'],
    ['Can I collect a key for my locker and my hotel key?', 'esclarecer'],
    ['Can I get a key for the locker and a key for my room?', 'esclarecer'],
    ['Can I get a key for a storage locker and a key for my suitcase locker or my room keys?', 'esclarecer'],
    ['Can I get the key for a locker, and the room key?', 'esclarecer'],
    ['Can I get a key for a locker, a key for the storage locker, and my room key?', 'esclarecer'],
    ['Can I get a key for my storage locker and a key for the luggage locker?', 'avancar'],
    ['Can I get the key for the luggage locker and leave my bag here?', 'avancar'],
    ['Can I get a key for the locker and ask how to reach my room?', 'avancar'],
    ['Can I get a key for my room with my luggage?', 'esclarecer']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
  }
});

test('o balcão pode ter complemento de localização ou de público', () => {
  for (const [pergunta, esperado] of [
    ['Is the front desk on the ground floor near the entrance?', 'avancar'],
    ['Is the front desk on the ground floor near the exit?', 'avancar'],
    ['Is the front desk on the ground floor by the lobby?', 'avancar'],
    ['Is the front desk on the ground floor next to the main entrance?', 'avancar'],
    ['Is reception open to guests?', 'avancar'],
    ['Is the hotel reception open to hotel guests here?', 'avancar'],
    ['Is reception open to visitors?', 'avancar'],
    ['Is reception open to the public?', 'avancar'],
    ['Is reception open to guests then?', 'esclarecer'],
    ['Is reception open to guests for key collection?', 'esclarecer'],
    ['Is the front desk on the ground floor near the entrance then?', 'esclarecer'],
    ['Is the front desk on the ground floor near the entrance for key pickup?', 'esclarecer'],
    ['Is the front desk expecting me near the entrance?', 'esclarecer']
  ]) {
    const fala = `${pergunta} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
  }
});

test('o dia de um evento que a pessoa está preparando não data a ocupação atual', () => {
  for (const [anterior, esperado] of [
    ["I'm busy planning my Friday party right now.", 'avancar'],
    ["I'm busy planning our Thursday dinner right now.", 'avancar'],
    ['We are busy organizing the Saturday party at the moment.', 'avancar'],
    ["We're busy organizing the Saturday party now.", 'avancar'],
    ['I am busy planning my Thursday party right now.', 'avancar'],
    ["I'm planning my Thursday party.", 'esclarecer'],
    ["I'm busy preparing a Tuesday lesson now.", 'avancar'],
    ["I'm busy planning my Friday party.", 'esclarecer'],
    ["I'm busy planning my Thursday right now.", 'esclarecer'],
    ["I'm busy planning my Thursday now.", 'esclarecer'],
    ["I'm busy planning my Thursday at the moment.", 'esclarecer'],
    ["I'm busy planning my Thursday on my phone right now.", 'esclarecer'],
    ["I'm busy planning my Thursday in my room right now.", 'esclarecer'],
    ["I'm busy planning my Thursday and booking tickets right now.", 'esclarecer'],
    ["I'm busy planning my Thursday but booking tickets right now.", 'esclarecer'],
    ["I'm busy planning my Thursday or booking tickets right now.", 'esclarecer'],
    ["I'm busy arranging my Friday morning right now.", 'esclarecer'],
    ["I'm busy arranging Thursday baking lessons right now.", 'esclarecer'],
    ["I'm busy arranging my Thursday 11 right now.", 'esclarecer'],
    ["I'm busy planning my Friday party all day Friday.", 'esclarecer'],
    ["I'm busy planning my Thursday party on Friday right now.", 'esclarecer'],
    ["I'm busy working Friday morning right now.", 'esclarecer'],
    ["I'm busy working all day Friday and cleaning right now.", 'esclarecer'],
    ["I'm busy planning my Friday party, and our Thursday plans are uncertain.", 'esclarecer']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, esperado, fala);
  }
});

test('o modificador de dia pode vir depois de um artigo ou possessivo', () => {
  for (const determinante of ['a', 'the', 'my', 'your', 'our', 'his', 'her', 'their']) {
    const fala = `I'm busy planning ${determinante} Thursday party right now. Actually, yes.`;
    assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, 'avancar', fala);
  }
});

test('a pergunta e a recusa preservam o quarto como destino da mesma chave', () => {
  for (const [anterior, esperado] of [
    ["I can't pick up the keys for the luggage locker or my room.", 'esclarecer'],
    ['Can I get keys for the luggage locker and my room?', 'esclarecer'],
    ['Can I collect the key for my locker, and for the hotel room?', 'esclarecer'],
    ['Can I get keys for the locker or rooms?', 'esclarecer'],
    ['Can I get keys for the locker and a room?', 'esclarecer'],
    ['Can I get keys for the locker and your room?', 'esclarecer'],
    ['Can I get keys for the locker and our room?', 'esclarecer'],
    ['Can I get keys for the locker and the room?', 'esclarecer'],
    ['Can I get a key for the locker and my room and leave my bag here?', 'esclarecer'],
    ['Can I get a key for the locker and my room or leave my bag here?', 'esclarecer'],
    ['Can I get a key for the locker and my room at the end of the hall?', 'esclarecer'],
    ['Can I get a key for the locker and my room in the hotel?', 'esclarecer'],
    ['Can I get a key for the locker and my room on the top floor?', 'esclarecer'],
    ['Can I get a key for the locker and my room with a balcony?', 'esclarecer'],
    ['Can I get a key for the locker and my room please?', 'esclarecer'],
    ['Can I get the key for the locker and my room, please?', 'esclarecer'],
    ["I can't pick up the keys for the locker or my room!", 'esclarecer'],
    ["I can't pick up the keys for the locker or my room;", 'esclarecer'],
    ['Can I collect the keys for the luggage locker and the room locker?', 'avancar'],
    ['Can I get the key for the luggage locker and the room attendant?', 'avancar'],
    ['Can I get the key for the luggage locker and my room is ready?', 'avancar'],
    ['Can I get the key for the luggage locker and the room key?', 'esclarecer'],
    ['Can I get a key for the luggage locker and one for my room?', 'esclarecer'],
    ['Can I get a key for the locker and ask how to reach my room?', 'avancar'],
    ['Can I get the key for the luggage locker and leave my bag here?', 'avancar'],
    ['Can I get a key for the suitcase locker?', 'avancar']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
  }
});

test('uma segunda chave para o mesmo armário pertence ao pedido paralelo', () => {
  for (const [anterior, esperado] of [
    ['Can I get the key for the luggage locker and a spare key for the same locker?', 'avancar'],
    ['Can I collect a key for my locker and a key for the same luggage locker?', 'avancar'],
    ['Can I get a key for my locker and a spare key for the same locker or my room?', 'esclarecer'],
    ['Can I get the key for the luggage locker and a key for the other locker?', 'esclarecer'],
    ['Can I get the key for the luggage locker and a spare key for it?', 'esclarecer'],
    ['Can I get the key for the luggage locker and a spare key for my room?', 'esclarecer']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
  }
});

test('o dia modifica o evento mesmo quando há adjetivos antes dele', () => {
  for (const [anterior, esperado] of [
    ["I'm busy planning my big Friday party right now.", 'avancar'],
    ["I'm busy planning my Friday party right now.", 'avancar'],
    ["I'm busy planning a big Friday party right now.", 'avancar'],
    ["I'm busy planning a formal open-air Friday party right now.", 'avancar'],
    ['We are busy organizing our big annual Thursday dinner at the moment.', 'avancar'],
    ["I'm busy planning the big annual family Friday party now.", 'avancar'],
    ["I'm busy planning my big Friday party.", 'esclarecer'],
    ["I'm busy planning my big Friday morning right now.", 'esclarecer'],
    ["I'm busy planning Friday's party right now.", 'esclarecer'],
    ["I'm busy planning my big Friday party on Thursday right now.", 'esclarecer'],
    ["I'm busy planning my big Friday party and working Friday morning right now.", 'esclarecer'],
    ["I'm busy planning my big Friday party and I'm taking a break right now.", 'esclarecer']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, esperado, fala);
  }
});

test('o contexto temporal e a nova oração mantêm o dia ligado à ocupação', () => {
  for (const atividade of [
    'planning my party all day Friday with friends',
    'planning my party every Friday with friends',
    'planning my party this Friday with friends',
    'planning my party next Friday with friends',
    'planning my party last Friday with friends',
    'planning my party early Friday with friends',
    'planning my party late Friday with friends',
    'planning my party on Friday with friends',
    'working my shift at home Friday with friends',
    'working my shift in town Friday with friends',
    'planning my party for Thursday with friends',
    'planning my party before Friday with friends',
    'planning my party after Friday with friends',
    'planning my party until Friday with friends',
    'planning my party during Friday with friends',
    'planning my party from Friday with friends',
    'planning my party by Friday with friends',
    'planning my party since Friday with friends',
    'planning my party through Friday with friends',
    'planning my party and working Friday with friends',
    'planning my party but working Friday with friends',
    'planning my party or working Friday with friends',
    'planning my party if Friday works for you',
    'planning my party unless Friday works for you',
    'planning my party provided Friday works for you',
    'planning my party when Friday comes around'
  ]) {
    const fala = `I'm busy ${atividade} right now. Actually, yes.`;
    assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, 'esclarecer', fala);
  }
});

test('o dia de uma ocupação continua valendo quando a pessoa diz que está ocupada agora também', () => {
  for (const [anterior, esperado] of [
    ["I'm busy helping my mom Friday as well as right now.", 'esclarecer'],
    ["I'm busy working my shift Friday and right now.", 'esclarecer'],
    ["I'm busy Friday too.", 'esclarecer'],
    ["I'm busy right now.", 'avancar'],
    ["I'm busy planning my Friday party right now.", 'avancar'],
    ["I'm busy planning my Friday parties right now.", 'avancar'],
    ["I'm busy planning our Friday dinners right now.", 'avancar'],
    ["I'm busy preparing my Friday lessons right now.", 'avancar'],
    ["I'm busy planning my big Friday meeting right now.", 'avancar'],
    ["I'm busy planning our Friday meetings right now.", 'avancar'],
    ["I'm busy scheduling my Friday appointment right now.", 'avancar'],
    ["I'm busy scheduling our Friday appointments right now.", 'avancar'],
    ["I'm busy preparing my Friday class right now.", 'avancar'],
    ["I'm busy preparing my Friday classes right now.", 'avancar'],
    ["I'm busy helping my Friday classmates right now.", 'esclarecer']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('cafe'), 'virada', fala).estado, esperado, fala);
  }
});

test('o quarto conta como destino mesmo quando a pergunta ou a recusa continua', () => {
  for (const [anterior, esperado] of [
    ['Can I get a key for the locker and a spare key for the same locker and my room too?', 'esclarecer'],
    ["I can't pick up the key for the locker or the spare key for the same locker or my room yet.", 'esclarecer'],
    ['Can I get a key for the locker and my room as well?', 'esclarecer'],
    ['Can I get a key for the locker and my room downstairs?', 'esclarecer'],
    ['Can I get a key for the locker and room service?', 'avancar'],
    ['Can I get a key for the locker and the room locker?', 'avancar'],
    ['Can I get a key for the locker and the room lockers?', 'avancar'],
    ['Can I get a key for the locker and the room attendant?', 'avancar'],
    ['Can I get a key for the locker and the room attendants?', 'avancar'],
    ['Can I get a key for the locker and my room is ready?', 'avancar'],
    ['Can I get a key for the locker and my roommate needs help?', 'avancar'],
    ['Can I get a key for the locker?', 'avancar']
  ]) {
    const fala = `${anterior} Actually, yes.`;
    assert.equal(avaliar(cena('hotel'), 'virada', fala).estado, esperado, fala);
  }
});
