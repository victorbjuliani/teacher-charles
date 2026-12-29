const textosEscuta = {
  inicial: 'Toque no botão de ouvir. Use Devagar se quiser mais tempo para acompanhar a fala.',
  ritmo: 'Ouça com atenção ao detalhe que você precisa entender para responder.',
  leitura: 'Se faltar um detalhe depois de ouvir, confira esse trecho em Ver texto.',
  independente: 'Antes de ouvir, pense em qual informação a pergunta pede.',
  ferramentas: {
    ritmo: 'Use Devagar para repetir a fala em um ritmo mais lento.',
    leitura: 'Use Ver texto para acompanhar a fala por escrito.'
  }
};
const textosResposta = {
  inicial: 'Se gravar, confira a transcrição antes de responder. Você também pode escrever.',
  modelo: 'Diga primeiro o que quer pedir ou confirmar. Se abrir o exemplo, adapte a frase à sua resposta.',
  independente: 'Leia a tarefa e responda em suas palavras.',
  ferramentas: {
    modelo: 'Abra Ver exemplo de resposta se quiser um ponto de partida.'
  }
};

// "Praticar" também pode vir de um salto para o gabarito.
const tiposEscuta = new Map([
  ['primeira', 'independente'],
  ['repetida', 'ritmo'],
  ['texto', 'leitura']
]);

function classificarResposta({ resolveu, modo, apoio, copia }) {
  if (!resolveu || !['fala', 'escrita', 'editada'].includes(modo)) return;
  if (apoio || copia) return 'modelo';
  if (modo === 'fala' && apoio === false && copia === false) return 'independente';
}

function orientar(historico, habilidade, classificar, textos) {
  const resultados = historico.map(({ origem, item }) => ({
    habilidade: origem.habilidade,
    tipo: classificar(item)
  })).filter(({ tipo }) => tipo);
  const daHabilidade = resultados.find(item => item.habilidade === habilidade);
  const tipo = (daHabilidade ?? resultados[0])?.tipo;
  return {
    texto: daHabilidade ? textos[tipo] : textos.ferramentas[tipo] ?? textos.inicial,
    antecipar: tipo !== 'independente'
  };
}

export function orientacoesGuiadas(dados, cena, cenas, agora = Date.now()) {
  const catalogo = new Map(cenas.map(item => [item.id, item]));
  const historico = (dados.progresso ?? []).flatMap(item => {
    const origem = catalogo.get(item.id);
    if (origem?.versao !== cena.versao || item.versao !== cena.versao) return [];
    if (!Number.isSafeInteger(item.quando) || item.quando < 0 || item.quando > agora) return [];
    return [{ origem, item }];
  }).sort((a, b) => b.item.quando - a.item.quando);
  return {
    escuta: orientar(historico, cena.habilidade, item => tiposEscuta.get(item.escuta), textosEscuta),
    resposta: orientar(historico, cena.habilidade, classificarResposta, textosResposta)
  };
}
