import { criarCiclo } from './ciclo-pagina.js';
import { cenas, habilidades } from './cenas.js';
import { avaliar } from './avaliar.js';
import { recomendar, resumir, inedita, registrar } from './evolucao.js';
import { inicio, catalogo, ajustes } from './plano-ui.js';
import { frases, progresso, ajuda } from './perfil-ui.js';
import { guiada } from './guiada.js';
import { livre } from './pratica.js';
import { falar, pararAudio, montarVoz } from './voz.js';
import { sugerirHabilidade, sugerirResumo } from './tema-livre.js';
import { montarConta } from './sessao.js';

const porId = id => document.getElementById(id);
const raiz = porId('app'), toolbar = porId('navegacao'), menu = porId('menu'), letra = porId('letter');
const estado = porId('estado'), erro = porId('erro-sessao'), aviso = porId('aviso-sessao');
const retry = porId('repetir'), reabrir = porId('reabrir'), conexao = porId('conexao');
const controles = [...toolbar.querySelectorAll('[data-pagina]')];
const falasLegadas = [...falas, ...desafios.map(linha => linha.slice(0, 2))];
const historico = [{ nome: 'inicio' }];
const marca = crypto.randomUUID();
let posicao = 0, encerrada = false, devolvendo = false, mudouEtapa = false, titulo;
history.replaceState({ marca, posicao }, '');

function mostrarFoco() {
  window.scrollTo(0, 0);
  document.activeElement.scrollIntoView({ block: 'nearest' });
  ciclo.comecarNoAlto();
}
const atualizarLetra = () =>
  letra.setAttribute('aria-pressed', String(document.documentElement.classList.contains('large')));

const ciclo = criarCiclo({
  raiz, audio: { falar, pararAudio, montarVoz },
  servicos: { cenas, habilidades, recomendar, resumir, inedita, avaliar, registrar, sugerirHabilidade, sugerirResumo, falasLegadas },
  telas: {
    inicio, catalogo, ajustes, livre, frases, progresso, ajuda,
    conta: (ctx, _, sessao) => montarConta(ctx.raiz, sessao, ctx.avisar),
    cena: (ctx, id) => guiada(ctx, cenas.find(cena => cena.id === id))
  },
  aoNavegar(rota) {
    historico.splice(++posicao, Infinity, rota.nome === 'livre' ? { nome: 'livre' } : rota);
    history.pushState({ marca, posicao }, '');
    menu.open = false;
  },
  exibir({ liberada, expirada, erro: falha, aviso: texto, recuperando, rota }) {
    raiz.hidden = toolbar.hidden = !liberada;
    if (!liberada) menu.open = false;
    const falhaAoGuardar = falha?.mensagem === 'Ainda não foi salvo.' && texto === 'A frase ainda não foi guardada.';
    erro.textContent = falhaAoGuardar ? texto : falha?.mensagem ?? '';
    aviso.textContent = falhaAoGuardar ? '' : texto;
    estado.textContent = expirada ? 'Sua sessão terminou.' : !liberada && !falha ? 'Aguarde um instante…' : '';
    retry.hidden = !falha?.repetivel;
    retry.disabled = recuperando;
    reabrir.hidden = !expirada;
    if (expirada && !encerrada) reabrir.focus();
    encerrada = expirada;
    atualizarLetra();
    const ativa = ['cena', 'catalogo'].includes(rota.nome) ? 'inicio' : rota.nome;
    for (const controle of controles) {
      if (controle.dataset.pagina === ativa) controle.setAttribute('aria-current', 'page');
      else controle.removeAttribute('aria-current');
    }
  }
});

for (const controle of controles) {
  // O menu também se fecha quando a tela pergunta antes de sair.
  controle.onclick = () => { if (ciclo.ir(controle.dataset.pagina)) menu.open = false; };
}
menu.addEventListener('keydown', evento => {
  if (evento.key !== 'Escape' || !menu.open) return;
  evento.preventDefault();
  menu.open = false;
  menu.firstElementChild.focus();
});
function fecharMenuFora(evento) {
  if (!menu.contains(evento.target)) menu.open = false;
}
document.addEventListener('focusin', fecharMenuFora);
document.addEventListener('click', fecharMenuFora);
// A posição já voltou para a tela que perguntou. Se a pessoa saiu, a página pedida está aberta e falta andar até a entrada dela.
function acompanhar(saiu, destino) {
  if (!saiu) return;
  const passos = destino - posicao;
  posicao = destino;
  // Com a volta ainda a caminho, o próprio `popstate` dela segue para o destino.
  if (!devolvendo) history.go(passos);
}
window.addEventListener('popstate', ({ state }) => {
  if (encerrada) return;
  if (state?.marca !== marca) {
    // Uma entrada de antes de recarregar passa a valer como o início que está na tela.
    if (!posicao) history.replaceState({ marca, posicao }, '');
    return;
  }
  if (state.posicao === posicao) {
    // O navegador repõe a rolagem antiga depois deste evento. A etapa aberta começa no alto, com o título à vista, e dali a tela pode descer.
    if (mudouEtapa) requestAnimationFrame(mostrarFoco);
    devolvendo = false;
    return;
  }
  // Enquanto a posição não volta, outro toque não muda de etapa nem de página.
  if (!devolvendo) {
    devolvendo = mudouEtapa = state.posicao < posicao && ciclo.voltar();
    const { nome, argumento } = historico[state.posicao];
    const saida = !devolvendo && ciclo.ir(nome, argumento, false);
    if (saida === true) {
      posicao = state.posicao;
      menu.open = false;
      return;
    }
    if (saida) {
      devolvendo = true;
      void saida.then(saiu => acompanhar(saiu, state.posicao));
    }
  }
  history.go(posicao - state.posicao);
});
letra.onclick = () => {
  const seletor = raiz.querySelector('select[name="grande"]');
  const grande = !document.documentElement.classList.contains('large');
  if (!seletor) return ciclo.ajustarLetra(grande);
  seletor.value = grande ? 'grande' : 'normal';
  seletor.dispatchEvent(new Event('change', { bubbles: true }));
};
raiz.addEventListener('change', atualizarLetra);
new MutationObserver(() => {
  const atual = raiz.querySelector('h1');
  if (titulo !== atual) ciclo.limparAviso();
  titulo = atual;
}).observe(raiz, { childList: true, subtree: true });
retry.onclick = async () => {
  await ciclo.repetir();
  if (document.activeElement !== document.body) return;
  // O botão fica na faixa presa no alto, que rola sozinha para mostrá-lo. O título pode estar fora da vista.
  (retry.hidden ? raiz.querySelector('h1') : retry)?.focus({ preventScroll: retry.hidden });
};
reabrir.onclick = () => location.reload();
const visibilidade = () => ciclo.visibilidade(document.hidden);
document.addEventListener('visibilitychange', visibilidade);
window.addEventListener('pagehide', () => ciclo.visibilidade(true));
window.addEventListener('pageshow', evento => { if (evento.persisted) visibilidade(); });
const online = () => { conexao.hidden = navigator.onLine; };
for (const evento of ['online', 'offline']) window.addEventListener(evento, online);
online();
void ciclo.iniciar();
document.documentElement.classList.add('abriu');
