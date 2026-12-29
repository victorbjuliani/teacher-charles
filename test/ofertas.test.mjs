import assert from 'node:assert/strict';
import test from 'node:test';
import { avaliar } from '../public/avaliar.js';
import { cenas } from '../public/cenas.js';

const cafe = cenas.find(cena => cena.id === 'cafe');
const hotel = cenas.find(cena => cena.id === 'hotel');

function verificar(cena, etapa, frases, estado) {
  for (const frase of frases) {
    assert.equal(avaliar(cena, etapa, frase).estado, estado, frase);
  }
}

for (const inicio of ['', 'Yes, ']) {
  for (const hora of ['eleven', '11', '11:00']) {
    const frase = `${inicio}Friday at ${hora} works for me.`;
    test(`café aceita ${frase}`, () => verificar(cafe, 'virada', [frase], 'avancar'));
  }

  for (const acao of ['pick up the key', 'collect it', 'collect the key']) {
    for (const hora of ['three', '3', '3:00']) {
      const frase = `${inicio}I can ${acao} at ${hora}.`;
      test(`hotel aceita ${frase}`, () => verificar(hotel, 'virada', [frase], 'avancar'));
    }
  }

  const aceiteDaHora = `${inicio}3:00 works for me.`;
  test(`hotel aceita ${aceiteDaHora}`, () => verificar(hotel, 'virada', [aceiteDaHora], 'avancar'));

  for (const declaracao of [
    'I can pick up the key at 3:15.', 'I can collect it at 4:00.', 'I can collect the key.',
    '3:15 works for me.', '4:00 works for me.'
  ]) {
    const frase = `${inicio}${declaracao}`;
    test(`hotel pede esclarecimento após ${frase}`, () => verificar(hotel, 'virada', [frase], 'esclarecer'));
  }
}

test('a virada do café mantém as formas de aceite anteriores', () => {
  verificar(cafe, 'virada', [
    'Yes.', 'That works for me.', 'Eleven works for me.', '11 is fine.', '11:00 is good.',
    "Eleven o'clock is great.", 'I can meet at eleven.', 'I can make it at 11.',
    "Let's make it 11:00."
  ], 'avancar');
});

test('a virada do hotel mantém as formas de aceite anteriores', () => {
  verificar(hotel, 'virada', [
    'Yes.', 'That works for me.', 'Three is fine.', '3 works for me.',
    'I can come back at three.', "I'll return at 3."
  ], 'avancar');
});

test('a virada do hotel também aceita a promessa de buscar a chave', () => {
  verificar(hotel, 'virada', ["I'll pick up the key at three.", "I'll collect it at 3."], 'avancar');
});

test('a virada do café pede esclarecimento quando o dia ou a hora diverge ou falta', () => {
  verificar(cafe, 'virada', [
    'Yes, Thursday at eleven works for me.', 'Friday at ten works for me.',
    'Friday at 11:30 works for me.', 'Friday works for me.',
    'Yes, Friday at eleven or twelve works for me.'
  ], 'esclarecer');
});

test('a virada do hotel pede esclarecimento quando o horário ou o objeto diverge ou falta', () => {
  verificar(hotel, 'virada', [
    'Yes, I can pick up the key at two.', 'I can collect it at 4.',
    'I can collect the key at three in the morning.', 'I can collect it at three or four.',
    'Yes, I can pick up the key.', 'I can collect it.', 'I can collect the key.',
    'I can collect my bag at three.', 'I can pick up the bag at three.'
  ], 'esclarecer');
});

test('perguntas, negativas e hipóteses mantêm a virada em aberto', () => {
  verificar(cafe, 'virada', [
    'Friday at eleven works for me?', 'No, Friday at eleven works for me.',
    'Friday at eleven does not work for me.', 'Maybe Friday at eleven works for me.'
  ], 'esclarecer');
  verificar(hotel, 'virada', [
    'Can I pick up the key at three?', 'I can collect it at three?', 'No, I can collect it at three.',
    "I can't pick up the key at three.", 'Maybe I can collect it at three.',
    'I can pick up the key at three if I get back in time.'
  ], 'esclarecer');
});

test('a confirmação final exige o dia e a hora do café ou a chave e a hora do hotel', () => {
  verificar(cafe, 'confirmacao', ['See you Friday at eleven.'], 'avancar');
  verificar(cafe, 'confirmacao', ['Yes.', 'See you Friday.', 'See you at eleven.'], 'esclarecer');
  verificar(hotel, 'confirmacao', ["I'll pick up my key at three.", "I'll collect the key at three.", 'The key at 3.'], 'avancar');
  verificar(hotel, 'confirmacao', [
    'Yes.', 'I can come back at three.', "I'll pick up the key.",
    "I'll collect it at three.", "I'll collect at three.",
    "I'll pick up my key at two.", "I'll pick up my key at three?"
  ], 'esclarecer');
});
