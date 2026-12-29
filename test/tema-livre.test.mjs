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

test('mantém declarações da mesma fala junto das correções e ressalvas', () => {
  const casos = [
    ['Sunday is confirmed.', 'Sorry, I meant Monday.'],
    ['Confirmo para domingo.', 'Desculpe, quis dizer segunda.'],
    ['Sunday is confirmed.', 'Sorry, falei Monday.'],
    ['Sunday is booked.', 'It depends on availability.'],
    ['Your room upgrade is booked.', 'The front desk still has the final say.']
  ];
  for (const [declaracao, ressalva] of casos) {
    const atual = 'Can you bring your key?';
    const fala = declaracao + ' ' + ressalva;
    const transcricao = charles(fala + ' Do you have your bags?');
    const resultado = resumo('Trocar de quarto.', atual, transcricao);
    assert.ok(resultado.includes('Charles: “' + fala + '”'), resultado);
    const contextoApertado = 'C'.repeat(400 - ('\nPara conferir:\nCharles: “”\nAgora: “”' + declaracao + atual).length);
    const curto = resumo(contextoApertado, atual, transcricao);
    assert.ok(!curto.includes(declaracao) || curto.includes(ressalva), curto);
    assert.match(curto, /Confira as mudanças\./);
    assert.ok(curto.length <= 400);
  }
});

test('uma mudança na rodada seguinte tem espaço mesmo com um resumo anterior quase cheio', () => {
  const contexto = 'Quero trocar de quarto no hotel porque ele fica perto do elevador. Prefiro ficar num andar alto e longe da rua. Vou perguntar se posso deixar a chave na recepção depois do jantar e quanto tempo tenho para fazer a troca.';
  const domingo = 'Sunday is confirmed for your room change.';
  const anterior = resumo(contexto, 'What time?',
    charles('Breakfast is included for both guests.'),
    charles('I confirm an accessible room on the fourth floor.'), charles(domingo));
  assert.ok(anterior.includes(domingo));
  const mudanca = 'Sunday is no longer available because we have another booking that day.';
  const segunda = 'Your room is confirmed for Monday, including breakfast, with check-in at eight in the evening.';
  const novo = resumo(anterior + '\nPreciso de acesso sem degraus.', 'Could you arrive before eight?',
    charles(mudanca), aluna('I can switch to Monday.'), charles(segunda));
  assert.ok(novo.startsWith(contexto));
  assert.match(novo, /Preciso de acesso sem degraus\./);
  assert.ok(novo.includes(mudanca), novo);
  assert.match(novo, /Confira as mudanças\./);
  assert.match(novo, /Agora: “Could you arrive before eight\?”/);
  assert.ok(novo.length <= 400);
});

test('cancelamentos em cada idioma aparecem junto do que foi dito anteriormente', () => {
  for (const [acordo, cancelamento] of [
    ['Confirmo para domingo.', 'Reserva cancelada.'],
    ['Sunday is confirmed.', 'Booking cancelled.']
  ]) {
    const anterior = resumo('Trocar de quarto.', 'What time?', charles(acordo));
    const novo = resumo(anterior, 'E segunda?', charles(cancelamento));
    assert.ok(novo.includes(acordo), novo);
    assert.ok(novo.includes(cancelamento), novo);
  }
});

test('leva a resposta curta e a marcação em linguagem comum para conferência', () => {
  const casos = [
    ['What day works for you?', 'Sunday at eight.', "I'll put you down for Sunday at eight."],
    ['Que dia funciona para você?', 'Domingo at eight.', 'Ficou para domingo às oito.']
  ];
  for (const [pergunta, resposta, marcacao] of casos) {
    const rascunho = resumo('Trocar de quarto.', 'Precisa de ajuda com as malas?',
      charles(pergunta), aluna(resposta), charles(marcacao), aluna('Obrigada.'));
    assert.ok(rascunho.includes('Você: “' + resposta + '”'), rascunho);
    assert.ok(rascunho.includes('Charles: “' + marcacao + '”'), rascunho);
  }
});

test('abre a escolha quando a pessoa recusa o assunto ou só cita um termo incidental', () => {
  const tema = 'Quero praticar no hotel.';
  for (const rascunho of [
    'Não é sobre compras.', "This isn't about shopping.", "This is not about shopping.", 'Not interested in shopping.', "I don't want a room.",
    'Quero speak about algo que não tem relação com shopping.',
    'How do I say room for improvement?', 'Como se diz comprar tempo para pensar?'
  ]) {
    assert.equal(habilidade({ tema, rascunho, atalho: { texto: tema, id: 'reservas' } }), undefined, rascunho);
  }
});

test('marca a pergunta atual com prefácio e mantém o detalhe editado na retomada', () => {
  const tema = 'Quero trocar de quarto.';
  for (const pergunta of ['Actually, can you arrive on Sunday?', 'Na verdade, você pode chegar no domingo?']) {
    assert.equal(resumo(tema, pergunta), tema + '\nAgora: “' + pergunta + '”');
  }
  for (const [edicao, nota] of [
    ['O quarto acessível está confirmado, qual é o horário?', 'O quarto acessível está confirmado'],
    ['O quarto acessível está confirmado. Qual é o horário?', 'O quarto acessível está confirmado.'],
    ['O quarto é acessível, com duas camas, qual é o horário?', 'O quarto é acessível, com duas camas']
  ]) {
    const retomado = resumo(tema + '\nAgora: “' + edicao + '”', 'Can you bring your key?');
    assert.ok(retomado.includes('“' + nota + '”'), retomado);
    assert.doesNotMatch(retomado, /qual é o horário/i);
    assert.equal((retomado.match(/Agora:/g) ?? []).length, 1);
  }
});

