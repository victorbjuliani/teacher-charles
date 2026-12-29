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

test('perguntas coordenadas fora da citação podem trazer um assunto independente', () => {
  for (const [inicio, neutro, reserva, ligacao, pergunta, habilidadeEsperada] of [
    ['How do I say ', 'good morning', 'I have a hotel reservation', ' and ', 'where is the train station', 'transporte'],
    ['Como digo ', 'bom dia', 'tenho uma reserva no hotel', ', e ', 'onde ficam as lojas', 'comprar'],
    ['How can I say ', 'bom dia', 'tenho uma reserva no hotel', ' e ', 'onde sai o ônibus', 'transporte'],
    ['Como traduzo ', 'good morning', 'I have a hotel reservation', ', and ', 'which shop sells maps', 'comprar']
  ]) {
    for (const [abre, fecha] of [['“', '”'], ['"', '"']]) {
      for (const [alvo, esperado] of [[neutro, habilidadeEsperada], [reserva, undefined]]) {
        for (const fim of ['?', '']) {
          const traducao = inicio + abre + alvo + fecha;
          for (const texto of [traducao + ligacao + pergunta + fim, pergunta + ligacao + traducao + fim]) {
            assert.equal(habilidade(texto), esperado, texto);
          }
        }
      }
    }
  }
});

test('as conjunções citadas e as referências ao local de uso não criam um pedido externo', () => {
  for (const [texto, esperado] of [
    ['How do I say “good morning and where is the train station?” at the hotel?', 'transporte'],
    ['How do I say “good morning and where are you from?” at the train station?', undefined],
    ['How do I say “good morning” before I leave and when I board the train?', undefined],
    ['How do I say “good morning” before I leave and how I should board the train?', undefined],
    ['Como digo “bom dia” e “onde fica a estação de trem?” no hotel?', 'transporte'],
    ['Como digo “bom dia”, “boa tarde”, e “onde fica a estação de trem?” no hotel?', 'transporte'],
    ['How do I say “I have a hotel reservation” and "where is the train station?"', undefined],
    ['How do I say “good morning”,and at the mall, where can I shop', 'comprar'],
    ['At the mall, where can I shop and how do I say “good morning”', 'comprar'],
    ['How do I say “good morning”? E onde fica o aeroporto', 'transporte'],
    ['Como digo “bom dia” ou onde fica a estação de trem?', 'transporte'],
    ['Como digo “bom dia” e do not want to practice shopping.', undefined],
    ['Como digo “tenho uma reserva e gostaria de deixar a chave” no aeroporto?', 'reservas'],
    ['How do I say “I have a hotel reservation” at the train station and in the airport?', 'reservas'],
    ['Como digo “bom dia” e “boa tarde” no trem?', undefined],
    ['How do I say “good morning”, and I do not want to practice shopping.', undefined],
    ['Como digo “bom dia” e onde posso comprar um bilhete de trem?', undefined],
    ['Where is the train station and how do I say “good morning” and “good night”?', 'transporte'],
    ['Como digo “bom dia” e how do I say “boa tarde” and where can I shop?', 'comprar']
  ]) assert.equal(habilidade(texto), esperado, texto);
});

test('a reformulação mantém a expressão citada mesmo quando menciona outro lugar', () => {
  for (const [inicio, neutro, reserva, reformulacao] of [
    ['How do I say ', 'good morning', 'I have a hotel reservation', 'At the airport, how do I say it politely'],
    ['Como digo ', 'bom dia', 'tenho uma reserva no hotel', 'No aeroporto, como se diz isso com educação'],
    ['Como traduzo ', 'good morning', 'I have a hotel reservation', 'At the station, how can I say that more naturally'],
    ['How can I say ', 'bom dia', 'tenho uma reserva no hotel', 'Como posso dizer essa frase na estação'],
    ['Can you say ', 'good morning', 'I have a hotel reservation', 'At the airport, how should I say that phrase'],
    ['Como se fala ', 'bom dia', 'tenho uma reserva no hotel', 'Como eu digo aquilo perto das lojas']
  ]) {
    for (const [alvo, esperado] of [[neutro, undefined], [reserva, 'reservas']]) {
      for (const separador of ['? ', '; ', ' and ']) {
        for (const fim of ['?', '.']) {
          const texto = inicio + '“' + alvo + '”' + separador + reformulacao + fim;
          assert.equal(habilidade(texto), esperado, texto);
        }
      }
    }
  }
});

test('outra tradução e perguntas novas continuam disponíveis depois da reformulação', () => {
  for (const [texto, esperado] of [
    ['How do I say “good morning”? At the airport, how do I say it politely? Where can I shop?', 'comprar'],
    ['Como digo “bom dia” e como digo isso no aeroporto, e onde ficam as lojas?', 'comprar'],
    ['Como traduzo “boa tarde”? Como se diz isso no hotel? How do I say “where is the bus stop”?', 'transporte'],
    ['How do I say “good morning”? How do I say that the train is late?', 'transporte'],
    ['How do I say “good morning”? How do I say it is raining at the airport?', 'transporte'],
    ['Como digo “boa tarde”? Como digo que o ônibus atrasou?', 'transporte'],
    ['Where is the train station?', 'transporte'],
    ['At the airport, how do I say it politely?', 'transporte'],
    ['Não quero praticar compras. Do aeroporto eu fui a pé.', undefined],
    ['Não quero saber como digo “tenho uma reserva no hotel”. No aeroporto, como digo isso?', 'transporte'],
    ['Não quero saber como digo “tenho uma reserva no hotel” e onde fica o metrô?', 'transporte'],
    ['At the airport, how do I say it politely? How do I say “good morning”?', 'transporte']
  ]) assert.equal(habilidade(texto), esperado, texto);
});

