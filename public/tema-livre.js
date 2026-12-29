const limiteTema = 400;
const assuntos = {
  reservas: [
    /\b(hoteis|hotel|hospedagem|estadia|estada|quartos?|reservas?|reservar)\b/,
    /\b(guesthouse|rooms?|check[- ]?(?:in|out)|book(?:ing)? a (?:room|table)|booking|reservations?)\b/
  ],
  transporte: [
    /\b(trem|trens|estacao|plataforma|aeroporto|metro|onibus|passagem|ponto de onibus)\b/,
    /\b(trains?|railway|station|platform|airport|subway|buses|bus|bus stop|boarding pass|flight|gate number)\b/
  ],
  comprar: [
    /\b(compras?|comprar|lojas?|cardapio|pedir um (?:cafe|lanche)|pedir a conta)\b/,
    /\b(shopping|shops?|buy(?:ing)?|menu|order (?:a |some )?(?:coffee|food)|ask for the bill)\b/
  ],
  combinar: [
    /\b(convites?|compromissos?|combinar (?:um |o )?encontro)\b/,
    /\b(invitations?|appointments?|meet up|make plans)\b/
  ],
  problemas: [
    /\b(perdi|reclamar|reclamac(?:ao|oes)|pedir reembolso|veio errado)\b/,
    /\b(lost my|complain|complaints?|refund|wrong order|report a problem)\b/
  ],
  conversar: [
    /\b(conversa casual|conversa informal|bater papo|puxar assunto|falar sobre gostos)\b/,
    /\b(small talk|casual conversation|break the ice|chat about hobbies)\b/
  ]
};

// Horário ou reagendamento por si só não muda a habilidade de um contexto específico.
const revisarHorarios = [
  /\b(remarcar|desmarcar|(?:combinar|revisar|confirmar|mudar|trocar) (?:um |o |os )?horarios?)\b/,
  /\b(reschedule|(?:check|confirm|change) (?:the |our )?(?:meeting )?time)\b/
];

