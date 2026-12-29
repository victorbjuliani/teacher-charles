const exemplos = {
  "cafe": {
    virada: {
      en: "Eleven works for me.",
      pt: "Às onze dá para mim."
    },
    confirmacao: {
      en: "See you Friday at eleven.",
      pt: "Até sexta às onze."
    },
  },
  "caminhada": {
    virada: {
      en: "Let's meet inside the station.",
      pt: "Vamos nos encontrar dentro da estação."
    },
    confirmacao: {
      en: "We'll meet inside the station on Saturday.",
      pt: "Vamos nos encontrar dentro da estação no sábado."
    },
  },
  "visita-museu": {
    virada: {
      en: "Half past twelve is fine.",
      pt: "Meio-dia e meia está bom."
    },
    confirmacao: {
      en: "See you Sunday at twelve thirty.",
      pt: "Até domingo ao meio-dia e meia."
    },
  },
  "video-chamada": {
    virada: {
      en: "Seven in the evening works for me.",
      pt: "Às sete da noite dá para mim."
    },
    confirmacao: {
      en: "Call me Tuesday at seven in the evening.",
      pt: "Me ligue na terça às sete da noite."
    },
  },
  "cha-padaria": {
    virada: {
      en: "A small cup is fine.",
      pt: "Pode ser uma xícara pequena."
    },
    confirmacao: {
      en: "Three pounds for a small black tea.",
      pt: "Três libras por um chá preto pequeno."
    },
  },
  "fruta-feira": {
    virada: {
      en: "No, I asked for two apples.",
      pt: "Não, eu pedi duas maçãs."
    },
    confirmacao: {
      en: "I'm paying for two apples.",
      pt: "Vou pagar por duas maçãs."
    },
  },
  "sanduba": {
    virada: {
      en: "Could you leave the cheese out?",
      pt: "Pode tirar o queijo?"
    },
    confirmacao: {
      en: "A chicken sandwich without cheese, please.",
      pt: "Um sanduíche de frango sem queijo, por favor."
    },
  },
  "cachecol": {
    virada: {
      en: "The green one is fine.",
      pt: "Pode ser o verde."
    },
    confirmacao: {
      en: "Fifteen pounds for the green one.",
      pt: "Quinze libras pelo verde."
    },
  },
  "aeroporto": {
    virada: {
      en: "Yes, that works for me.",
      pt: "Sim, para mim está bom."
    },
    confirmacao: {
      en: "An aisle seat near the front, please.",
      pt: "Um assento no corredor, perto da frente, por favor."
    },
  },
  "trem-oxford": {
    virada: {
      en: "I heard platform four.",
      pt: "Ouvi que é a plataforma quatro."
    },
    confirmacao: {
      en: "Platform four for the train to Oxford.",
      pt: "Plataforma quatro para o trem que vai para Oxford."
    },
  },
  "onibus-centro": {
    virada: {
      en: "I'll catch the number eight.",
      pt: "Vou pegar o oito."
    },
    confirmacao: {
      en: "I'll take bus number eight to the city centre.",
      pt: "Vou pegar o ônibus número oito para o centro."
    },
  },
  "metro-a-pe": {
    virada: {
      en: "The station is on King Street.",
      pt: "A estação fica na King Street."
    },
    confirmacao: {
      en: "I'll turn left onto King Street.",
      pt: "Vou virar à esquerda na King Street."
    },
  },
  "hotel": {
    virada: {
      en: "Three is fine, thank you.",
      pt: "Às três está bom, obrigada."
    },
    confirmacao: {
      en: "I'll pick up my key at three.",
      pt: "Vou pegar minha chave às três."
    },
  },
  "mesa-restaurante": {
    virada: {
      en: "Inside is fine, thank you.",
      pt: "Pode ser lá dentro, obrigada."
    },
    confirmacao: {
      en: "A table inside for two people.",
      pt: "Uma mesa para duas pessoas lá dentro."
    },
  },
  "passeio-barco": {
    virada: {
      en: "I'll go to pier three.",
      pt: "Vou para o píer três."
    },
    confirmacao: {
      en: "Ten o'clock from pier three.",
      pt: "Às dez, no píer três."
    },
  },
  "biblioteca": {
    virada: {
      en: "I'll pick up the book upstairs.",
      pt: "Vou buscar o livro no andar de cima."
    },
    confirmacao: {
      en: "Upstairs at the information desk.",
      pt: "No balcão de informações do andar de cima."
    },
  },
  "troca-blusa": {
    virada: {
      en: "I'll take a medium, please.",
      pt: "Vou levar uma de tamanho médio, por favor."
    },
    confirmacao: {
      en: "I'll swap it for a medium.",
      pt: "Vou trocar pelo tamanho médio."
    },
  },
  "bagagem-atrasada": {
    virada: {
      en: "Yes, that works for me.",
      pt: "Sim, para mim está bom."
    },
    confirmacao: {
      en: "Please deliver the bag to my hotel tomorrow.",
      pt: "Por favor, entreguem a mala no meu hotel amanhã."
    },
  },
  "chave-quarto": {
    virada: {
      en: "I can wait here at reception.",
      pt: "Posso esperar aqui na recepção."
    },
    confirmacao: {
      en: "I'll wait at reception.",
      pt: "Vou esperar na recepção."
    },
  },
  "cobranca-cafe": {
    virada: {
      en: "Could you refund one to my card?",
      pt: "Pode estornar uma das cobranças no meu cartão?"
    },
    confirmacao: {
      en: "Please refund just one charge to my card.",
      pt: "Só um estorno no meu cartão, por favor."
    },
  },
  "cinema": {
    virada: {
      en: "I liked the music.",
      pt: "Gostei da música."
    },
    confirmacao: {
      en: "I'd watch it again because I loved the music.",
      pt: "Eu assistiria de novo porque adorei a música."
    },
  },
  "livro-clube": {
    virada: {
      en: "I would like to try a travel guide.",
      pt: "Gostaria de experimentar um guia de viagem."
    },
    confirmacao: {
      en: "I'll read a travel guide to discover new places.",
      pt: "Vou ler um guia de viagem para conhecer lugares novos."
    },
  },
  "viagem-de-trem": {
    virada: {
      en: "The scenery was beautiful.",
      pt: "A paisagem era linda."
    },
    confirmacao: {
      en: "I'd take the train again because of the view.",
      pt: "Eu viajaria de trem de novo pela vista."
    },
  },
  "cozinhar-juntas": {
    virada: {
      en: "Let's make carrot soup.",
      pt: "Vamos fazer sopa de cenoura."
    },
    confirmacao: {
      en: "We're making carrot soup because we ran out of tomatoes.",
      pt: "Vamos fazer sopa de cenoura porque os tomates acabaram."
    },
  },
};

export function exemploDaEtapa(cena, etapa) {
  const modelo = exemplos[cena.id]?.[etapa];
  const parte = modelo ? `exemplo-${etapa}` : 'exemplo';
  return { frase: modelo ?? cena.exemplo, arquivo: `/audio/cenas/${cena.id}-${parte}.mp3` };
}