const obrigacoesRelatadas = [
  [acordo, acao, 'Thanks for telling me why I cannot leave the passport at home.', perda, 185],
  ['Confirmo domingo.', 'Traga o passaporte.',
    'Obrigada pela explicação de por que não posso deixar o passaporte em casa.',
    'Caso contrário, liberaremos o quarto.', 171],
  [acordo, 'Please show your receipt.', 'Thank you for explaining why I can’t forget the receipt.',
    'Otherwise we will charge the full price.', 180],
  ['Confirmo domingo.', 'Mostre a identificação.',
    'Obrigada por me explicar why I cannot leave the ID behind.', 'Caso contrário, perderá a vaga.', 180],
  [acordo, 'Send the deposit.', 'Thanks for explaining why não posso pular o depósito.', perda, 180],
  ['Confirmo domingo.', 'Traga a chave.', 'Obrigada por esclarecer por que não posso omitir a chave.', perda, 180],
  ['Confirmo domingo.', 'Please, traga a chave.', 'Obrigada por esclarecer por que não posso omitir a chave.', perda, 180]
];

const contextoComTamanho = tamanho => contexto.padEnd(tamanho, 'x');

test('uma explicação relatada pode reforçar a exigência sem atribuir uma recusa à aluna', () => {
  for (const [cedo, primeiro, resposta, depois, tamanho] of obrigacoesRelatadas) {
    const base = contextoComTamanho(tamanho);
    const falas = [charles(cedo + ' ' + primeiro), aluna(resposta), charles(depois)];
    const obtido = resumir(falas, base);
    assert.ok(obtido.includes(base), obtido);
    assert.ok(obtido.includes('Charles: “' + cedo + ' ' + primeiro + '”\nCharles: “' + depois + '”'), obtido);
    assert.ok(!obtido.includes('Confira as mudanças.'), obtido);
    assert.ok(!obtido.includes(resposta), obtido);
    assert.ok(obtido.includes('Agora: “' + atual + '”'), obtido);
    assert.ok(obtido.length <= 400, obtido);
  }
});

test('a consequência e o requisito reforçado só entram juntos, inclusive no limite', () => {
  for (const [cedo, primeiro, resposta, depois] of obrigacoesRelatadas) {
    const falas = [charles(cedo + ' ' + primeiro), aluna(resposta), charles(depois)];
    for (let tamanho = 145; tamanho <= 365; tamanho += 5) {
      const obtido = resumir(falas, contextoComTamanho(tamanho));
      assert.ok(obtido.length <= 400, obtido);
      assert.ok(obtido.includes('Agora: “' + atual + '”'), obtido);
      assert.equal(obtido.includes(primeiro), obtido.includes(depois), obtido);
      assert.ok(!obtido.includes(cedo) || obtido.includes(primeiro), obtido);
      assert.ok(obtido.includes(primeiro) || obtido.includes('Confira as mudanças.'), obtido);
    }
  }
});

test('uma recusa continua valendo quando a aluna declara que não pode cumprir a exigência', () => {
  for (const [primeiro, recusa] of [
    [acao, 'Thanks for checking because I cannot bring my passport.'],
    [acao, 'Thanks for explaining why I cannot bring my passport.'],
    [acao, 'Thanks for checking because I cannot leave the passport at home.'],
    [acao, 'Thanks for explaining why I cannot leave the passport at home, but I cannot bring it.'],
    [acao, 'Thanks for explaining why I cannot leave the passport at home because I cannot find it.'],
    [acao, 'Thanks for explaining why I cannot leave at five.'],
    [acao, 'Thanks for explaining why I cannot leave the passport at home. I meant Monday.'],
    ['Leve sua identificação.', 'Obrigada pela explicação de por que não posso levar minha identificação.'],
    ['Leve sua identificação.', 'Obrigada pela explicação de por que não posso deixar a identificação em casa e eu não consigo levá-la.']
  ]) {
    const obtido = resumir([charles(primeiro), aluna(recusa), charles(perda)], contextoComTamanho(145));
    assert.ok(obtido.includes(recusa), obtido);
    assert.ok(!obtido.includes('Charles: “' + primeiro + '”'), obtido);
    assert.ok(obtido.includes(perda), obtido);
  }
});

test('a negativa relatada permanece quando não há exigência anterior do interlocutor', () => {
  for (const relato of [
    'Thanks for explaining why I cannot leave my key in the locker.',
    'Thanks for explaining why I cannot leave my key behind.'
  ]) {
    for (const falas of [[aluna(relato)], [charles('Show your key.'), charles(relato)]]) {
      const obtido = resumir(falas);
      assert.ok(obtido.includes(relato), obtido);
    }
  }
});

test('perguntas diretas de permissão preservam a intenção depois de uma tradução', () => {
  for (const [traducao, pergunta, esperado] of [
    ['How do I say “good morning”', 'may I check in?', 'reservas'],
    ['Como digo “bom dia”', 'posso fazer check-in?', 'reservas'],
    ['Como digo “bom dia”', 'may I check in?', 'reservas'],
    ['How do I say "good morning"', 'eu posso fazer check-in agora?', 'reservas'],
    ['Como digo “bom dia”', 'poderíamos fazer check-in agora?', 'reservas'],
    ['Como digo “bom dia”', 'vocês podem fazer check-in agora?', 'reservas'],
    ['Como digo “tenho uma reserva no hotel”', 'may we use the subway?', undefined],
    ['How do I say "I have a hotel reservation"', 'podemos pegar o ônibus?', undefined]
  ]) {
    for (const ligacao of [' and ', ', e ']) {
      assert.equal(habilidade(traducao + ligacao + pergunta), esperado);
    }
  }
});

