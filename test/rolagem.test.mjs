import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alvoDaRolagem, trazerParaVista } from '../public/mesa-ui.js';

test('a página desce até o fim do trecho caber, sem subir e sem esconder o começo', () => {
  const trecho = { inicio: 500, fim: 900, altura: 720, rolagem: 0 };
  for (const [caso, mudanca, esperado] of [
    ['o fim fica 12 px acima da borda de baixo', {}, 192],
    ['o trecho que já cabe não move a página', { fim: 700 }, 0],
    ['a folga embaixo decide no limite', { fim: 708 }, 0],
    ['um pixel depois do limite já desce', { fim: 709 }, 1],
    ['a página que passou do alvo fica onde está', { rolagem: 300 }, 300],
    ['a rolagem no meio do caminho desce até o alvo', { rolagem: 100 }, 192],
    ['o trecho maior que a janela para com o começo 8 px abaixo do topo', { fim: 2000 }, 492],
    ['a faixa de avisos desce o limite do começo', { fim: 2000, faixa: 46 }, 446],
    ['a faixa não muda o alvo de quem cabe abaixo dela', { faixa: 46 }, 192],
    ['o começo colado ao topo não pede rolagem negativa', { inicio: 4, fim: 2000, rolagem: -5 }, 0]
  ]) assert.equal(alvoDaRolagem({ ...trecho, ...mudanca }), esperado, caso);
});

// As medidas do navegador são relativas à janela e mudam com a rolagem.
function pagina({ scrollY = 0, faixa } = {}) {
  const rolagens = [];
  const janela = { innerHeight: 720, scrollY, scrollTo(...alvo) { rolagens.push(alvo); } };
  const doc = { defaultView: janela, querySelector: seletor => seletor === '.avisos' && faixa !== undefined
    ? { getBoundingClientRect: () => ({ height: faixa }) } : null };
  const no = (topo, base) => ({ ownerDocument: doc,
    getBoundingClientRect: () => ({ top: topo - scrollY, bottom: base - scrollY }) });
  return { rolagens, no };
}

test('a rolagem mede o topo do começo, a base do fim, a janela e a faixa de avisos', () => {
  for (const [caso, opcoes, fim, esperado] of [
    ['do alto da página', {}, [860, 900], [[0, 192]]],
    ['com a página já rolada', { scrollY: 100 }, [860, 900], [[0, 192]]],
    ['com o começo como limite', {}, [1960, 2000], [[0, 492]]],
    ['com a página rolada e o começo como limite', { scrollY: 100 }, [1960, 2000], [[0, 492]]],
    ['com a faixa vazia', { faixa: 0 }, [1960, 2000], [[0, 492]]],
    ['com a faixa à vista', { faixa: 46.5 }, [1960, 2000], [[0, 445.5]]],
    ['quando já cabe', {}, [600, 640], []],
    ['quando a página está no alvo', { scrollY: 192 }, [860, 900], []],
    ['quando a página passou do alvo', { scrollY: 300 }, [860, 900], []]
  ]) {
    const { rolagens, no } = pagina(opcoes);
    trazerParaVista(no(500, 530), no(...fim));
    assert.deepEqual(rolagens, esperado, caso);
  }
});
