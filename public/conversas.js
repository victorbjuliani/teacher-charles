const temas = [
  {
    id: 'cinema', assunto: 'Filmes e séries', titulo: 'Que final foi esse?',
    convite: 'Acabamos de sair do cinema. Será que você adivinhou o final do filme?',
    local: 'Charles acena na mesa de um café em frente ao cinema.',
    dica: 'Quando algo te surpreender, até fora do cinema, experimente dizer “I didn’t see that coming!”',
    tarefa: 'comentar o final de um filme'
  }, {
    id: 'cafe', assunto: 'Dia a dia', titulo: 'Vamos tomar um café?',
    convite: 'Descobri um café perto do parque. Vamos combinar um horário?',
    local: 'Charles segura uma xícara de café em uma cafeteria.',
    dica: '“Ten works for me” quer dizer que dez horas é um bom horário para você. Também dá para usar um dia da semana, como em “Friday works for me”.',
    tarefa: 'combinar um café em inglês'
  }, {
    id: 'viagem', assunto: 'Viagens', titulo: 'Janela ou corredor?',
    convite: 'Chegamos ao aeroporto. Eu vou fazer o papel do atendente. Onde você quer sentar?',
    local: 'Charles está no aeroporto com dois cartões de embarque e uma mala.',
    dica: 'Em “aisle”, o S fica em silêncio. Ouça a pergunta de novo e repare no som da palavra.',
    tarefa: 'escolher seu lugar no avião'
  }
];

// Cada gravação usa o índice da frase como nome. As respostas curtas são exemplos, sem pontuação.
const falas = [
  ['Wow! I didn’t see that coming! Did you guess the ending?', 'Nossa, eu não esperava por essa! Você adivinhou o final?'],
  ['I had no idea.', 'Eu não fazia ideia.'],
  ['I knew it!', 'Eu já sabia!'],
  ['Are you free for coffee tomorrow?', 'Você está livre para tomar um café amanhã?'],
  ['What time were you thinking?', 'Que horas você tinha em mente?'],
  ['How about Friday instead?', 'Que tal sexta em vez de amanhã?'],
  ['Would you like a window seat or an aisle seat?', 'Você prefere um assento na janela ou no corredor?'],
  ['A window seat, please.', 'Na janela, por favor.'],
  ['An aisle seat, please.', 'No corredor, por favor.'],
  ['Me neither. What a surprise! Would you watch it again?', 'Eu também não. Que surpresa! Você assistiria de novo?'],
  ['Really? What gave it away?', 'É mesmo? O que entregou o final?'],
  ['How about ten? There’s a lovely café near the park.', 'Que tal às dez? Tem um café bem gostoso perto do parque.'],
  ['Friday sounds good. Shall we meet at the usual place?', 'Sexta está ótimo. Vamos nos encontrar no lugar de sempre?'],
  ['Of course. Would you like to sit near the front?', 'Claro. Você gostaria de se sentar mais à frente?'],
  ['Certainly. Are you travelling alone?', 'Claro. Você está viajando sozinha?'],
  ['Yes, I’d love to watch it again.', 'Sim, adoraria assistir de novo.'],
  ['The look on his face.', 'A expressão no rosto dele.'],
  ['Ten works for me.', 'Às dez está bom para mim.'],
  ['Yes, see you there!', 'Sim, nos vemos lá!'],
  ['Near the front would be great.', 'Mais à frente seria ótimo.'],
  ['No, I’m with a friend.', 'Não, estou com uma amiga.']
];