test('orações temporais coordenadas continuam sendo contexto da tradução', () => {
  for (const [sufixo, pergunta] of [
    ['antes de sair e quando o trem chegar?', 'e quando chega o trem?'],
    ['hoje e quando o ônibus chegar?', 'e quando posso pegar o ônibus?'],
    ['before leaving and when the train arrives?', 'and when does the train arrive?'],
    ['before leaving and when my bus arrives?', 'and where can I catch the bus?'],
    ['before I leave and do some shopping?', 'and do you have a train pass?'],
    ['and maybe at the airport?', 'and may I board the flight?'],
    ['e quando o metrô sair?', 'and how far is the nearest subway station?']
  ]) {
    for (const [alvo, esperado] of [['bom dia', undefined], ['tenho uma reserva no hotel', 'reservas']]) {
      const traducao = 'Como digo “' + alvo + '” ';
      assert.equal(habilidade(traducao + sufixo), esperado, sufixo);
      assert.equal(habilidade(traducao + pergunta), esperado ? undefined : 'transporte', pergunta);
    }
  }
});

test('uma restrição sobre outro objeto ou outra pessoa permanece no resumo', () => {
  for (const [instrucao, restricao] of [
    ['Bring your passport to the front desk.', 'Thanks for explaining why I cannot leave my room at night.'],
    ['Bring your passport.', 'Thanks for explaining why I cannot leave my wallet behind.'],
    ['Traga seu passaporte à recepção.', 'Obrigada pela explicação de por que não posso deixar o quarto no horário combinado.'],
    ['Bring your passport.', 'Obrigada por explicar why I cannot skip work.'],
    ['Show your key.', 'Thanks for explaining why my sister cannot leave the key at home.'],
    ['Show your key.', 'Thanks for explaining why I cannot leave your key in the locker.'],
    ['Leve seu cartão azul.', 'Obrigada por explicar por que não posso esquecer o cartão vermelho.'],
    ['Leve a chave da garagem.', 'Obrigada por explicar por que não posso esquecer a chave do portão.']
  ]) {
    const falas = [charles(acordo + ' ' + instrucao), aluna(restricao), charles(perda)];
    const completo = resumir(falas, contextoComTamanho(145));
    assert.ok(completo.includes(restricao), completo);
    assert.ok(completo.includes('Agora: “' + atual + '”'), completo);
    const compacto = resumir(falas, contextoComTamanho(300));
    assert.ok(compacto.includes(restricao) || compacto.includes('Confira as mudanças.'), compacto);
    assert.ok(compacto.includes('Agora: “' + atual + '”'), compacto);
    assert.ok(completo.length <= 400 && compacto.length <= 400);
  }
});

test('o vínculo tolera adjuntos no mesmo objeto e mantém outras negativas da fala', () => {
  const instrucao = 'Please show your blue access card at the desk.';
  const relato = 'Thanks for explaining why I cannot leave my blue access card behind.';
  const falas = [charles(acordo + ' ' + instrucao), aluna(relato), charles(perda)];
  const reforco = resumir(falas, contextoComTamanho(175));
  assert.ok(reforco.includes(instrucao + '”\nCharles: “' + perda), reforco);
  for (const restricao of [
    'Thanks for explaining why I cannot leave my blue access card behind because I cannot get a replacement.',
    'Thanks for explaining why I cannot leave my blue access card.'
  ]) {
    const obtido = resumir([falas[0], aluna(restricao), falas[2]], contextoComTamanho(145));
    assert.ok(obtido.includes(restricao), obtido);
  }
});

test('cada declaração agrupada no mesmo turno aparece uma vez no resumo', () => {
  const nota = 'Breakfast is included.';
  const turno = 'Can you call later? ' + acordo + ' ' + nota + ' Anything else?';
  const obtido = resumir([charles(turno)]);
  assert.ok(obtido.includes('Charles: “' + acordo + ' ' + nota + '”'), obtido);
  assert.equal(obtido.split(nota).length, 2, obtido);
});

test('perguntas coordenadas aceitam sujeitos nominais, contrações e pronomes em português', () => {
  for (const pergunta of [
    'and can Alex check in?', 'and may Ana check in?', 'and when can Morgan check in?',
    'and can my younger colleague check in?', 'and can guests check in?',
    'and can she not check in?', 'and is Alex at the hotel?',
    'and where’s the hotel?', "and where's the hotel?",
    'e quando eu posso fazer check-in?', 'e quando nós podemos fazer check-in?',
    'e quando o hotel abre?', 'e meu irmão pode fazer check-in?',
    'e você consegue reservar um quarto?', 'e você quer fazer check-in?'
  ]) {
    for (const abertura of ['Como digo “bom dia”', 'How do I say “good morning”']) {
      assert.equal(habilidade(abertura + ' ' + pergunta), 'reservas', pergunta);
    }
  }
});

test('adjuntos temporais ou ações subordinadas não acrescentam outra intenção à tradução', () => {
  for (const fim of [
    'antes de sair e quando a estação fechar?',
    'antes de sair e quando vocês pegarem o ônibus?',
    'before I leave and when my sister gets to the airport?',
    'before I leave and do some shopping?',
    'before I leave and do the shopping at the hotel?',
    'before I leave and can catch the train?',
    'before I leave and can still catch trains?',
    'before I leave and may be delayed at the airport?'
  ]) {
    assert.equal(habilidade('Como digo “bom dia” ' + fim), undefined, fim);
    assert.equal(habilidade('Como digo “tenho uma reserva no hotel” ' + fim), 'reservas', fim);
  }
});