test('distingue o pedido prático do contexto citado em uma tradução', () => {
  for (const [rascunho, esperado] of [
    ['Como se diz “break a leg” no hotel?', undefined],
    ['How do I say "break a leg" at the train station?', undefined],
    ['Como digo “ask for the bill” no hotel?', 'comprar'],
    ['How do I say "fingers crossed" if we reschedule?', undefined],
    ['Quero comprar sapatos.', 'comprar'],
    ['I want to buy a sweater.', 'comprar'],
    ['I need a room.', 'reservas'],
    ['We want to change rooms.', 'reservas'],
    ['An accessible room, please.', 'reservas'],
    ['I want to buy some time.', undefined],
    ['Quero comprar mais tempo.', undefined],
    ['I need a room for improvement.', undefined]
  ]) assert.equal(habilidade({ rascunho }), esperado, rascunho);
});

test('a pergunta no meio da mesma fala não separa o que a ressalva modifica', () => {
  const primeira = 'Sunday is booked. Does that sound good? The front desk still has the final say.';
  const atual = 'Can you leave your keys?';
  const obtido = resumo('Quero remarcar.', atual, charles(primeira));
  assert.ok(obtido.includes('Charles: “' + primeira + '”'), obtido);
});

test('uma negativa curta tem prioridade quando o acordo que ela corrige não cabe', () => {
  const atual = 'Can you arrive earlier?';
  const anterior = 'Sunday is confirmed.';
  const contexto = 'C'.repeat(400 - ('\nPara conferir:\nCharles: “”\nAgora: “”' + anterior + atual).length);
  const obtido = resumo(contexto, atual, charles(anterior), aluna('No.'));
  assert.match(obtido, /Você: “No\.”/);
  assert.doesNotMatch(obtido, /Sunday is confirmed/);

  const pergunta = 'Is Sunday confirmed?';
  assert.doesNotMatch(resumo('Quero remarcar.', atual, charles(pergunta), aluna('No.')),
    /Confira as mudanças/);
});

test('uma pergunta indireta sem interrogação pode ocupar a linha Agora', () => {
  const pergunta = 'Can you tell me whether Sunday is confirmed.';
  const atual = 'Can you leave your keys?';
  assert.equal(resumo('Quero remarcar.', atual, charles(pergunta)),
    'Quero remarcar.\nAgora: “' + atual + '”');
  const primeiro = resumo('Quero remarcar.', pergunta);
  assert.equal(primeiro, 'Quero remarcar.\nAgora: “' + pergunta + '”');
  assert.equal(resumo(primeiro, atual), 'Quero remarcar.\nAgora: “' + atual + '”');
});

test('a retomada retira o prefácio e mantém só o detalhe editado', () => {
  const proxima = 'Can you bring your key?';
  const tema = 'Quero trocar de quarto.';
  for (const anterior of [
    'Actually, can you arrive on Sunday?',
    'Na verdade, você pode chegar no domingo?',
    'Can you confirm your number, which I forgot?'
  ]) {
    assert.equal(resumo(resumo(tema, anterior), proxima), tema + '\nAgora: “' + proxima + '”');
  }
});

test('uma correção longa demais deixa orientação e a pendência no limite de 400', () => {
  const contexto = 'A'.repeat(400);
  const pergunta = 'Can you arrive on Monday?';
  const resultado = resumo(contexto, pergunta,
    charles('Sunday is confirmed. It depends on ' + 'other details '.repeat(50) + '.'));
  assert.match(resultado, /Confira as mudanças\./);
  assert.match(resultado, /Agora: “Can you arrive on Monday\?”/);
  assert.doesNotMatch(resultado, /Sunday is confirmed/);
  assert.equal(resultado.length, 400);
});

test('uma correção que encerra a rodada aparece uma vez', () => {
  const falas = 'Sunday is confirmed. Sorry, I meant Monday.';
  assert.equal(resumo('Quero remarcar.', falas), 'Quero remarcar.\nPara conferir:\nCharles: “' + falas + '”');
});

test('a marcação preserva dia e hora sem transformar hipóteses em confirmações', () => {
  const tema = 'Quero remarcar.';
  const atual = 'Do you need another key?';
  const pergunta = charles('What time should I expect you?');
  const marcacao = charles("I'll put you down for that.");
  const horario = 'At eight.';
  const dia = 'Sunday.';
  for (const resposta of [horario, dia]) {
    const obtido = resumo(tema, atual, pergunta, aluna(resposta), marcacao);
    assert.ok(obtido.includes('Você: “' + resposta + '”'), obtido);
    assert.match(obtido, /put you down for that/);
  }

  for (const falas of [
    [aluna('Could you check?'), charles("I'll put you down for Sunday?"), aluna('Thanks.')],
    [pergunta, aluna("I'll put you down for Sunday."), charles('Thanks.')],
    [pergunta, aluna('I am not sure which date.'), charles('I will think about that.')],
    [pergunta, aluna('Sunday at eight?'), marcacao],
    [aluna('What time?'), aluna('Sunday.'), marcacao],
    [charles('I can wait.'), aluna('Sunday.'), marcacao],
    [pergunta, aluna('Fine.'), marcacao]
  ]) {
    assert.doesNotMatch(resumo(tema, atual, ...falas), /put you down/);
  }

  const soHora = 'Ficou para as oito.';
  const soDia = "I'll put you down for Sunday.";
  for (const fala of [soDia, soHora]) {
    const obtido = resumo(tema, atual, charles('One moment.'), aluna('Thanks.'), charles(fala));
    assert.ok(obtido.includes('Charles: “' + fala + '”'), obtido);
  }
});

