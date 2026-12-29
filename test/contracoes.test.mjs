import assert from 'node:assert/strict';
import test from 'node:test';
import { avaliar } from '../public/avaliar.js';
import { cenas } from '../public/cenas.js';

const cena = id => cenas.find(item => item.id === id);
const avancar = (id, etapa, texto, copia = false, estrategia = false) => {
  const resultado = avaliar(cena(id), etapa, texto);
  assert.deepEqual(
    [resultado.estado, resultado.copia, resultado.estrategia],
    ['avancar', copia, estrategia],
    `${id}/${etapa}: ${texto}`
  );
};
const apóstrofos = texto => [texto, texto.replaceAll("'", '’'), texto.replaceAll("'", '‘')];

test('todas as cenas preservam o avanço e a cópia dos modelos com os apóstrofos aceitos', () => {
  assert.equal(cenas.length, 24);
  for (const { id, exemplo: { en } } of cenas) {
    for (const texto of apóstrofos(en)) avancar(id, 'abertura', texto, true);
  }
});

test('contrações e formas completas dos modelos continuam marcadas como cópia', () => {
  const modelos = [
    ['cha-padaria', 'I would like a black tea to go.'],
    ['fruta-feira', 'I would like two apples.'],
    ['sanduba', 'I would like a chicken sandwich.'],
    ['cachecol', 'I will take the blue scarf.'],
    ['trem-oxford', 'I would like a ticket to Oxford.'],
    ['onibus-centro', 'I am going to the city centre.'],
    ['metro-a-pe', "Where's the nearest underground station?"],
    ['hotel', "I've a reservation under Ana Lima."],
    ['mesa-restaurante', "I've a reservation for two."],
    ['passeio-barco', "I am booked on the ten o'clock tour."],
    ['biblioteca', 'It is on hold under Ana Lima.'],
    ['troca-blusa', "The blouse's too small."],
    ['bagagem-atrasada', 'My bag did not arrive.'],
    ['chave-quarto', 'My room key does not work.'],
    ['cinema', 'I did not expect that ending.'],
    ['viagem-de-trem', 'I have travelled by train before.']
  ];
  for (const [id, texto] of modelos) {
    for (const forma of apóstrofos(texto)) avancar(id, 'abertura', forma, true);
  }
  avancar('metro-a-pe', 'abertura', "Where’s the   nearest underground station?", true);
  avancar('cachecol', 'abertura', 'Please, just to confirm: I   will take the blue scarf, thanks.', true, true);
  avancar('fruta-feira', 'virada', 'No, I would like two apples, please.', true);
});

