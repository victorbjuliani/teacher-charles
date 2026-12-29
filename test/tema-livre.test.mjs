import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sugerirHabilidade, sugerirResumo } from '../public/tema-livre.js';

function habilidade(opcoes) {
  return sugerirHabilidade({ tema: '', rascunho: '', ultimaResposta: '', ...opcoes });
}

const charles = texto => Object.freeze({ papel: 'charles', texto });
const aluna = texto => Object.freeze({ papel: 'aluna', texto });

function resumo(contexto, ultimaFala, ...falas) {
  return sugerirResumo({ contexto, falas: Object.freeze(falas), ultimaFala });
}

test('distingue as seis habilidades em português, inglês e frases mistas', () => {
  const casos = [
    ['Quero praticar minha estada.', 'I need to check in.', 'Quero fazer check-out antes do café.', 'reservas'],
    ['Onde fica o metrô?', 'Which platform do I use?', 'Qual é o boarding pass?', 'transporte'],
    ['Queria ver o cardápio.', 'Where can I shop?', 'Como digo “ask for the bill” no café?', 'comprar'],
    ['Preciso revisar os horários.', 'Can we reschedule?', 'Como eu aceito a invitation?', 'combinar'],
    ['Quero fazer uma reclamação.', 'I lost my bag.', 'Como peço um refund?', 'problemas'],
    ['Como puxar assunto?', 'Can we practice small talk?', 'Quero praticar a casual conversation.', 'conversar']
  ];

  for (const [pt, en, misto, id] of casos) {
    for (const tema of [pt, en, misto]) assert.equal(habilidade({ tema }), id, tema);
  }
  assert.equal(habilidade({ tema: 'Quero reservar a room.' }), 'reservas');
  assert.equal(habilidade({ tema: 'Recebi um convite.' }), 'combinar');
  assert.equal(habilidade({ tema: 'Minha ESTADIA.' }), 'reservas');
  assert.equal(habilidade({ tema: 'Gostaria de check in.' }), 'reservas');
});

test('reagendar ou revisar horários preserva a habilidade do assunto específico', () => {
  assert.equal(habilidade({ tema: 'Preciso remarcar minha reserva.' }), 'reservas');
  assert.equal(habilidade({ tema: 'How can I reschedule my train?' }), 'transporte');
  assert.equal(habilidade({ tema: 'How do I confirm the time?' }), 'combinar');
  assert.equal(habilidade({ tema: 'Quero revisar horários de trem e reserva do hotel.' }), undefined);
});

test('a dúvida atual tem precedência sobre a resposta anterior, o tema e o atalho', () => {
  const tema = 'Qual é a plataforma?';
  const atalho = Object.freeze({ texto: tema, id: 'transporte' });
  const ultimaResposta = 'Which platform do I use?';
  assert.equal(habilidade({ tema, rascunho: 'Mudar a reserva do hotel.', ultimaResposta, atalho }), 'reservas');
  assert.equal(habilidade({ tema, rascunho: 'I need to book a room.', ultimaResposta, atalho }), 'reservas');
  assert.equal(habilidade({ tema, rascunho: 'Como peço uma receita?', ultimaResposta, atalho }), undefined);
  assert.equal(habilidade({ tema, rascunho: 'Como vou do aeroporto para o hotel?', ultimaResposta, atalho }), undefined);
  assert.equal(habilidade({ tema, rascunho: 'Não quero praticar hotel.', atalho }), undefined);
  assert.equal(habilidade({ tema, rascunho: "I don't want to practice shopping.", atalho }), undefined);
  assert.equal(habilidade({ tema, rascunho: '   ', ultimaResposta: 'Can we talk about the hotel?', atalho }), 'reservas');
});