test('uma negativa não vira revisão se respondeu a uma pergunta ou a uma frase sem confirmação', () => {
  const contexto = 'C'.repeat(330);
  const atual = 'Can you arrive earlier?';
  for (const pergunta of ['Is Sunday confirmed for the room change after dinner?', 'I had considered letting you use the accessible room on Sunday.']) {
    const obtido = resumo(contexto, atual, charles(pergunta), aluna('No.'));
    assert.doesNotMatch(obtido, /Você: “No\.”|Confira as mudanças/);
  }
});

test('uma mudança sem espaço não deixa aparecer uma declaração da mesma rodada fora de contexto', () => {
  const obtido = resumo('Quero remarcar.', 'Can you come a day later?',
    charles('Sunday is confirmed.'), charles('It is no longer available because ' + 'other customers '.repeat(50) + '.'));
  assert.doesNotMatch(obtido, /Sunday is confirmed/);
  assert.match(obtido, /Confira as mudanças\./);
});

test('uma segunda revisão sem espaço retira as citações anteriores e mantém as notas editadas', () => {
  const contexto = [
    'Quero pedir um quarto acessível.',
    'Charles: “O quarto precisa ter duas camas.”',
    'Confira as mudanças.',
    'Charles: “Sunday is confirmed.”',
    'Você: “Sunday works for me.”',
    'Talvez haja outra opção sem carpetes.',
    'Para conferir:',
    'Agora: “Can you bring your key?”'
  ].join('\n');
  const proposto = resumo(contexto, 'Can you arrive on Monday?',
    charles('Sunday is unavailable because ' + 'many people '.repeat(19) + '.'));
  assert.match(proposto, /O quarto precisa ter duas camas\./);
  assert.match(proposto, /Talvez haja outra opção sem carpetes\./);
  assert.doesNotMatch(proposto, /Sunday is confirmed|Sunday works for me|Para conferir:/);
  assert.equal((proposto.match(/Confira as mudanças\./g) ?? []).length, 1);
  assert.ok(proposto.length <= 400);
});

test('preserva uma ressalva em português de outro turno', () => {
  const resultado = resumo('Quero confirmar a troca.', 'Pode trazer a chave?',
    charles('Confirmo para domingo.'), aluna('Obrigada.'), charles('Depende da disponibilidade.'));
  assert.match(resultado, /Confirmo para domingo/);
  assert.match(resultado, /Depende da disponibilidade/);
});

test('usa a pergunta de marcação mesmo em uma fala com mais de uma frase', () => {
  const tema = 'Quero remarcar.';
  const atual = 'Do you need anything else?';
  const pergunta = 'What time can you arrive?';
  const encerramento = charles("I'll put you down for that.");
  for (const fala of [pergunta, 'I can check that. ' + pergunta]) {
    const obtido = resumo(tema, atual, charles(fala), aluna('At eight.'), encerramento);
    assert.match(obtido, /Você: “At eight\.”/);
    assert.match(obtido, /put you down for that/);
  }
  const duvida = 'Are you sure you can’t make Sunday?';
  assert.match(resumo(tema, atual, charles(duvida + ' Let me check.')), /you can’t make Sunday/);
});

test('prefere a revisão mais recente e preserva notas sem rótulo de revisão', () => {
  const contexto = 'C'.repeat(270) + '\nCharles: “É importante manter duas camas.”';
  const resultado = resumo(contexto, 'Que horas?',
    charles('I am not sure because ' + 'other bookings and changes '.repeat(12) + '.'),
    charles('Monday is unavailable.'));
  assert.match(resultado, /É importante manter duas camas\./);
  assert.match(resultado, /Confira as mudanças\./);
  assert.match(resultado, /Monday is unavailable\./);
  assert.doesNotMatch(resultado, /I am not sure/);
});

test('uma fala repetida permanece Agora e uma citação anterior preserva seu autor', () => {
  const pergunta = 'Actually, can you arrive on Sunday?';
  const tema = 'Quero remarcar.';
  assert.equal(resumo(tema, pergunta, charles(pergunta)),
    tema + '\nAgora: “' + pergunta + '”');
  const horario = 'Sunday at eight.';
  const depois = resumo(tema, horario, charles('What day?'), aluna(horario), charles("I'll put you down for that."));
  assert.match(depois, /Você: “Sunday at eight\.”/);
  assert.match(depois, /Agora: “Sunday at eight\.”/);
});