test('aceita as duas formas de respostas que não são o exemplo', () => {
  const pares = [
    ['aeroporto', 'abertura', "I'd like an aisle seat.", 'I would like an aisle seat.'],
    ['aeroporto', 'abertura', "I'd prefer an aisle seat.", 'I would prefer an aisle seat.'],
    ['aeroporto', 'virada', "I'll take the aisle seat near the front.", 'I will take the aisle seat near the front.'],
    ['aeroporto', 'confirmacao', "I'll take the aisle seat near the front.", 'I will take the aisle seat near the front.'],
    ['aeroporto', 'confirmacao', "I'm taking the aisle seat near the front.", 'I am taking the aisle seat near the front.'],
    ['metro-a-pe', 'abertura', "I'm looking for another tube station.", 'I am looking for another tube station.'],
    ['hotel', 'virada', "I'll come back at three.", 'I will come back at three.'],
    ['hotel', 'abertura', "There's a reservation under Ana Lima.", 'There is a reservation under Ana Lima.'],
    ['mesa-restaurante', 'abertura', "We've a booking for two.", 'We have a booking for two.'],
    ['mesa-restaurante', 'abertura', "It's for two people.", 'It is for two people.'],
    ['mesa-restaurante', 'virada', "We'll take the table inside.", 'We will take the table inside.'],
    ['mesa-restaurante', 'abertura', "We're for two.", 'We are for two.'],
    ['trem-oxford', 'virada', "It's platform four.", 'It is platform four.'],
    ['passeio-barco', 'virada', "It's leaving from pier three.", 'It is leaving from pier three.'],
    ['passeio-barco', 'virada', "I'll go to pier three.", 'I will go to pier three.'],
    ['bagagem-atrasada', 'abertura', "I can't find my bag.", 'I cannot find my bag.'],
    ['bagagem-atrasada', 'abertura', "My suitcase hasn't arrived.", 'My suitcase has not arrived.'],
    ['chave-quarto', 'abertura', "My room key card isn't working.", 'My room key card is not working.'],
    ['chave-quarto', 'confirmacao', "I'll wait at reception.", 'I will wait at reception.'],
    ['cinema', 'confirmacao', "I'd see the film again because of the music.", 'I would see the film again because of the music.'],
    ['cinema', 'confirmacao', "I liked the music, and I'd watch it again.", 'I liked the music, and I would watch it again.'],
    ['cinema', 'confirmacao', "I wouldn't watch it again even though I liked the music.", 'I would not watch it again even though I liked the music.'],
    ['livro-clube', 'virada', "I'd try a travel guide.", 'I would try a travel guide.'],
    ['livro-clube', 'confirmacao', "I'd borrow a travel book to discover new places.", 'I would borrow a travel book to discover new places.'],
    ['viagem-de-trem', 'confirmacao', "I'd take the train again because of the view.", 'I would take the train again because of the view.'],
    ['viagem-de-trem', 'confirmacao', "I'd travel by train again because of the view.", 'I would travel by train again because of the view.'],
    ['cozinhar-juntas', 'confirmacao', "We're making carrot soup because we are out of tomatoes.", 'We are making carrot soup because we are out of tomatoes.']
  ];
  for (const [id, etapa, curta, completa] of pares) {
    for (const texto of [...apóstrofos(curta), completa]) avancar(id, etapa, texto);
  }
});

test('preserva pedidos de escuta, alternativas após recusa e anuência', () => {
  const aeroporto = cena('aeroporto');
  const pares = [
    ['virada', "That's fine.", 'That is fine.', 'avancar', false],
    ['virada', "That's not fine.", 'That is not fine.', 'esclarecer', false],
    ['abertura', "I don't understand, could you repeat that?", 'I do not understand, could you repeat that?', 'repetir', true],
    ['abertura', "I didn't catch that.", 'I did not catch that.', 'repetir', true],
    ['abertura', "I can't make it, could I have another option?", 'I cannot make it, could I have another option?', 'alternativa', true],
    ['abertura', "That doesn't work for me, could I have another option?", 'That does not work for me, could I have another option?', 'alternativa', true]
  ];
  for (const [etapa, curta, completa, estado, estrategia] of pares) {
    for (const texto of [...apóstrofos(curta), completa]) {
      const resultado = avaliar(aeroporto, etapa, texto);
      assert.deepEqual([resultado.estado, resultado.estrategia, resultado.copia], [estado, estrategia, false], texto);
    }
  }
  const recusado = { ...aeroporto, exemplo: { en: 'Could I have another option?' } };
  for (const texto of ["I can't do that, could I have another option?", 'I cannot do that, could I have another option?']) {
    assert.equal(avaliar(recusado, 'abertura', texto).copia, true, texto);
  }
});

test('preserva perguntas, horários e autocorreção nas duas formas', () => {
  avancar('aeroporto', 'abertura', 'Could I have an aisle seat?', true);
  for (const texto of ["I'll take the aisle seat near the front?", 'I will take the aisle seat near the front？']) {
    assert.equal(avaliar(cena('aeroporto'), 'confirmacao', texto).estado, 'esclarecer', texto);
  }
  for (const inicio of ["I'll come back", 'I will come back']) {
    assert.equal(avaliar(cena('hotel'), 'virada', `${inicio} at four. Sorry, that's fine.`).estado, 'esclarecer');
    avancar('hotel', 'virada', `${inicio} at four. Actually, ${inicio} at three.`);
  }
  for (const anterior of ["I'm paying for three apples", 'I am paying for three apples']) {
    for (const desfecho of ["I'll take two apples.", 'I will take two apples.']) {
      avancar('fruta-feira', 'confirmacao', `${anterior} I mean ${desfecho}`);
    }
  }
  for (const anterior of ["I'll take an aisle seat near the front", 'I will take an aisle seat near the front']) {
    avancar('aeroporto', 'confirmacao', `${anterior} I mean I am taking an aisle seat up front.`);
  }
});