test('uma nova ação ou condição sobre o mesmo objeto permanece no resumo', () => {
  for (const [instrucao, restricao] of [
    ['Show your ID.', 'Obrigada por explicar why I cannot leave my ID at the front desk.'],
    ['Bring your key to the front desk.', 'Thanks for explaining why I cannot leave my key at the front desk.'],
    ['Show your key.', 'Thanks for letting me know why I cannot leave my key in the locker.'],
    ['Pague o depósito.', 'Obrigada por explicar por que não posso deixar o depósito em dinheiro.'],
    ['Bring your luggage.', 'Thanks for explaining why I cannot leave luggage at the hotel overnight.'],
    ['Traga a bagagem.', 'Obrigada por explicar por que não posso deixar bagagem na recepção.'],
    ['Mostre a identificação.', 'Obrigada por explicar why I cannot leave identification at the front desk.'],
    ['Bring your badge.', 'Thanks for explaining why I cannot forget the badge after noon.'],
    ['Bring your receipt.', 'Thanks for explaining why we cannot forget the receipt.'],
    ['Bring your receipt.', 'Thanks for explaining why my sister cannot forget the receipt.'],
    ['Bring your receipt.', 'Thanks for explaining why I cannot forget your receipt.'],
    ['Traga a chave.', 'Obrigada por explicar por que não podemos esquecer a chave.'],
    ['Traga a chave.', 'Obrigada por explicar por que não conseguimos levar a chave.'],
    ['Show your ID.', 'Thanks for explaining why I cannot leave my ID at home.'],
    ['Bring your laptop.', 'Thanks for explaining why I cannot charge my laptop at home.'],
    ['Pay the deposit.', 'Thanks for explaining why I cannot leave the deposit behind.'],
    ['Bring your passport.', 'Thanks for explaining why I cannot leave the passport at home overnight.'],
    ['Bring your badge to the office only if asked.', 'Thanks for explaining why I cannot forget the badge.'],
    ['Bring your passport.', 'Thanks for saying I cannot travel and explaining why I cannot forget the passport.']
  ]) {
    const falas = [charles(acordo + ' ' + instrucao), aluna(restricao), charles(perda)];
    for (const tamanho of [100, 145, 300, 335]) {
      const obtido = resumir(falas, contextoComTamanho(tamanho));
      if (tamanho <= 145) assert.ok(obtido.includes(restricao), obtido);
      assert.ok(obtido.includes(restricao) || obtido.includes('Confira as mudanças.'), obtido);
      assert.ok(obtido.includes('Agora: “' + atual + '”'), obtido);
      assert.ok(obtido.length <= 400);
    }
  }
});

test('o advérbio depois do sujeito conserva a pergunta de reserva', () => {
  for (const [pergunta, esperada] of [
    ['How do I say “good morning” and can I also check in?', 'reservas'],
    ['Como digo “bom dia” and can we then book a room?', 'reservas'],
    ['How do I say “good morning” and can Alex still check in?', 'reservas'],
    ['How do I say “good morning” and can we not already check in?', 'reservas'],
    ['How do I say “good morning” and can I really just check in?', 'reservas'],
    ['How do I say “good morning” and can my sister check in?', 'reservas'],
    ['How do I say “good morning” and can the other guests check in?', 'reservas'],
    ['How do I say “good morning” and where’ll we check in?', 'reservas'],
    ['How do I say “good morning” and maybe at the hotel?', undefined],
    ['How do I say “good morning” before I leave and can also check in?', undefined],
    ['How do I say “good morning” before I leave and can then book a room?', undefined]
  ]) assert.equal(habilidade(pergunta), esperada, pergunta);
  for (const adverbio of ['not', 'also', 'then', 'still', 'really', 'just', 'already']) {
    assert.equal(habilidade('How do I say “good morning” and can ' + adverbio + ' check in?'), undefined, adverbio);
    assert.equal(habilidade('How do I say “good morning” and can I ' + adverbio + ' check in?'), 'reservas', adverbio);
  }
});

test('uma ação ou oração temporal coordenada depende do adjunto da tradução', () => {
  for (const [fim, esperada] of [
    ['before I leave and do online check-in?', undefined],
    ['before I leave and do hotel check-in?', undefined],
    ['before I leave and do the hotel check-in?', undefined],
    ['before she leaves and does the hotel check-in?', undefined],
    ['before I left and did the hotel check-in?', undefined],
    ['before the show and is available at the hotel?', undefined],
    ['before I leave and can catch buses?', undefined],
    ['quando chego e quando meu trem parte?', undefined],
    ['antes de sair e quando o último trem parte?', undefined],
    ['before I leave e quando o hotel fecha?', undefined],
    ['when I arrive and when we can catch the bus?', undefined],
    ['depois do jantar e quando meu trem parte?', undefined],
    ['before I leave and do you offer hotel check-in?', 'reservas'],
    ['antes de sair and can I also check in?', 'reservas'],
    ['antes de sair and can the other guests check in?', 'reservas'],
    ['before I leave and is there a hotel nearby?', 'reservas'],
    ['antes de sair and where’ll we check in?', 'reservas'],
    ['e quando meu trem parte?', 'transporte'],
    ['before I leave? Do the hotel rooms have a balcony?', 'reservas'],
    ['antes de sair; e quando meu trem parte?', 'transporte'],
    ['before I leave and do you offer hotel check-in and when can we catch the bus?', undefined],
    ['before I leave and do you offer hotel check-in e quando meu trem parte?', undefined],
    ['before I leave and how do I say it politely e quando meu trem parte?', 'transporte']
  ]) {
    for (const inicio of ['How do I say “good morning”', 'Como digo “bom dia”']) {
      assert.equal(habilidade(inicio + ' ' + fim), esperada, fim);
    }
  }
  assert.equal(habilidade('Como digo “tenho uma reserva no hotel” quando chego e quando meu trem parte?'), 'reservas');
  assert.equal(habilidade('Antes de sair, como digo “bom dia” e quando meu trem parte?'), 'transporte');
  assert.equal(habilidade("This isn't about shopping and can I buy shoes?"), undefined);
  for (const adjunto of [
    'before I leave', 'after dinner', 'when the meeting ends', 'while I wait', 'until the doors open',
    'today', 'tomorrow', 'antes de sair', 'depois da reunião', 'quando chego', 'enquanto eu espero',
    'até o final da tarde', 'hoje', 'amanhã', 'no saguão depois do jantar'
  ]) {
    assert.equal(habilidade('Como digo “bom dia” ' + adjunto + ' and do the hotel check-in?'), undefined, adjunto);
  }
  for (const sujeito of ['I', 'you', 'he', 'she', 'it', 'we', 'they']) {
    assert.equal(habilidade('How do I say “good morning” before I leave and can ' + sujeito + ' check in?'), 'reservas', sujeito);
  }
});