test('recomenda reservas quando a ação e o objeto indicam uma reserva de quarto', () => {
  const tema = 'Quero confirmar a plataforma do trem.';
  for (const rascunho of [
    'Could I book a single room?', 'Can I reserve a room for Sunday?',
    'Could we book two double rooms?', 'Can I reserve an accessible twin room?',
    'How can I book a table?'
  ]) {
    assert.equal(habilidade({ tema, rascunho }), 'reservas', rascunho);
  }
  for (const rascunho of ['How do I say room for improvement?', 'Could you reserve room for improvement in the report?']) {
    assert.equal(habilidade({ tema, rascunho }), undefined, rascunho);
  }
  assert.equal(habilidade({ tema, rascunho: 'How do I book a flight?' }), 'transporte');
});

test('uma recusa de discutir ou praticar a atividade abre a escolha', () => {
  const tema = 'Quero praticar no hotel.';
  const atalho = { texto: tema, id: 'reservas' };
  for (const rascunho of [
    'I am not looking to discuss shopping.', 'I’m not trying to practice shopping.',
    'I would rather not talk about shopping.', 'Não vim para praticar compras.'
  ]) {
    assert.equal(habilidade({ tema, rascunho, atalho }), undefined, rascunho);
    assert.equal(habilidade({ tema, ultimaResposta: rascunho, atalho }), undefined, rascunho);
  }
  assert.equal(habilidade({ tema, rascunho: 'I am looking to discuss shopping.' }), 'comprar');
});

test('ressalvas de outro turno aparecem com a confirmação quando as duas cabem', () => {
  const casos = [
    ['Sunday is booked.', 'Subject to availability.'],
    ['Confirmo para domingo.', 'Sujeito a disponibilidade.'],
    ['O quarto está confirmado.', 'A reserva só vale desde que o pagamento seja aprovado.'],
    ['Sunday is booked.', 'Provided that the payment clears.'],
    ['Your room is confirmed.', 'Pending confirmation from the front desk.'],
    ['O quarto está confirmado.', 'A depender de confirmação da recepção.']
  ];
  for (const [acordo, ressalva] of casos) {
    const resultado = resumo('Quero trocar de quarto.', 'Can you bring your key?',
      charles(acordo), aluna('Obrigada.'), charles(ressalva));
    assert.ok(resultado.includes('Charles: “' + acordo + '”'), resultado);
    assert.ok(resultado.includes('Charles: “' + ressalva + '”'), resultado);
  }
});

test('quando falta espaço, a condição tem prioridade sobre a confirmação que limita', () => {
  const atual = 'Can you bring your key?';
  const acordo = 'Sunday is booked.';
  const ressalva = 'Subject to availability on the date requested by the guests staying with us this week.';
  const contexto = 'x'.repeat(400 - ['','Para conferir:', 'Charles: “' + acordo + '”', 'Agora: “' + atual + '”'].join('\n').length);
  const resultado = resumo(contexto, atual, charles(acordo), charles(ressalva));
  assert.match(resultado, /Confira as mudanças\./);
  assert.doesNotMatch(resultado, /Sunday is booked/);
  assert.ok(resultado.length <= 400);
});

test('a retomada conserva a afirmação editada antes de uma pergunta curta', () => {
  const contexto = 'Quero trocar de quarto.';
  const atual = 'Can you bring your key?';
  for (const [nota, cauda] of [
    ['O quarto acessível está confirmado', 'certo?'],
    ['The accessible room is confirmed', 'right?'],
    ['O quarto tem duas camas', 'não é mesmo?'],
    ['The room has two beds', 'isn’t it?']
  ]) {
    const resultado = resumo(contexto + '\nAgora: “' + nota + ', ' + cauda + '”', atual);
    assert.equal(resultado, contexto + '\n“' + nota + '”\nAgora: “' + atual + '”');
  }
});

test('destaca confirmações que cabem quando só as instruções neutras excedem o espaço', () => {
  const contexto = 'Quero trocar de quarto. '.padEnd(253, 'x');
  const atual = 'Can you bring your key?';
  for (const [acordo, instrucao] of [
    ['Sunday is confirmed.', 'Please bring your identification and head to the front desk next to the main entrance when you have a moment.'],
    ['Confirmo para domingo.', 'Por favor, traga o documento de identificação que foi emitido pela recepção para os hóspedes do andar de cima.'],
    ["I'll put you down for Sunday at eight.", 'Bring the document with the registration information from the front desk next to the main entrance.']
  ]) {
    const resultado = resumo(contexto, atual, charles(acordo + ' ' + instrucao));
    assert.ok(resultado.includes('Charles: “' + acordo + '”'), resultado);
    assert.ok(resultado.includes('Agora: “' + atual + '”'), resultado);
    assert.ok(resultado.length <= 400);
    assert.doesNotMatch(resultado, /Confira as mudanças/);
  }
});

test('uma instrução condicionante fica com o acordo mesmo quando usa uma ação rotineira', () => {
  const contexto = 'Quero trocar de quarto.';
  const atual = 'Can you bring your key?';
  const acordo = 'Sunday is confirmed.';
  for (const condicional of [
    'Bring your identification or your reservation will be cancelled.',
    'Show your identification to keep your reservation.',
    'Mostre seu documento para manter a reserva.',
    'Show your identification or we will offer the room to another guest.'
  ]) {
    const fala = acordo + ' ' + condicional;
    const resultado = resumo(contexto, atual, charles(fala));
    assert.ok(resultado.includes('Charles: “' + fala + '”'), resultado);
    const curto = resumo(contexto.padEnd(300, 'x'), atual, charles(fala));
    assert.ok(!curto.includes(acordo) || curto.includes(condicional), curto);
  }
});