test('uma resposta específica corrige o assunto e um assentimento breve permite recorrer ao tema', () => {
  const tema = 'Qual é a plataforma?';
  const atalho = { texto: tema, id: 'transporte' };
  for (const ultimaResposta of ['Quero praticar reserva de hotel.', 'How do I book a room?']) {
    assert.equal(habilidade({ tema, ultimaResposta, atalho }), 'reservas');
  }
  assert.equal(habilidade({ tema, ultimaResposta: 'Sim, por favor.', atalho }), 'transporte');
  assert.equal(habilidade({ tema, ultimaResposta: 'Yes, please.', atalho }), 'transporte');
  assert.equal(habilidade({ tema, ultimaResposta: 'No domingo.', atalho }), 'transporte');
  assert.equal(habilidade({ tema, ultimaResposta: 'Monday', atalho }), 'transporte');
  assert.equal(habilidade({ tema, ultimaResposta: 'E a receita do bolo?', atalho }), undefined);
  assert.equal(habilidade({ tema, ultimaResposta: 'É sobre o trem e o hotel.', atalho }), undefined);
});

test('uma escolha explícita vale com o texto inteiro idêntico e um ID do catálogo', () => {
  const atalho = { texto: 'Quero pedir outra opção.', id: 'transporte' };
  assert.equal(habilidade({ tema: atalho.texto, atalho }), 'transporte');
  assert.equal(habilidade({ tema: `${atalho.texto} Quero saber de hotel.`, atalho }), 'reservas');
  assert.equal(habilidade({ tema: atalho.texto + ' ', atalho }), undefined);
  assert.equal(habilidade({ tema: atalho.texto.toUpperCase(), atalho }), undefined);
  assert.equal(habilidade({ tema: 'Quero falar sobre cinema.', atalho }), undefined);
  assert.equal(habilidade({ tema: atalho.texto, atalho: { ...atalho, id: 'constructor' } }), undefined);
  assert.equal(habilidade({ tema: 'Viagens', preferencias: { interesse: 'transporte' } }), undefined);
  assert.equal(habilidade({ tema: 'The shopkeeper mentioned an author.' }), undefined);
});

test('retém a confirmação no meio da rodada antes da pergunta atual', () => {
  const contexto = 'Quero trocar de quarto.';
  const proposto = resumo(contexto, 'Let me check. What time can you arrive?',
    charles('Is Friday confirmed?'), aluna('Friday, please.'),
    charles('Sunday is confirmed for your room change.'), aluna('Yes, and I have another question.'),
    charles('Are you asking about parking?'), aluna('What time can I check in?'));

  assert.equal(proposto, [
    contexto,
    'Para conferir:',
    'Charles: “Sunday is confirmed for your room change.”',
    'Você: “Yes, and I have another question.”',
    'Agora: “What time can you arrive?”'
  ].join('\n'));
  assert.doesNotMatch(proposto, /Friday|parking/);
});

test('carrega o contexto conferido e as correções por três blocos sem encadear rótulos', () => {
  const contexto = 'Quero trocar de quarto no hotel.';
  const primeiro = resumo(contexto, 'What time can you arrive?',
    charles('Sunday is confirmed for your room change.'), aluna('Yes, please.'));
  const segundo = resumo(primeiro + '\nPreciso de um quarto acessível.', 'Que horas você chega?',
    aluna('Actually, I can’t do Sunday. Pode ser Monday instead?'),
    charles('Your room change is confirmed for Monday.'));
  const terceiro = resumo(segundo, 'Do you need a parking spot?',
    charles('Breakfast is included.'), aluna('Muito obrigada.'));

  for (const [indice, texto] of [primeiro, segundo, terceiro].entries()) {
    assert.ok(texto.startsWith(contexto));
    assert.ok(texto.includes('Sunday is confirmed for your room change.'));
    assert.equal((texto.match(/Para conferir:/g) ?? []).length, 1);
    assert.equal((texto.match(/Agora:/g) ?? []).length, 1);
    assert.ok(texto.length <= 400, `Bloco ${indice + 1}`);
    assert.doesNotMatch(texto, /\n\n/);
  }
  assert.doesNotMatch(segundo, /What time can you arrive/);
  assert.doesNotMatch(terceiro, /Que horas você chega/);
  assert.match(terceiro, /Preciso de um quarto acessível/);
  assert.match(terceiro, /Você: “Actually, I can’t do Sunday\.”[\s\S]*Charles: “Your room change is confirmed for Monday\.”/);
  assert.match(terceiro, /Breakfast is included\./);
  assert.match(terceiro, /Agora: “Do you need a parking spot\?”/);
});

