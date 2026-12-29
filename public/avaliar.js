const educado = '(?:please|yes|yeah|sure|okay|ok|thanks|thank you)';
const inicio = new RegExp(`^(?:${educado} )+`);
const fim = new RegExp(`(?: ${educado})+$`);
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
const pedeAlternativa = [
  new RegExp(`^(?:(?:could|can) (?:i|we) (?:have|try|choose|do) ${opcao}|(?:do|would) you have (?:any )?(?:${opcao}|other options|anything else))$`),
  new RegExp(`^(?:is there|how about) (?:${opcao}|(?:an? )?(?:earlier|later) (?:time|train|bus|flight))$`),
  /^(?:what else (?:is available|can (?:i|we) (?:do|try))|(?:any )?other (?:options|times|days|seats|tables))$/,
  new RegExp(`^(?:(?:can|could) (?:we|i) (?:meet|go|come|call) (?:on ${dia}|at ${hora}(?: (?:am|pm))?)|how about (?:on |at )?(?:${dia}|earlier|later|tomorrow|${hora})) instead$`),
  /^(?:i(?:'d| would) prefer (?:an? |the )?(?:aisle seat|window seat|seat near the (?:front|back)|earlier time|later time)|(?:can|could) i sit near the (?:front|back) instead)$/
];
const perguntaDireta = /^(?:no )?(?:(?:can|could|may|would) (?:i|we|you)|(?:do|would) you have|where(?:'s| is)|is there|how about) /;
const terminaEmPergunta = /\?[.!?,;\s]*$/;
const corrige = /\b((?:sorry[,\s]+)?i\s+mean|actually|correction|sorry)\b[:,\s]*/g;
const horaProposta = `(?:${hora}|(?:${numeros}) thirty|half past (?:${numeros}))(?: (?:am|pm|o'clock|in the evening))?`;
const horarioProposto = `(?:(?:on )?${dia} at ${horaProposta}|(?:at )?${horaProposta}(?: on ${dia})?)`;
const quantidadeProposta = `(?:just |only )?(?:${numeros}|[0-9]+)(?: apples| people)?`;
const inteiro = fonte => new RegExp(`^(?:${fonte})$`);
const propostaCurta = inteiro(`${horarioProposto}|${quantidadeProposta}`);
const compromisso = `(?:${horarioProposto}|(?:on )?${dia}(?: morning)?)`;
const encontro = "(?:see you|call me|let's (?:meet|talk|make it)|(?:i|we)(?:'ll| can| will) (?:meet|do|go|speak|talk|call)|i(?:'m| am) free)";
const propostasDaCena = new Map([
  ['combinar', inteiro(`(?:${encontro} )?${compromisso}|${compromisso} (?:works? for me|is (?:fine|good|great|perfect))`)],
  ['fruta-feira', inteiro(`(?:no )?(?:(?:i (?:want|asked for|said|only wanted)|i(?:'d| would) like|i'll take|i'm paying for|(?:can|could) i have) )?${quantidadeProposta}`)],
  ['mesa-restaurante', inteiro(`(?:no )?(?:(?:i|we) have (?:a )?(?:reservation|booking) for |(?:a )?table for |(?:it's|we're) (?:for )?)?${quantidadeProposta}`)]
]);
const normalizar = texto => texto.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'");
const semPontuacao = (texto, pausas = /[;,]+|[.!](?=\s)/g) => texto.replace(/\b([ap])\.m\b\.?/g, '$1m')
  .replace(/[.!?,;\s]+$/, '').replace(pausas, ' ').replace(/\s+/g, ' ').trim();
const semCortesia = texto => texto.replace(inicio, '').replace(fim, '');

function ultimaResposta(texto, solucao, propostaDaCena) {
  let inicio = 0;
  let exigeDado = false;
  for (const marca of texto.matchAll(corrige)) {
    const anterior = texto.slice(inicio, marca.index).trim();
    const proposta = semCortesia(semPontuacao(anterior, /,+/g));
    const revisada = semCortesia(semPontuacao(anterior.replace(fimDaProposta, ''), /,+/g));
    const possivel = revisada.replace(/^(?:maybe|perhaps) /, '');
    const pausa = /^(?:actually|correction)$/.test(marca[1]) ? /[,;.!?]$/ : /[;.!?]$/;
    const explicita = marca[1] !== 'sorry' && pausa.test(anterior);
    const novaProposta = /i\s+mean$/.test(marca[1]) && (revisada === 'wait' || solucao.test(revisada)
      || propostaCurta.test(possivel) || propostaDaCena?.test(possivel));
    const desculpa = marca[1] === 'sorry' && /[.!]$/.test(anterior) && !terminaEmPergunta.test(anterior)
      && propostaCurta.test(proposta);
    if (anterior && !explicita && !novaProposta && !desculpa) continue;
    inicio = marca.index + marca[0].length;
    exigeDado = desculpa || (novaProposta && fimDaProposta.test(anterior) && revisada !== 'wait') || (!anterior && exigeDado);
  }
  return { resposta: texto.slice(inicio), exigeDado };
}

export function avaliar(cena, etapa, texto) {
  const regra = cena?.criterios?.[etapa];
  const feedback = cena?.tarefas?.[etapa] ?? 'Diga em inglês o que você entendeu ou o que precisa.';
  if (!(regra instanceof RegExp) || typeof texto !== 'string') return { estado: 'esclarecer', feedback, estrategia: false, copia: false };
  const solucao = inteiro(regra.source);
  const tipo = cena.habilidade === 'combinar' ? 'combinar' : cena.id;
  const { resposta, exigeDado } = ultimaResposta(normalizar(texto).trim(), solucao, propostasDaCena.get(tipo));
  const normalizada = semPontuacao(resposta);
  const dita = semCortesia(normalizada);
  const prefixo = /^(?:just to (?:check|confirm)|let me (?:check|confirm))(?::)? /;
  const conferindo = prefixo.test(dita);
  const conteudo = dita.replace(prefixo, '');
  const modelo = semCortesia(semPontuacao(normalizar(cena.exemplo.en)));
  const copia = conteudo === modelo || semCortesia(conteudo.replace(recusa, '')) === modelo;
  if (estrategiaDeEscuta.some(pedido => pedido.test(dita))) {
    return { estado: 'repetir', feedback: 'Ouça essa parte de novo. Depois, responda quando quiser.', estrategia: true, copia };
  }
  const pergunta = terminaEmPergunta.test(resposta);
  const podePerguntar = etapa !== 'confirmacao' && perguntaDireta.test(conteudo);
  const concordou = !exigeDado && !pergunta && etapa !== 'confirmacao' && cena.oferta?.includes(etapa)
    && (aceiteOferta.test(conteudo) || aceiteBreve.test(normalizada) || (cena.encontro && conteudo === 'see you then'));
  if ((solucao.test(conteudo) && (!pergunta || podePerguntar)) || concordou) {
    return { estado: 'avancar', feedback: etapa === 'confirmacao' ? cena.desfecho : 'Certo. Vamos continuar.', estrategia: conferindo, copia };
  }
  const novaProposta = dita.replace(recusa, '');
  if (pedeAlternativa.some(pedido => pedido.test(novaProposta))) {
    return { estado: 'alternativa', feedback: `Você pediu outra opção. Ouça o que está disponível e tente de novo. ${cena.tarefas[etapa]}`, estrategia: true, copia };
  }
  return { estado: 'esclarecer', feedback, estrategia: conferindo && solucao.test(conteudo), copia };
}
