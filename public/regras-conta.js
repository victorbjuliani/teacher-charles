// Repete o limite de frases e a regra de texto de worker/conta.js. Um teste compara as duas.
export const limiteFrases = 128;
export const textoRecusado = texto => /\b(?:data:[^\s,]*,|blob:\S)/i.test(texto);
export const trechoRecusado = 'A conta não guarda texto com “data:” colado a uma vírgula nem com “blob:”.';
export const cadernoCheio = dados => dados.frases?.length >= limiteFrases;

// O trecho vem antes do limite: liberar uma vaga não faria esta frase ser aceita.
export function recusaDaFrase(dados, { en, pt }) {
  if (textoRecusado(en) || textoRecusado(pt)) return `${trechoRecusado} Por isso esta frase não foi guardada.`;
  if (cadernoCheio(dados)) {
    return 'Você já guardou 128 frases, o limite da conta. Retire uma em Frases para guardar outra.';
  }
}