const dias = 'domingo|segunda|terca|quarta|quinta|sexta|sabado|sunday|monday|tuesday|wednesday|thursday|friday|saturday|hoje|amanha|today|tomorrow';
const respostaDeDia = new RegExp(`^(?:no |na |on )?(?:${dias})(?:-feira)?[.! ]*$`);
const respostaBreve = /^(?:(?:yes|no|sim|nao|ok(?:ay)?|sure|of course|certo|claro)(?:[, ]+(?:please|thanks|por favor|obrigad[ao]))?|thanks|thank you|obrigad[ao])[.! ]*$/;
const assuntoRecusado = /\b(nao (?:quero|gostaria de) (?:falar|praticar|treinar)|(?:do not|don['’]t) want to|not interested in)\b/;

function normalizar(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function identificar(texto) {
  if (assuntoRecusado.test(texto)) return undefined;
  const opcoes = Object.keys(assuntos).filter(id => assuntos[id].some(expressao => expressao.test(texto)));
  if (opcoes.length === 1) return opcoes[0];
  if (opcoes.length === 0 && revisarHorarios.some(expressao => expressao.test(texto))) return 'combinar';
}

export function sugerirHabilidade({ tema, rascunho, ultimaResposta, atalho }) {
  const duvida = normalizar(rascunho);
  if (duvida) return identificar(duvida);

  const resposta = normalizar(ultimaResposta);
  if (resposta && !respostaBreve.test(resposta) && !respostaDeDia.test(resposta)) return identificar(resposta);

  if (atalho?.texto === tema && Object.hasOwn(assuntos, atalho.id)) return atalho.id;
  return identificar(normalizar(tema));
}

const paraConferir = 'Para conferir:';
const ultimaFalaCitada = /(^|\n)Agora: (“[^\n]*”)(?=\n|$)/u;
const segFrases = new Intl.Segmenter('en', { granularity: 'sentence' });
const segCaracteres = new Intl.Segmenter('pt', { granularity: 'grapheme' });

const confirmacao = [
  /\b(combinad[oa]s?|confirmad[oa]s?|confirmo|confirmamos|fechad[oa]s?|acertad[oa]s?|marcad[oa]s?|incluid[oa]s?|o total (?:e|fica)|funciona para mim|serve para mim)\b/,
  /\b((?:i|we) (?:can )?confirm|confirmed|booked|all set|is included|(?:the )?total is|works for me|we have a deal|see you (?:at|on))\b/
];
const mudancaOuDuvida = [
  /\b(na verdade|mudei de ideia|em vez de|pode ser outro|prefiro|nao (?:posso|consigo|quero|tenho certeza|concordo|aceito|esta|foi|vai dar)|deixou de|sem confirmar|cancelad[oa]s?|foi um engano|talvez)\b/,
  /\b(actually|changed my mind|instead|i(?: would|'d|’d) rather|i prefer|not sure|not interested|no longer|maybe|might work|cannot|(?:can|could|is|was|does|won)['’]t|(?:do not|don['’]t) (?:agree|want|know)|cancell?ed)\b/
];
const respostaDireta = /^(?:(?:yes|no|sim|nao)(?:[,!. ]|$)|combinado\b|sounds good\b|that works\b|works for me\b|agreed\b)/;
const ofereceEscolha = [
  /\b(prefere|preferiria|quer|gostaria de)\b.+\bou\b.*\?$/,
  /\b(prefer|rather|would you like|do you want)\b.+\bor\b.*\?$/
];
const detalhe = new RegExp(`\\d|\\b(?:${dias}|quartos?|rooms?|cafe da manha|breakfast|preco|price|bilhetes?|tickets?|assentos?|seats?)\\b`);

function frases(texto) {
  const linha = texto.replace(/\s*[\r\n]+\s*/g, ' ').trim();
  return [...segFrases.segment(linha)].map(({ segment }) => segment.trim());
}

function citar({ papel, texto }) {
  const autor = papel === 'charles' ? 'Charles' : 'Você';
  return `${autor}: “${texto}”`;
}

function repeteOpcao(resposta, pergunta) {
  if (!ofereceEscolha.some(expressao => expressao.test(pergunta))) return false;
  const semCortesia = resposta.replace(/[.!?]+$/, '').replace(/[, ]+(?:please|por favor)$/, '');
  const palavras = texto => ` ${texto.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  return palavras(pergunta).includes(palavras(semCortesia));
}

// Os sinais escolhem falas para conferência. A citação mantém quem falou, a ordem e as ressalvas.
function selecionarTrechos(falas, limite) {
  const grupos = [];
  for (const [i, atual] of falas.entries()) {
    const texto = normalizar(atual.texto);
    if (mudancaOuDuvida.some(expressao => expressao.test(texto)) ||
        (!texto.endsWith('?') && confirmacao.some(expressao => expressao.test(texto)))) {
      grupos.push([atual]);
    }
    const direta = respostaDireta.test(texto);
    if (direta && detalhe.test(texto)) grupos.push([atual]);

    const anterior = falas[i - 1];
    if (!anterior || anterior.papel === atual.papel) continue;
    const textoAnterior = normalizar(anterior.texto);
    if ((direta && detalhe.test(textoAnterior)) || repeteOpcao(texto, textoAnterior)) {
      grupos.push([anterior, atual]);
    }
  }

  const selecionadas = new Set();
  const citacoes = new Map(falas.map(fala => [fala, citar(fala)]));
  for (const grupo of grupos.reverse()) {
    const novas = grupo.filter(fala => !selecionadas.has(fala));
    const custo = novas.reduce((soma, fala) => soma + citacoes.get(fala).length + 1, 0);
    if (custo > limite) continue;
    limite -= custo;
    novas.forEach(fala => selecionadas.add(fala));
  }
  return falas.filter(fala => selecionadas.has(fala)).map(fala => citacoes.get(fala));
}

function encurtar(texto, limite) {
  if (texto.length <= limite) return texto;
  let trecho = '';
  for (const { segment } of segCaracteres.segment(texto)) {
    if (trecho.length + segment.length >= limite) break;
    trecho += segment;
  }
  return trecho.trimEnd() + '…';
}

export function sugerirResumo({ contexto, falas, ultimaFala }) {
  const ultimasFrases = frases(ultimaFala);
  const pendencia = ultimasFrases.findLast(texto => texto.endsWith('?')) ?? ultimasFrases.at(-1);
  const revisto = pendencia ? contexto.replace(ultimaFalaCitada, (_, quebra, fala) =>
    /[?…]”$/u.test(fala) ? '' : quebra + fala
  ) : contexto;
  const base = encurtar(revisto, limiteTema);

  const transcricao = [...falas, { papel: 'charles', texto: ultimaFala }].flatMap(({ papel, texto }) =>
    frases(texto).map(frase => ({ papel, texto: frase }))
  );
  const linhas = base ? [base] : [];
  const cabecalho = base.split('\n').includes(paraConferir) ? '' : paraConferir;
  const espaco = limiteTema - base.length - Number(Boolean(base));
  const rotulo = 'Agora: “';
  // Abre espaço para a pergunta atual e preserva trechos anteriores caso a fala seja longa.
  const reserva = pendencia ? Math.min(pendencia.length + rotulo.length + 2, 112) : 0;
  const trechos = selecionarTrechos(transcricao, espaco - reserva - cabecalho.length);

  if (trechos.length) {
    if (cabecalho) linhas.push(cabecalho);
    linhas.push(...trechos);
  }
  const usado = linhas.join('\n').length + Number(Boolean(linhas.length));
  const resta = limiteTema - usado - rotulo.length - 1;
  if (pendencia && resta > 0 && !trechos.includes(citar({ papel: 'charles', texto: pendencia }))) {
    linhas.push(rotulo + encurtar(pendencia, resta) + '”');
  }
  return linhas.join('\n');
}
