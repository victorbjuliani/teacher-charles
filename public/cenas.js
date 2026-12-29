export const habilidades = [
  { id: 'combinar', titulo: 'Combinar horários', grupo: 'Dia a dia', descritor: 'Confirmar um convite e acertar outro horário quando o plano muda.' },
  { id: 'comprar', titulo: 'Pedir e comprar', grupo: 'Dia a dia', descritor: 'Fazer um pedido, conferir o valor ou a quantidade e corrigir diferenças.' },
  { id: 'transporte', titulo: 'Usar transporte', grupo: 'Viagens', descritor: 'Pedir um lugar ou uma direção e confirmar o que fazer se algo mudar.' },
  { id: 'reservas', titulo: 'Fazer uma reserva', grupo: 'Viagens', descritor: 'Conferir os dados de uma reserva e combinar uma alternativa se preciso.' },
  { id: 'problemas', titulo: 'Resolver um problema', grupo: 'Outras conversas', descritor: 'Explicar um problema, pedir ajuda e confirmar o próximo passo.' },
  { id: 'conversar', titulo: 'Conversar por prazer', grupo: 'Outras conversas', descritor: 'Contar uma experiência ou dar uma opinião que ajude a conversa a continuar.' }
].map(habilidade => ({ ...habilidade, fonte: 'Core Inventory (pp. 2 e 3) e CEFR (pp. 72 a 79 e 89)' }));

const fala = (en, pt) => ({ en, pt });
const pergunta = (pergunta, opcoes, correta) => ({ pergunta, opcoes, correta });
const colecao = (habilidade, itens) => itens.map(item => ({
  ...item, habilidade: habilidade.id, versao: 1,
  descritor: habilidade.descritor, fonte: habilidade.fonte,
  tarefas: { abertura: item.tarefas[0], virada: item.tarefas[1], confirmacao: item.tarefas[2] },
  criterios: { abertura: item.criterios[0], virada: item.criterios[1], confirmacao: item.criterios[2] }
}));