test('cita proposta e resposta curta de quem falou sem convertê-las em um acordo novo', () => {
  const proposta = 'What about Sunday at 3 p.m.?';
  const proposto = resumo('Mudar de quarto.', 'What name should I put down?',
    charles(proposta), aluna('That works for me.'));
  assert.match(proposto, /Charles: “What about Sunday at 3 p\.m\.\?”\nVocê: “That works for me\.”/);
  assert.doesNotMatch(proposto, /Combinado:|Confirmado:/);

  const alternativa = resumo('Quero trocar o horário.', 'What is your name?',
    charles('Which day works for you?'), aluna('Yes, Tuesday.'));
  assert.match(alternativa, /Você: “Yes, Tuesday\.”/);

  const quarto = resumo('Quero um quarto tranquilo.', 'What time will you arrive?',
    charles('Would you like a quiet room?'), aluna('Yes'));
  assert.match(quarto, /Charles: “Would you like a quiet room\?”\nVocê: “Yes”/);
  const linhas = resumo('Quero trocar de quarto.', 'What time can you arrive?',
    charles('Sunday\r\nis confirmed.  Do you need parking?'));
  assert.match(linhas, /Charles: “Sunday is confirmed\.”/);
  assert.doesNotMatch(linhas, /Charles: “is confirmed/);
});

test('negação, interesse, perguntas e silêncio permanecem no contexto em que ocorreram', () => {
  const tema = 'Confirmar a troca no hotel.';
  const pendencia = 'Can you come earlier?';
  const recusa = resumo(tema, pendencia,
    charles('Your room change is confirmed for Sunday.'), aluna('No.'),
    charles('Sunday is not confirmed anymore.'), aluna('Maybe Monday, mas não tenho certeza.'));
  assert.match(recusa, /Charles: “Your room change is confirmed for Sunday\.”\nVocê: “No\.”/);
  assert.match(recusa, /Charles: “Sunday is not confirmed anymore\.”/);
  assert.match(recusa, /Você: “Maybe Monday, mas não tenho certeza\.”/);
  assert.doesNotMatch(recusa, /Combinado:|Confirmado:/);

  const mudanca = resumo(tema, pendencia, charles('Sunday is confirmed.'),
    aluna('Não vai dar.'), charles('It is no longer available.'), aluna('I am not interested.'));
  assert.match(mudanca, /Você: “Não vai dar\.”\nCharles: “It is no longer available\.”\nVocê: “I am not interested\.”/);
  const semAssentimento = resumo(tema, pendencia, charles('Anything else?'), aluna('Na verdade, prefiro segunda.'));
  assert.match(semAssentimento, /Você: “Na verdade, prefiro segunda\.”/);

  const semCombinado = resumo(tema, pendencia, charles('Sunday is confirmed?'),
    aluna('I’m interested.'), charles('Would you like the room on Monday?'), aluna(''));
  assert.equal(semCombinado, `${tema}\nAgora: “${pendencia}”`);
});

test('uma fala longa do Charles deixa espaço para o combinado e prioriza a pergunta final', () => {
  const contexto = 'C'.repeat(200);
  const acordo = 'Breakfast is included.';
  const pergunta = `What about a room ${'with a lovely view '.repeat(12)}?`;
  const proposto = resumo(contexto, `Could you arrive earlier? ${pergunta}`, charles(acordo));
  assert.ok(proposto.startsWith(contexto));
  assert.match(proposto, /Charles: “Breakfast is included\.”/);
  assert.match(proposto, /Agora: “What about a room with a lovely view/);
  assert.doesNotMatch(proposto, /Could you arrive earlier/);
  assert.ok(proposto.length <= 400);

  const declaracao = resumo('Trocar de quarto.', 'Thank you. We are checking other options.');
  assert.match(declaracao, /Agora: “We are checking other options\.”/);
});

