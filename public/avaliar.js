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
const recusa = /^(?:(?:no|that (?:doesn't|does not) work for me|i (?:can't|cannot) (?:do that|make it)) )+/;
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
const dadosRotulados = new RegExp(String.raw`\b(?:(?:chapter|episode|page|platform|(?<quarto>room)|table|floor) ${numero}|(?<!\bat (?:exactly |about |around )?)${numero} (?:of us|of them|people|guests?|friends?|bags?|suitcases?|tickets?|pounds?|dollars?|euros?|apples?|questions?|(?<chave>keys?)))\b|(?<=\b(?:i(?:'m| am)|we(?:'re| are)) busy [a-z]+ing (?:a|the|my|your|our|his|her|their) (?:(?!(?:all day|every|this|next|last|early|late|on|at|in|for|before|after|until|during|from|by|since|through|and|but|or|if|unless|provided|when)\b)[a-z-]+ ){0,3})${dia} (?=(?:part(?:y|ies)|dinners?|lessons?|meetings?|appointments?|class(?:es)?)\b)`, 'g');
const relativa = new RegExp(String.raw`\b(?:(?:this|next|last|following|previous|same|other|another|different) (?:day|weekday|week|weekend|month|year|date|slot|appointment|arrangement|${dia}|${parteDoDia})|yesterday|today|tomorrow|tonight|dawn|dusk|earlier|later|time|minutes?|hours?|(?:day|week|month|year) (?:before|after)|(?:at|around) (?:breakfast|lunch|dinner))\b|\b(?:before|after|until|during|past) (?:work|school|classes?|breakfast|lunch|dinner|my |the )`);
const condicao = '(?:if|unless|provided|as long as)';
const restricao = new RegExp(`\\b(?:(?:available|free|meet|call|return|come back|be there)(?: at ${camposDaHora})?(?: only)?|only) (?:before|after|until|once|when|whenever|${condicao})\\b|\\b${horario},? ${condicao}\\b`);
const incerta = /(?:^|[,;]\s*)(?:no|maybe|perhaps)\b|\b(?:not sure|unsure|ish|possibly|probably|i (?:(?:(?:don't|do not) )?think|thought|guess)|(?:can't|cannot|won't|not|never) (?:meet|call|go|come|return|make it|do that|be there|be free)|(?:doesn't|does not|won't) work)\b/;
const retratacaoDireta = new RegExp(String.raw`^no(?:[,\s]+i (?:can't|cannot) make it)?(?:\s+(?:thanks|thank you))?[,.!;]\s*(?:${educado}[,.!;\s]+)*(?:actually|correction)[,:\s]*$`);
const chave = '(?:(?:the|my|your|our) )?(?:(?!and |or |to |with |for |from )[a-z-]+ ){0,3}keys?';
const auxiliar = '(?:am|are|is|was|were|can|could|may|must|should|would|will|do|does|did|has|have|had)';
const conjuncaoDeDestino = String.raw`(?:,? (?:and(?:/or)?|or(?: else)?|but|as well as|along with|together with|plus) |, )`;
const determinanteDoQuarto = '(?:a|an|the|my|your|our|his|her|their|this|that|these|those|another|any)';
const limiteDoModificador = String.raw`(?:rooms?|${determinanteDoQuarto}|${auxiliar}|and|or|but|for|from|in|on|to|with|at|by|near|inside|outside|about|of|not)`;
const quartoComModificadores = String.raw`(?:(?!${limiteDoModificador} )[a-z-]+ )*room`;
const quartoCoordenado = String.raw`(?:${determinanteDoQuarto} ${quartoComModificadores}|(?:hotel )?room)`;
const auxiliarNegado = String.raw`(?:(?:are|is|was|were|could|might|must|should|would|do|does|did|has|have|had)n't|can't|won't|shan't|cannot)`;
const verboDeEstadoDoQuarto = '(?:need|require|look|seem|remain|feel|smell|face|overlook|open|close|stay|cost|work)';
const verboDoQuarto = flexao => String.raw`(?:${auxiliar}|${auxiliarNegado}|might|shall|${verboDeEstadoDoQuarto}${flexao})`;
// Após 's, um substantivo como em "closed door" mantém o quarto no destino da chave.
const estadoDoQuarto = '(?:ready|(?:un)?clean|dirty|open|closed|available|free)';
const complementoDoPredicativo = String.raw`(?: (?:for|to)(?: (?!and\b|or\b|but\b)[a-z'-]+)+)?`;
// Advérbios finais podem encerrar a oração, como em "ready now" ou "closed, though".
const fimDoPredicativo = String.raw`(?=(?: (?:yet|already|(?:right |by )?now|at the moment))?(?:,? though|, however)? *(?:[.!?;]|$))`;
const predicativoDoQuarto = String.raw`(?:still )?(?:${estadoDoQuarto}|(?:(?:not(?: at all)?|already|being|been|too|very) )+[a-z]+(?:-[a-z]+)*)${complementoDoPredicativo}${fimDoPredicativo}`;
const predicadoDoQuarto = flexao => [
  String.raw`'(?:re|ll|ve|d)\b`,
  String.raw`'s ${predicativoDoQuarto}`,
  String.raw` (?:(?:still|already|also|just|often|always|never|[a-z]{3,}ly) )*${verboDoQuarto(flexao)}\b(?!['-])`
].join('|');
// Após a coordenação, um quarto sem "for" pode ser o sujeito da próxima oração.
const quartoSemPreposicao = String.raw`${quartoCoordenado}(?:s\b(?!${predicadoDoQuarto('')})|\b(?!${predicadoDoQuarto('s')}))`;
const quartoComPreposicao = String.raw`for (?:${determinanteDoQuarto} )?${quartoComModificadores}s?\b`;
const quartoComoDestino = String.raw`(?:also |maybe |perhaps )?(?:${quartoComPreposicao}|${quartoSemPreposicao})(?! (?:lockers?|attendants?|service)\b)`;
const destinoArmario = String.raw` for (?:the (?:same )?|a |my |your )?(?:(?:luggage|storage|suitcase) )?lockers?\b(?!${conjuncaoDeDestino}${quartoComoDestino})`;
const acaoDaOferta = new RegExp(String.raw`(?<!\b(?:the|an?|my|your|our|their) )\b(?:meet|talk|speak|attend|make it|do that|be there|get (?:there|back)|(?:come|go|arrive)(?! (?:to|at) (?:the )?(?:lifts?|elevators?|lockers?|parking)\b)|(?:video call|(?<!\bvideo )call)(?! (?:reception|the front desk)\b)|return(?! ${chave}\b)|pick(?:ing)? ${chave} up(?!${destinoArmario})|(?:pick(?:ing)? up|collect(?:ing)?|get(?:ting)?) (?:(?=(?<chaveDoArmario>${chave}\b${destinoArmario}))\k<chaveDoArmario>(?:,? (?:and|or) |, ))*${chave}\b(?!${destinoArmario})|${chave} (?:pickup|collection)(?!${destinoArmario})|check in|(?:join|take|get on) (?:the |our )?(?:video )?call|take (?:the |a )?table)\b`);
const pendencia = new RegExp(String.raw`\b(?:unavailable|(?:i(?:'m| am)|we(?:'re| are)) busy(?!(?: [a-z]+ing(?: (?:(?!\b(?:then|at ${camposDaHora}|(?<!for )${dia}|(?:and|but|or) (?:[a-z]+ ){0,2}[a-z]+(?: ${auxiliar}|'(?:m|s|re|ll|ve|d)))\b)[^,.!?;])+?)?)? (?:(?:right )?now|at the moment)(?=[.!?,;]|$))|(?:doesn't|does not|won't) work|(?:(?:cannot|can't|couldn't|wouldn't|won't|not|never|unable to|not able to) (?:be (?:able to )?|going to )?|(?:don't|do not) (?:want|plan) to )(?:${acaoDaOferta.source}|(?:be )?(?:free|available))|reschedul(?:e|ing)|postpon(?:e|ing)|(?:cancel|change|move|rearrange|rebook) (?:it|that|the (?:booking|reservation|call|meeting|appointment|time)))\b`);
const assuntoParalelo = new RegExp(String.raw`^\s*(?:${condicao}\b[^,.!?;]*,\s*)?(?:(?:when )?is|when does) (?:the )?(?:hotel )?(?:reception|front desk) (?:open(?: to (?:(?:hotel )?guests|visitors|the public))?|closed?|on the [a-z]+ floor(?: (?:near|by|next to) the (?:main )?(?:entrance|exit|lobby))?)(?: (?:here|(?:right )?now))?[.!?,;\s]*$|(?<!^\s*${condicao}\b[^,.!?;]*)\b(?:bags?|luggage|baggage|suitcases?|lifts?|elevators?|lockers?|parking|call (?:reception|the front desk)|(?:return|leave|drop off) ${chave}|price|costs?|charge|fee)\b`);
const comecoDeOracao = new RegExp(String.raw`^(?:(?<pergunta>(?:${condicao}\b[^,.!?;]*,\s*)?(?:when|where|what|why|how|who|which|${auxiliar} [a-z]+))|(?!${condicao}\b)(?:(?:a|an|any|the|my|our|your) )?[a-z]+(?: [a-z]+)?(?: (?:${auxiliar}|(?:cost|open|close|stay|work)s?)|'(?:m|s|re|ll|ve|d)))\b`);
const limite = '(?:(?:around|about|almost|roughly|nearly|approximately|maybe|perhaps|before|after|by|until|between|from|or|not|except|instead of) (?:at |on |in the )?)';
const dadosDeHorario = new RegExp(`\\b(${limite})?(?:${camposDaHora}|(${dia})|(${parteDoDia})|((?:mid-?)${parteDoDia}|${hora}(?:-?ish)?|(?:the |on )[0-9]{1,2}(?:st|nd|rd|th)(?! floor\\b)|${minutosFalados}|pm|in the am|o'clock))\\b`, 'g');
const meridianoPontuado = /\b([ap])\.m\b(\.)?/g;
const normalizar = texto => texto.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'");
const semPontuacao = (texto, pausas = /[;,]+|[.!](?=\s)/g) => texto.replace(meridianoPontuado, '$1m')
  .replace(/[.!?,;\s]+$/, '').replace(pausas, ' ').replace(/\s+/g, ' ').trim();
const semCortesia = texto => texto.replace(cortesia, '');
// Nos casos de 'd e 's, o complemento precisa indicar o auxiliar nas duas formas.
const palavra = "[\\p{L}\\p{M}\\p{N}_'-]";
const semAuxiliarAnterior = '(?<!(?:can|could|may|might|will|would|should|shall|must|do|does|did)[,;.!\\s]+)';
const contracoes = [
  ["i'm", 'i am'], ["we're", 'we are'],
  ["i've", 'i have', '', semAuxiliarAnterior], ["we've", 'we have', '', semAuxiliarAnterior],
  ["i'll", 'i will'], ["we'll", 'we will'],
  ["can't", 'cannot'], ["don't", 'do not'], ["didn't", 'did not'], ["doesn't", 'does not'],
  ["hasn't", 'has not'], ["isn't", 'is not'], ["wouldn't", 'would not'],
  ["i'd", 'i would', '(?:like|prefer|watch|take|see|try|borrow|travel)'],
  ["where's", 'where is', '(?:the nearest|another) (?:underground|tube|subway) station'],
  ["there's", 'there is', 'a (?:reservation|booking)'],
  ["that's", 'that is', '(?:not )?(?:fine|perfect)'],
  ["it's", 'it is', 'on (?:hold|king street)|leaving from|platform|(?:for )?(?:two|2)|too small'],
  ["blouse's", 'blouse is', 'too small']
];

function conversor(de, para) {
  const trocas = new Map();
  const expressoes = contracoes.map(par => {
    const origem = par[de];
    trocas.set(origem, par[para]);
    const [, , contexto, anterior = ''] = par;
    const seguinte = contexto ? `(?:${contexto.replaceAll(' ', '\\s+')})(?!${palavra})` : '[a-z]';
    return `${anterior}${origem.replaceAll(' ', '\\s+')}(?=\\s+${seguinte})`;
  });
  const forma = new RegExp(`(?<!${palavra})(?:${expressoes.join('|')})`, 'gu');
  return texto => texto.replace(forma, trecho => trocas.get(trecho.replace(/\s+/g, ' ')));
}

const expandir = conversor(0, 1);
const abreviar = conversor(1, 0);

function horarioDiverge(texto, [hora, minuto, dia], anuencia = false) {
  const periodo = hora < 12 ? 'morning' : hora < 18 ? 'afternoon' : 'evening';
  const frases = texto.replace(retratacaoDireta, '').replace(/\s+/g, ' ').replace(meridianoPontuado, (trecho, letra, ponto, pos, fala) =>
    letra + 'm' + (ponto && comecoDeOracao.test(fala.slice(pos + trecho.length).trimStart()) ? '.' : ''))
    .match(/[^.!?;]*[.!?;]+|[^.!?;]+$/g) ?? [];
  return frases.some(frase => {
    const contexto = frase.replace(dadosRotulados, '$<chave>').trim();
    // O número do quarto fica fora da leitura do horário. O quarto ainda pode ser um destino da chave.
    const contextoDaAcao = frase.replace(dadosRotulados, '$<quarto>$<chave>');
    const trataDaOferta = acaoDaOferta.test(contextoDaAcao);
    const pergunta = terminaEmPergunta.test(frase) || perguntaDireta.test(frase.trim()) || anuencia && comecoDeOracao.exec(contexto)?.groups.pergunta;
    if (relativa.test(contexto) || restricao.test(contexto) || pergunta && trataDaOferta) return true;
    if (anuencia && (pendencia.test(contextoDaAcao) || (pergunta || incerta.test(contexto)) && (trataDaOferta || !assuntoParalelo.test(frase)))) return true;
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
  const prepararAnterior = frase => semCortesia(semPontuacao(frase, /,+/g));
  const semHesitacao = frase => frase.replace(/^(?:maybe|perhaps) /, '');
  let inicio = 0;
  let exigeDado = false;
  for (const marca of texto.matchAll(corrige)) {
    const trechoAnterior = texto.slice(inicio, marca.index).trim();
    const anterior = horarioOfertado && inicio && fimDaProposta.test(`.${trechoAnterior}`) ? '' : trechoAnterior.replace(/^[.!;]+$/, '');
    const semArremate = anterior.replace(fimDaProposta, '');
    const revisada = prepararAnterior(semArremate);
    const possivel = semHesitacao(revisada);
    const explicita = marca[1] !== 'sorry' && (/^(?:actually|correction)$/.test(marca[1]) ? /[,;.!?]$/ : /[;.!?]$/).test(anterior);
    const temHorario = horarioOfertado && (propostaDeHorario.test(revisada)
      || !incerta.test(revisada) && propostaDeHorario.test(revisada.split(/ (?:by|near|outside|inside|from|with|to|in|at the) /, 1)[0]));
    const novaProposta = /i\s+mean$/.test(marca[1]) && (revisada === 'wait' || solucao.test(revisada)
      || temHorario || propostaCurta.test(possivel) || propostaDaCena?.test(possivel)
      || [expandir, abreviar].some(converter => {
        const equivalente = prepararAnterior(converter(semArremate));
        return solucao.test(equivalente) || propostaDaCena?.test(semHesitacao(equivalente));
      })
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
  const proposta = cena.habilidade === 'combinar' ? propostaDeHorario : propostasDaCena.get(cena.id);
  const { resposta, exigeDado } = ultimaResposta(normalizar(texto).trim(), solucao, proposta, horariosDasOfertas.get(cena.id)?.[etapa]);
  const normalizada = semPontuacao(resposta);
  const dita = semCortesia(normalizada);
  const prefixo = /^(?:just to (?:check|confirm)|let me (?:check|confirm))(?::)? /;
  const conteudo = dita.replace(prefixo, '');
  const conferindo = conteudo !== dita;
  const prepararConteudo = frase => semCortesia(semPontuacao(frase)).replace(prefixo, '');
  const porExtenso = prepararConteudo(expandir(resposta));
  const abreviada = prepararConteudo(abreviar(resposta));
  const aceitaConteudo = [conteudo, porExtenso, abreviada].some(forma => solucao.test(forma));
  const exemplo = normalizar(cena.exemplo.en);
  const prepararModelo = frase => semCortesia(semPontuacao(frase));
  const coincide = (frase, modelo) => frase === modelo || semCortesia(frase.replace(recusa, '')) === modelo;
  // A concordância nos dois sentidos preserva pausas dentro da contração.
  const copia = coincide(conteudo, prepararModelo(exemplo))
    || (coincide(porExtenso, prepararModelo(expandir(exemplo)))
      && coincide(abreviada, prepararModelo(abreviar(exemplo))));
  if (estrategiaDeEscuta.some(pedido => pedido.test(dita))) return { estado: 'repetir', feedback: 'Ouça essa parte de novo. Depois, responda quando quiser.', estrategia: true, copia };
  const pergunta = terminaEmPergunta.test(resposta);
  const concordou = !exigeDado && !pergunta && etapa !== 'confirmacao' && cena.oferta?.includes(etapa)
    && (aceiteOferta.test(conteudo) || aceiteBreve.test(normalizada) || (cena.encontro && conteudo === 'see you then'));
  if ((aceitaConteudo && (!pergunta || etapa !== 'confirmacao' && perguntaDireta.test(conteudo))) || concordou)
    return { estado: 'avancar', feedback: etapa === 'confirmacao' ? cena.desfecho : 'Certo. Vamos continuar.', estrategia: conferindo, copia };
  if (pedeAlternativa.test(dita.replace(recusa, '')))
    return { estado: 'alternativa', feedback: `Você pediu outra opção. Ouça o que está disponível e tente de novo. ${cena.tarefas[etapa]}`, estrategia: true, copia };
  return { estado: 'esclarecer', feedback, estrategia: conferindo && aceitaConteudo, copia };
}