test('a oração temporal permite uma segunda pergunta completa com ou sem vírgula', () => {
  for (const [abertura, conector, pergunta, esperada] of [
    ['How do I say “good morning” before breakfast', 'and', 'can Alex check in', 'reservas'],
    ['How do I say “good morning” after lunch', 'or', 'do the hotel rooms have a balcony', 'reservas'],
    ['How do I say “good morning” after lunch', 'or', 'do the hotel rooms have balconies', 'reservas'],
    ['How do I say “good morning” after lunch', 'and', 'does your sister have a hotel reservation', 'reservas'],
    ['How do I say “good morning” before boarding', 'and', 'may my friends catch the next train', 'transporte'],
    ['How do I say “good morning” before boarding', 'and', 'can Alex catch buses', 'transporte'],
    ['How do I say “good morning” before breakfast', 'and', 'can Alex still check in', 'reservas'],
    ['How do I say “good morning” before I leave', 'and', 'can Alex select the hotel online', 'reservas'],
    ['How do I say “good morning” before breakfast', 'and', 'is the new hotel at the beach', 'reservas'],
    ['How do I say “good morning” before breakfast', 'and', 'are the hotel rooms at the beach', 'reservas'],
    ['How do I say “good morning” before I leave', 'and', 'can the guests check out at the hotel', 'reservas'],
    ['How do I say “good morning” before breakfast', 'and', 'does the train run', 'transporte'],
    ['How do I say “good morning” before breakfast', 'and', 'does the train arrive downtown', 'transporte'],
    ['How do I say “good morning” before breakfast', 'and', 'does the bus leave now', 'transporte'],
    ['How do I say “good morning” before I leave', 'and', 'can Alex book rooms', 'reservas'],
    ['How do I say “good morning” before breakfast', 'and', 'can Alex reserve rooms', 'reservas'],
    ['Como digo “bom dia” antes de sair', 'e', 'quando podemos fazer check-in', 'reservas'],
    ['Como digo “bom dia” depois do jantar', 'ou', 'quando eu posso fazer check-in', 'reservas'],
    ['Como digo “bom dia” antes de sair', 'e', 'posso fazer check-in agora', 'reservas'],
    ['Como digo “bom dia” depois do jantar', 'and', 'can Alex book a quiet room', 'reservas'],
    ['How do I say “good morning” before breakfast', 'and', 'can Alex check in and where is the train station', undefined],
    ['How do I say “I have a hotel reservation” before breakfast', 'and', 'can Alex catch the next train', undefined],
    ['How do I say “good morning” before I leave', 'and', 'do online check-in', undefined],
    ['How do I say “good morning” before I leave', 'and', 'do the hotel check-in', undefined],
    ['How do I say “good morning” before I leave', 'and', 'can catch buses', undefined],
    ['How do I say “good morning” before I leave', 'and', 'can make hotel reservations', undefined],
    ['How do I say “good morning” before I leave', 'and', 'do the hotel paperwork', undefined],
    ['How do I say “good morning” before I leave', 'and', 'do hotel bookkeeping', undefined],
    ['How do I say “good morning” before I leave', 'and', 'do online tasks ahead of the train trip', undefined],
    ['How do I say “good morning” before I leave', 'and', 'can I get to the train station', 'transporte'],
    ['Como digo “bom dia” quando chego', 'e', 'quando meu trem parte', undefined]
  ]) {
    for (const pausa of [' ', ', ']) {
      const pedido = abertura + pausa + conector + ' ' + pergunta + '?';
      assert.equal(habilidade(pedido), esperada, pedido);
    }
  }
});

test('a cortesia na instrução reforçada preserva o local e a consequência', () => {
  for (const [instrucao, reforco, tamanho] of [
    ['Bring your passport to the reception, please.',
      'Thanks for reminding me why I cannot forget my passport.', 158],
    ['Bring your passport to the desk when you have a moment.',
      'Thanks for reminding me why I cannot forget my passport.', 148],
    ['Send your identification to the desk, please.',
      'Obrigada por explicar why I cannot forget my ID.', 166],
    ['Leve a chave à portaria, por favor.',
      'Obrigada por lembrar por que não posso esquecer a chave.', 158],
    ['Leve a chave ao balcão por favor.',
      'Obrigada por lembrar por que não posso esquecer a chave.', 158],
    ['Leve a chave na portaria quando tiver um minuto.',
      'Obrigada por lembrar por que não posso esquecer a chave.', 158],
    ['Bring your passport to the desk, when you have a minute, please.',
      'Thanks for reminding me why I cannot forget my passport.', 148],
    ['Envie a identificação para a recepção quando você tiver um momento.',
      'Obrigada por explicar why I cannot forget my ID.', 148]
  ]) {
    const falas = [charles(acordo + ' ' + instrucao), aluna(reforco), charles(perda)];
    const resumo = resumir(falas, contextoComTamanho(tamanho));
    assert.ok(resumo.includes(instrucao + '”\nCharles: “' + perda), resumo);
    assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
    assert.ok(resumo.length <= 400, resumo);
  }
});