test('um assentimento sem data ou termos na fala anterior não arrasta conversa vaga', () => {
  const tema = 'Trocar de quarto.';
  const atual = 'What is your preference?';
  const solto = resumo(tema, atual, charles('That was interesting.'), aluna('Yes.'));
  const mesmoFalante = resumo(tema, atual, aluna('Sunday at 7.'), aluna('Yes.'));
  assert.equal(solto, `${tema}\nAgora: “${atual}”`);
  assert.equal(mesmoFalante, solto);
});

test('preserva confirmações da última fala sem duplicar a mesma frase como pendência', () => {
  const confirmado = resumo('Trocar de quarto.', 'O quarto está confirmado para domingo.');
  assert.equal(confirmado, 'Trocar de quarto.\nPara conferir:\nCharles: “O quarto está confirmado para domingo.”');
  assert.equal(resumo(confirmado, ''), confirmado);
  assert.equal(resumo('', 'Is anything missing?'), 'Agora: “Is anything missing?”');
});

test('retém a última fala anterior se não houver nova fala', () => {
  const contexto = 'Quero negociar um horário.\nAgora: “What day works for you?”';
  assert.equal(resumo(contexto, ''), contexto);
  assert.equal(resumo(contexto, '   '), contexto);
});

test('preserva o texto da aluna e os acentos quando cabe, inclusive no limite exato', () => {
  const contexto = 'A'.repeat(400);
  const atual = 'Você consegue às 9h?';
  const sufixo = `\nAgora: “${atual}”`;
  const cabe = 'á'.repeat(400 - sufixo.length);
  assert.equal(resumo(contexto, atual), contexto);
  assert.equal(resumo(cabe, atual), cabe + sufixo);

  const manual = 'Meu objetivo.\nAgora: lembrar do horário que anotei.\nQuarto acessível e café incluído.';
  assert.ok(resumo(manual, atual).startsWith(manual));
});

test('encurta contexto e fala longa sem cortar emoji composto ou acento combinado', () => {
  const emoji = '👩🏽‍🔧';
  const acento = 'e\u0301';
  for (const parte of [emoji, acento]) {
    const contextoLongo = 'a'.repeat(398) + parte + 'b';
    const cortado = resumo(contextoLongo, '');
    assert.equal(cortado, 'a'.repeat(398) + '…');
    assert.ok(cortado.isWellFormed());

    const contexto = 'a'.repeat(400 - '\nAgora: “”'.length - 6);
    const comprida = 'abcde' + parte + ' ?';
    const limitado = resumo(contexto, comprida);
    const esperado = `${contexto}\nAgora: “abcde…”`;
    assert.equal(limitado, esperado);
    assert.ok(limitado.length <= 400 && limitado.isWellFormed());
  }
});

test('favorece o trecho da revisão mais recente quando vários trechos não cabem', () => {
  const contexto = 'Quero revisar a reserva. ' + 'x'.repeat(247);
  const antiga = 'Your room change is confirmed for Sunday.';
  const recente = 'Actually, I can’t do Sunday.';
  const proposto = resumo(contexto, 'Can you arrive before noon?',
    charles(antiga), aluna(recente));
  assert.ok(proposto.startsWith(contexto));
  assert.match(proposto, /Você: “Actually, I can’t do Sunday\.”/);
  assert.match(proposto, /Agora: “Can you arrive before noon\?”/);
  assert.doesNotMatch(proposto, /Your room change is confirmed/);
  assert.ok(proposto.length <= 400);
});


test('o espaço exato conserva os trechos e contabiliza uma mesma fala uma única vez', () => {
  const sufixo = [
    '',
    'Para conferir:',
    'Charles: “Breakfast is included.”',
    'Charles: “Sunday is confirmed.”',
    'Você: “Yes, please.”',
    'Agora: “What time?”'
  ].join('\n');
  const contexto = 'x'.repeat(400 - sufixo.length);
  const falas = [charles('Breakfast is included.'), charles('Sunday is confirmed.'), aluna('Yes, please.')];
  assert.equal(resumo(contexto, 'What time?', ...falas), contexto + sufixo);
  const umaCitacao = '\nPara conferir:\nCharles: “Sunday is confirmed.”\nAgora: “What time?”';
  const quase = 'x'.repeat(401 - umaCitacao.length);
  assert.equal(resumo(quase, 'What time?', charles('Sunday is confirmed.')), quase + '\nAgora: “What time?”');

  const semEspacoParaTexto = 'x'.repeat(400 - '\nAgora: “”'.length);
  assert.equal(resumo(semEspacoParaTexto, 'What time?'), semEspacoParaTexto);
});