test('uma recusa curta tem prioridade também depois de uma marcação informal', () => {
  const contexto = 'Quero trocar de quarto. '.padEnd(295, 'x');
  const atual = 'Can you bring your key?';
  for (const [pergunta, resposta, marcacao, negativa] of [
    ['What day works for you?', 'Sunday at eight.', "I'll put you down for Sunday at eight.", 'No.'],
    ['Que dia funciona para você?', 'Domingo às oito.', 'Ficou para domingo às oito.', 'Não.']
  ]) {
    const resultado = resumo(contexto, atual, charles(pergunta), aluna(resposta), charles(marcacao), aluna(negativa));
    assert.ok(resultado.includes('Você: “' + negativa + '”'), resultado);
    assert.ok(resultado.indexOf(marcacao) < resultado.indexOf(negativa), resultado);
    assert.ok(resultado.length <= 400);
    const perguntaDeMarcacao = marcacao.slice(0, -1) + '?';
    const duvida = resumo(contexto, atual, charles(perguntaDeMarcacao), aluna(negativa));
    assert.doesNotMatch(duvida, /Confira as mudanças/);
  }
});

test('uma pergunta repetida carrega a resposta já dada e ganha uma só citação', () => {
  const contexto = 'Quero trocar de quarto.';
  for (const [pergunta, resposta] of [
    ['Would you prefer to change rooms now or after dinner?', 'After dinner, please.'],
    ['Prefere domingo ou segunda?', 'Segunda, por favor.']
  ]) {
    const sufixo = ['','Para conferir:', 'Você: “' + resposta + '”', 'Agora: “' + pergunta + '”'].join('\n');
    const base = contexto.padEnd(400 - sufixo.length, 'x');
    assert.equal(resumo(base, pergunta, charles(pergunta), aluna(resposta)), base + sufixo);
  }
});

test('uma revisão anterior fica de fora quando a ressalva posterior excede o limite', () => {
  const resultado = resumo('Quero trocar de quarto.', 'Can you bring your key?',
    aluna('Actually, Sunday works for me.'),
    aluna('Actually, I cannot come on Sunday because ' +
      'I need to check my plans and wait for another message, '.repeat(12) + 'so I will ask again later.'),
    aluna('I prefer to speak to the front desk.'));
  assert.match(resultado, /Confira as mudanças/);
  assert.match(resultado, /I prefer to speak to the front desk/);
  assert.doesNotMatch(resultado, /Sunday works for me/);
});

test('mantém a fala inteira quando a instrução segue uma dúvida ou preferência', () => {
  const contexto = 'Quero trocar de quarto.';
  const atual = 'Can you bring your key?';
  for (const fala of [
    'I prefer a different room. Please bring your key.',
    'I prefer a different room. Is Sunday confirmed? Please bring your key.'
  ]) {
    const resultado = resumo(contexto, atual, charles(fala));
    assert.ok(resultado.includes('Charles: “' + fala + '”'), resultado);
  }
});

test('a falta de espaço para uma confirmação avulsa não aciona o aviso de mudanças', () => {
  const resultado = resumo('x'.repeat(360), 'Que horas?',
    charles('Confirmo para domingo. Por favor, mostre sua identificação.'));
  assert.doesNotMatch(resultado, /Confira as mudanças|Confirmo para domingo/);
  assert.match(resultado, /Agora: “Que horas\?”/);
});

test('o deduplicador da pergunta atual conserva outras citações com o mesmo texto', () => {
  const contexto = 'Quero trocar de quarto.';
  const pergunta = 'Actually, can you arrive on Sunday?';
  const ressalva = resumo(contexto, pergunta, aluna(pergunta));
  assert.match(ressalva, /Você: “Actually, can you arrive on Sunday\?”/);
  assert.match(ressalva, /Agora: “Actually, can you arrive on Sunday\?”/);

  const declaracao = 'Sunday at eight.';
  const resposta = resumo(contexto, declaracao, charles(declaracao), aluna('Yes.'));
  assert.match(resposta, /Charles: “Sunday at eight\.”\nVocê: “Yes\.”/);
});

test('uma fala da aluna com verbo de marcação não vira um acordo recusado por Charles', () => {
  const resultado = resumo('Quero trocar de quarto.', 'Can you bring your key?',
    aluna("I'll put you down for that."), charles('No.'));
  assert.doesNotMatch(resultado, /Charles: “No\.”|Confira as mudanças/);
});

test('o resumo compactado mantém a resposta anterior quando a pergunta se repete', () => {
  const pergunta = 'Would you prefer to change rooms now or after dinner?';
  const contexto = ['Quero trocar de quarto.'.padEnd(180, 'x'), 'Para conferir:',
    'Charles: “' + 'The booking for Sunday is confirmed. '.repeat(4).trim() + '”'].join('\n');
  const resultado = resumo(contexto, pergunta,
    charles(pergunta), aluna('After dinner, please.'),
    charles('Subject to availability on the date requested by the guests staying with us this week.'));
  assert.match(resultado, /Confira as mudanças/);
  assert.match(resultado, /Charles: “Subject to availability/);
  assert.match(resultado, /Você: “After dinner, please\.”/);
  assert.match(resultado, /Agora: “Would you prefer to change rooms now or after dinner\?”/);
  assert.equal(resultado.split(pergunta).length, 2);
  assert.ok(resultado.length <= 400);
});

