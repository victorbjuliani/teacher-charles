import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const contexto = {};
for (const arquivo of ['conversas', 'plano']) {
  const codigo = readFileSync(new URL('../public/' + arquivo + '.js', import.meta.url), 'utf8');
  runInNewContext(codigo, contexto);
}
const {registro, proximo, primeiraEscuta} = contexto;
const {temas, falas, desafios, ondas} = runInNewContext('({ temas, falas, desafios, ondas })', contexto);
const data = d => new Date(2027, 1, d, 16, 45).getTime();

test('a primeira recomendação segue a progressão e depois prioriza a revisão vencida', () => {
  const log = [[], [], []];
  assert.equal(temas[proximo(log, data(1))].id, 'cafe');
  log[1].push(registro(null, true, 2, data(1)));
  assert.equal(temas[proximo(log, data(1))].id, 'viagem');
  log[2].push(registro(null, false, 2, data(1)));
  assert.equal(temas[proximo(log, data(1))].id, 'cinema');
  assert.equal(temas[proximo(log, data(2))].id, 'viagem');
  log[0].push(registro(null, true, 2, data(3)));
  assert.equal(proximo(log, data(10)), 2);
});
test('entender de primeira exige áudio concluído, resposta correta e ausência de ajuda', () => {
  for (const [id, desafio] of desafios.entries()) {
    const tentativa = { id, opcao:desafio[4], terminou:true, escuta:true };
    assert.equal(primeiraEscuta(tentativa), true);
    assert.equal(primeiraEscuta({...tentativa, opcao:1-tentativa.opcao}), false);
    assert.equal(primeiraEscuta({...tentativa, terminou:false}), false);
    assert.equal(primeiraEscuta({...tentativa, escuta:false}), false);
  }
});
test('as revisões avançam de 3 para 7 e 14 dias com autonomia e voltam a 1 com apoio', () => {
  let r = registro(null, true, 2, data(1));
  assert.equal(r.dias,3);
  assert.equal(r.rever, new Date(2027,1,4).getTime());
  assert.equal(registro(r, true, 2, data(2)).dias,3);
  for(const dias of [7,14,14]){
    r=registro(r,true,2,r.rever);
    assert.equal(r.dias,dias);
  }
  for(const [escuta,fala] of [[false,2],[true,1],[true,0]]){
    const apoio=registro(r,escuta,fala,r.rever);
    assert.equal(apoio.dias,1);
    assert.equal(registro(apoio,true,2,apoio.rever).dias,3);
  }
});
test('todas as falas e as duas perguntas por tema têm tradução, áudio e forma de onda', () => {
  assert.equal(desafios.length,2*temas.length);
  assert.equal(falas.length,21);
  [...falas,...desafios].forEach(([ingles,traducao], i)=>{
    assert.ok(ingles && traducao && ondas[i].length);
    assert.ok(statSync(new URL('../public/audio/'+i+'.mp3', import.meta.url)).size>1000);
  });
});
test('a sugestão de prática livre acompanha o apoio usado, sem alterar o plano', () => {
  for (const id of temas.keys()) {
    const sugestoes = new Set();
    for (const [escuta, fala] of [[false, 2], [true, 1], [true, 2]]) {
      const tentativa = Object.freeze(registro(null,escuta,fala,data(1)));
      const tema = contexto.sugestaoLivre(id,tentativa);
      assert.ok(tema && tema.length <= 400);
      sugestoes.add(tema);
    }
    assert.equal(sugestoes.size,3);
  }
});
test('o retorno sobre a memória exige sucesso em uma revisão posterior', () => {
  const r=registro(null,true,2,data(1));
  const antes=registro(r,true,2,data(2));
  const depois=registro(r,true,2,data(5));
  assert.doesNotMatch(contexto.progressoDoTema([r,antes]),/conseguiu de novo/);
  assert.match(contexto.progressoDoTema([r,depois]),/conseguiu de novo/);
});