test('retoma a confirmação de domingo e a opção do jantar no diálogo completo', () => {
  const contexto = 'Quero pedir um quarto mais silencioso no hotel.';
  const proposto = resumo(contexto, 'Can you bring your key to reception?',
    charles('Good evening! How can I help you?'),
    aluna('Can you check my reservation for Sunday?'),
    charles('I confirm your booking for Sunday. Is your room facing the street?'),
    aluna('Yes, it is too noisy.'),
    charles('Would a room on the fourth floor work for you?'),
    aluna('The fourth floor works for me.'),
    charles('Could you wait ten minutes while I check?'),
    aluna('Sim, I can wait.'),
    charles('Do you need help moving your bags?'),
    aluna('No, thank you.'),
    charles('Would you prefer to change rooms now or after dinner?'),
    aluna('After dinner, please.'));
  assert.ok(proposto.startsWith(contexto));
  assert.match(proposto, /Charles: “I confirm your booking for Sunday\.”/);
  assert.match(proposto, /Você: “The fourth floor works for me\.”/);
  assert.match(proposto, /Charles: “Would you prefer to change rooms now or after dinner\?”\nVocê: “After dinner, please\.”/);
  assert.match(proposto, /Agora: “Can you bring your key to reception\?”/);
  assert.ok(proposto.length <= 400);

  const segundo = resumo(proposto, 'Would you like to leave it downstairs?',
    charles('When will you bring the key?'), aluna('At eight.'),
    charles('Confirmed for eight. How many bags?'), aluna('Just one.'));
  const conferido = proposto.split('\nAgora:')[0];
  assert.ok(segundo.startsWith(conferido));
  assert.doesNotMatch(segundo, /Can you bring your key to reception/);
  assert.match(segundo, /Charles: “Confirmed for eight\.”\nAgora: “Would you like to leave it downstairs\?”/);
  assert.ok(segundo.length <= 400);
});

test('leva a opção repetida literalmente para conferência, com ou sem pontuação na resposta', () => {
  const contexto = 'Quero remarcar a chegada.';
  const pendente = 'Precisa de algo mais?';
  const pergunta = 'Prefere trocar agora ou depois do jantar?';
  const proposto = resumo(contexto, pendente,
    charles('Confirmo a reserva para terça.'),
    charles(pergunta), aluna('Depois do jantar, por favor'));
  assert.match(proposto, /Charles: “Confirmo a reserva para terça\.”/);
  assert.match(proposto, /Charles: “Prefere trocar agora ou depois do jantar\?”\nVocê: “Depois do jantar, por favor”/);
  for (const [fala, resposta] of [
    ['Do you prefer to change rooms now or after dinner?', 'Inn'],
    ['Quero trocar depois do jantar.', 'Depois do jantar.'],
    [pergunta, 'Ainda cedo.'],
    [pergunta, ''],
  ]) {
    assert.equal(resumo(contexto, pendente, charles(fala), aluna(resposta)),
      `${contexto}\nAgora: “${pendente}”`);
  }
});


test('preserva a edição assertiva feita na linha que trazia a pergunta e troca só a pendência', () => {
  const contexto = 'Quero combinar uma troca.\nAgora: “O quarto acessível está confirmado.”';
  const proposto = resumo(contexto, 'Do you have your key?');
  assert.equal(proposto, [
    'Quero combinar uma troca.',
    '“O quarto acessível está confirmado.”',
    'Agora: “Do you have your key?”'
  ].join('\n'));

  const perguntaEncurtada = 'Quero combinar uma troca.\nAgora: “Can you bring…”';
  assert.equal(resumo(perguntaEncurtada, 'Do you have your key?'),
    'Quero combinar uma troca.\nAgora: “Do you have your key?”');
});