test('a habilidade considera a oração afirmativa e deixa de fora o assunto recusado', () => {
  const tema = 'Qual é a plataforma do trem?';
  const atalho = { texto: tema, id: 'transporte' };
  for (const [texto, esperado] of [
    ["I'm not going to discuss shopping.", undefined],
    ['I’m not going to discuss shopping.', undefined],
    ["I'm not going to book a single room.", undefined],
    ["I don't want to book a room. I arrived by train.", undefined],
    ["I won't book a room. Can we practice shopping?", 'comprar'],
    ['Não vou reservar um quarto. Cheguei de trem.', undefined],
    ['Ainda não vou reservar um quarto.', undefined],
    ['Eu não posso comprar sapatos.', undefined],
    ['Não vou reservar um quarto. Quero praticar compras.', 'comprar'],
    ['Quero praticar compras; não posso reservar o quarto.', 'comprar'],
    ["I won't discuss shopping but let's book a quiet room.", 'reservas'],
    ["I won't book a single room.", undefined],
    ['I will not reserve a double room.', undefined],
    ['I can’t buy a sweater.', undefined],
    ['I cannot reschedule.', undefined],
    ['Quero praticar compras, mas não remarcamos compromissos.', 'comprar'],
    ['I want to practice hotel reservations, not discuss my salary.', 'reservas'],
    ['I want to practice hotel reservations, not shopping or the airport.', 'reservas'],
    ['Não quero falar de compras, mas quero reservar um hotel.', 'reservas'],
    ['Quero praticar compras. Não quero falar sobre hotéis.', 'comprar'],
    ['I want to practice shopping; I don’t want to book a room.', 'comprar'],
    ['Quero reserva de hotel, porém não compras.', 'reservas'],
    ['Quero reserva de hotel, não compras.', 'reservas'],
    ['Not only shopping but I want to try hotel reservations.', undefined],
    ['Não só compras, mas quero praticar reservas de hotel.', undefined],
    ['Quero praticar compras em vez de falar de hotéis.', 'comprar'],
    ['I want to practice shopping rather than hotel reservations.', 'comprar'],
    ['I am not going to book a room, hotel rooms or train tickets.', undefined],
    ['I want to practice shopping but also discuss hotel reservations.', undefined]
  ]) {
    assert.equal(habilidade({ tema, rascunho: texto, atalho }), esperado, texto);
    assert.equal(habilidade({ tema, ultimaResposta: texto, atalho }), esperado, texto);
    assert.equal(habilidade({ tema: texto }), esperado, texto);
  }
});

test('retém a declaração manual antes de uma pergunta que pede confirmação', () => {
  const tema = 'Quero trocar de quarto.';
  const pergunta = 'What time can you arrive?';
  for (const [nota, perguntaAnterior] of [
    ['O quarto acessível está confirmado', 'confirma?'],
    ['O quarto tem duas camas e acesso sem degraus', 'você confirma?'],
    ['Ficou para sexta', 'pode confirmar?'],
    ['The room has two beds', 'can you confirm?']
  ]) {
    assert.equal(resumo(tema + '\nAgora: “' + nota + ', ' + perguntaAnterior + '”', pergunta),
      tema + '\n“' + nota + '”\nAgora: “' + pergunta + '”');
  }
});

test('uma condição explícita ainda limita o acordo depois de uma cortesia', () => {
  const atual = 'What time can you arrive?';
  for (const [acordo, cortesia, condicao] of [
    ['Sunday is confirmed.', 'Thank you.', 'On condition that you pay by Friday.'],
    ['Your room is confirmed.', 'Thanks.', 'On the condition that you pay the deposit.'],
    ['Confirmo domingo.', 'Obrigada.', 'Com a condição de que você pague até sexta.'],
    ['O quarto está confirmado.', 'Certo, obrigada.', 'Sob a condição de que você pague o sinal.']
  ]) {
    const resultado = resumo('Quero trocar de quarto.', atual,
      charles(acordo), aluna(cortesia), charles(condicao));
    assert.ok(resultado.includes('Charles: “' + acordo + '”\nCharles: “' + condicao + '”'), resultado);
    const longo = condicao.slice(0, -1) + ' ' + 'e confira os dados registrados '.repeat(15) + '.';
    const reduzido = resumo('Quero trocar de quarto.', atual,
      charles(acordo), aluna(cortesia), charles(longo));
    assert.match(reduzido, /Confira as mudanças\./);
    assert.ok(!reduzido.includes(acordo), reduzido);
    assert.ok(reduzido.length <= 400);
  }
});

test('mantém a confirmação e a orientação final inteira quando há espaço', () => {
  const atual = 'What time can you arrive?';
  for (const fala of [
    'Sunday is confirmed. Bring your identification.',
    'Confirmo domingo. Traga seu documento.',
    "I'll put you down for Sunday at eight. Bring your key."
  ]) {
    const resultado = resumo('Quero trocar de quarto.', atual, charles(fala));
    assert.ok(resultado.includes('Charles: “' + fala + '”'), resultado);
    assert.ok(resultado.includes('Agora: “' + atual + '”'), resultado);
  }
});