test('uma instrução condicional não substitui uma obrigação absoluta', () => {
  for (const [instrucao, obrigacao] of [
    ['Por favor, pay the deposit, if asked.', 'Thanks for explaining why I cannot skip the deposit.'],
    ['Please, pague o depósito antes de sexta se quiser um quarto maior.',
      'Obrigada por explicar por que não posso pular o depósito.'],
    ['Bring your passport to the desk if asked.', 'Thanks for explaining why I cannot forget the passport.'],
    ['Please, pay the deposit, se pedirem.', 'Obrigada por explicar why I cannot skip the deposit.'],
    ['Mostre a chave na recepção salvo autorização para deixá-la no quarto.',
      'Obrigada por explicar por que não posso omitir a chave.'],
    ['Pay the deposit at the hotel, by request only.', 'Thanks for explaining why I cannot skip the deposit.'],
    ['Pay the deposit at the hotel; by request only.', 'Thanks for explaining why I cannot skip the deposit.'],
    ['Pay the deposit at the hotel: by request only.', 'Thanks for explaining why I cannot skip the deposit.'],
    ['Bring your key to the lobby upon request.', 'Thanks for explaining why I cannot forget the key.'],
    ['Pague o depósito antes de sexta mediante pedido.',
      'Obrigada por explicar por que não posso pular o depósito.'],
    ['Bring your passport to the desk once chosen.', 'Thanks for explaining why I cannot forget the passport.'],
    ['Pague o depósito antes de sexta caso queira outro quarto.',
      'Obrigada por explicar por que não posso pular o depósito.'],
    ['Leve a chave na portaria quando pedirem.', 'Obrigada por explicar por que não posso omitir a chave.'],
    ['Bring your passport to the desk when asked.', 'Thanks for explaining why I cannot leave the passport at home.'],
    ['Bring your passport to the desk, unless you already showed it.',
      'Thanks for explaining why I cannot leave the passport at home.'],
    ['Pay the deposit, please by request only.', 'Thanks for explaining why I cannot skip the deposit.']
  ]) {
    const falas = [charles(acordo + ' ' + instrucao), aluna(obrigacao), charles(perda)];
    const cheio = resumir(falas, contextoComTamanho(100));
    assert.ok(cheio.includes(obrigacao), cheio);
    for (const tamanho of [250, 330]) {
      const resumo = resumir(falas, contextoComTamanho(tamanho));
      assert.ok(resumo.includes(obrigacao) || resumo.includes('Confira as mudanças.'), resumo);
      assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
      assert.ok(resumo.length <= 400, resumo);
    }
  }
});

test('a restrição de um grupo permanece no resumo depois de um agradecimento', () => {
  for (const verbo of ['podem', 'conseguem']) {
    const restricao = 'Obrigada por explicar por que eles não ' + verbo + ' deixar a bagagem na recepção.';
    const resumo = resumir([charles('Domingo está confirmado. Traga a bagagem.'), aluna(restricao)]);
    assert.ok(resumo.includes(restricao), resumo);
  }
});

test('a retomada substitui uma pergunta vazia e usa todo o espaço disponível', () => {
  const nova = 'Que horas você chega?';
  const base = 'Quero trocar de quarto.';
  for (const anterior of ['', 'Actually, can you arrive tomorrow?', 'Can you come earlier, right?']) {
    let retomado;
    assert.doesNotThrow(() => {
      retomado = sugerirResumo({ contexto: base + '\nAgora: “' + anterior + '”', falas: [], ultimaFala: nova });
    });
    assert.equal(retomado, base + '\nAgora: “' + nova + '”');
  }
  const semEspaco = base.padEnd(400, 'x');
  assert.doesNotThrow(() => {
    assert.equal(sugerirResumo({ contexto: semEspaco, falas: [], ultimaFala: nova }), semEspaco);
  });
  const semFala = sugerirResumo({ contexto: base, falas: [], ultimaFala: '' });
  assert.equal(semFala, base);
  const longa = 'Could you ' + 'please '.repeat(58) + 'arrive?';
  const compacto = sugerirResumo({ contexto: '', falas: [], ultimaFala: longa });
  assert.equal(compacto, 'Agora: “' + longa.slice(0, 390).trimEnd() + '…”');
  assert.ok(compacto.length <= 400, compacto);
});

test('o gerúndio de uma ação no adjunto mantém o pedido de tradução', () => {
  for (const pedido of [
    'How do I say “good morning” before I show my passport and do the hotel check-in using my phone?',
    'Como digo “bom dia” antes de mostrar o passaporte and do the hotel check-in using my phone?',
    'How do I say “good morning” before she leaves and does the hotel check-in taking a photo?',
    'How do I say “good morning” before she left and did the hotel check-in using an app?'
  ]) assert.equal(habilidade(pedido), undefined, pedido);
  assert.equal(habilidade('How do I say “good morning” before I leave and do the hotel check-in using my phone and where is the train station?'), 'transporte');
});

test('a pergunta independente mantém o verbo na forma exigida pelo auxiliar', () => {
  for (const pergunta of [
    'do the hotel guests bring their key',
    'does the hotel accept my ID',
    'does the hotel distinguish the two bookings',
    'did the hotel send the link',
    'is Alex using the hotel check-in app'
  ]) {
    const pedido = 'How do I say “good morning” before I leave and ' + pergunta + '?';
    assert.equal(habilidade(pedido), 'reservas', pedido);
  }
});

test('a finalidade da instrução não substitui a obrigação absoluta', () => {
  for (const [instrucao, obrigacao] of [
    ['Pague o depósito para fazer check-in antecipado.', 'Obrigada por explicar por que não posso pular o depósito.'],
    ['Pague o depósito para antecipar o check-in.', 'Obrigada por explicar why I cannot skip the deposit.'],
    ['Pay the deposit to check in early.', 'Thanks for explaining why I cannot skip the deposit.'],
    ['Pay the deposit to arrange early check-in.', 'Thanks for explaining why I cannot skip the deposit.']
  ]) {
    const falas = [charles(acordo + ' ' + instrucao), aluna(obrigacao), charles(perda)];
    const obtido = resumir(falas, contextoComTamanho(100));
    assert.ok(obtido.includes(instrucao), obtido);
    assert.ok(obtido.includes(obrigacao), obtido);
    assert.ok(obtido.includes('Agora: “' + atual + '”'), obtido);
    assert.ok(obtido.length <= 400, obtido);
    const curto = resumir(falas, contextoComTamanho(300));
    assert.ok(curto.includes(obrigacao) || curto.includes('Confira as mudanças.'), curto);
    assert.ok(curto.length <= 400, curto);
  }
});

