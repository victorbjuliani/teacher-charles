// Vigia da abertura. `charles.js` marca `abriu` quando termina de iniciar.
// Sem essa marca, o estilo de index.html mostra o recado de falha depois de 20 s.
// Aqui o recado é antecipado: quando os scripts da página terminam, carregados ou não, e a marca não veio, a falha é certa.
document.addEventListener('DOMContentLoaded', () => {
  const raiz = document.documentElement;
  if (!raiz.classList.contains('abriu')) raiz.classList.add('falhou');
});
