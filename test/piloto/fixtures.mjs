export const contaSintetica = 'conta-opaca-do-teste';
export const temaSintetico = 'Quero simular o check-in no aeroporto e pedir um assento no corredor.';

export const consultas = {
  '/api/conta': { conta: contaSintetica, dona: true, revisao: 0, dados: { teste: 'conteúdo sintético da conta' } },
  '/api/transcricao': {
    ativo: true,
    processador: 'OpenAI',
    finalidade: 'Transcrever o áudio de teste.',
    retencao: 'Retenção simulada de áudio.',
    versaoAviso: 'transcricao-teste-v1',
    maxMs: 30_000
  },
  '/api/pratica': {
    ativo: true,
    processador: 'Anthropic',
    finalidade: 'Responder ao tema de teste.',
    retencao: 'Retenção simulada de texto.',
    versaoAviso: 'pratica-teste-v2'
  }
};

export const resultados = {
  '/api/transcricao': { texto: 'An aisle seat, please.' },
  '/api/pratica': {
    ingles: 'Good morning. Can I see your passport?',
    traducao: 'Bom dia. Posso ver seu passaporte?',
    dica: 'Peça o assento antes de entregar o passaporte.',
    exemplo: 'May I have an aisle seat, please?',
    sentido: 'Posso ficar com um assento no corredor, por favor?'
  }
};
