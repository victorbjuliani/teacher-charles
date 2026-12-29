const educado = '(?:please|yes|yeah|sure|okay|ok|thanks|thank you)';
const cortesia = new RegExp(`^(?:${educado} )+|(?: ${educado})+$`, 'g');
const fimDaProposta = new RegExp(`[.!?;][, ]*${educado}(?:[.!?;, ]+${educado})*[.!?;, ]*$`);
const estrategiaDeEscuta = [
  /^(?:i (?:don't|do not) understand )?(?:(?:could|can|would) you )?(?:repeat(?: (?:that|it|the (?:question|time|number)))?|say (?:that|it) again)$/,
  /^(?:(?:could|can|would) you )?(?:speak|say (?:that|it)) (?:(?:a bit |more )?slowly|(?:a bit )?slower)$/,
  /^(?:i (?:didn't|did not) (?:hear|catch) (?:that|it)|what did you say)$/,
  /^(?:did you say|do you mean|was that) [a-z0-9][a-z0-9 ':.-]*$/
];
const aceiteOferta = /^(?:that (?:works(?: for me)?|sounds (?:good|great))|that(?:'s| is) (?:fine|perfect)|(?:i|we) can (?:do that|make it)|i(?:'ll| will) take it)$/;
const aceiteBreve = /^(?:yes|yeah|sure|okay|ok)(?: (?:please|thanks|thank you))?$/;
const recusa = /^(?:(?:no|that (?:doesn't|does not) work for me|i can't (?:do that|make it)) )+/;
const opcao = '(?:(?:another|(?:a )?different) (?:one|option|time|day|seat|table)|something else)';
const dia = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)';
const numeros = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
const hora = `(?:${numeros}|[0-9]{1,2}(?::[0-9]{2})?)`;
const inteiro = fonte => new RegExp(`^(?:${fonte})$`);
const pedeAlternativa = inteiro([
  `(?:(?:could|can) (?:i|we) (?:have|try|choose|do) ${opcao}|(?:do|would) you have (?:any )?(?:${opcao}|other options|anything else))`,
  `(?:is there|how about) (?:${opcao}|(?:an? )?(?:earlier|later) (?:time|train|bus|flight))`,
  /(?:what else (?:is available|can (?:i|we) (?:do|try))|(?:any )?other (?:options|times|days|seats|tables))/.source,
  `(?:(?:can|could) (?:we|i) (?:meet|go|come|call) (?:on ${dia}|at ${hora}(?: (?:am|pm))?)|how about (?:on |at )?(?:${dia}|earlier|later|tomorrow|${hora})) instead`,
  /(?:i(?:'d| would) prefer (?:an? |the )?(?:aisle seat|window seat|seat near the (?:front|back)|earlier time|later time)|(?:can|could) i sit near the (?:front|back) instead)/.source
].join('|'));
const perguntaDireta = /^(?:no )?(?:(?:can|could|may|would) (?:i|we|you)|(?:do|would) you have|where(?:'s| is)|is there|how about) /;
const terminaEmPergunta = /\?[.!?,;\s]*$/;
const corrige = /\b((?:sorry[,\s]+)?i\s+mean|actually|correction|sorry)\b[:,\s]*/g;
const quantidadeProposta = `(?:just |only )?(?:${numeros}|[0-9]+)(?: apples| people)?`;
const horariosDasOfertas = new Map([
  ['cafe', { abertura: [10, 0, 'friday'], virada: [11, 0, 'friday'] }],
  ['visita-museu', { virada: [12, 30, 'sunday'] }], ['video-chamada', { virada: [19, 0, 'tuesday'] }],
  ['hotel', { virada: [15, 0] }], ['mesa-restaurante', { virada: [19, 0] }]
]);
const parteDoDia = '(?:morning|afternoon|evening|night)';
const minutosFalados = `(?:zero|oh (?:${numeros})|${numeros}|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twenty|thirty|forty|fifty)(?:[ -](?:${numeros}))?)`;
const camposDaHora = `(?:exactly )?(?:(half past|(?:a )?quarter (?:past|to)) )?(${numeros}|noon|midday|midnight|[0-9]{1,2})(?::([0-9]{2})| (${minutosFalados}))?(?: o'clock)?(?: sharp)?(?: (am|pm|in the ${parteDoDia}|at night))?(?: sharp)?`;
const dataParcial = `(?:on )?${dia}(?: (?:in the )?${parteDoDia})?`;
const horario = `(?:${dataParcial}(?: at ${camposDaHora})?|(?:at )?${camposDaHora}(?: ${dataParcial})?)`;
const propostaDeHorario = inteiro(`(?:see you|call me|let's (?:meet|talk|make it)|(?:i|we)(?:'ll| can| will) (?:meet|do|go|speak|talk|call|come back|return|make it|be there)|i(?:'m| am) free|i (?:meant|prefer)|it(?:'s| starts)) ${horario}|${horario}(?: (?:works? for (?:me|us)|is (?:fine|good|great|perfect)))?`);
const propostaCurta = inteiro(`${horario}|${quantidadeProposta}`);
const propostasDaCena = new Map([
  ['fruta-feira', inteiro(`(?:no )?(?:(?:i (?:want|asked for|said|only wanted)|i(?:'d| would) like|i'll take|i'm paying for|(?:can|could) i have) )?${quantidadeProposta}`)],
  ['mesa-restaurante', inteiro(`(?:no )?(?:(?:i|we) have (?:a )?(?:reservation|booking) for |(?:a )?table for |(?:it's|we're) (?:for )?)?${quantidadeProposta}`)]
]);
const numero = `(?:[0-9]+|${minutosFalados})`;
const numeroRotulado = new RegExp(`\\b(?:(?:chapter|episode|page|platform|room|table|floor) ${numero}|(?<!\\bat (?:exactly |about |around )?)${numero} (?:of us|of them|people|guests?|friends?|bags?|suitcases?|tickets?|pounds?|dollars?|euros?|keys?|apples?|questions?))\\b`, 'g');
const relativa = /\b(?:yesterday|today|tomorrow|tonight|dawn|dusk|earlier|later|time|minutes?|hours?|(?:this|next|last|following|previous|same|other|another|different) (?:day|week|weekend|month|year|date|slot)|(?:day|week|month|year) (?:before|after)|(?:at|around) (?:breakfast|lunch|dinner))\b|\b(?:before|after|until|during|past) (?:work|school|classes?|breakfast|lunch|dinner|my |the )/;
const restricao = new RegExp(`\\b(?:(?:available|free|meet|call|return|come back|be there)(?: at ${camposDaHora})?(?: only)?|only) (?:before|after|until|once|when|whenever|if|unless)\\b`);
const incerta = /(?:^|[,;]\s*)(?:no|maybe|perhaps)\b|\b(?:not sure|unsure|ish|possibly|probably|i (?:think|thought|guess)|(?:can't|cannot|won't|not|never) (?:meet|call|go|come|return|make it|do that|be there|be free)|(?:doesn't|does not|won't) work)\b/;
const retratacaoDireta = new RegExp(`^no(?:[,\\s]+i can't make it)?[,.!;]\\s*(?:${educado}[,.!;\\s]+)*(?:actually|correction)[,:\\s]*$`);
const acaoDaOferta = /(?<!\b(?:the|an?|my|your|our|their) )\b(?:meet|talk|come|go|arrive|attend|get (?:there|back)|make it|do that|be there|call(?! (?:reception|the front desk)\b)|return(?! (?:the |my |your )?(?:room )?keys?\b))\b/;
const pendencia = new RegExp(`\\b(?:unavailable|(?:doesn't|does not|won't) work|(?:cannot|can't|couldn't|wouldn't|won't|not|never|unable to|not able to) (?:be able to )?(?:${acaoDaOferta.source}|(?:be )?(?:free|available))|reschedul(?:e|ing)|postpon(?:e|ing)|(?:change|move|rearrange|rebook) (?:it|that|the (?:booking|reservation|call|meeting|appointment|time)))\\b`);
const assuntoParalelo = /\b(?:bags?|luggage|baggage|suitcases?|lockers?|reception|front desk|(?:return|leave|drop off) (?:the |my |your )?(?:room )?keys?|lift|elevator|parking|price|cost|charge|fee)\b/;
const sujeito = '(?:i|you|we|he|she|it|they|there|this|that)';
const comecoDeOracao = new RegExp(`^(?:(?<pergunta>when|where|what|why|how|who|which|(?:am|are|is|was|were|can|could|may|must|should|would|will|do|does|did) (?:${sujeito}|(?:a|an|any|the|my|our|your) [a-z]+|${assuntoParalelo.source}))|${sujeito})\\b`);
const limite = '(?:(?:around|about|almost|roughly|nearly|approximately|maybe|perhaps|before|after|by|until|between|from|or|not|except|instead of) (?:at |on |in the )?)';
const dadosDeHorario = new RegExp(`\\b(${limite})?(?:${camposDaHora}|(${dia})|(${parteDoDia})|((?:mid-?)${parteDoDia}|${hora}(?:-?ish)?|(?:the |on )[0-9]{1,2}(?:st|nd|rd|th)(?! floor\\b)|${minutosFalados}|pm|in the am|o'clock))\\b`, 'g');
const meridianoPontuado = /\b([ap])\.m\b(\.)?/g;
const normalizar = texto => texto.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'");
const semPontuacao = (texto, pausas = /[;,]+|[.!](?=\s)/g) => texto.replace(meridianoPontuado, '$1m')
  .replace(/[.!?,;\s]+$/, '').replace(pausas, ' ').replace(/\s+/g, ' ').trim();
const semCortesia = texto => texto.replace(cortesia, '');

function horarioDiverge(texto, [hora, minuto, dia], anuencia = false) {
  const periodo = hora < 12 ? 'morning' : hora < 18 ? 'afternoon' : 'evening';
  const frases = texto.replace(retratacaoDireta, '').replace(/\s+/g, ' ').replace(meridianoPontuado, (trecho, letra, ponto, pos, fala) =>
    letra + 'm' + (ponto && comecoDeOracao.test(fala.slice(pos + trecho.length).trimStart()) ? '.' : ''))
    .match(/[^.!?;]*[.!?;]+|[^.!?;]+$/g) ?? [];
  return frases.some(frase => {
    const contexto = frase.replace(numeroRotulado, '').trim();
    const pergunta = terminaEmPergunta.test(frase) || perguntaDireta.test(frase.trim()) || anuencia && comecoDeOracao.exec(contexto)?.groups.pergunta;
    if (relativa.test(contexto) || restricao.test(contexto) || pergunta && acaoDaOferta.test(contexto)) return true;
    if (anuencia && (pendencia.test(contexto) || (pergunta || incerta.test(contexto)) && !assuntoParalelo.test(frase))) return true;
    return [...contexto.matchAll(dadosDeHorario)].some(([, limite, fracao, valor, minutos, porExtenso, turno, diaDito, parteDita, indicio]) => {
      if (pergunta || limite || indicio || incerta.test(contexto)) return true;
      if (diaDito || parteDita) return diaDito ? diaDito !== dia : parteDita.replace('night', 'evening') !== periodo;
      const dita = /^\d/.test(valor) ? Number(valor) : ({ noon: 12, midday: 12, midnight: 0 }[valor] ?? numeros.split('|').indexOf(valor) + 1);
      const turnoDito = turno?.replace(/^(?:in the|at) /, '').replace('night', 'evening');
      const minutosAceitos = minuto === 30 ? /^(?:30|thirty|half past)$/ : /^(?:00|zero)$/;
      return (dita !== (hora % 12 || 12) && (turno || dita !== hora))
        || (turno && turnoDito !== periodo && turnoDito !== (hora < 12 ? 'am' : 'pm'))
        || !minutosAceitos.test([fracao, minutos, porExtenso].filter(Boolean).join(' ') || '00');
    });
  });
}
function ultimaResposta(texto, solucao, propostaDaCena, horarioOfertado) {
  if (horarioOfertado) texto = texto.replace(/(\d)\.(?=\d{2}\b)/g, '$1:').replace(/(\d)(?=[ap]\.?m\b)/g, '$1 ');
  let inicio = 0;
  let exigeDado = false;
  for (const marca of texto.matchAll(corrige)) {
    const trechoAnterior = texto.slice(inicio, marca.index).trim();
    const anterior = horarioOfertado && inicio && fimDaProposta.test(`.${trechoAnterior}`) ? '' : trechoAnterior.replace(/^[.!;]+$/, '');
    const revisada = semCortesia(semPontuacao(anterior.replace(fimDaProposta, ''), /,+/g));
    const possivel = revisada.replace(/^(?:maybe|perhaps) /, '');
    const pausa = /^(?:actually|correction)$/.test(marca[1]) ? /[,;.!?]$/ : /[;.!?]$/;
    const explicita = marca[1] !== 'sorry' && pausa.test(anterior);
    const temHorario = horarioOfertado && (propostaDeHorario.test(revisada)
      || !incerta.test(revisada) && propostaDeHorario.test(revisada.split(/ (?:by|near|outside|inside|from|with|to|in|at the) /, 1)[0]));
    const novaProposta = /i\s+mean$/.test(marca[1]) && (revisada === 'wait' || solucao.test(revisada)
      || temHorario || propostaCurta.test(possivel) || propostaDaCena?.test(possivel)
      || horarioOfertado && anterior.includes('?') && horarioDiverge(anterior, horarioOfertado));
    const desculpa = marca[1] === 'sorry' && !terminaEmPergunta.test(anterior)
      && (temHorario || (/[.!]$/.test(anterior) && propostaCurta.test(semCortesia(semPontuacao(anterior, /,+/g)))));
    if (anterior && !explicita && !novaProposta && !desculpa) continue;
    inicio = marca.index + marca[0].length;
    exigeDado = (!temHorario && (desculpa || (novaProposta && fimDaProposta.test(anterior) && revisada !== 'wait')))
      || (!anterior && exigeDado);
  }
  return { resposta: texto.slice(inicio), exigeDado: exigeDado || horarioOfertado && horarioDiverge(texto.slice(0, inicio), horarioOfertado, true) };
}
export function avaliar(cena, etapa, texto) {
  const regra = cena?.criterios?.[etapa];
  const feedback = cena?.tarefas?.[etapa] ?? 'Diga em inglês o que você entendeu ou o que precisa.';
  if (!(regra instanceof RegExp) || typeof texto !== 'string') return { estado: 'esclarecer', feedback, estrategia: false, copia: false };
  const solucao = inteiro(regra.source);
  const { resposta, exigeDado } = ultimaResposta(normalizar(texto).trim(), solucao, cena.habilidade === 'combinar' ? propostaDeHorario : propostasDaCena.get(cena.id), horariosDasOfertas.get(cena.id)?.[etapa]);
  const normalizada = semPontuacao(resposta);
  const dita = semCortesia(normalizada);
  const prefixo = /^(?:just to (?:check|confirm)|let me (?:check|confirm))(?::)? /;
  const conferindo = prefixo.test(dita);
  const conteudo = dita.replace(prefixo, '');
  const modelo = semCortesia(semPontuacao(normalizar(cena.exemplo.en)));
  const copia = conteudo === modelo || semCortesia(conteudo.replace(recusa, '')) === modelo;
  if (estrategiaDeEscuta.some(pedido => pedido.test(dita))) return { estado: 'repetir', feedback: 'Ouça essa parte de novo. Depois, responda quando quiser.', estrategia: true, copia };
  const pergunta = terminaEmPergunta.test(resposta);
  const concordou = !exigeDado && !pergunta && etapa !== 'confirmacao' && cena.oferta?.includes(etapa)
    && (aceiteOferta.test(conteudo) || aceiteBreve.test(normalizada) || (cena.encontro && conteudo === 'see you then'));
  if ((solucao.test(conteudo) && (!pergunta || etapa !== 'confirmacao' && perguntaDireta.test(conteudo))) || concordou)
    return { estado: 'avancar', feedback: etapa === 'confirmacao' ? cena.desfecho : 'Certo. Vamos continuar.', estrategia: conferindo, copia };
  if (pedeAlternativa.test(dita.replace(recusa, '')))
    return { estado: 'alternativa', feedback: `Você pediu outra opção. Ouça o que está disponível e tente de novo. ${cena.tarefas[etapa]}`, estrategia: true, copia };
  return { estado: 'esclarecer', feedback, estrategia: conferindo && solucao.test(conteudo), copia };
}