test('o destino mantém a ação sem repetir o reforço', () => {
  for (const [instrucao, reforco] of [
    ['Leve a chave para a recepção.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Leve a chave para o balcão.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Leve as chaves para os armários.', 'Obrigada por lembrar por que não posso esquecer as chaves.'],
    ['Leve a chave para um balcão.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Leve a chave para uns armários.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Leve a chave para uma portaria.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Leve a chave para umas gavetas.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Leve a chave para seu quarto.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Leve a chave para sua sala.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Leve a chave para casa.', 'Obrigada por lembrar por que não posso esquecer a chave.'],
    ['Bring your key to the desk.', 'Thanks for reminding me why I cannot forget my key.'],
    ['Bring your key to a desk.', 'Thanks for reminding me why I cannot forget my key.'],
    ['Bring your key to an office.', 'Thanks for reminding me why I cannot forget my key.'],
    ['Bring your key to your desk.', 'Thanks for reminding me why I cannot forget my key.'],
    ['Bring your key to reception.', 'Thanks for reminding me why I cannot forget my key.'],
    ['Bring your key to home base.', 'Thanks for reminding me why I cannot forget my key.'],
    ['Bring your key to home.', 'Thanks for reminding me why I cannot forget my key.']
  ]) {
    const obtido = resumir([charles(acordo + ' ' + instrucao), aluna(reforco), charles(perda)]);
    assert.ok(obtido.includes(instrucao + '”\nCharles: “' + perda), obtido);
    assert.ok(obtido.includes('Agora: “' + atual + '”'), obtido);
    assert.ok(!obtido.includes(reforco), obtido);
  }
});

test('um pagamento com finalidade nominal preserva a obrigação independente', () => {
  for (const [instrucao, obrigacao] of [
    ['Pague o depósito para o check-in antecipado.', 'Obrigada por explicar por que não posso pular o depósito.'],
    ['Pague o depósito para o check-in antecipado.', 'Obrigada por explicar why I cannot skip the deposit.'],
    ['Pay the deposit at reception for early check-in.', 'Thanks for explaining why I cannot skip the deposit.'],
    ['Pay the deposit at reception to check in early.', 'Thanks for explaining why I cannot skip the deposit.'],
    ['Pague o depósito na recepção para antecipar o check-in.', 'Obrigada por explicar por que não posso pular o depósito.'],
    ['Please, pay the deposit para o check-in antecipado.', 'Thanks for explaining why I cannot skip the deposit.'],
    ['Pague o depósito to arrange early check-in.', 'Obrigada por explicar por que não posso pular o depósito.'],
    ['Pay the deposit to the hotel for early check-in.', 'Thanks for explaining why I cannot skip the deposit.']
  ]) {
    const falas = [charles(acordo + ' ' + instrucao), aluna(obrigacao), charles(perda)];
    const resumo = resumir(falas, contextoComTamanho(100));
    assert.ok(resumo.includes(instrucao), resumo);
    assert.ok(resumo.includes(obrigacao), resumo);
    assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
    assert.ok(!resumo.includes('Confira as mudanças.'), resumo);
    assert.ok(resumo.length <= 400, resumo);
  }
});

test('um destino curto ou sem artigo mantém a instrução junto da consequência', () => {
  for (const [instrucao, reforco, tamanho] of [
    ['Bring your passport to hotel reception.', 'Thanks for reminding me why I cannot forget my passport.', 190],
    ['Traga a chave para cá.', 'Obrigada por lembrar por que não posso esquecer a chave.', 190],
    ['Send your identification to hotel reception.', 'Obrigada por explicar why I cannot forget my ID.', 190],
    ['Leve a chave para lá.', 'Obrigada por lembrar por que não posso esquecer a chave.', 190],
    ['Envie a identificação para lá.', 'Obrigada por explicar why I cannot forget my ID.', 190],
    ['Take your passport to hotel reception.', 'Thanks for reminding me why I cannot forget my passport.', 190],
    ['Show your passport to hotel reception.', 'Thanks for reminding me why I cannot forget my passport.', 190],
    ['Mostre a identificação para cá.', 'Obrigada por explicar why I cannot forget my ID.', 190],
    ['Pay the deposit at reception.', 'Thanks for explaining why I cannot skip the deposit.', 190],
    ['Pay the deposit at Fort Reception.', 'Thanks for explaining why I cannot skip the deposit.', 190],
    ['Pague o depósito no Pátio Alto.', 'Obrigada por explicar por que não posso pular o depósito.', 190]
  ]) {
    const resumo = resumir([charles(acordo + ' ' + instrucao), aluna(reforco), charles(perda)],
      contextoComTamanho(tamanho));
    assert.ok(resumo.includes(instrucao + '”\nCharles: “' + perda), resumo);
    assert.ok(!resumo.includes(reforco), resumo);
    assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
    assert.ok(!resumo.includes('Confira as mudanças.'), resumo);
    assert.ok(resumo.length <= 400, resumo);
  }
});

test('uma finalidade verbal ou condição junto do destino mantém a obrigação', () => {
  for (const [instrucao, obrigacao] of [
    ['Bring your passport to confirm your identity.', 'Thanks for explaining why I cannot forget my passport.'],
    ['Send your identification to contact reception.', 'Obrigada por explicar why I cannot forget my ID.'],
    ['Traga a chave para cadastrar o acesso.', 'Obrigada por explicar por que não posso esquecer a chave.'],
    ['Leve a chave para lavar o balcão.', 'Obrigada por explicar por que não posso esquecer a chave.'],
    ['Bring your passport to hotel reception if asked.', 'Thanks for explaining why I cannot forget my passport.'],
    ['Traga a chave para cá se pedirem.', 'Obrigada por explicar por que não posso esquecer a chave.']
  ]) {
    const resumo = resumir([charles(acordo + ' ' + instrucao), aluna(obrigacao), charles(perda)],
      contextoComTamanho(100));
    assert.ok(resumo.includes(instrucao), resumo);
    assert.ok(resumo.includes(obrigacao), resumo);
    assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
    assert.ok(resumo.length <= 400, resumo);
  }
});

