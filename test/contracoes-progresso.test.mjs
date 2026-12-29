import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avaliar } from '../public/avaliar.js';
import { cenas } from '../public/cenas.js';
import { resumir } from '../public/evolucao.js';
import { iniciarGuiada, registrarGuiada, salvarPendenciaGuiada, transitarGuiada } from '../public/guiada-evidencia.js';

const hotel = cenas.find(cena => cena.id === 'hotel');
const biblioteca = cenas.find(cena => cena.id === 'biblioteca');
const dia = numero => new Date(2026, 0, numero, 12).getTime();

function responder(estado, texto, quando) {
  return transitarGuiada(estado, { tipo: 'responder', etapa: estado.etapa, texto, quando, modo: 'fala' }, { avaliar });
}

for (const [abertura, copia] of [
  ['It is on hold under Ana Lima.', true],
  ['The book is on hold for Ana Lima.', false]
]) {
  test(`a retomada preserva a evidência da abertura oral: ${abertura}`, () => {
    let primeira = iniciarGuiada({}, hotel, { cenas });
    for (const texto of ['The booking is under Ana Lima.', "I'll come back at three.", 'I will collect my key at three.']) {
      primeira = responder(primeira, texto, dia(1));
    }
    assert.equal(primeira.resultado.resolveu, true);
    assert.equal(primeira.resultado.copia, false);
    const dados = registrarGuiada({}, primeira, { cenas });
    assert.equal(resumir(dados, cenas, hotel.habilidade, dia(4)).autonomia, false);

    const aberta = responder(iniciarGuiada(dados, biblioteca, { cenas }), abertura, dia(4));
    assert.equal(aberta.etapa, 'virada');
    const pendencia = JSON.parse(JSON.stringify(salvarPendenciaGuiada(dados, aberta, dia(4))));
    assert.equal(pendencia.pendentes[biblioteca.id].copia, copia);
    assert.equal(JSON.stringify(pendencia).includes(abertura), false);
    const retomada = iniciarGuiada(pendencia, biblioteca, { cenas });
    assert.equal(retomada.copia, copia);
    const virada = responder(retomada, "I'll pick up the book upstairs.", dia(4));
    const final = responder(virada, 'Upstairs at the information desk.', dia(4));
    assert.equal(final.resultado.resolveu, true);
    assert.equal(final.resultado.modo, 'fala');
    assert.equal(final.resultado.apoio, false);
    assert.equal(final.resultado.copia, copia);
    const concluida = registrarGuiada(pendencia, final, { cenas });
    assert.equal(concluida.progresso.at(-1).copia, copia);
    assert.equal(concluida.pendentes?.[biblioteca.id], undefined);
    assert.equal(resumir(concluida, cenas, biblioteca.habilidade, dia(4)).autonomia, !copia);
  });
}
