const limiteTema = 400;
const assuntos = {
  reservas: [
    /\b(hoteis|hotel|hospedagem|estadia|estada|quartos?|reservas?|reservar)\b/,
    /\b(guesthouse|hotel rooms?|room service|check[- ]?(?:in|out)|book(?:ing)? a (?:room|table)|booking|reservations?)\b/,
    /\b(?:change|switch) rooms?\b|\b(?:accessible|quiet) room\b/,
    /\b(?:need|want|request) (?:an? |the )rooms?(?=$|[.!?,]| (?:at|on|with)\b)/
  ],
  transporte: [
    /\b(trem|trens|estacao|plataforma|aeroporto|metro|onibus|passagem|ponto de onibus)\b/,
    /\b(trains?|railway|station|platform|airport|subway|buses|bus|bus stop|boarding pass|flight|gate number)\b/
  ],
  comprar: [
    /\b(compras?|lojas?|cardapio|pedir um (?:cafe|lanche)|pedir a conta)\b/,
    /\bcomprar (?!(?:(?:mais |algum |um pouco de )?tempo|uma briga|a ideia)\b)[\p{L}\p{N}]/u,
    /\b(shopping|shops?|menu|order (?:a |some )?(?:coffee|food)|ask for the bill)\b/,
    /\bbuy(?:ing)? (?!(?:(?:more |some |a little )?time|into)\b)[\p{L}\p{N}]/u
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
const assuntoRecusado = [
  /\bnao (?:e (?:sobre|de)|tem (?:nada a ver|relacao) com|quero|gostaria de)\b/,
  /\b(?:(?:isn['’]t|not) about|(?:do not|don['’]t) want|not interested in|(?:unrelated to|nothing to do with))\b/
];

const expressaoPedida = /\b(?:como (?:digo|se diz|traduzo)|how (?:do (?:i|you) say|can i say|do i translate))\s+[“"]([^”"]+)[”"]/;

function normalizar(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function identificar(texto) {
  if (assuntoRecusado.some(expressao => expressao.test(texto))) return undefined;
  const pedido = texto.match(expressaoPedida)?.[1] ?? texto;
  const opcoes = Object.keys(assuntos).filter(id => assuntos[id].some(expressao => expressao.test(pedido)));
  if (opcoes.length === 1) return opcoes[0];
  if (opcoes.length === 0 && revisarHorarios.some(expressao => expressao.test(pedido))) return 'combinar';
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
const ultimaFalaCitada = /(^|\n)Agora: “([^\n]*)”(?=\n|$)/u;
const confiraMudancas = 'Confira as mudanças.';
const rotuloAgora = 'Agora: “';
const segFrases = new Intl.Segmenter('en', { granularity: 'sentence' });
const segCaracteres = new Intl.Segmenter('pt', { granularity: 'grapheme' });

const confirmacao = [
  /\b(combinad[oa]s?|confirmad[oa]s?|confirmo|confirmamos|fechad[oa]s?|acertad[oa]s?|marcad[oa]s?|incluid[oa]s?|o total (?:e|fica)|funciona para mim|serve para mim)\b/,
  /\b((?:i|we) (?:can )?confirm|confirmed|booked|all set|is included|(?:the )?total is|works for me|we have a deal|see you (?:at|on))\b/
];
const mudancaOuDuvida = [
  /\b(na verdade|mudei de ideia|em vez de|pode ser outro|prefiro|nao (?:posso|consigo|quero|tenho certeza|concordo|aceito|esta|foi|vai dar)|deixou de|sem confirmar|cancelad[oa]s?|foi um engano|talvez|depende|indisponivel|quis dizer)\b/,
  /\b(actually|changed my mind|instead|i(?: would|'d|’d) rather|i prefer|not sure|not interested|no longer|maybe|might work|cannot|(?:can|could|is|was|does|won)['’]t|(?:do not|don['’]t) (?:agree|want|know)|cancell?ed|depends|unavailable|i meant)\b/
];
const respostaDireta = /^(?:(?:yes|no|sim|nao)(?:[,!. ]|$)|combinado\b|sounds good\b|that works\b|works for me\b|agreed\b)/;
const ofereceEscolha = [
  /\b(prefere|preferiria|quer|gostaria de)\b.+\bou\b.*\?$/,
  /\b(prefer|rather|would you like|do you want)\b.+\bor\b.*\?$/
];
const detalhe = new RegExp(`\\d|\\b(?:${dias}|quartos?|rooms?|cafe da manha|breakfast|preco|price|bilhetes?|tickets?|assentos?|seats?)\\b`);

const marcacao = [
  /\b(?:ficou|fica|deixei|deixo) (?:marcad[oa] )?(?:para|as)\b/,
  /\b(?:i will|i['’]ll) (?:put|pencil) you (?:down|in) for\b/
];
const hora = /\b(?:at|as) (?:\d|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|uma|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\b)/;
const prefacio = /^(?:actually|well|sorry|please|na verdade|bom|entao|desculpe|por favor)[, ]*$/;
const recusaDireta = /^(?:no|nao)(?:[,.! ]|$)/;
const perguntaIndireta = /^(?:can you tell|could you tell|do you know|you know if|voce sabe|voce pode (?:me )?dizer|queria saber)\b/;
const comecoDePergunta = /^(?:(?:what|which|when|where|why|who|how|can|could|would|will|do|does|did|is|are|should)\b|(?:qual|quais|quando|onde|por que|quem|como|que (?:dia|horas?|horario)|voce (?:pode|consegue|vai|tem|prefere))\b)/;

function ePergunta(texto) {
  return texto.endsWith('?') || perguntaIndireta.test(normalizar(texto));
}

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

// Citações da mesma fala guardam as declarações juntas, inclusive as ressalvas sem marcador.
function separarFala(papel, partes) {
  const primeira = partes.findIndex(texto => !ePergunta(texto));
  if (primeira < 0) return partes.map(texto => ({ papel, texto }));
  const ultima = partes.findLastIndex(texto => !ePergunta(texto));
  return [
    ...partes.slice(0, primeira).map(texto => ({ papel, texto })),
    { papel, texto: partes.slice(primeira, ultima + 1).join(' '), varias: ultima > primeira },
    ...partes.slice(ultima + 1).map(texto => ({ papel, texto }))
  ];
}

function selecionarTrechos(falas, limite) {
  const grupos = [];
  const revisoes = [];
  for (const [i, atual] of falas.entries()) {
    const texto = normalizar(atual.texto);
    const pergunta = ePergunta(atual.texto);
    const confirma = !pergunta && confirmacao.some(expressao => expressao.test(texto));
    const mudou = mudancaOuDuvida.some(expressao => expressao.test(texto));
    if (mudou || (confirma && atual.varias)) revisoes.push([atual]);
    if (confirma) grupos.push([atual]);

    const direta = respostaDireta.test(texto);
    if (direta && detalhe.test(texto)) grupos.push([atual]);

    const anterior = falas[i - 1];
    if (!anterior || anterior.papel === atual.papel) continue;
    const textoAnterior = normalizar(anterior.texto);
    if (recusaDireta.test(texto) && !ePergunta(anterior.texto) &&
        confirmacao.some(expressao => expressao.test(textoAnterior))) {
      revisoes.push([atual]);
    }
    if ((direta && detalhe.test(textoAnterior)) || repeteOpcao(texto, textoAnterior)) {
      grupos.push([anterior, atual]);
    }

    if (atual.papel === 'charles' && !pergunta && marcacao.some(expressao => expressao.test(texto))) {
      if (detalhe.test(texto) || hora.test(texto)) grupos.push([atual]);
      const proposta = falas[i - 2];
      if (proposta?.papel === 'charles' && ePergunta(proposta.texto) && !ePergunta(anterior.texto) &&
          (detalhe.test(textoAnterior) || hora.test(textoAnterior))) {
        grupos.push([anterior, atual]);
      }
    }
  }

  const selecionadas = new Set();
  const citacoes = new Map(falas.map(fala => [fala, citar(fala)]));
  function cabe(grupo) {
    const novas = grupo.filter(fala => !selecionadas.has(fala));
    const custo = novas.reduce((soma, fala) => soma + citacoes.get(fala).length + 1, 0);
    if (custo > limite) return false;
    limite -= custo;
    novas.forEach(fala => selecionadas.add(fala));
    return true;
  }
  // Se uma ressalva ficar de fora, as demais declarações podem perder o sentido.
  const revisaoOmitida = !revisoes.reverse().every(cabe);
  if (!revisaoOmitida) grupos.reverse().forEach(cabe);
  return {
    trechos: falas.filter(fala => selecionadas.has(fala)).map(fala => citacoes.get(fala)),
    revisaoOmitida
  };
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

function retomarContexto(contexto, pendencia) {
  if (!pendencia) return contexto;
  return contexto.replace(ultimaFalaCitada, (_, quebra, fala) => {
    const partes = frases(fala);
    const ultima = partes.at(-1);
    if (ePergunta(ultima ?? '')) {
      const separador = [...ultima.matchAll(/[,;:]\s+/g)].find(parte => {
        const inicio = ultima.slice(parte.index + parte[0].length);
        return comecoDePergunta.test(normalizar(inicio));
      });
      const nota = separador && ultima.slice(0, separador.index);
      if (nota && !prefacio.test(normalizar(nota)) && !comecoDePergunta.test(normalizar(nota))) {
        partes[partes.length - 1] = nota;
      } else {
        partes.pop();
      }
    } else if (ultima?.endsWith('…')) {
      partes.pop();
    }
    const nota = partes.join(' ');
    return nota ? quebra + '“' + nota + '”' : '';
  });
}

function retirarCitacoes(contexto) {
  const linhas = contexto.split('\n');
  const indice = linhas.findIndex(linha => linha === paraConferir || linha === confiraMudancas);
  if (indice < 0) return contexto;
  return linhas.filter((linha, i) => i < indice ||
    (linha !== paraConferir && linha !== confiraMudancas && !/^(?:Charles|Você): “[^\n]*”$/u.test(linha))
  ).join('\n');
}

// Reserva a pergunta atual e deixa espaço para os trechos quando a fala for longa.
function reservarPendencia(pendencia) {
  return pendencia ? Math.min(pendencia.length + rotuloAgora.length + 2, 112) : 0;
}

function montarResumo(base, transcricao, pendencia) {
  const linhas = base ? [base] : [];
  const jaTemCabecalho = base.split('\n').some(linha => linha === paraConferir || linha === confiraMudancas);
  const cabecalho = jaTemCabecalho ? '' : paraConferir;
  const espaco = limiteTema - base.length - Number(Boolean(base));
  const reserva = reservarPendencia(pendencia);
  const { trechos, revisaoOmitida } = selecionarTrechos(transcricao, espaco - reserva - cabecalho.length);

  if (trechos.length) {
    if (cabecalho) linhas.push(cabecalho);
    linhas.push(...trechos);
  }
  const usado = linhas.join('\n').length + Number(Boolean(linhas.length));
  const resta = limiteTema - usado - rotuloAgora.length - 1;
  const jaCitada = trechos.some(trecho => trecho.startsWith('Charles: “') && trecho.endsWith(pendencia + '”'));
  if (pendencia && resta > 0 && !jaCitada) {
    linhas.push(rotuloAgora + encurtar(pendencia, resta) + '”');
  }
  return { texto: linhas.join('\n'), revisaoOmitida };
}

export function sugerirResumo({ contexto, falas, ultimaFala }) {
  const ultimasFrases = frases(ultimaFala);
  const perguntaAtual = ultimasFrases.findLastIndex(ePergunta);
  const pendencia = ultimasFrases.at(perguntaAtual);
  const revisto = retomarContexto(contexto, pendencia);

  const transcricao = falas.flatMap(({ papel, texto }) => separarFala(papel, frases(texto)))
    .filter(fala => perguntaAtual < 0 || fala.texto !== pendencia);
  transcricao.push(...separarFala('charles', ultimasFrases.filter((_, i) => i !== perguntaAtual)));
  const proposta = montarResumo(encurtar(revisto, limiteTema), transcricao, pendencia);
  if (!proposta.revisaoOmitida) return proposta.texto;

  // Quando a revisão não cabe, retire o bloco de citações antigas antes de cortar uma ressalva.
  const reserva = reservarPendencia(pendencia);
  const espacoParaContexto = limiteTema - confiraMudancas.length - reserva - 1;
  const contextoRevisto = encurtar(retirarCitacoes(revisto), espacoParaContexto);
  const base = [contextoRevisto, confiraMudancas].filter(Boolean).join('\n');
  return montarResumo(base, transcricao, pendencia).texto;
}