test('um destinatário do pagamento mantém juntas a instrução e a consequência', () => {
  const ingles = 'Thanks for explaining why I cannot skip the deposit.';
  const misto = 'Obrigada por explicar why I cannot skip the deposit.';
  const portugues = 'Obrigada por explicar por que não posso pular o depósito.';
  for (const [instrucao, reforco] of [
    ['Pay the deposit to the front desk.', ingles],
    ['Pay the deposit to the hotel.', misto],
    ['Pay the deposit to the receptionist!', ingles],
    ['Pague o depósito para a recepcionista.', portugues],
    ['Pague o depósito para o hotel.', portugues],
    ['Pague o depósito para a recepção do hotel.', portugues],
    ['Pague o depósito para recepção.', portugues],
    ['Pague o depósito para a sala de espera.', portugues],
    ['Pay the deposit para a recepção.', misto],
    ['Send your identification to hotel reception.', 'Obrigada por explicar why I cannot forget my ID.'],
    ['Traga a chave para cá.', 'Obrigada por explicar por que não posso esquecer a chave.']
  ]) {
    const resumo = resumir([charles(acordo + ' ' + instrucao), aluna(reforco), charles(perda)],
      contextoComTamanho(190));
    assert.ok(resumo.includes(instrucao + '”\nCharles: “' + perda), resumo);
    assert.ok(!resumo.includes(reforco), resumo);
    assert.ok(!resumo.includes('Confira as mudanças.'), resumo);
    assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
    assert.ok(resumo.length <= 400, resumo);
  }
});

test('uma finalidade antes ou depois do destino preserva a obrigação independente', () => {
  const deposito = 'Thanks for explaining why I cannot skip the deposit.';
  const identidade = 'Obrigada por explicar why I cannot forget my ID.';
  const chave = 'Obrigada por explicar por que não posso esquecer a chave.';
  for (const [instrucao, obrigacao] of [
    ['Send your identification to hotel reception for a room upgrade.', identidade],
    ['Send your identification to the front desk to get a guest pass.', identidade],
    ['Send your identification to the hotel for reception access.', identidade],
    ['Send your identification for a room upgrade to hotel reception.', identidade],
    ['Send your identification to the reception para antecipar o check-in.', identidade],
    ['Send your identification at the front desk for a guest pass.', identidade],
    ['Send your identification to contact reception.', identidade],
    ['Pay the deposit to the front desk for a room upgrade.', deposito],
    ['Pay the deposit to the hotel to extend your stay.', deposito],
    ['Traga a chave para cá para fazer o check-in antecipado.', chave],
    ['Leve a chave para a portaria para liberar o novo quarto.', chave],
    ['Leve a chave para a sala de espera para liberar seu quarto.', chave],
    ['Leve a chave para a recepção abrir o quarto.', chave],
    ['Leve a chave para o check-in antecipado.', chave],
    ['Leve a chave para cadastrar o acesso.', chave]
  ]) {
    const falas = [charles(acordo + ' ' + instrucao), aluna(obrigacao), charles(perda)];
    const resumo = resumir(falas, contextoComTamanho(100));
    assert.ok(resumo.includes(instrucao), resumo);
    assert.ok(resumo.includes(obrigacao), resumo);
    assert.ok(!resumo.includes('Confira as mudanças.'), resumo);
    assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
    assert.ok(resumo.length <= 400, resumo);
    const compacto = resumir(falas, contextoComTamanho(300));
    assert.ok(compacto.includes(obrigacao) || compacto.includes('Confira as mudanças.'), compacto);
  }
});

for (const [destino, portugues] of [
  ['to the front desk at the hotel', false],
  ['to the front desk on the second floor', false],
  ['to the desk in the main lobby', false],
  ['to reception at hotel', false],
  ['to hotel reception on 2nd floor at the hotel', false],
  ['to the desk on the twenty-first floor', false],
  ['para a recepção principal', true],
  ['para a portaria central no segundo andar', true]
]) {
  test('o resumo conserva o destino qualificado ' + destino, () => {
    const instrucao = (portugues ? 'Traga a chave ' : 'Bring your passport ') + destino + '.';
    const reforco = portugues ? 'Obrigada por explicar por que não posso esquecer a chave.'
      : 'Thanks for reminding me why I cannot forget my passport.';
    const resumo = resumir([charles(acordo + ' ' + instrucao), aluna(reforco), charles(perda)],
      contextoComTamanho(190));
    assert.ok(resumo.includes(instrucao + '”\nCharles: “' + perda), resumo);
    assert.ok(!resumo.includes(reforco), resumo);
    assert.ok(!resumo.includes('Confira as mudanças.'), resumo);
    assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
    assert.ok(resumo.length <= 400, resumo);
  });
}

test('uma finalidade ou condição além da posição do destino preserva a obrigação independente', () => {
  const ingles = 'Thanks for reminding me why I cannot forget my passport.';
  const portugues = 'Obrigada por explicar por que não posso esquecer a chave.';
  for (const [instrucao, obrigacao] of [
    ['Bring your passport to the front desk on the second floor for early check-in.', ingles],
    ['Bring your passport to the front desk at the hotel to get a guest pass.', ingles],
    ['Bring your passport to the front desk at the hotel if asked.', ingles],
    ['Bring your passport to the front desk on request.', ingles],
    ['Bring your passport to the front desk at the manager’s request.', ingles],
    ['Traga a chave para a recepção principal no segundo andar para liberar o quarto.', portugues],
    ['Traga a chave para a recepção principal no sábado.', portugues],
    ['Traga a chave para a recepção principal se pedirem.', portugues]
  ]) {
    const resumo = resumir([charles(acordo + ' ' + instrucao), aluna(obrigacao), charles(perda)],
      contextoComTamanho(100));
    assert.ok(resumo.includes(instrucao), resumo);
    assert.ok(resumo.includes(obrigacao), resumo);
    assert.ok(!resumo.includes('Confira as mudanças.'), resumo);
    assert.ok(resumo.includes('Agora: “' + atual + '”'), resumo);
    assert.ok(resumo.length <= 400, resumo);
  }
});