test('não troca sentido, tempo, negação ou palavras que faltam', () => {
  const aeroporto = cena('aeroporto');
  for (const texto of [
    'I had like an aisle seat.', "I'd liked an aisle seat.",
    'I would not like an aisle seat.', "I wouldn't like an aisle seat.",
    'I like an aisle seat.', 'I would an aisle seat.', 'Could I an aisle seat?', "Could I've an aisle seat?",
    "Could   I’ve an aisle seat?", "Could, I've an aisle seat.",
    "I´d like an aisle seat.", "I'ḋ like an aisle seat.",
    'I, would like an aisle seat.', 'I would. Like an aisle seat.',
    'I would, like an aisle seat.', 'I would like an áisle seat.'
  ]) {
    const resultado = avaliar(aeroporto, 'abertura', texto);
    assert.deepEqual([resultado.estado, resultado.copia], ['esclarecer', false], texto);
  }
  for (const texto of ['I had taken the aisle seat near the front.', "I'd taken the aisle seat near the front.",
    'I will not take the aisle seat near the front.', 'I take the aisle seat near the front.']) {
    assert.equal(avaliar(aeroporto, 'confirmacao', texto).estado, 'esclarecer', texto);
  }
  const caminho = cena('metro-a-pe');
  assert.equal(avaliar(caminho, 'abertura', 'Where has the nearest underground station gone?').estado, 'esclarecer');
  assert.equal(avaliar(cena('biblioteca'), 'abertura', 'It has on hold under Ana Lima.').estado, 'esclarecer');
  assert.equal(avaliar(cena('bagagem-atrasada'), 'abertura', 'My bag did arrive.').estado, 'esclarecer');
  assert.equal(avaliar(cena('chave-quarto'), 'abertura', 'My room key does work.').estado, 'esclarecer');
});

test('cópia conserva verbo, negação e limites das palavras', () => {
  const base = cena('livro-clube');
  const pares = [
    ['I would read a travel book.', "I'd read a travel book."],
    ['I would like a travel book.', "I'd liked a travel book."],
    ['It is gone.', "It's gone."],
    ['This is bag.', "This's bag."],
    ['That is fine.', "That's not fine."],
    ['There is a reservation.', "There's been a reservation."],
    ['Thai will take it.', "Thai'll take it."],
    ['I would like a travel book.', "I'd-like a travel book."],
    ['I will take it.', "I’ll \'take it."],
    ["I'll take it.", 'I. Will take it.']
  ];
  for (const [en, texto] of pares) {
    const modelo = { ...base, exemplo: { en } };
    assert.equal(avaliar(modelo, 'virada', texto).copia, false, texto);
  }
  const reserva = { ...base, exemplo: { en: 'Could we have a booking for two?' } };
  assert.equal(avaliar(reserva, 'virada', "Could we’ve a booking for two?").copia, false);
  const possessivo = { ...base, exemplo: { en: 'The blouse is too small.' } };
  assert.equal(avaliar(possessivo, 'virada', "The blouse's sleeves are too small.").copia, false);
});