// Amplitude de cada trecho de áudio, usada pela barra de reprodução.
const ondas = [
  [5,6,11,20,26,18,16,12,7,5,5,5,5,21,34,32,24,22,12,15,8,23,21,23,24,9,18,25,22,16,11,6,4,4,4,4,5,17,27,15,24,21,18,25,12,10,18,19,14,16,15,10,5,5,5,5],
  [4,5,4,5,5,5,14,24,31,34,32,28,24,20,19,22,21,17,11,10,9,13,15,17,19,23,22,21,21,20,21,20,20,18,14,10,9,8,17,22,22,21,18,17,14,11,10,10,8,7,5,5,4,4,5,4],
  [6,6,6,5,5,5,25,29,32,34,34,34,31,31,33,32,29,28,23,21,22,24,25,27,27,28,27,32,30,29,28,28,25,28,24,21,21,18,16,12,9,6,7,10,10,12,14,13,9,7,6,6,5,5,5,5],
  [4,5,5,21,34,33,34,34,28,20,17,21,24,25,25,25,19,9,10,10,26,29,25,20,18,19,15,8,10,25,13,7,14,12,19,18,9,8,22,21,17,9,18,20,18,18,16,15,15,17,12,6,6,5,4,4],
  [4,5,5,5,11,15,21,24,26,28,26,12,6,5,6,9,14,13,23,34,33,30,26,24,23,25,28,26,26,28,28,24,20,16,15,18,26,30,20,8,19,30,29,27,14,16,24,21,13,11,10,9,6,5,5,4],
  [5,5,5,5,6,14,28,32,28,29,33,34,17,28,30,29,28,23,8,8,7,8,18,27,31,26,25,26,26,16,19,23,21,20,19,19,21,20,19,11,12,7,6,21,21,19,17,12,9,7,8,7,5,5,5,5],
  [4,4,5,14,26,25,16,22,23,22,21,21,25,29,28,15,21,23,18,26,24,21,32,25,12,17,26,18,10,8,10,8,6,5,5,26,34,34,25,10,25,23,22,20,16,12,10,16,19,14,6,9,7,6,5,5],
  [5,5,5,5,5,18,24,25,22,19,18,25,34,28,27,28,29,27,24,32,28,26,22,20,13,11,10,10,23,22,19,13,7,6,6,11,19,21,20,21,21,20,20,21,19,21,20,18,16,13,9,7,6,5,5,4],
  [5,5,5,5,7,28,31,29,15,8,15,34,33,34,31,29,25,21,19,15,12,12,10,21,22,18,15,7,6,8,9,7,6,6,6,6,6,13,16,29,29,22,17,14,12,13,13,9,9,10,8,7,5,5,5,5],
  [6,5,5,5,15,27,25,29,33,28,34,24,12,6,5,5,5,13,32,34,28,10,26,22,33,23,18,14,7,6,5,5,5,5,5,5,5,5,5,5,5,19,22,19,21,28,13,22,24,27,27,24,18,7,5,5],
  [5,5,5,5,8,18,25,33,34,25,20,16,10,7,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,6,7,8,19,24,19,8,20,32,27,15,23,24,28,26,29,27,28,25,16,8,5,5,5,4],
  [5,5,7,26,30,26,34,12,10,31,27,17,12,6,5,5,5,5,4,4,5,5,5,5,5,5,5,5,5,5,22,23,27,25,31,23,27,23,10,23,24,11,21,18,18,21,19,17,9,30,27,15,9,7,5,4],
  [5,7,22,34,28,29,16,19,27,21,10,30,34,27,10,6,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,13,29,27,28,26,30,18,31,26,23,23,27,27,22,33,23,18,28,28,20,8,8,7,4],
  [5,5,9,24,10,13,29,26,26,15,10,9,8,7,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,6,27,24,28,29,34,15,26,10,32,29,24,34,29,23,16,31,26,20,9,8,6,5],
  [5,5,5,8,10,18,32,23,20,24,21,20,15,6,5,5,5,5,5,5,5,5,5,5,5,5,4,5,5,5,5,5,5,5,5,5,5,24,27,24,18,12,32,34,23,29,24,28,30,31,28,22,15,5,5,4],
  [4,5,5,5,9,22,29,26,19,8,7,7,7,6,5,5,5,5,5,5,5,5,5,8,18,26,22,20,24,26,31,34,26,8,9,23,21,25,30,27,11,15,21,22,20,10,21,21,18,15,13,7,5,5,5,4],
  [4,5,5,5,5,6,16,28,25,25,25,26,33,34,28,14,6,11,8,6,6,5,5,5,5,6,9,28,31,28,23,21,22,21,9,9,8,7,7,18,30,30,28,27,20,13,10,7,7,8,7,7,6,5,5,5],
  [5,5,5,5,6,8,10,21,30,30,29,29,25,21,20,16,8,6,6,6,6,5,5,5,5,5,5,5,5,14,20,24,31,34,33,26,12,15,11,9,14,30,27,24,26,27,25,19,12,11,9,6,5,4,5,4],
  [5,5,5,5,5,5,6,15,26,32,30,30,20,13,8,8,7,7,7,7,6,6,6,5,5,5,5,6,6,7,7,7,8,24,28,26,27,29,26,15,25,34,34,30,28,25,21,18,12,8,6,6,6,5,5,5],
  [4,4,4,5,5,9,15,20,24,28,30,30,25,20,25,10,7,11,29,27,23,18,12,9,5,5,6,6,5,5,4,5,5,5,14,22,13,9,22,21,13,15,28,34,31,23,16,8,6,8,7,7,6,5,5,4],
  [5,5,5,5,5,6,18,25,28,29,29,31,27,20,12,6,5,5,5,5,5,5,5,5,5,5,5,5,5,21,26,20,24,31,29,12,12,28,12,9,22,34,29,27,21,17,15,11,8,7,6,5,5,5,5,4],
  [7,6,6,24,31,31,34,21,18,18,10,24,24,23,16,8,6,6,7,26,21,31,34,31,27,25,15,18,30,21,16,32,27,21,11,6,5,5,5,5,5,5,5,6,28,26,19,28,23,20,21,14,8,6,5,5],
  [5,6,6,17,30,19,29,20,24,9,28,31,27,28,19,19,31,9,12,28,23,25,22,16,13,8,6,5,5,5,5,5,5,5,4,5,5,5,5,5,9,22,18,29,31,34,11,28,28,25,27,27,11,5,4,4],
  [5,5,5,18,28,26,32,34,21,33,32,28,10,31,34,26,23,16,9,6,6,5,5,5,5,5,6,9,30,20,31,31,32,32,27,32,27,10,33,25,29,30,28,30,32,29,28,27,21,8,30,34,24,7,6,5],
  [5,5,5,20,10,34,34,9,30,16,27,28,15,16,25,24,8,25,32,23,14,8,7,5,5,4,4,4,5,5,5,5,5,5,5,19,19,9,25,30,27,9,26,28,10,24,26,8,22,26,25,29,19,6,5,5],
  [5,5,6,28,24,34,32,31,9,28,24,10,29,34,31,11,23,26,15,17,16,11,6,6,5,5,5,5,5,5,5,5,5,5,10,22,29,27,33,31,31,25,8,24,18,14,29,31,33,30,32,30,22,7,6,5],
  [5,5,10,26,31,13,12,28,24,8,27,18,8,22,25,30,26,30,19,19,12,29,25,10,7,6,5,5,5,5,5,5,4,4,4,4,4,5,4,4,5,4,13,21,21,25,30,24,18,34,26,14,8,6,4,4]
];
