const limiteTema = 400;
const assuntos = {
  reservas: [
    /\b(hoteis|hotel|hospedagem|estadia|estada|quartos?|reservas?|reservar)\b/,
    /\b(guesthouse|hotel rooms?|room service|check[- ]?(?:in|out)|booking|reservations?)\b/,
    /\b(?:book|reserve) (?:(?:an?|the|\d+|one|two) )?(?:(?:single|double|twin|family|accessible|quiet|standard) )*(?:rooms?|table)\b(?! (?:for (?:improvement|growth|error)|to (?:improve|grow))\b)/,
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
  /\b(?:(?:isn['’]t|not) about|(?:do not|don['’]t) want|not interested in|(?:unrelated to|nothing to do with))\b/,
  /\b(?:not (?:(?:looking|trying|planning|going|here) to )?|(?:won['’]t|will not|do not|don['’]t|can['’]t|cannot) )(?:discuss|talk about|practice|book|reserve|buy|reschedule)\b/,
  /\bnao (?:vou|posso) (?:reservar|comprar|remarcar)\b/,
  /^(?:not(?! only\b)|nao(?! so\b)|instead of|rather than|em vez de)\b/,
  /\bnao (?:vim|estou aqui) para (?:discutir|falar (?:de|sobre)|praticar)\b/
];
const aceitaAssunto = oracao => !assuntoRecusado.some(expressao => expressao.test(oracao));
const limiteDeOracao = /\s*;\s*|[\s,]+(?:but|mas|porem|however)\b[\s,]*|[\s,]+(?=(?:instead of|rather than|em vez de)\b)|,\s*(?=(?:not|nao)\b)/;
const intencaoAfirmativa = /\?$|\b(?:quero|gostaria|preciso|vamos|por favor|i (?:want|need|would like)|let['’]s|please)\b/;
const verboDeTraducao = /\b(como (?:eu )?(?:digo|se diz|traduzo|posso dizer|falo|se fala)|(?:how (?:do (?:i|you)|(?:can|should|would) i)|(?:can|could) you) (?:say|translate))\s+/;
const citacao = /(?:“([^”]+)”|"([^"]+)")/g;
const expressaoPedida = new RegExp(verboDeTraducao.source +
  `(${citacao.source}(?:(?:,\\s*|\\s+)(?:(?:and|e|or|ou)\\s+)?${citacao.source})*)`, 'gi');
const reformulaTraducao = new RegExp(verboDeTraducao.source +
  /(?:(?:iss[oa]|aquilo|(?:ess[ae]|aquel[ae]) (?:frase|expressao|palavra))\b|(?:(?:this|that) (?:phrase|expression|word)\b|(?:it|this|that)(?=$|[.,?!]| (?:more|less|again|please|\w+ly|at|in|on|to|for|with)\b)))/.source);

function normalizar(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function dividirOracoes(texto) {
  return frases(texto).flatMap(frase => normalizar(frase).split(limiteDeOracao).map(oracao => oracao.trim()));
}

function identificar(texto) {
  // A pontuação dentro do pedido de tradução só vale para a expressão citada.
  const citacoes = [];
  const externo = texto.replaceAll('\0', '').replace(expressaoPedida, (_, pedido, trecho) => pedido +
    trecho.replace(citacao, (_, curva, reta) => `\0${citacoes.push(curva ?? reta) - 1}\0`));
  const oracoes = dividirOracoes(externo).flatMap(oracao => citacoes.length ? dividirPedidos(oracao) : oracao);
  const afirmativas = oracoes.filter(aceitaAssunto);
  const aceitaMencaoAvulsa = !citacoes.length && afirmativas.length === oracoes.length;
  let temReferencia = false;
  const pedidos = afirmativas.flatMap(oracao => {
    const traducoes = [...oracao.matchAll(/\u0000(\d+)\u0000/g)];
    if (traducoes.length) {
      temReferencia = true;
      return traducoes.flatMap(([, indice]) => citacoes[indice].split(/(?<=[.!?])\s+/)
        .flatMap(frase => dividirOracoes(frase)).filter(aceitaAssunto));
    }
    if (temReferencia && reformulaTraducao.test(oracao)) return [];
    const intencao = intencaoAfirmativa.test(oracao) || (citacoes.length && perguntaNoTema.test(oracao));
    return aceitaMencaoAvulsa || intencao ? [oracao] : [];
  });
  const menciona = expressoes => pedidos.some(pedido => expressoes.some(expressao => expressao.test(pedido)));
  const opcoes = Object.keys(assuntos).filter(id => menciona(assuntos[id]));
  if (opcoes.length === 1) return opcoes[0];
  if (opcoes.length === 0 && menciona(revisarHorarios)) return 'combinar';
}

export function sugerirHabilidade({ tema, rascunho, ultimaResposta, atalho }) {
  if (normalizar(rascunho)) return identificar(rascunho);

  const resposta = normalizar(ultimaResposta);
  if (resposta && !respostaBreve.test(resposta) && !respostaDeDia.test(resposta)) return identificar(ultimaResposta);

  if (atalho?.texto === tema && Object.hasOwn(assuntos, atalho.id)) return atalho.id;
  return identificar(tema);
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
const sinaisDeRevisao = [
  /\b(na verdade|mudei de ideia|em vez de|pode ser outro|prefiro|nao (?:posso|podemos|podem|consigo|conseguimos|conseguem|quero|tenho certeza|concordo|aceito|esta|foi|vai dar)|deixou de|sem confirmar|cancelad[oa]s?|foi um engano|talvez|depende|indisponivel|quis dizer)\b/,
  /\b(actually|changed my mind|instead|i(?: would|'d|’d) rather|i prefer|not sure|not interested|no longer|maybe|might work|cannot|(?:can|could|is|was|does|won)['’]t|(?:do not|don['’]t) (?:agree|want|know)|cancell?ed|depends|unavailable|i meant)\b/,
  /\b(?:subject to|(?:conditional|contingent|depending) (?:on|upon)|pending (?:approval|availability|confirmation|payment)|on (?:the )?condition that|provided that|only if|as long as|unless|otherwise)\b/,
  /\b(?:sujeit[oa]s? a|condicionad[oa]s? a|pendente de|a depender de|(?:com a|sob(?: a)?) condicao de|desde que|contanto que|so se|somente se|a menos que|caso contrario)\b/,
  /\b(?:to (?:keep|secure|guarantee|finalize) (?:your|the)|para (?:manter|garantir|efetivar) (?:sua|seu|o|a)|or (?:we|you) (?:will|may)|ou (?:vamos|ficara|perdera))\b/
];
// Só instruções reconhecidas por inteiro podem sair na compactação. Uma condição ou prazo fica no núcleo.
const orientacaoRotineira = [
  /^(?:please[, ]+)?(?:bring|take|show) (?:your|the|an?) (?:id(?:entification)?|passport|key|document|receipt)(?: with the (?:registration|contact) information)?(?: from the front desk)?(?: and (?:head|go) to the front desk)?(?: next to the (?:main )?entrance)?(?: when you have a moment)?[.!]?$/,
  /^(?:por favor[, ]+)?(?:traga|leve|mostre) (?:su[ao]|[oa]|um[ao]?) (?:identificacao|passaporte|chave|documento(?: de identificacao)?|comprovante)(?: que foi emitido pela recepcao(?: para os hospedes(?: do andar de (?:cima|baixo))?)?)?[.!]?$/
];
const pedeAcao = /^(?:(?:please|por favor)[, ]+)?(bring|take|show|send|pay|traga|leve|mostre|envie|pague)\b\s*(?:(?:your|the|an?|seu|sua|[oa]|um[ao]?)\s+)?(.*)$/;
const consequencia = /^(?:otherwise|caso contrario)\b/;
const cortesia = /^(?:(?:ok(?:ay)?|certo)[, ]+)?(?:(?:thanks|thank you)(?: (?:very much|so much|a lot))?(?: for [^.!?,;:]+)?|(?:muito )?obrigad[ao](?: (?:por|pel[oa]s?) [^.!?,;:]+)?)[.!]*$/;
const novoAssuntoAposCortesia = /\b(?:and|then|so|e|entao|agora) (?:i|we|you|let['’]s|please|eu|nos|voce|quero|preciso|gostaria|vamos|por favor)\b/;
const obrigacaoRelatada = new RegExp(
  /\b(?:telling me|explaining|reminding me|clarifying|letting me know|(?:me )?(?:avisar|explicar|esclarecer|lembrar)|(?:explicacao|aviso|esclarecimento)(?: de| sobre)?) (?:why|por que) /.source +
  /(?:i |eu )?(?:cannot|can['’]t|nao (?:posso|consigo)) ([a-z]+) (?:(?:the|my|[oa]|meu|minha) )?([^.!?,;:]+)[.!]*$/.source);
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
const auxiliares = 'can|could|may|might|would|will|shall|do|does|did|is|are|should';
const determinantesEn = 'the|a|an|my|your|his|her|its|our|their|this|that';
const adverbiosEn = 'not|also|then|still|really|just|already';
const nomeEn = `(?!(?:${adverbiosEn})\\b)` + /(?!(?:some|more|less|at|in|on|to|for|from|with|about|before|after|and|or)\b)[a-z]+(?:[-'][a-z]+)*/.source;
const sujeitoEn = `(?:(?:${determinantesEn}) ${nomeEn}(?: ${nomeEn})*|(?!(?:${determinantesEn}|be)\\b)${nomeEn})`;
const sujeitoPt = /(?:eu|nos|a gente|voces?|el[ea]s?|(?:[oa]s?|meus?|minhas?|seus?|suas?) [a-z]+(?: [a-z]+)?) /.source;
const modaisPt = /posso|podemos|podem?|poderia(?:mos|m)?|consigo|conseguimos|conseguem?|devo|devemos|devem?|quero|queremos|quer(?:em)?/.source;
const perguntaNoTema = new RegExp(/^(?:(?:and|or|e|ou)\s+)?(?:(?:at|in|near|no|na|em|perto)\b[^,.?!;:]*,\s*)?/.source +
  `(?:(?:when|where|why|how(?: (?:long|much|many|often|far))?) (?:${auxiliares})|(?:when|where|why|how)['’](?:s|re|d|ll)|` +
  `(?:${auxiliares}) ${sujeitoEn} (?:(?:${adverbiosEn}) )*(?!(?:${determinantesEn})\\b)${nomeEn}|(?:is|are) ${sujeitoEn}|` +
  /what|which|who|qual|quais|onde|por que|quem|como|que (?:dia|horas?|horario)|voce (?:vai|tem|prefere)|/.source +
  `(?:${sujeitoPt})?(?:${modaisPt})|quando (?:${sujeitoPt})?(?:${modaisPt}|e|sao|vai|vao|abre|fecha|comeca|termina|sai|chega|parte))\\b`);
const coordenada = new RegExp(/(?:\s*,\s*|\s+)\b(?:and|e|or|ou)\s+/.source +
  '(?=' + perguntaNoTema.source.slice(1) + ')', 'g');
const adjuntoTemporal = /\0[^.!?;]*\b(?:before|after|when|while|until|today|tomorrow|antes|depois|quando|enquanto|ate|hoje|amanha)\b/;
const pronomesEn = 'i|you|he|she|it|we|they|there';
const predicadoNoAdjunto = `(?:(?:check (?:in|out)|arrive|leave|run|book|reserve|have|catch)\\b|` +
  `(?!(?<=^(?:do|does|did) .* )[a-z]*[aeiouy][a-z]*ing\\b)${nomeEn} (?=(?:${determinantesEn})\\b))`;
const continuaAdjunto = new RegExp(`^(?:quando (?!(?:${sujeitoPt})?(?:${modaisPt})\\b)|` +
  `(?!(?:is|are) (?:${determinantesEn})\\b)(?:${auxiliares}) (?!(?:${pronomesEn})\\b|${sujeitoEn} (?:(?:${adverbiosEn}) )*${predicadoNoAdjunto}))`);
function dividirPedidos(oracao) {
  let inicio = 0;
  return oracao.replace(coordenada, (conector, indice) => {
    const corte = indice + conector.length;
    if (adjuntoTemporal.test(oracao.slice(inicio, indice)) && continuaAdjunto.test(oracao.slice(corte))) return conector;
    inicio = corte;
    return ';';
  }).split(';');
}
const pedidoDeConfirmacao = /^(?:right|correct|(?:isn|aren|wasn|weren|don|doesn|didn|won|can|couldn|wouldn)['’]t (?:it|that|they|you|we)|certo|correto|ne|nao e(?: mesmo)?|confere|(?:(?:voce )?confirma|pode confirmar))\?$/;
const eMarcacao = (papel, texto) => papel === 'charles' && marcacao.some(expressao => expressao.test(texto));
const afirmaAcordo = (papel, texto) => confirmacao.some(expressao => expressao.test(texto)) || eMarcacao(papel, texto);
const revisaAcordo = texto => sinaisDeRevisao.some(expressao => expressao.test(texto));
const ePergunta = texto => texto.endsWith('?') || perguntaIndireta.test(normalizar(texto));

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
// Perguntas externas ficam separadas. No miolo, só instruções neutras no fim podem sair.
function separarFala(papel, partes) {
  const unidades = partes.map(texto => ({ papel, texto }));
  const primeira = partes.findIndex(texto => !ePergunta(texto));
  if (primeira < 0) return unidades;
  const ultima = partes.findLastIndex(texto => !ePergunta(texto));
  const declaracoes = partes.slice(primeira, ultima + 1);
  const ultimaLigada = declaracoes.findLastIndex(texto =>
    !orientacaoRotineira.some(expressao => expressao.test(normalizar(texto))));
  const ligadas = declaracoes.slice(0, ultimaLigada + 1);
  const nucleo = ligadas.some(texto => !ePergunta(texto) && afirmaAcordo(papel, normalizar(texto)))
    ? ligadas : declaracoes;
  unidades.splice(primeira, declaracoes.length, {
    papel, texto: declaracoes.join(' '), nucleo: nucleo.join(' '), varias: nucleo.length > 1
  });
  return unidades;
}
const posicaoDoDestino = /(?: (?:at|in) (?:the )?(?:[a-z]+ )?(?:hotel|lobby)| on (?:the )?[a-z0-9-]+ floor| no [a-z]+ andar)*/.source;
const destinoDaInstrucao = new RegExp(`^(?:to (?:(?:${determinantesEn})(?: (?!para\\b)${nomeEn})+|(?:hotel )?reception|home(?: base)?)|` +
  /para (?:(?:(?:[oa]s?|uma?|uns|umas|seu|sua) )?(?:recepcao|balcao|armarios|portaria|gavetas|quarto|sala|hotel|recepcionista)(?: (?:[a-z]+al|(?:de|d[oa]s?) [a-z-]+))?|casa|ca|la)/.source + `)${posicaoDoDestino}$`);
const nomeDoObjeto = texto => texto.trim().replace(/^(?:id|identification)$/, 'identificacao').replace(/^deposit$/, 'deposito');
function repeteObrigacao([, verbo, complemento], [, instrucao, restante]) {
  const objeto = restante.replace(/(?:,?\s+(?:please|por favor|when you have a (?:moment|minute)|quando (?:voce )?tiver um (?:momento|minuto)))+(?=[.!?]*$)/, '');
  if (/[,;:]|\b(?:if|when|once|upon|se|quando|caso|salvo|mediante)\b/.test(objeto)) return false;
  const [, pedido, adjunto = ''] = /^(.*?)(?: ((?:at|in|on|by|before|after|no|na|em|ao?|ate|antes de|depois de|to|for|para) .+?))?[.!?]*$/s.exec(objeto);
  if (/\b(?:for|to|para)\b/.test(adjunto) && !destinoDaInstrucao.test(adjunto)) return false;
  if (/^(?:forget|skip|omit|esquecer|pular|omitir)$/.test(verbo)) return nomeDoObjeto(complemento) === nomeDoObjeto(pedido);
  if (!/^(?:leave|deixar)$/.test(verbo)) return false;
  const omitido = complemento.match(/^(.+) (behind|para tras|at home|em casa)$/);
  const levar = /^(?:bring|take|traga|leve)$/.test(instrucao);
  const mostrar = /^(?:show|mostre)$/.test(instrucao);
  return omitido && (levar || (mostrar && /^(?:behind|para tras)$/.test(omitido[2]))) &&
    nomeDoObjeto(omitido[1]) === nomeDoObjeto(pedido);
}
function apenasAgradece(texto, acao) {
  const frase = normalizar(texto);
  const relato = acao && !revisaAcordo(acao[2]) && frase.match(obrigacaoRelatada);
  const analisada = relato && repeteObrigacao(relato, acao) ? frase.slice(0, relato.index) : frase;
  return cortesia.test(frase) && !revisaAcordo(analisada) &&
    !limiteDeOracao.test(frase) && !novoAssuntoAposCortesia.test(frase);
}
function transcrever(turnos) {
  let acaoAnterior;
  return turnos.flatMap(({ papel, partes }) => {
    const acaoDoInterlocutor = papel !== acaoAnterior?.papel && acaoAnterior?.acao;
    const conteudo = partes.filter(texto => !apenasAgradece(texto, acaoDoInterlocutor));
    const ultima = conteudo.at(-1);
    if (!ultima) return separarFala(papel, partes.filter(texto => apenasAgradece(texto)));
    const unidades = separarFala(papel, partes);
    if (acaoAnterior?.papel === papel && consequencia.test(normalizar(conteudo[0]))) {
      unidades[0].requisito = acaoAnterior;
      acaoAnterior.nucleo = acaoAnterior.texto;
    }
    const acao = !ePergunta(ultima) && normalizar(ultima).match(pedeAcao);
    acaoAnterior = acao ? Object.assign(unidades.at(-1), { acao }) : undefined;
    return unidades;
  });
}

function selecionarTrechos(falas, limite, perguntaAtual, extraPendencia) {
  const grupos = [];
  const revisoes = [];
  for (const [i, atual] of falas.entries()) {
    const texto = normalizar(atual.texto);
    const pergunta = ePergunta(atual.texto);
    const confirma = !pergunta && confirmacao.some(expressao => expressao.test(texto));
    const marca = !pergunta && eMarcacao(atual.papel, texto);
    const mudou = revisaAcordo(texto);
    if (mudou || ((confirma || marca) && atual.varias)) {
      revisoes.push(atual.requisito ? [atual.requisito, atual] : [atual]);
    }
    if (confirma || (marca && (detalhe.test(texto) || hora.test(texto)))) grupos.push([atual]);

    const direta = respostaDireta.test(texto);
    if (direta && detalhe.test(texto)) grupos.push([atual]);

    const anterior = falas[i - 1];
    if (!anterior || anterior.papel === atual.papel) continue;
    const textoAnterior = normalizar(anterior.texto);
    if (recusaDireta.test(texto) && !ePergunta(anterior.texto) &&
        afirmaAcordo(anterior.papel, textoAnterior)) {
      revisoes.push([atual]);
    }
    if ((direta && detalhe.test(textoAnterior)) || repeteOpcao(texto, textoAnterior)) {
      grupos.push([anterior, atual]);
    }

    if (marca) {
      const proposta = falas[i - 2];
      if (proposta?.papel === 'charles' && ePergunta(proposta.texto) && !ePergunta(anterior.texto) &&
          (detalhe.test(textoAnterior) || hora.test(textoAnterior))) {
        grupos.push([anterior, atual]);
      }
    }
  }

  const selecionadas = new Set();
  // A pergunta pode ajudar a recuperar a resposta anterior mesmo quando já aparece em Agora.
  const citacoes = new Map(falas.filter(fala => fala.papel !== 'charles' || fala.texto !== perguntaAtual)
    .map(fala => [fala, citar({ ...fala, texto: fala.nucleo ?? fala.texto })]));
  function cabe(grupo) {
    const novas = grupo.filter(fala => citacoes.has(fala) && !selecionadas.has(fala));
    const custo = novas.reduce((soma, fala) => soma + citacoes.get(fala).length + 1, 0);
    if (custo > limite) return false;
    limite -= custo;
    novas.forEach(fala => selecionadas.add(fala));
    return true;
  }
  // A fase de revisão vem primeiro, mesmo se outra pessoa falou depois do acordo.
  const revisaoOmitida = !revisoes.reverse().every(cabe);
  if (!revisaoOmitida) grupos.reverse().forEach(cabe);

  // Use o espaço que sobrou depois da pendência para exibir cada fala inteira.
  const trechos = falas.filter(fala => selecionadas.has(fala)).map(fala => {
    const compacto = citacoes.get(fala);
    const inteiro = citar(fala);
    const extra = inteiro.length - compacto.length;
    if (extra + extraPendencia > limite) return compacto;
    limite -= extra;
    return inteiro;
  });
  return { trechos, revisaoOmitida };
}

function encurtar(texto, limite) {
  if (texto.length <= limite) return texto;
  const corte = segCaracteres.segment(texto).containing(limite - 1).index;
  return texto.slice(0, corte).trimEnd() + '…';
}

function retomarContexto(contexto, pendencia) {
  if (!pendencia) return contexto;
  return contexto.replace(ultimaFalaCitada, (_, quebra, fala) => {
    const partes = frases(fala);
    const ultima = partes.pop() ?? '';
    if (ePergunta(ultima)) {
      const separador = [...ultima.matchAll(/[,;:]\s+/g)].find(parte => {
        const trecho = normalizar(ultima.slice(parte.index + parte[0].length));
        return comecoDePergunta.test(trecho) || pedidoDeConfirmacao.test(trecho);
      });
      const nota = separador && ultima.slice(0, separador.index);
      if (nota && !prefacio.test(normalizar(nota)) && !comecoDePergunta.test(normalizar(nota))) partes.push(nota);
    } else if (!ultima.endsWith('…')) {
      partes.push(ultima);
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

function montarResumo(base, transcricao, pendencia, perguntaAtual) {
  const jaTemCabecalho = base.split('\n').some(linha => linha === paraConferir || linha === confiraMudancas);
  const cabecalho = jaTemCabecalho ? '' : paraConferir;
  const espaco = limiteTema - base.length - Number(Boolean(base));
  const reserva = reservarPendencia(pendencia);
  const extraPendencia = pendencia ? pendencia.length + rotuloAgora.length + 2 - reserva : 0;
  const { trechos, revisaoOmitida } = selecionarTrechos(
    transcricao, espaco - reserva - cabecalho.length, perguntaAtual, extraPendencia
  );

  const corpo = trechos.length ? [base, cabecalho, ...trechos].filter(Boolean).join('\n') : base;
  const resta = limiteTema - corpo.length - Number(Boolean(corpo)) - rotuloAgora.length - 1;
  const jaCitada = trechos.some(trecho => trecho.startsWith('Charles: “') && trecho.endsWith(pendencia + '”'));
  const agora = pendencia && resta > 0 && !jaCitada ? rotuloAgora + encurtar(pendencia, resta) + '”' : '';
  return { texto: [corpo, agora].filter(Boolean).join('\n'), revisaoOmitida };
}

export function sugerirResumo({ contexto, falas, ultimaFala }) {
  const ultimasFrases = frases(ultimaFala);
  const indicePergunta = ultimasFrases.findLastIndex(ePergunta);
  const pergunta = ultimasFrases[indicePergunta];
  const pendencia = ultimasFrases.at(indicePergunta);
  const revisto = retomarContexto(contexto, pendencia);

  const turnos = falas.map(({ papel, texto }) => ({ papel, partes: frases(texto) }));
  turnos.push({ papel: 'charles', partes: ultimasFrases.filter((_, i) => i !== indicePergunta) });
  const transcricao = transcrever(turnos);
  const proposta = montarResumo(encurtar(revisto, limiteTema), transcricao, pendencia, pergunta);
  if (!proposta.revisaoOmitida) return proposta.texto;

  // Quando a revisão não cabe, retire o bloco de citações antigas antes de cortar uma ressalva.
  const reserva = reservarPendencia(pendencia);
  const espacoParaContexto = limiteTema - confiraMudancas.length - reserva - 1;
  const contextoRevisto = encurtar(retirarCitacoes(revisto), espacoParaContexto);
  const base = [contextoRevisto, confiraMudancas].filter(Boolean).join('\n');
  return montarResumo(base, transcricao, pendencia, pergunta).texto;
}