test('mantém prazos, propósitos e a ação que evita uma consequência', () => {
  const atual = 'What time can you arrive?';
  for (const fala of [
    'Sunday is confirmed. Bring your passport by noon or the booking expires.',
    'Confirmo domingo. Traga o comprovante até sexta para evitar perder o quarto.',
    'Sunday is confirmed. Bring your passport by noon. Otherwise we will give your room to someone else.',
    'Confirmo domingo. Leve o comprovante até sexta. Caso contrário, o quarto será liberado.',
    'Sunday is confirmed. Bring your passport. Otherwise we will give your room to someone else. Please bring your key.',
    'Confirmo domingo. Mostre o comprovante. Caso contrário, o quarto será liberado. Leve seu documento.'
  ]) {
    const resultado = resumo('Quero trocar de quarto.', atual, charles(fala));
    assert.ok(resultado.includes('Charles: “' + fala + '”'), resultado);
    const compacto = resumo('Quero trocar de quarto.'.padEnd(300, 'x'), atual, charles(fala));
    const partes = fala.split('. ');
    if (compacto.includes(partes[0])) {
      assert.ok(compacto.includes(partes.slice(0, 3).join('. ')), compacto);
    }
    assert.ok(compacto.length <= 400);
  }
});

test('mantém a ação antes de uma consequência separada, mesmo sem prazo na ação', () => {
  for (const fala of [
    'Sunday is confirmed. Bring your passport. Otherwise we will give your room to someone else.',
    'Confirmo domingo. Mostre o comprovante. Caso contrário, o quarto será liberado.'
  ]) {
    const resultado = resumo('Quero trocar de quarto.', 'What time can you arrive?', charles(fala));
    assert.ok(resultado.includes('Charles: “' + fala + '”'), resultado);
  }
});

test('a consequência conserva a ação que veio antes da cortesia', () => {
  const atual = 'Can you arrive by Sunday?';
  for (const [acordo, acao, cortesia, consequencia] of [
    ['Sunday is confirmed.', 'Bring your passport.', 'Okay, thank you.', 'Otherwise we will give your room away.'],
    ['Sunday is confirmed.', 'Pay the deposit by Friday.', 'Thanks.', 'Otherwise the booking will expire.'],
    ['Confirmo domingo.', 'Mostre o comprovante.', 'Muito obrigada.', 'Caso contrário, liberaremos o quarto.']
  ]) {
    for (const falas of [[charles(acordo), charles(acao)], [charles(acordo + ' ' + acao)]]) {
      const turnos = [...falas, aluna(cortesia), charles(consequencia)];
      const completo = resumo('Quero trocar de quarto.', atual, ...turnos);
      assert.ok(completo.includes(acao), completo);
      assert.ok(completo.includes(consequencia), completo);
      const compacto = resumo('Quero trocar de quarto.'.padEnd(300, 'x'), atual, ...turnos);
      assert.ok(!compacto.includes(consequencia) || compacto.includes(acao), compacto);
      assert.ok(!compacto.includes(acordo) || compacto.includes(acao) && compacto.includes(consequencia), compacto);
      assert.ok(compacto.length <= 400);
    }
  }
});

test('não liga a consequência a instruções de outra conversa ou de outra pessoa', () => {
  const atual = 'Can you arrive by Sunday?';
  const acao = 'Bring your passport.';
  const condicao = 'Otherwise we will give your room away.';
  for (const falas of [
    [aluna(acao), charles(condicao)],
    [charles('I heard that from the other guests.'), charles(condicao)],
    [charles(acao), aluna('I want to move to a different room.'), charles(condicao)]
  ]) {
    const resultado = resumo('Quero trocar de quarto.', atual, ...falas);
    assert.doesNotMatch(resultado, /Bring your passport|I heard that from the other guests/);
    assert.ok(resultado.includes(condicao), resultado);
  }
});

test('o detalhe confirmado fica antes da orientação neutra no orçamento do resumo', () => {
  const acordo = 'Sunday is confirmed.';
  const outroAcordo = 'Breakfast is included.';
  const orientacao = 'Please bring your identification.';
  const atual = 'What time?';
  const sufixo = ['','Para conferir:', 'Charles: “' + outroAcordo + '”',
    'Charles: “' + acordo + '”', 'Agora: “' + atual + '”'].join('\n');
  const base = 'x'.repeat(400 - sufixo.length);
  const falas = [charles(outroAcordo), charles(acordo + ' ' + orientacao)];
  assert.equal(resumo(base, atual, ...falas), base + sufixo);
  const limiteExato = base.slice(orientacao.length + 1);
  assert.equal(resumo(limiteExato, atual, ...falas),
    limiteExato + sufixo.replace(acordo, acordo + ' ' + orientacao));
});

test('uma marcação informal conserva a instrução com prazo ou pede conferência', () => {
  const fala = "I'll put you down for Sunday at eight. Bring your passport by noon.";
  const atual = 'What time can you arrive?';
  const curto = resumo('Quero trocar de quarto.', atual, charles(fala));
  assert.ok(curto.includes('Charles: “' + fala + '”'), curto);
  const apertado = resumo('Quero trocar de quarto.'.padEnd(335, 'x'), atual, charles(fala));
  assert.match(apertado, /Confira as mudanças/);
  assert.doesNotMatch(apertado, /put you down/);
});