test('marca cópia em ambos os sentidos e mantém cada auxiliar da frase', () => {
  const base = cena('aeroporto');
  const pares = [
    ["I'm taking it.", 'I am taking it.'],
    ["We're taking it.", 'We are taking it.'],
    ["I've travelled.", 'I have travelled.'],
    ["We've travelled.", 'We have travelled.'],
    ["I'll take it.", 'I will take it.'],
    ["We'll take it.", 'We will take it.'],
    ["I can't take it.", 'I cannot take it.'],
    ["I don't understand.", 'I do not understand.'],
    ["I didn't hear.", 'I did not hear.'],
    ["It doesn't work.", 'It does not work.'],
    ["It hasn't arrived.", 'It has not arrived.'],
    ["It isn't working.", 'It is not working.'],
    ["I wouldn't take it.", 'I would not take it.'],
    ["I'd take it.", 'I would take it.'],
    ["Where's the nearest underground station?", 'Where is the nearest underground station?'],
    ["There's a booking.", 'There is a booking.'],
    ["That's not fine.", 'That is not fine.'],
    ["It's platform four.", 'It is platform four.'],
    ["The blouse's too small.", 'The blouse is too small.'],
    ["We're making soup because we're out of tomatoes.", 'We are making soup because we’re out of tomatoes.']
  ];
  for (const [curta, completa] of pares) {
    for (const [en, texto] of [[curta, completa], [completa, curta]]) {
      assert.equal(avaliar({ ...base, exemplo: { en } }, 'abertura', texto).copia, true, `${en} / ${texto}`);
    }
  }
  assert.equal(avaliar({ ...base, exemplo: { en: "I'll take it." } }, 'abertura', "I'll, take it.").copia, true);
});

test('equivalência na cópia exige auxiliar identificável e palavras contíguas', () => {
  const base = cena('aeroporto');
  const pares = [
    ["Where's been more comfortable this year?", 'Where is been more comfortable this year?'],
    ["There's been a mistake.", 'There is been a mistake.'],
    ["That's finished.", 'That is finished.'],
    ["The blouse's linen.", 'The blouse is linen.'],
    ["I’d like\u0338 a travel book.", 'I would like\u0338 a travel book.'],
    ["Ái'll take it.", 'Ái will take it.'],
    ["I’ll ; take it.", 'I will ; take it.'],
    ["I'dlike a travel book.", 'I wouldlike a travel book.'],
    ["I'll, take it.", 'I will take it.'],
    ["I'll take it.", 'I. Will take it.']
  ];
  for (const [en, texto] of pares) {
    assert.equal(avaliar({ ...base, exemplo: { en } }, 'abertura', texto).copia, false, `${en} / ${texto}`);
  }
});

test('reconhece proposta anterior equivalente e preserva a estratégia na pergunta final', () => {
  const base = cena('aeroporto');
  const resposta = avaliar(base, 'confirmacao', 'Just to check: I will take the aisle seat near the front?');
  assert.deepEqual([resposta.estado, resposta.estrategia], ['esclarecer', true]);
  avancar('hotel', 'abertura', "I've a reservation under Ana Lima I mean the booking is under Ana Lima.");
  avancar('aeroporto', 'confirmacao', "I'll take an aisle seat near the front I mean aisle seat up front.");
  assert.doesNotThrow(() => avaliar(base, 'abertura', 'Maybe never I mean I would like an aisle seat.'));
});