export const cenas = [
  ...colecao(habilidades[0], [
    {
      id: 'cafe', encontro: true, oferta: ['abertura', 'virada'], tipo: 'base', arte: 'cafe', titulo: 'Vamos tomar um café?',
      objetivo: 'Combine um café com Charles.', papel: 'Charles, seu amigo',
      abertura: fala('Are you free for coffee on Friday at ten?', 'Você está livre para tomar um café na sexta às dez?'),
      virada: fala('I have a call at ten now. Could we meet at eleven instead?', 'Surgiu uma ligação às dez. Podemos nos encontrar às onze?'),
      confirmacao: fala("Eleven works for me too. When are we meeting?", 'Onze também dá para mim. Quando vamos nos encontrar?'),
      escuta: pergunta('Quando Charles propõe o café?', ['Quinta às dez', 'Sexta às dez', 'Sexta às onze'], 1),
      tarefas: ['Diga se você pode encontrar Charles no horário que ele propôs.', 'Responda à nova proposta de horário.', 'Confirme o dia e a hora do encontro.'],
      pista: 'Você pode começar com “I can meet” e completar com o combinado.', exemplo: fala('I can meet on Friday at ten.', 'Posso me encontrar com você na sexta às dez.'),
      desfecho: 'Você marcou o café para sexta às onze.',
      criterios: [/(?:(?:i can (?:meet|do)|i'm free) (?:on )?friday at (?:ten|10(?::00)?)(?: o'clock)?|(?:on )?friday at (?:ten|10(?::00)?)(?: o'clock)? (?:works? for me|is (?:fine|good|great|perfect)))/,
        /(?:(?:eleven|11(?::00)?)(?: o'clock)? (?:works? for me|is (?:fine|good|great))|i can (?:meet|make it) at (?:eleven|11(?::00)?)(?: o'clock)?|let's make it (?:eleven|11(?::00)?))/,
        /(?:(?:see you|let's meet|we(?:'ll| will) meet) (?:on )?friday at (?:eleven|11(?::00)?)(?: o'clock)?|friday at (?:eleven|11(?::00)?)(?: o'clock)?)(?: then)?/]
    },
    {
      id: 'caminhada', encontro: true, oferta: ['abertura', 'virada'], tipo: 'mudanca', arte: 'charles', titulo: 'Caminhada no parque',
      objetivo: 'Combine um ponto de encontro coberto antes de caminhar com uma amiga.', papel: 'Amiga',
      abertura: fala('Shall we walk in the park on Saturday?', 'Vamos caminhar no parque no sábado?'),
      virada: fala("It's going to rain. How about we meet inside the station?", 'Vai chover. Que tal nos encontrarmos dentro da estação?'),
      confirmacao: fala("Great. When and where should I look for you?", 'Ótimo. Quando e onde devo procurar você?'),
      escuta: pergunta('Em que dia ela quer caminhar?', ['Sábado', 'Domingo', 'Segunda'], 0),
      tarefas: ['Diga se você pode ir no dia que ela sugeriu.', 'Diga se o novo lugar serve para você.', 'Confirme onde e em que dia vocês vão se encontrar.'],
      pista: 'Você pode começar com “Let’s meet” e dizer o lugar do encontro.', exemplo: fala('Saturday works for me.', 'Sábado dá para mim.'),
      desfecho: 'Você combinou o encontro dentro da estação no sábado.',
      criterios: [/(?:saturday (?:works? for me|is (?:fine|good|great))|i(?:'m| am) free (?:on )?saturday|i can (?:go|walk|meet) (?:on )?saturday)/, /(?:(?:inside the station) (?:works? for me|is (?:fine|good|great))|(?:i can|let's|we can) meet inside the station)/, /(?:(?:see you|let's meet|we(?:'ll| will) meet) inside the station (?:on )?saturday|inside the station (?:on )?saturday|(?:on )?saturday inside the station)/]
    },
    {
      id: 'visita-museu', encontro: true, oferta: ['abertura', 'virada'], tipo: 'transferencia', arte: 'viagem', titulo: 'Uma visita ao museu',
      objetivo: 'Combine com seu amigo quando vocês vão ao museu.', papel: 'Amigo de viagem',
      abertura: fala('Would you like to go to the museum on Sunday morning?', 'Você quer ir ao museu no domingo de manhã?'),
      virada: fala("It doesn't open until noon. Can you meet at twelve thirty?", 'Ele só abre ao meio-dia. Você pode me encontrar às doze e meia?'),
      confirmacao: fala("I'll be outside the museum. Remind me of the day and time?", 'Vou estar na frente do museu. Me lembra o dia e a hora?'),
      escuta: pergunta('Para quando ele sugere a visita?', ['Sábado à tarde', 'Domingo à noite', 'Domingo de manhã'], 2),
      tarefas: ['Diga se você pode ir ao museu quando ele sugeriu.', 'Diga se você pode no novo horário.', 'Confirme o dia e a hora da visita.'],
      pista: 'Use “at” antes da hora quando for confirmar o encontro.', exemplo: fala('I can go on Sunday morning.', 'Posso ir no domingo de manhã.'),
      desfecho: 'Você marcou a visita para domingo às doze e meia.',
      criterios: [/(?:i can (?:go|meet) (?:on )?sunday morning|sunday morning (?:works? for me|is (?:fine|good|great)))/, /(?:(?:twelve thirty|12:30|half past twelve) (?:works? for me|is (?:fine|good|great))|i can meet at (?:twelve thirty|12:30|half past twelve))/, /(?:(?:see you |we'll meet |let's meet )?(?:on )?sunday at (?:twelve thirty|12:30|half past twelve)|(?:twelve thirty|12:30|half past twelve) on sunday)/]
    },
    {
      id: 'video-chamada', encontro: true, oferta: ['abertura', 'virada'], tipo: 'reserva', arte: 'charles', titulo: 'Uma chamada com sua amiga',
      objetivo: 'Combine uma chamada de vídeo com sua amiga para depois do trabalho.', papel: 'Amiga que mora longe',
      abertura: fala('Do you have time for a video call on Tuesday?', 'Você tem tempo para uma chamada de vídeo na terça?'),
      virada: fala("I'm at work until six. Could we call at seven in the evening?", 'Estou no trabalho até as seis. Podemos falar às sete da noite?'),
      confirmacao: fala("I'll send a link. When should I call?", 'Vou mandar um link. Que dia e que horas eu ligo?'),
      escuta: pergunta('Que dia ela sugere para a chamada?', ['Quarta', 'Terça', 'Quinta'], 1),
      tarefas: ['Diga se você tem tempo para uma chamada no dia sugerido.', 'Diga se pode falar na hora que ela ofereceu.', 'Confirme o dia e a hora da chamada.'],
      pista: '“In the evening” e “p.m.” situam a hora depois do meio-dia.', exemplo: fala('I can talk on Tuesday.', 'Posso falar na terça.'),
      desfecho: 'A chamada ficou para terça às sete da noite.',
      criterios: [/(?:i can (?:talk|speak|call) (?:on )?tuesday|tuesday (?:works? for me|is (?:fine|good|great)))/, /(?:(?:seven|7(?::00)?) (?:in the evening|pm) (?:works? for me|is (?:fine|good|great))|i can (?:talk|speak|call) at (?:seven|7(?::00)?) (?:pm|in the evening))/, /(?:(?:call me |let's talk )?(?:on )?tuesday at (?:seven|7(?::00)?) (?:pm|in the evening)|(?:seven|7(?::00)?) (?:pm|in the evening) on tuesday)/]
    }
  ]),
  ...colecao(habilidades[1], [
    {
      id: 'cha-padaria', oferta: ['virada'], tipo: 'base', arte: 'cafe', titulo: 'Chá para levar',
      objetivo: 'Peça um chá preto para levar e confirme o que vai pagar.', papel: 'Atendente da padaria',
      abertura: fala('We have black tea and mint tea today. What can I get you?', 'Hoje temos chá preto e chá de hortelã. O que você vai querer?'),
      virada: fala("We've run out of large cups. Can I get you a small one?", 'Acabaram os copos grandes. Pode ser um pequeno?'),
      confirmacao: fala("That's three pounds for a small black tea to go. Is that right?", 'São três libras pelo chá preto pequeno para levar. Está certo?'),
      escuta: pergunta('Que chás estão disponíveis?', ['Preto e de hortelã', 'Verde e de camomila', 'Preto e de limão'], 0),
      tarefas: ['Peça chá preto para levar.', 'Diga se o copo disponível serve.', 'Confira o tipo de chá, o tamanho e o valor.'],
      pista: 'Para levar, você pode dizer “to go” ou “to take away”.', exemplo: fala("I'd like a black tea to go.", 'Eu gostaria de um chá preto para levar.'),
      desfecho: 'Você pediu um chá preto pequeno para levar por três libras.',
      criterios: [/(?:(?:i'd like|i want|(?:could|can) i have) )?(?:a )?black tea (?:to go|to take away)/, /(?:(?:i'll have|i can take|i'll take) (?:a |the )?small (?:one|cup)|(?:a )?small (?:one|cup) (?:is fine|works for me)|small is fine)/, /(?:(?:a )?small black tea (?:to go )?(?:for )?(?:(?:three|3) pounds|£ ?3)|(?:(?:three|3) pounds|£ ?3) for (?:a )?small black tea(?: to go)?)/]
    },
    {
      id: 'fruta-feira', tipo: 'mudanca', arte: 'charles', titulo: 'Maçãs na feira',
      objetivo: 'Compre duas maçãs e resolva uma diferença na quantidade.', papel: 'Feirante',
      abertura: fala('The apples are a pound each. How many would you like?', 'As maçãs custam uma libra cada. Quantas você quer?'),
      virada: fala("Here you go. I've put three apples in the bag.", 'Aqui está. Coloquei três maçãs na sacola.'),
      confirmacao: fala("I've taken one out. How many are you paying for?", 'Tirei uma. Você está levando quantas?'),
      escuta: pergunta('Quanto custa cada maçã?', ['Duas libras', 'Três libras', 'Uma libra'], 2),
      tarefas: ['Peça duas maçãs.', 'Confira a quantidade na sacola e corrija o pedido se precisar.', 'Diga quantas maçãs vai levar.'],
      pista: '“Only” ajuda a deixar claro que você quer só duas.', exemplo: fala("I'd like two apples.", 'Eu gostaria de duas maçãs.'),
      desfecho: 'A feirante tirou uma maçã da sacola. Você ficou com duas.',
      criterios: [/(?:(?:i'd like |i want |(?:can|could) i have )?(?:two|2) apples|two|2)/, /(?:(?:no )?(?:(?:i (?:asked for|said|want|only wanted)|i'd like) (?:only |just )?(?:two|2)(?: apples)?|(?:only|just) (?:two|2)(?: apples)?|(?:can|could) you take one (?:apple )?out)|no (?:two|2)(?: apples)?)/, /(?:i'm paying for |i'll take )?(?:two|2)(?: apples)?/]
    },
    {
      id: 'sanduba', tipo: 'transferencia', arte: 'cafe', titulo: 'Almoço sem queijo',
      objetivo: 'Peça um sanduíche de frango e deixe claro que precisa vir sem queijo.', papel: 'Atendente da lanchonete',
      abertura: fala('We have a chicken sandwich or a tuna sandwich. What would you like?', 'Temos sanduíche de frango ou de atum. O que você quer?'),
      virada: fala('The chicken sandwich comes with cheese. Is that all right?', 'O sanduíche de frango vem com queijo. Tudo bem?'),
      confirmacao: fala("The kitchen can leave the cheese out. Can you check the order?", 'A cozinha pode tirar o queijo. Pode conferir o pedido?'),
      escuta: pergunta('Quais são as opções de sanduíche?', ['Queijo e presunto', 'Frango e atum', 'Frango e ovo'], 1),
      tarefas: ['Peça o sanduíche de frango.', 'Se o sanduíche vier diferente do que você pediu, diga o que a cozinha precisa mudar.', 'Confirme que o sanduíche é de frango e vem sem queijo.'],
      pista: '“Without cheese” quer dizer “sem queijo”.', exemplo: fala("I'd like a chicken sandwich.", 'Eu gostaria de um sanduíche de frango.'),
      desfecho: 'O pedido ficou como sanduíche de frango sem queijo.',
      criterios: [/(?:(?:i'd like|i want|i'll (?:have|take)|(?:can|could) i have) )?(?:a |the )?chicken sandwich/, /(?:(?:no|without) cheese(?: on (?:the |my )?chicken sandwich)?|(?:no )?(?:can|could) you (?:leave (?:out the cheese|the cheese out)|take (?:out the cheese|the cheese out))|(?:i'd like|i want|(?:could|can) i have) (?:it |the chicken sandwich )?without cheese)/, /(?:(?:a |the )?chicken sandwich (?:without|with no) cheese|(?:a |the )?chicken sandwich no cheese)/]
    },
    {
      id: 'cachecol', oferta: ['abertura', 'virada'], tipo: 'reserva', arte: 'charles', titulo: 'Um cachecol de presente',
      objetivo: 'Escolha um cachecol e confira o preço da cor disponível.', papel: 'Vendedora da loja',
      abertura: fala('This blue scarf is fifteen pounds. Would you like the blue one?', 'Este cachecol azul custa quinze libras. Você quer o azul?'),
      virada: fala("Sorry, that blue scarf is on hold. The green one is the same price. Would you take it?", 'O azul está reservado. O verde custa o mesmo. Você quer levar?'),
      confirmacao: fala('Could you check the colour and price before I wrap it?', 'Pode conferir a cor e o preço antes de eu embrulhar?'),
      escuta: pergunta('Quanto custa o cachecol azul?', ['Vinte libras', 'Dez libras', 'Quinze libras'], 2),
      tarefas: ['Diga se você quer o cachecol que ela mostrou.', 'Responda à oferta da vendedora.', 'Confira a nova cor e o preço.'],
      pista: 'Para confirmar a compra, você pode começar com “I’ll take” e dizer a cor e o preço.', exemplo: fala("I'll take the blue scarf.", 'Vou levar o cachecol azul.'),
      desfecho: 'Você escolheu o cachecol verde, que também custa quinze libras.',
      criterios: [/(?:(?:i'll take|i'd like|i want|(?:can|could) i have) )?(?:the |a )?blue (?:one|scarf)/, /(?:(?:i'll take|i'd like|i want|(?:can|could) i have) (?:the |a )?green (?:one|scarf)|(?:the )?green (?:one|scarf) (?:works for me|is fine)|(?:the )?green (?:one|scarf)(?: instead)?)/, /(?:(?:the |a )?green (?:one|scarf) (?:for )?(?:(?:fifteen|15) pounds|£ ?15)|(?:(?:fifteen|15) pounds|£ ?15) for (?:the |a )?green (?:one|scarf))/]
    }
  ]),
  ...colecao(habilidades[2], [
    {
      id: 'aeroporto', oferta: ['virada'], tipo: 'base', arte: 'viagem', titulo: 'Janela ou corredor?',
      objetivo: 'Peça um assento no corredor e confirme o lugar que conseguir.', papel: 'Atendente do aeroporto',
      abertura: fala('I have a window seat in the back. Would you like that seat?', 'Tenho um assento na janela, lá atrás. Quer esse lugar?'),
      virada: fala('I can offer you an aisle seat, but only near the front. Would that work?', 'Tenho um lugar no corredor, mas só perto da frente. Pode ser?'),
      confirmacao: fala("I'll put it on your boarding pass. What seat are you taking?", 'Vou colocar no cartão de embarque. Qual lugar você vai levar?'),
      escuta: pergunta('Qual lugar o atendente oferece primeiro?', ['Corredor, mais à frente', 'Janela, lá atrás', 'Janela, mais à frente'], 1),
      tarefas: ['Peça um lugar no corredor.', 'Diga se o lugar oferecido serve para você.', 'Confirme o lado e a posição do assento.'],
      pista: '“Aisle” quer dizer corredor. Ao confirmar, diga também em que parte do avião fica o assento.', exemplo: fala('Could I have an aisle seat?', 'Posso ficar com um lugar no corredor?'),
      desfecho: 'Você conseguiu um assento no corredor, mais à frente.',
      criterios: [/(?:an aisle|(?:no )?(?:(?:could|can|may) i (?:have|get) |i'd (?:like|prefer) |i (?:want|prefer) |is there |do you have )?(?:an )?aisle seat(?: instead)?|(?:no )?(?:can|could|may) i sit (?:in|on) the aisle(?: instead)?|(?:can|could) i have a seat (?:in|on) the aisle(?: instead)?)/,
        /(?:(?:an |the )?aisle seat (?:(?:near|at|towards?) (?:the )?front|up front) (?:works for me|is (?:fine|good|great))|(?:i'll take|i'd like|i can take) (?:an |the )?aisle seat (?:(?:near|at|towards?) (?:the )?front|up front)|(?:the front|near the front|up front) (?:is fine|works for me))/,
        /(?:(?:i'll take |i'm taking )?(?:an |the )?aisle seat (?:(?:near|at|towards?) (?:the )?front|up front))/]
    },
    {
      id: 'trem-oxford', tipo: 'mudanca', arte: 'viagem', titulo: 'O trem mudou de plataforma',
      objetivo: 'Peça uma passagem para Oxford e confira de onde o trem vai sair.', papel: 'Atendente da estação',
      abertura: fala('The next train to Oxford leaves at nine. How can I help?', 'O próximo trem para Oxford sai às nove. Como posso ajudar?'),
      virada: fala('The train has moved to platform four. Did you catch the new platform?', 'O trem mudou para a plataforma quatro. Você ouviu a nova plataforma?'),
      confirmacao: fala('The signs still show the old platform. Which train are you taking and where will you go to catch it?', 'As placas ainda mostram a plataforma antiga. Para onde você vai e em qual plataforma vai embarcar?'),
      escuta: pergunta('A que horas sai o próximo trem para Oxford?', ['Oito', 'Dez', 'Nove'], 2),
      tarefas: ['Peça uma passagem de trem para Oxford.', 'Diga para qual plataforma o trem mudou.', 'Confirme o destino do trem e de onde ele vai sair.'],
      pista: '“Platform” é a área onde você espera o trem.', exemplo: fala("I'd like a ticket to Oxford.", 'Eu gostaria de uma passagem para Oxford.'),
      desfecho: 'Você descobriu que o trem para Oxford sai da plataforma quatro.',
      criterios: [/(?:(?:i'd like|i want|(?:can|could) i (?:have|get|buy)) )?(?:(?:a |one )?(?:train )?ticket to oxford)/, /(?:(?:(?:i heard|i'll go to|it's) )?platform )?(?:four|4)/, /(?:(?:the )?(?:train to )?oxford (?:train )?from platform (?:four|4)|platform (?:four|4) for (?:the train to )?oxford)/]
    },
    {
      id: 'onibus-centro', tipo: 'transferencia', arte: 'viagem', titulo: 'Ônibus para o centro',
      objetivo: 'Encontre o ônibus para o centro depois de uma mudança na rota.', papel: 'Funcionária do ponto de informações',
      abertura: fala('The number six usually goes to the city centre. Where are you going?', 'O seis costuma ir para o centro. Para onde você está indo?'),
      virada: fala("The number six isn't going there today. You'll need the number eight.", 'Hoje o seis não vai para lá. Você vai precisar pegar o oito.'),
      confirmacao: fala("It stops across the road. Which bus are you taking and where are you going?", 'Ele para do outro lado da rua. Qual ônibus você vai pegar e para onde vai?'),
      escuta: pergunta('Qual ônibus costuma ir para o centro?', ['O seis', 'O oito', 'O dez'], 0),
      tarefas: ['Diga que quer ir para o centro.', 'Diga qual ônibus você vai pegar.', 'Confirme o número do ônibus e para onde você vai.'],
      pista: 'No inglês americano, “downtown” também serve para o centro.', exemplo: fala("I'm going to the city centre.", 'Estou indo para o centro.'),
      desfecho: 'Você descobriu que hoje precisa pegar o ônibus oito para o centro.',
      criterios: [/(?:(?:i'm|i am) going|i (?:want|need) to go) (?:to (?:the )?city cent(?:re|er)|downtown)/, /(?:(?:i'll take|i'll catch|i need) (?:the )?(?:bus (?:number )?|number )?(?:eight|8)|(?:bus (?:number )?|number )?(?:eight|8))/, /(?:(?:i'll (?:take|catch) )?(?:the )?(?:bus (?:number )?|number )(?:eight|8) (?:to (?:the )?city cent(?:re|er)|downtown))/]
    },
    {
      id: 'metro-a-pe', tipo: 'reserva', arte: 'viagem', titulo: 'A caminho do metrô',
      objetivo: 'Peça o caminho para o metrô e confirme qual rua seguir.', papel: 'Pessoa que mora no bairro',
      abertura: fala("This station is closed today. Do you need another underground station?", 'Esta estação está fechada hoje. Você precisa de outra estação de metrô?'),
      virada: fala('The nearest one is on King Street. Walk straight ahead and turn left there.', 'A mais próxima fica na King Street. Vá em frente e vire à esquerda nessa rua.'),
      confirmacao: fala('Before you go, which way will you turn at King Street?', 'Antes de você ir, para que lado vai virar na King Street?'),
      escuta: pergunta('O que aconteceu com esta estação?', ['Mudou de nome', 'Fica fechada hoje', 'Abre mais tarde'], 1),
      tarefas: ['Peça a localização de outra estação de metrô.', 'Diga que entendeu onde fica a estação.', 'Confirme em que rua você vai virar e para que lado.'],
      pista: 'Em Londres, é comum ouvir “underground” ou “tube” para metrô.', exemplo: fala('Where is the nearest underground station?', 'Onde fica a estação de metrô mais próxima?'),
      desfecho: 'Você conseguiu o caminho. Vai virar à esquerda na King Street.',
      criterios: [/(?:(?:where(?:'s| is)|can you show me) (?:the nearest|another) (?:underground|tube|subway) station|(?:i need|i'm looking for) (?:another|the nearest) (?:underground|tube|subway) station)/, /(?:(?:it(?:'s| is) on|the station is on|i need to go to) king street|king street)/, /(?:(?:i'll |i will )?turn left (?:at|on|onto) king street|left (?:at|on|onto) king street)/]
    }
  ]),
  ...colecao(habilidades[3], [
    {
      id: 'hotel', encontro: true, oferta: ['virada'], tipo: 'base', arte: 'viagem', titulo: 'Chegada ao hotel',
      objetivo: 'Confirme sua reserva em nome de Ana Lima e combine quando pegar a chave.', papel: 'Recepcionista do hotel',
      abertura: fala('Welcome. Check-in normally starts at two. Do you have a reservation?', 'Bem-vinda. A entrada costuma ser a partir das duas. Você tem reserva?'),
      virada: fala('I found your reservation. The room will be ready at three. Can you collect the key then?', 'Achei sua reserva. O quarto estará pronto às três. Você pode pegar a chave nesse horário?'),
      confirmacao: fala("You can leave your bag here. Tell me when you'll come back and what you'll collect.", 'Você pode deixar a mala aqui. Me diga a que horas você volta e o que vai buscar.'),
      escuta: pergunta('Quando costuma começar a entrada no hotel?', ['Três horas', 'Quatro horas', 'Duas horas'], 2),
      tarefas: ['Diga que a reserva está no nome de Ana Lima.', 'Diga se pode voltar na hora que a recepcionista ofereceu.', 'Confirme que horas você vai voltar e o que vai buscar.'],
      pista: 'Você pode começar com “I have a reservation”.', exemplo: fala('I have a reservation under Ana Lima.', 'Tenho uma reserva no nome de Ana Lima.'),
      desfecho: 'Você confirmou sua reserva e vai buscar a chave às três.',
      criterios: [/(?:(?:i have|there's) a (?:reservation|booking) (?:under|for)|(?:the |my )?(?:reservation|booking) (?:is )?(?:under|for)) ana lima/, /(?:(?:i can|i'll) (?:come back|return) at (?:three|3)|(?:three|3) (?:works for me|is fine))/, /(?:(?:i'll |i will )?(?:collect|pick up|get) (?:the|my) key at (?:three|3)|(?:the|my) key at (?:three|3))/]
    },
    {
      id: 'mesa-restaurante', oferta: ['virada'], tipo: 'mudanca', arte: 'cafe', titulo: 'Uma mesa para duas',
      objetivo: 'Confirme a reserva para duas pessoas e combine onde vocês vão sentar.', papel: 'Pessoa que recebe no restaurante',
      abertura: fala('Good evening. We have a few reservations at seven. How many people are in your party?', 'Boa noite. Temos algumas reservas às sete. Quantas pessoas são na sua mesa?'),
      virada: fala('Your table outside is wet. I have a table inside at the same time. Is that all right?', 'Sua mesa de fora está molhada. Tenho uma mesa dentro, no mesmo horário. Tudo bem?'),
      confirmacao: fala('Could you check the number of people and whether the table is inside or outside?', 'Pode conferir quantas pessoas são e se a mesa é dentro ou fora?'),
      escuta: pergunta('Que horário aparece nas reservas?', ['Sete', 'Oito', 'Seis'], 0),
      tarefas: ['Informe que sua reserva é para duas pessoas.', 'Diga se a nova mesa serve para vocês.', 'Confira para quantas pessoas é a mesa e se fica dentro ou fora.'],
      pista: '“A table for two” é a forma comum de pedir uma mesa para duas pessoas.', exemplo: fala('I have a reservation for two.', 'Tenho uma reserva para duas pessoas.'),
      desfecho: 'A reserva ficou em uma mesa para duas, dentro do restaurante.',
      criterios: [/(?:(?:i have|we have) (?:a )?(?:reservation|booking) for (?:two|2)(?: people)?|(?:a )?table for (?:two|2)|(?:it's|we're) (?:for )?(?:two|2)(?: people)?|(?:two|2)(?: people)?)/, /(?:(?:i'll take|we'll take|i'd like|we can take) (?:the|a) table inside|(?:the table )?inside (?:works for (?:me|us)|is fine))/, /(?:(?:a |the )?table (?:for (?:two|2)(?: people)? inside|inside for (?:two|2)(?: people)?)|(?:two|2)(?: people)? inside)/]
    },
    {
      id: 'passeio-barco', tipo: 'transferencia', arte: 'viagem', titulo: 'Passeio de barco',
      objetivo: 'Confirme a reserva do passeio e descubra onde embarcar.', papel: 'Atendente do passeio',
      abertura: fala("The river tour starts at ten. Are you booked for that tour?", 'O passeio pelo rio começa às dez. Você está inscrita nesse passeio?'),
      virada: fala("Pier two is closed. We're leaving from pier three instead.", 'O píer dois está fechado. Vamos sair do píer três.'),
      confirmacao: fala("The time hasn't changed. Could you check the departure time and the pier?", 'O horário é o mesmo. Pode conferir a hora de saída e o píer?'),
      escuta: pergunta('Que horas começa o passeio?', ['Nove', 'Dez', 'Onze'], 1),
      tarefas: ['Informe que tem reserva e diga o horário do seu passeio.', 'Diga para qual píer você vai.', 'Confirme a hora de saída e o píer.'],
      pista: '“Leaving from” apresenta o lugar de onde sai o barco.', exemplo: fala("I'm booked on the ten o'clock tour.", 'Tenho reserva no passeio das dez.'),
      desfecho: 'Você confirmou o passeio das dez com saída do píer três.',
      criterios: [/(?:(?:i'm|i am) booked (?:on|for) the (?:ten|10)(?: o'clock)? tour|i have a (?:booking|reservation) (?:at (?:ten|10)|for the (?:ten|10) tour))/, /(?:(?:(?:i'll go|i need to go) to |(?:it's|it is) leaving from )?pier )?(?:three|3)/, /(?:(?:we leave from )?pier (?:three|3) at (?:ten|10)(?: o'clock)?|(?:ten|10)(?: o'clock)? (?:from|at) pier (?:three|3))/]
    },
    {
      id: 'biblioteca', oferta: ['virada'], tipo: 'reserva', arte: 'charles', titulo: 'Buscar um livro',
      objetivo: 'Confirme o nome da reserva e descubra onde retirar o livro.', papel: 'Bibliotecária',
      abertura: fala("You're at the returns desk. What name is the book on hold under?", 'Você está no balcão de devolução. Em nome de quem está o livro reservado?'),
      virada: fala("I found it. It's at the information desk upstairs. Can you collect it there?", 'Achei. Está no balcão de informações no andar de cima. Você pode buscar lá?'),
      confirmacao: fala('Where are you going to collect the book?', 'Em que balcão você vai buscar o livro?'),
      escuta: pergunta('Em que balcão você está agora?', ['Informações', 'Devolução', 'Retirada'], 1),
      tarefas: ['Diga que o livro está reservado no nome de Ana Lima.', 'Responda à proposta da bibliotecária.', 'Confirme o balcão e onde ele fica.'],
      pista: 'Você pode começar com “I’ll pick it up” e dizer onde vai buscar o livro.', exemplo: fala("It's on hold under Ana Lima.", 'Está reservado no nome de Ana Lima.'),
      desfecho: 'Você vai retirar o livro no balcão de informações do andar de cima.',
      criterios: [/(?:(?:it(?:'s| is)|the book is) on hold (?:under|for) |(?:under|for) )?ana lima/, /(?:(?:i can|i'll|i will) (?:go upstairs|(?:collect|pick up|get) (?:it|the book) upstairs))/, /(?:(?:i'll (?:collect it|pick it up) at |at )?(?:the )?information desk upstairs|upstairs at the information desk)/]
    }
  ]),
  ...colecao(habilidades[4], [
    {
      id: 'troca-blusa', oferta: ['virada'], tipo: 'base', arte: 'charles', titulo: 'Trocar uma blusa',
      objetivo: 'Troque uma blusa tamanho P que ficou pequena por um tamanho maior.', papel: 'Pessoa do caixa',
      abertura: fala('Exchanges are at this till. What is the problem with the blouse?', 'As trocas são neste caixa. Qual é o problema com a blusa?'),
      virada: fala("We're out of large, but I have a medium. Shall we exchange it for a medium?", 'O tamanho grande acabou, mas tenho o médio. Podemos trocar pelo médio?'),
      confirmacao: fala('Let me check the exchange. Which size are you taking?', 'Vou conferir a troca. Que tamanho você vai levar?'),
      escuta: pergunta('Onde é feita a troca?', ['Neste caixa', 'No provador', 'Na entrada'], 0),
      tarefas: ['Diga que a blusa está pequena demais.', 'Diga se aceita a troca que ele ofereceu.', 'Confirme o tamanho que você vai levar.'],
      pista: '“Too small” indica que ficou menor do que você precisa.', exemplo: fala('The blouse is too small.', 'A blusa ficou pequena demais.'),
      desfecho: 'Você trocou a blusa por uma de tamanho médio.',
      criterios: [/(?:(?:the |this |my )?blouse|it)(?: is|'s) too small/, /(?:(?:i'll take|i'd like|i can take) (?:a |the )?medium(?: one)?|(?:a )?medium (?:works for me|is fine))/, /(?:(?:i'm exchanging it|i'd like to exchange it|exchange it|i'll swap it) for (?:a |the )?(?:size )?medium|(?:a |the )?size medium|(?:a |the )?medium (?:one|blouse)|medium)/]
    },
    {
      id: 'bagagem-atrasada', oferta: ['virada'], tipo: 'mudanca', arte: 'viagem', titulo: 'A mala não chegou',
      objetivo: 'Comunique que sua mala não chegou e combine como recebê-la.', papel: 'Atendente de bagagem',
      abertura: fala('We had two late flights today. Are you missing a bag?', 'Tivemos dois voos atrasados hoje. Alguma mala sua não chegou?'),
      virada: fala("Your bag is still in London. We can deliver it to your hotel tomorrow. Is that okay?", 'Sua mala continua em Londres. Podemos entregar no seu hotel amanhã. Tudo bem?'),
      confirmacao: fala('Tell me where and when you want the bag delivered.', 'Me diga onde e quando você quer receber a mala.'),
      escuta: pergunta('Quantos voos atrasaram hoje?', ['Um', 'Dois', 'Três'], 1),
      tarefas: ['Diga que sua mala não chegou.', 'Diga se a proposta de entrega serve para você.', 'Confirme onde e quando você vai receber a mala.'],
      pista: '“Deliver” é entregar em um endereço.', exemplo: fala("My bag didn't arrive.", 'Minha mala não chegou.'),
      desfecho: 'Você combinou de receber a mala no hotel amanhã.',
      criterios: [/(?:(?:my|the) (?:bag|suitcase|luggage) (?:did(?:n't| not) arrive|has(?:n't| not) arrived|is missing)|i (?:can't|cannot) find my (?:bag|suitcase|luggage))/, /(?:(?:could|can) you deliver (?:it|the bag) to (?:my|the) hotel|please deliver (?:it|the bag) to (?:my|the) hotel|delivery to (?:my|the) hotel (?:works for me|is fine))/, /(?:(?:please )?(?:deliver (?:it|the bag) |delivery )?to (?:my|the) hotel tomorrow|tomorrow (?:at|to) (?:my|the) hotel|(?:at|in) (?:my|the) hotel tomorrow)/]
    },
    {
      id: 'chave-quarto', oferta: ['virada'], tipo: 'transferencia', arte: 'viagem', titulo: 'A chave do quarto falhou',
      objetivo: 'Explique que a chave não funciona e confirme onde você vai esperar.', papel: 'Recepcionista do hotel',
      abertura: fala('Reception is open all night. What can I help you with?', 'A recepção fica aberta a noite toda. Em que posso ajudar?'),
      virada: fala("The key reader may be broken. I can send someone up, but could you wait here at reception?", 'O leitor da chave pode estar quebrado. Posso mandar alguém lá, mas você pode esperar aqui na recepção?'),
      confirmacao: fala("I'll send a member of staff upstairs. Where will you wait?", 'Vou mandar alguém da equipe lá em cima. Onde você vai esperar?'),
      escuta: pergunta('Até quando a recepção fica aberta?', ['Até as dez', 'Até a meia-noite', 'A noite toda'], 2),
      tarefas: ['Diga que a chave do quarto não funciona.', 'Diga se pode esperar no lugar indicado.', 'Confirme onde você vai esperar.'],
      pista: '“It doesn’t work” serve para dizer que algo não funciona. Diga também o que deu problema.', exemplo: fala("My room key doesn't work.", 'A chave do meu quarto não funciona.'),
      desfecho: 'Um funcionário vai ao quarto e você vai esperar na recepção.',
      criterios: [/(?:(?:my|the) (?:room )?(?:key(?: card)?|keycard) (?:does(?:n't| not) work|is(?:n't| not) working)|i (?:can't|cannot) open (?:my|the) (?:room|door) with (?:my|the) (?:key|key card))/, /(?:i(?:'ll| will| can) wait (?:here|at reception|here at reception)|waiting at reception (?:works for me|is fine))/, /(?:(?:i(?:'ll| will) wait )?(?:here )?at reception|(?:i'll|i will) wait in the lobby|reception)/]
    },
    {
      id: 'cobranca-cafe', oferta: ['virada'], tipo: 'reserva', arte: 'cafe', titulo: 'Café cobrado duas vezes',
      objetivo: 'Explique a cobrança duplicada e confirme como receberá o dinheiro de volta.', papel: 'Pessoa do caixa',
      abertura: fala('I can check card payments from this morning. What seems to be the problem?', 'Posso conferir os pagamentos no cartão feitos hoje de manhã. O que aconteceu?'),
      virada: fala('I can see two charges for the coffee. Shall I refund one to your card?', 'Estou vendo duas cobranças do café. Posso estornar uma no seu cartão?'),
      confirmacao: fala('Could you confirm how many charges I should refund and how?', 'Pode confirmar quantas cobranças devo estornar e como?'),
      escuta: pergunta('De que período o caixa pode conferir os pagamentos?', ['Ontem à tarde', 'Hoje de manhã', 'Ontem à noite'], 1),
      tarefas: ['Diga que o café foi cobrado duas vezes.', 'Diga se a forma de estorno que ele ofereceu serve.', 'Confirme a quantidade de cobranças e como quer receber o estorno.'],
      pista: '“Charged twice” descreve uma cobrança feita duas vezes.', exemplo: fala('I was charged twice for the coffee.', 'Me cobraram o café duas vezes.'),
      desfecho: 'Você solicitou o estorno de uma cobrança no cartão.',
      criterios: [/(?:(?:i was|you) charged (?:me )?twice for (?:the |my )?coffee|(?:the |my )?coffee was charged twice|there are (?:two|2) charges for (?:the |my )?coffee)/, /(?:(?:can|could) you refund (?:it|one|one charge) to (?:my|the) card|refund (?:it|one|one charge) to (?:my|the) card|(?:a )?refund to (?:my|the) card (?:works for me|is fine))/, /(?:(?:refund )?(?:just |only )?(?:one|1) charge (?:back )?to (?:my|the) card|(?:a )?refund of (?:one|1) charge to (?:my|the) card)/]
    }
  ]),
  ...colecao(habilidades[5], [
    {
      id: 'cinema', tipo: 'base', arte: 'cinema', titulo: 'Que final foi esse?',
      objetivo: 'Comente o final do filme e diga se você assistiria de novo.', papel: 'Charles, um amigo que viu o filme',
      abertura: fala('Wow! I didn’t see that coming! Did you guess the ending?', 'Nossa, eu não esperava por essa! Você adivinhou o final?'),
      virada: fala('I wanted to talk about the ending, but someone here hasn’t seen it. What did you like about the film?', 'Queria falar do final, mas tem gente aqui que ainda não viu. Do que você gostou no filme?'),
      confirmacao: fala('I liked the music too. Would you watch the film again for the music?', 'Também gostei da música. Você assistiria ao filme de novo por causa da música?'),
      escuta: pergunta('Como Charles reagiu ao final?', ['Ficou surpreso', 'Já tinha adivinhado', 'Ficou entediado'], 0),
      tarefas: ['Na cena, você acabou de ver o filme. Diga se adivinhou o final ou se ele surpreendeu você.', 'Na cena, você gostou da música. Comente a trilha sem revelar o final.', 'Diga se veria o filme de novo e inclua a música na sua resposta.'],
      pista: 'Você pode explicar um motivo com “because” ou falar de algo com “for”.', exemplo: fala("I didn't expect that ending.", 'Eu não esperava aquele final.'),
      desfecho: 'Você comentou o final sem revelar o que aconteceu e usou a música para explicar se veria o filme de novo.',
      criterios: [/(?:(?:the|that) ending surprised me|i (?:was surprised by|did(?:n't| not) expect) (?:the|that) ending|i did(?:n't| not) (?:guess the ending|see that coming)|i guessed (?:it|the ending)|i saw (?:it|that) coming)/,
        /(?:i (?:liked|loved|enjoyed) (?:the )?(?:music|soundtrack)|(?:the )?(?:music|soundtrack) was (?:great|good|lovely))/,
        /(?:i (?:liked|loved|enjoyed) the (?:music|soundtrack) and i(?:'d| would) watch it again|i(?:'d| would) (?:watch|see) (?:it|the film) again (?:for|because of|because i (?:liked|loved)) the (?:music|soundtrack)|i (?:wouldn't|would not) watch it again even though i liked the (?:music|soundtrack))/]
    },
    {
      id: 'livro-clube', oferta: ['virada'], tipo: 'mudanca', arte: 'charles', titulo: 'Um livro para a viagem',
      objetivo: 'Converse com alguém do clube de leitura e escolha um gênero novo para experimentar.', papel: 'Pessoa do clube de leitura',
      abertura: fala('I read a lot of detective novels. What do you like to read?', 'Eu leio muitos romances policiais. O que você gosta de ler?'),
      virada: fala("I've run out of detective novels to lend. Would you try a travel book?", 'Acabaram os romances policiais que eu podia emprestar. Você experimentaria um livro de viagem?'),
      confirmacao: fala("I've got a travel book you can borrow. What kind of book will you try, and why?", 'Tenho um livro de viagem que posso emprestar. Que tipo de livro você vai experimentar e por quê?'),
      escuta: pergunta('O que essa pessoa costuma ler?', ['Biografias', 'Guias de viagem', 'Romances policiais'], 2),
      tarefas: ['No seu papel, você gosta de ler. Fale de um gênero que você costuma ler nessa história, como biografias.', 'Diga se você quer experimentar o livro que a pessoa ofereceu.', 'Na cena, você quer conhecer lugares novos. Confirme que tipo de livro vai experimentar e explique o motivo.'],
      pista: '“Try a travel book” significa dar uma chance a um livro de viagem.', exemplo: fala('I like detective novels too.', 'Eu também gosto de romances policiais.'),
      desfecho: 'Você escolheu experimentar um livro de viagem para conhecer lugares novos.',
      criterios: [/(?:i (?:like|enjoy|love) (?:reading )?(?:(?:detective|crime|mystery|historical) (?:novels|books)|biographies|science fiction|fantasy)(?: too)?|i like reading mysteries(?: too)?)/, /(?:i(?:'ll| will|'d| would| can) (?:try|read|borrow) a travel (?:book|guide)|i(?:'d| would) like to try a travel (?:book|guide))/, /(?:i(?:'ll| will|'d| would) (?:try|read|borrow) a travel (?:book|guide) (?:because i (?:want to|like to|love to) (?:learn about|discover) new places|to (?:learn about|discover) new places))/]
    },
    {
      id: 'viagem-de-trem', tipo: 'transferencia', arte: 'viagem', titulo: 'Histórias de trem',
      objetivo: 'Conte como foi uma viagem de trem e diga se você viajaria de trem de novo.', papel: 'Pessoa sentada ao seu lado no trem',
      abertura: fala('I usually fly. Have you ever travelled by train before?', 'Eu costumo viajar de avião. Você já viajou de trem antes?'),
      virada: fala('Look at the fog. We can hardly see outside today. What did you enjoy on your last trip?', 'Olhe a neblina. Hoje mal dá para ver pela janela. Do que você gostou na última viagem?'),
      confirmacao: fala('Would you take the train again for the view?', 'Você viajaria de trem de novo pela vista?'),
      escuta: pergunta('Como a pessoa costuma viajar?', ['De avião', 'De trem', 'De ônibus'], 0),
      tarefas: ['Na cena, você já viajou de trem. Conte isso à pessoa.', 'Nessa viagem, você gostou da paisagem. Conte o que achou da vista.', 'Diga se viajaria de trem de novo e fale da vista.'],
      pista: '“The view” é o que você vê pela janela.', exemplo: fala("I've travelled by train before.", 'Já viajei de trem antes.'),
      desfecho: 'Você contou o que gostou de ver e disse se faria outra viagem de trem.',
      criterios: [/(?:i(?:'ve| have) trave(?:lled|led) by train(?: before)?|i (?:travel(?:led|ed) by|took the) train (?:once|before|last year))/, /(?:i (?:liked|enjoyed|loved) the (?:view|scenery)(?: on (?:the|my) last trip)?|the (?:view|scenery) was (?:lovely|beautiful|great))/, /(?:i(?:'d| would) (?:take the train|travel by train) again (?:for|because of) the (?:view|scenery)|i (?:wouldn't|would not) (?:take the train|travel by train) again even though i liked the (?:view|scenery))/]
    },
    {
      id: 'cozinhar-juntas', oferta: ['virada'], tipo: 'reserva', arte: 'cafe', titulo: 'Uma receita entre amigas',
      objetivo: 'Fale do que gosta de cozinhar e combine uma receita para fazer juntas.', papel: 'Amiga que gosta de cozinhar',
      abertura: fala('I love making soup. What do you enjoy cooking?', 'Adoro fazer sopa. O que você gosta de cozinhar?'),
      virada: fala("I was going to make tomato soup, but I've run out of tomatoes. How about carrot soup?", 'Eu ia fazer sopa de tomate, mas acabaram os tomates. Que tal sopa de cenoura?'),
      confirmacao: fala('I have all we need for the carrot soup. What are we making and why did we change our plan?', 'Tenho tudo para a sopa de cenoura. O que vamos fazer e por que mudamos o plano?'),
      escuta: pergunta('O que ela gosta de fazer?', ['Pão', 'Salada', 'Sopa'], 2),
      tarefas: ['Diga o que você gosta de cozinhar.', 'Responda à nova ideia de receita.', 'Confirme o que vocês vão fazer e por que trocaram a receita.'],
      pista: 'Use “because” para explicar o motivo da troca de receita.', exemplo: fala('I like making soup.', 'Gosto de fazer sopa.'),
      desfecho: 'Vocês combinaram fazer sopa de cenoura porque os tomates acabaram.',
      criterios: [/(?:i (?:like|enjoy|love) (?:making|cooking) (?:soup|pasta|rice|cakes|bread)(?: too)?|i like to (?:make|cook) (?:soup|pasta|rice|cakes|bread))/,
        /(?:let's (?:make|cook) carrot soup|carrot soup (?:sounds (?:good|great)|works for me|is fine)|i'd like to make carrot soup)/,
        /(?:(?:(?:we're|we are) (?:making|cooking)|let's make) carrot soup because (?:we(?:'re| are) out of tomatoes|we (?:have no tomatoes|ran out of tomatoes)|there are no tomatoes))/]
    }
  ])
];