test('uma pergunta sobre a ação fica fora da citação da consequência', () => {
  const resultado = resumo('Quero trocar de quarto.', 'What time can you arrive?',
    charles('Bring your passport?'), aluna('Thanks.'), charles('Otherwise we will give your room away.'));
  assert.match(resultado, /Otherwise we will give your room away/);
  assert.doesNotMatch(resultado, /Bring your passport/);
});

test('uma revisão de outro detalhe não arrasta uma instrução avulsa', () => {
  const resultado = resumo('Quero trocar de quarto.', 'Can you arrive before noon?',
    charles('Bring your identification.'), aluna('Okay, thanks.'), charles('Actually, Monday works for me.'));
  assert.match(resultado, /Actually, Monday works for me/);
  assert.doesNotMatch(resultado, /Bring your identification/);
});

test('as instruções opcionais partilham o espaço que restou', () => {
  const primeiro = 'Breakfast is included.';
  const segundo = 'Sunday is confirmed.';
  const instrucao = 'Bring your identification.';
  const atual = 'What time?';
  const sufixo = ['','Para conferir:', 'Charles: “' + primeiro + ' ' + instrucao + '”',
    'Charles: “' + segundo + '”', 'Agora: “' + atual + '”'].join('\n');
  const base = 'x'.repeat(400 - sufixo.length);
  assert.equal(resumo(base, atual, charles(primeiro + ' ' + instrucao), charles(segundo + ' ' + instrucao)),
    base + sufixo);
});

test('a ação exigida continua no núcleo quando só a confirmação e a consequência caberiam', () => {
  const acordo = 'Sunday is confirmed.';
  const acao = 'Bring your passport.';
  const condicao = 'Otherwise we will give your room away.';
  const atual = 'What time?';
  const exemplos = [
    {
      falas: [charles(acordo + ' ' + acao + ' ' + condicao + ' Bring your identification.')],
      parcial: 'Charles: “' + acordo + ' ' + condicao + '”'
    },
    {
      falas: [charles(acordo + ' ' + acao), aluna('Thanks.'), charles(condicao)],
      parcial: 'Charles: “' + acordo + '”\nCharles: “' + condicao + '”'
    }
  ];
  for (const { falas, parcial } of exemplos) {
    const sufixo = ['', 'Para conferir:', parcial, 'Agora: “' + atual + '”'].join('\n');
    const contexto = 'x'.repeat(400 - sufixo.length);
    const obtido = resumo(contexto, atual, ...falas);
    assert.match(obtido, /Confira as mudanças\./);
    assert.ok(!obtido.includes(acordo) || obtido.includes(acao) && obtido.includes(condicao), obtido);
    assert.ok(obtido.length <= 400);
  }
});

test('uma fala sem acordo conserva sua unidade quando sobra espaço só para a preferência', () => {
  const nota = 'I prefer a different room.';
  const instrucao = 'Please bring your key.';
  const atual = 'What time?';
  const sufixo = ['', 'Para conferir:', 'Charles: “' + nota + '”', 'Agora: “' + atual + '”'].join('\n');
  const contexto = 'x'.repeat(400 - sufixo.length);
  const resultado = resumo(contexto, atual, charles(nota + ' ' + instrucao));
  assert.match(resultado, /Confira as mudanças\./);
  assert.ok(!resultado.includes(nota) || resultado.includes(instrucao), resultado);
});

test('o orçamento conta o texto integral da pergunta que acompanha uma resposta', () => {
  const pergunta = 'Would you prefer to change rooms now or after dinner?';
  const resposta = 'After dinner, please.';
  const atual = 'What time?';
  const sufixo = ['', 'Para conferir:', 'Charles: “”', 'Você: “' + resposta + '”', 'Agora: “' + atual + '”'].join('\n');
  const contexto = 'x'.repeat(400 - sufixo.length);
  assert.equal(resumo(contexto, atual, charles(pergunta), aluna(resposta)), contexto + '\nAgora: “' + atual + '”');
});

test('a fala atual inteira tem prioridade sobre uma instrução opcional', () => {
  const acordo = 'Sunday is confirmed.';
  const instrucao = 'Bring your identification.';
  const pergunta = 'Could you let me know what time you expect to return to the hotel on Sunday after the concert, so I can tell the front desk when to expect you?';
  const sufixo = ['', 'Para conferir:', 'Charles: “' + acordo + '”', 'Agora: “' + pergunta + '”'].join('\n');
  const contexto = 'x'.repeat(400 - sufixo.length);
  assert.equal(resumo(contexto, pergunta, charles(acordo + ' ' + instrucao)), contexto + sufixo);
});

test('sem nova fala o espaço restante pode conservar a orientação completa', () => {
  const fala = 'Sunday is confirmed. Bring your identification.';
  const sufixo = '\nPara conferir:\nCharles: “' + fala + '”';
  const contexto = 'x'.repeat(400 - sufixo.length);
  assert.equal(resumo(contexto, '', charles(fala)), contexto + sufixo);
});