test('preserva o critério original com formas completas e contraídas na mesma frase', () => {
  const base = cena('aeroporto');
  const sintética = { ...base, criterios: { confirmacao: /we will make it because i'm free/ } };
  for (const texto of [
    "We will make it because I'm free.",
    "We will make it because I'm free I mean we will make it because I'm free."
  ]) {
    assert.equal(avaliar(sintética, 'confirmacao', texto).estado, 'avancar', texto);
  }
});

for (const recusa of ["can't", 'cannot']) {
  test(`virada do hotel mantém o conflito de recusa com ${recusa} e quantidade de chaves`, () => {
    for (const chaves of ['a key', 'one key', 'two keys', '2 keys']) {
      for (const acao of ['collect', 'pick up']) {
        const texto = `I ${recusa} ${acao} ${chaves} for my room. Actually, yes.`;
        const { estado, copia, estrategia } = avaliar(cena('hotel'), 'virada', texto);
        assert.deepEqual([estado, copia, estrategia], ['esclarecer', false, false], texto);
      }
    }
  });
}

test('virada do hotel mantém a pergunta sobre a chave compartilhada com o quarto', () => {
  for (const chaves of ['a key', 'one key', 'two keys', '2 keys']) {
    for (const inicio of ['Can I get', "Can't I get", 'Can I not get']) {
      const texto = `${inicio} ${chaves} for the locker and my room as well? Actually, yes.`;
      assert.equal(avaliar(cena('hotel'), 'virada', texto).estado, 'esclarecer', texto);
    }
  }
});

test('virada do hotel distingue chave de armário e número do quarto', () => {
  for (const chaves of ['one key', 'two keys', '2 keys']) {
    avancar('hotel', 'virada', `Can I get ${chaves} for the locker? Actually, yes.`);
    avancar('hotel', 'virada', `I have ${chaves} for room 205. Actually, yes.`);
  }
});

test('virada do hotel distingue o destino da chave com o verbo separável pick up', () => {
  for (const chaves of ['one key', '1 key', 'two keys', '2 keys']) {
    const falas = destino => [
      `Can I pick ${chaves} up for ${destino}?`,
      `I can't pick ${chaves} up for ${destino}.`,
      `I cannot pick ${chaves} up for ${destino}.`
    ].map(fala => `${fala} Actually, yes.`);

    for (const texto of falas('the locker')) avancar('hotel', 'virada', texto);
    for (const destino of ['my room', 'the locker and my room as well']) {
      for (const texto of falas(destino)) {
        assert.equal(avaliar(cena('hotel'), 'virada', texto).estado, 'esclarecer', texto);
      }
    }
  }
});

test('virada do hotel distingue o destino da chave em pickup e collection', () => {
  for (const chaves of ['one key', '1 key', 'two keys', '2 keys']) {
    for (const acao of ['pickup', 'collection']) {
      const falas = destino => [
        `Is ${chaves} ${acao} for ${destino} available?`,
        `Isn't ${chaves} ${acao} for ${destino} offered?`,
        `Is ${chaves} ${acao} for ${destino} not offered?`
      ].map(fala => `${fala} Actually, yes.`);

      for (const texto of falas('the locker')) avancar('hotel', 'virada', texto);
      for (const destino of ['my room', 'the locker and my room as well']) {
        for (const texto of falas(destino)) {
          assert.equal(avaliar(cena('hotel'), 'virada', texto).estado, 'esclarecer', texto);
        }
      }
    }
  }
});

for (const destino of [
  'the locker and also my room',
  'the locker and room 205',
  'the locker, or for room three',
  'the locker and/or my room',
  'the locker or else room 205',
  'the locker but also for my room',
  'the locker as well as my room',
  'the locker along with room 205',
  'the locker together with my room',
  'the locker plus room 205',
  'the locker, room 205',
  'the locker or maybe room 205',
  'the locker or perhaps my room'
]) {
  test(`virada do hotel pede esclarecimento para "${destino}"`, () => {
    for (const fala of [
      `Can I pick a key up for ${destino}?`,
      `Is a key pickup for ${destino} available?`,
      `Can I get 2 keys for ${destino}?`,
      `I can't pick one key up for ${destino}.`,
      `I cannot pick a key up for ${destino}.`,
      `Isn't 1 key collection for ${destino} offered?`
    ]) {
      const texto = `${fala} Actually, yes.`;
      const { estado, copia, estrategia } = avaliar(cena('hotel'), 'virada', texto);
      assert.deepEqual([estado, copia, estrategia], ['esclarecer', false, false], texto);
    }
  });
}

test('virada do hotel distingue o destino do armário de comentários sobre o quarto', () => {
  for (const fala of [
    'Can I pick 2 keys up for the locker and ask how to reach room 205?',
    'Can I pick one key up for the locker and also room service?',
    'Can I pick a key up for the locker and also my room is ready?',
    'Can I pick a key up for the locker and room 205 is ready?',
    'Is a key pickup for the locker and the room locker available?',
    'Is one key collection for the locker and the room attendants offered?',
    "I can't pick a key up for the locker or the room locker.",
    'Can I pick a key up for the locker but not for room 205?',
    'I have a key for room four.',
    'I have 2 keys for room 205.'
  ]) {
    avancar('hotel', 'virada', `${fala} Actually, yes.`);
  }
});

test('virada do hotel reconhece destinos coordenados com modificadores do quarto', () => {
  for (const destino of [
    'the locker and for my own room',
    'the locker and my own room',
    'the locker and my new room',
    'the locker or their second-floor room 205',
    'the locker and also for our brand-new private room',
    'the locker and another accessible room',
    'the locker and for deluxe room 205',
    'the locker and our twin rooms',
    'the locker and hotel room 205',
    'the locker and my rooms overlooking the garden',
    'the locker and our rooms close-by',
    "the locker and my room's open-plan layout",
    "the locker and my own room's door"
  ]) {
    for (const fala of [
      `Can I pick a key up for ${destino}?`,
      `Is a key pickup for ${destino} available?`,
      `Can I get 2 keys for ${destino}?`,
      `I can't pick one key up for ${destino}.`,
      `I cannot pick one key up for ${destino}.`
    ]) {
      const texto = `${fala} Actually, yes.`;
      const { estado, copia, estrategia } = avaliar(cena('hotel'), 'virada', texto);
      assert.deepEqual([estado, copia, estrategia], ['esclarecer', false, false], texto);
    }
  }
});

test('pergunta nominal mantém o destino quando o predicativo se refere à coleta', () => {
  for (const destino of ['and my own room', 'and for our twin rooms']) {
    const texto = `Is a key pickup for the locker ${destino} open? Actually, yes.`;
    const { estado, copia, estrategia } = avaliar(cena('hotel'), 'virada', texto);
    assert.deepEqual([estado, copia, estrategia], ['esclarecer', false, false], texto);
  }
});

test('virada do hotel mantém a anuência após oração independente sobre o quarto', () => {
  for (const complemento of [
    'my room needs cleaning',
    'our own rooms need cleaning',
    'my new room still needs cleaning',
    'my new room still really needs cleaning',
    'my room overlooks room 205',
    'my room often smells damp',
    'my room is ready',
    ...apóstrofos("my room isn't ready"),
    'my room is not ready',
    ...apóstrofos("my room's ready"),
    ...apóstrofos("my room'll be ready"),
    ...apóstrofos("my room'd be ready"),
    ...apóstrofos("my rooms're ready"),
    ...apóstrofos("my rooms've been cleaned"),
    ...apóstrofos("my room's still unclean"),
    ...apóstrofos("room 205 shan't be ready"),
    'room 205 shall not be ready',
    'room 205 might need cleaning',
    ...apóstrofos("room 205 can't be used"),
    'room 205 cannot be used',
    'my room will be ready',
    ...apóstrofos("room 205 won't be ready"),
    'room 205 will not be ready',
    ...apóstrofos("my own room hasn't been cleaned"),
    'my own room has not been cleaned'
  ]) {
    for (const prefixo of ["I can't pick one key up", 'I cannot pick one key up', 'I cannot collect 2 keys']) {
      avancar('hotel', 'virada', `${prefixo} for the locker, but ${complemento}. Actually, yes.`);
    }
    avancar('hotel', 'virada', `Can I pick a key up for the locker, and ${complemento}? Actually, yes.`);
  }
});

test('virada do hotel esclarece quando a chave serve a um objeto do quarto', () => {
  for (const destino of [
    "and my room's closed door",
    "and my new room's very small window",
    "and my own room's lock",
    "and my room's lovely door",
    "and my room's still water",
    "and my room's closed, glass door",
    "and my room's closed door now",
    "and my room's closed door, though",
    "and my room's closed, though heavy, door",
    "and my room's very small window right now",
    "and my room's closed for cleaning and for my own room",
    "and my room's closed for cleaning or for my own room",
    "and my room's closed for cleaning but for my own room",
    "and my rooms' closed doors",
    "but my room's already damaged lock",
    "and for my room's closed door"
  ]) {
    for (const complemento of apóstrofos(destino)) {
      for (const fala of [
        `Can I pick a key up for the locker ${complemento}?`,
        `Is a key pickup for the locker ${complemento} available?`,
        `I can't pick one key up for the locker ${complemento}.`,
        `I cannot pick one key up for the locker ${complemento}.`
      ]) {
        const texto = `${fala} Actually, yes.`;
        const { estado, copia, estrategia } = avaliar(cena('hotel'), 'virada', texto);
        assert.deepEqual([estado, copia, estrategia], ['esclarecer', false, false], texto);
      }
    }
  }
});

test('virada do hotel mantém a anuência com o predicado contraído ou completo', () => {
  for (const [sujeito, predicado, verbo = 'is'] of [
    ['my new room', 'too small'],
    ['my own room', 'very small'],
    ['my new room', 'still too small'],
    ['my room', 'not very clean'],
    ['my room', 'already clean'],
    ['my room', 'being cleaned'],
    ['my room', 'been cleaned', 'has'],
    ['my room', 'clean'],
    ['my room', 'dirty'],
    ['my room', 'open'],
    ['my room', 'available'],
    ['my room', 'free'],
    ['my room', 'very well-lit'],
    ['my room', 'closed'],
    ['my room', 'closed for cleaning'],
    ['my room', 'too small for our luggage'],
    ['my room', 'too small to share']
  ]) {
    for (const oracao of [...apóstrofos(`${sujeito}'s ${predicado}`), `${sujeito} ${verbo} ${predicado}`]) {
      for (const recusa of ["can't", 'cannot']) {
        avancar('hotel', 'virada', `I ${recusa} pick one key up for the locker, but ${oracao}. Actually, yes.`);
      }
      avancar('hotel', 'virada', `Can I pick a key up for the locker, and ${oracao}? Actually, yes.`);
    }
  }
  for (const oracao of apóstrofos("my room's closed")) {
    avancar('hotel', 'virada', `I cannot pick one key up for the locker, but ${oracao} ; Actually, yes.`);
  }
});

for (const predicado of [
  'not ready yet',
  'not at all ready',
  'not at all ready yet',
  'ready now',
  'available already',
  'ready by now',
  'still closed at the moment',
  'closed though',
  'closed, though',
  'closed, however',
  'open right now, though',
  'closed for cleaning, though'
]) {
  test(`virada do hotel mantém a equivalência com o predicado "${predicado}"`, () => {
    for (const oracao of [...apóstrofos(`my room's ${predicado}`), `my room is ${predicado}`]) {
      for (const recusa of ["can't", 'cannot']) {
        avancar('hotel', 'virada', `I ${recusa} pick one key up for the locker, but ${oracao}. Actually, yes.`);
      }
      avancar('hotel', 'virada', `Can I pick a key up for the locker, and ${oracao}? Actually, yes.`);
    }
  });
}

test('virada do hotel distingue modificadores do quarto de outra ação ou outro objeto', () => {
  for (const complemento of [
    'and ask to see my own room',
    'but my room attendant needs help',
    'and the room service menu',
    'and for the room service staff',
    'and my guest needs a room',
    'and my guest can see room 205',
    'and my roommate needs a key',
    'and for my roommate',
    'but my new room locker needs a replacement',
    'and the corridor near room 205'
  ]) {
    avancar('hotel', 'virada', `Can I pick a key up for the locker ${complemento}? Actually, yes.`);
  }
});

test('virada do hotel preserva a retratação direta nas duas formas de recusa', () => {
  for (const recusa of ["can't", 'cannot']) {
    avancar('hotel', 'virada', `No, I ${recusa} make it. Actually, yes.`);
    assert.equal(avaliar(cena('hotel'), 'virada', `I ${recusa} make it. Actually, yes.`).estado, 'esclarecer');
  }
});

test('só reconhece a contração anterior à autocorreção com palavras contíguas', () => {
  avancar('aeroporto', 'abertura', 'I would like an aisle seat I mean an aisle seat.');
  avancar('fruta-feira', 'confirmacao', 'Maybe I am paying for three apples I mean two apples.');
  for (const texto of [
    'I, would like an aisle seat I mean an aisle seat.',
    'I would, like an aisle seat I mean an aisle seat.'
  ]) {
    assert.equal(avaliar(cena('aeroporto'), 'abertura', texto).estado, 'esclarecer', texto);
  }
  for (const texto of [
    'Maybe I, am paying for three apples I mean two apples.',
    'Maybe I am, paying for three apples I mean two apples.'
  ]) {
    assert.equal(avaliar(cena('fruta-feira'), 'confirmacao', texto).estado, 'esclarecer', texto);
  }
});
