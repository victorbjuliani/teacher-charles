import assert from 'node:assert/strict';
import test from 'node:test';
import { avaliar } from '../public/avaliar.js';
import { cenas } from '../public/cenas.js';

const casos = [
  {
    id: 'caminhada', etapa: 'abertura',
    validas: ['Yes, I can.', 'I can.', 'Yeah, I can!', 'I can walk on Saturday.'],
    pendentes: [
      "No, I can't.", 'No, I can.', 'Can I?', 'I can?',
      'I can on Sunday.', "I can, but I can't go on Saturday.", 'Sim, eu posso.'
    ]
  },
  {
    id: 'fruta-feira', etapa: 'virada',
    validas: [
      'No, I only want two apples.', 'I only want two apples.', 'No, I only want 2 apples.',
      'No, I only wanted two apples.'
    ],
    pendentes: [
      'No, I only want three apples.', 'No, I only want apples.', 'No, I only want two pears.', 'No.',
      'No, I only want two apples?', 'No, I only want two or three apples.',
      "No, I don't want two apples.", 'Não, quero só duas maçãs.'
    ]
  },
  {
    id: 'onibus-centro', etapa: 'abertura',
    validas: [
      "I'd like to go to the city centre.", 'I’d like to go to the city center.',
      'I would like to go downtown.', 'I want to go to the city centre.'
    ],
    pendentes: [
      "I'd like to go.", "I'd like to go to the airport.", "I'd like to come from the city centre.",
      "No, I'd like to go to the city centre.", "I'd like to go to the city centre?",
      "I'd like to go to the city centre or the airport.", 'Quero ir para o centro.'
    ]
  },
  {
    id: 'metro-a-pe', etapa: 'virada',
    validas: [
      "I see. It's on King Street.", 'I see, it’s on King Street.', 'I see. It is on King Street.',
      'The station is on King Street.', 'King Street.'
    ],
    pendentes: [
      'I see.', "I see. It's on Queen Street.", "I see. It's not on King Street.",
      "No, it's on King Street.", 'I see. Is it on King Street?', "I see. It's on King Street?",
      "I see. It's on King Street or Queen Street.", 'Entendi. Fica na King Street.'
    ]
  },
  {
    id: 'passeio-barco', etapa: 'abertura',
    validas: [
      'I booked the ten o’clock tour.', "I booked the ten o'clock tour.", 'I booked the 10 tour.',
      'I’ve booked the ten o’clock tour.', "I have booked the 10 o'clock tour."
    ],
    pendentes: [
      'I booked the nine o’clock tour.', 'I booked the tour.', "I booked the ten o'clock train.",
      "I didn't book the ten o'clock tour.", 'Did I book the ten o’clock tour?',
      'I booked the ten o’clock tour?', 'I booked the ten or eleven o’clock tour.', 'Reservei o passeio das dez.'
    ]
  },
  {
    id: 'biblioteca', etapa: 'abertura',
    validas: ['The name is Ana Lima.', 'My name is Ana Lima.'],
    pendentes: [
      'The name is Ana.', 'The name is Ana Lopes.', 'The name is.', 'The name was Ana Lima.',
      'No, the name is Ana Lima.', 'The name is Ana Lima?', 'The name is Ana Lima or Ana Lopes.',
      'O nome é Ana Lima.'
    ]
  },
  {
    id: 'cobranca-cafe', etapa: 'confirmacao',
    validas: ['One refund to my card.', '1 refund to the card.'],
    pendentes: [
      'Two refunds to my card.', 'A refund to my card.', 'One refund.', 'One refund in cash.',
      'No refund to my card.', 'One refund to my card?', 'One refund to my card or in cash.',
      'Um estorno para o meu cartão.'
    ]
  },
  {
    id: 'livro-clube', etapa: 'confirmacao',
    validas: [
      'A travel book because I like learning about new places.',
      'A travel guide because I love discovering new places.',
      'I’ll read a travel book because I like learning about new places.',
      'A travel book to learn about new places.',
      'I will read a travel guide because I want to discover new places.'
    ],
    pendentes: [
      'A travel book.', 'I like learning about new places.', 'A crime book because I like learning about new places.',
      'A travel book because I like learning about old places.', "A travel book because I don't like learning about new places.",
      'No, a travel book because I like learning about new places.', 'A travel book because I like learning about new places?',
      'A travel book because I like learning about new places, but I will not read it.',
      'Um livro de viagens porque gosto de conhecer lugares novos.'
    ]
  },
  {
    id: 'viagem-de-trem', etapa: 'confirmacao',
    validas: [
      'Yes, I would travel by train again because I enjoyed the view.',
      'I’d take the train again because I liked the scenery.',
      "I'd travel by train again because I loved the view."
    ],
    pendentes: [
      'I would travel by train again.', 'I enjoyed the view.', 'I enjoyed the view but I would fly next time.',
      'I would travel by train again because I enjoyed the food.',
      "I wouldn't travel by train again because I enjoyed the view.",
      'No, I would travel by train again because I enjoyed the view.',
      'Would I take the train again because I enjoyed the view?',
      'I would travel by train again because I enjoyed the view, but I would fly next time.',
      'Viajaria de trem novamente porque gostei da vista.'
    ]
  },
  {
    id: 'cozinhar-juntas', etapa: 'confirmacao',
    validas: [
      'Carrot soup because there are no tomatoes.',
      'Carrot soup because we have no tomatoes.',
      'Carrot soup because we’re out of tomatoes.'
    ],
    pendentes: [
      'Carrot soup.', 'There are no tomatoes.', 'Potato soup because there are no tomatoes.',
      'Carrot soup because there are tomatoes.', 'Carrot soup because we have no carrots.',
      'No, carrot soup because there are no tomatoes.', 'Carrot soup because there are no tomatoes?',
      'Carrot soup because there are no tomatoes, or maybe tomato soup.',
      'Sopa de cenoura porque não há tomates.'
    ]
  }
];

for (const { id, etapa, validas, pendentes } of casos) {
  test(`#26 ${id} aceita paráfrases com o dado pedido`, () => {
    const cena = cenas.find(item => item.id === id);
    for (const frase of validas) {
      assert.deepEqual(avaliar(cena, etapa, frase), {
        estado: 'avancar',
        feedback: etapa === 'confirmacao' ? cena.desfecho : 'Certo. Vamos continuar.',
        estrategia: false,
        copia: false
      }, frase);
    }
  });

  test(`#26 ${id} pede esclarecimento quando a resposta fica em aberto`, () => {
    const cena = cenas.find(item => item.id === id);
    for (const frase of pendentes) {
      assert.deepEqual(avaliar(cena, etapa, frase), {
        estado: 'esclarecer',
        feedback: cena.tarefas[etapa],
        estrategia: false,
        copia: false
      }, frase);
    }
  });
}

test('#26 conserva a indicação de cópia ao repetir o modelo', () => {
  for (const { id } of casos) {
    const cena = cenas.find(item => item.id === id);
    assert.equal(avaliar(cena, 'abertura', cena.exemplo.en).copia, true, id);
  }
});

test('#26 hotel exige a hora e a chave na confirmação', () => {
  const cena = cenas.find(item => item.id === 'hotel');
  for (const frase of ['I will come back at three.', "I'll collect my key.", "I'll pick up my key at two.", "I'll pick up my key at three?"]) {
    assert.equal(avaliar(cena, 'confirmacao', frase).estado, 'esclarecer', frase);
  }
  assert.deepEqual(avaliar(cena, 'confirmacao', "I'll pick up my key at three."), {
    estado: 'avancar', feedback: cena.desfecho, estrategia: false, copia: false
  });
});
