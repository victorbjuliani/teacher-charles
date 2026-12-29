// O índice vem da edição anterior. A ordem sugerida do plano nunca identificou o cenário.
const temasLegados = { 0: 'cinema', 1: 'cafe', 2: 'aeroporto' };
const nomes = { cinema: 'Cinema', cafe: 'Café', aeroporto: 'Aeroporto' };
const falasDeOrigem = ['cinema', 'cafe', 'aeroporto'];
const autoavaliacao = ['Quero praticar mais', 'Respondi com ajuda', 'Respondi sozinha'];
const tempo = valor => Number.isSafeInteger(valor) && valor >= 0 && valor <= 8.64e15;
const trecho = valor => typeof valor === 'string' && valor.length <= 400 && valor.trim() &&
  !/\b(?:data:[^\s,]*,|blob:\S)/i.test(valor);

function json(bruto) {
  try { return JSON.parse(bruto); } catch { return null; }
}

export function lerLegado(armazenamento, falas, dados, revisoes = []) {
  const ler = chave => armazenamento.getItem('charles.' + chave);
  const registros = [];
  const maior = json(ler('maior'));
  const assunto = ler('assunto');
  if (typeof maior === 'boolean' && dados.preferencias?.grande === undefined) {
    registros.push({ tipo: 'grande', valor: maior, rotulo: maior ? 'Letra ampliada' : 'Tamanho de letra padrão' });
  }
  if (trecho(assunto) && dados.tema === undefined) {
    registros.push({ tipo: 'tema', valor: assunto, rotulo: 'Tema guardado: ' + assunto });
  }
  const indices = json(ler('frases'));
  for (const indice of new Set(Array.isArray(indices) ? indices : [])) {
    if (!Number.isInteger(indice) || indice < 0) continue;
    const [en, pt] = (indice < 21 ? falas[indice] : revisoes[indice - 21]) ?? [];
    if (!trecho(en) || !trecho(pt)) continue;
    const tema = indice < 9 ? Math.floor(indice / 3) : Math.floor((indice - 9) % 6 / 2);
    const valor = { id: 'legado-frase-' + indice, en, pt, origem: falasDeOrigem[tema] };
    registros.push({ tipo: 'frase', valor, rotulo: en + ' / ' + pt });
  }

  const plano = json(ler('plano'));
  if (!Array.isArray(plano)) return registros;
  for (const [indice, id] of Object.entries(temasLegados)) {
    if (!Array.isArray(plano[indice])) continue;
    for (const item of plano[indice]) {
      if (!tempo(item?.quando) || !tempo(item?.rever) || typeof item.escuta !== 'boolean' ||
          ![0, 1, 2].includes(item.fala) || ![1, 3, 7, 14].includes(item.dias)) continue;
      const { quando, escuta, fala, rever, dias } = item;
      const data = new Date(quando).toLocaleDateString('pt-BR');
      const escutaAntiga = escuta ? 'Entendi de primeira' : 'Revisei a fala';
      registros.push({ tipo: 'tentativa', valor: { id, quando, escuta, fala, rever, dias },
        rotulo: [nomes[id], data, escutaAntiga, autoavaliacao[fala]].join(' · ') });
    }
  }
  return registros;
}

export function aplicarLegado(dados, registros) {
  const frases = [...(dados.frases ?? [])];
  const tentativas = [];
  for (const { tipo, valor } of registros) {
    if (tipo === 'tema' && dados.tema === undefined) dados.tema = valor;
    if (tipo === 'grande' && dados.preferencias?.grande === undefined) {
      dados.preferencias = { ...dados.preferencias, grande: valor };
    }
    if (tipo === 'frase' && !frases.some(f => f.id === valor.id || (f.en === valor.en && f.pt === valor.pt))) {
      frases.push(valor);
    }
    if (tipo === 'tentativa') tentativas.push(valor);
  }
  if (frases.length > 128 || tentativas.length > 512) throw new RangeError();
  if (frases.length) dados.frases = frases;
  dados.legado = { importado: true, tentativas };
  return dados;
}
