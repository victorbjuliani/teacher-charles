import { criarPergunta } from './pergunta.js';
import { abrirSessao } from './sessao.js';
import { limiteFrases } from './regras-conta.js';

const falhaConsulta = 'Não foi possível conferir a conta. Tente de novo.';

function gravacaoDaCena(dados, id) {
  const { quando, ...passo } = dados.pendentes?.[id] ?? {};
  const resultados = (dados.progresso ?? []).filter(item => item.id === id);
  // O servidor ordena os campos do JSON. O passo pode ser pedido de novo em outro instante.
  const campos = item => Object.entries(item).sort(([a], [b]) => a.localeCompare(b));
  return { quando, conteudo: JSON.stringify([campos(passo), resultados.map(campos)]) };
}

export function criarCiclo({ raiz, telas, audio, servicos, exibir, aoNavegar }) {
  const documento = raiz.ownerDocument;
  let sessao, pagina, lugar, erro, erroConsulta, aviso = '', avisoSessao = '';
  let rota = { nome: 'inicio' };
  let montavel = false, verificada = false, expirada = false, oculta = documento.hidden;
  let mudou = false, remontar = false, reenvio, consulta = 0;

  const liberada = () => verificada && montavel;
  const confirmados = () => JSON.parse(sessao.exportar());
  const publicar = () => exibir({
    liberada: liberada(), expirada, erro: erroConsulta ?? erro, aviso: aviso || avisoSessao,
    recuperando: Boolean(reenvio), rota
  });
  const pergunta = criarPergunta(documento, focarTitulo);
  const letra = grande => documento.documentElement.classList.toggle('large', Boolean(grande));
  const avisar = texto => { aviso = texto; publicar(); };

  function desmontar() {
    pergunta.fechar();
    const anterior = pagina;
    pagina = lugar = undefined;
    aviso = '';
    anterior?.vida.abort();
    anterior?.desmontar?.();
    audio.pararAudio();
    raiz.replaceChildren();
  }

  function montar() {
    desmontar();
    const atual = {
      vida: new AbortController(), saida: new EventTarget(), boasVindas: confirmados().preferencias?.boasVindas
    };
    pagina = atual;
    const { signal } = atual.vida;
    const geracao = sessao.geracao;
    const vigente = () => pagina === atual && sessao.geracao === geracao;
    const disponivel = () => vigente() && liberada();
    // A conta recusa a lista maior, e essa recusa remontaria a página.
    const salvar = async dados => disponivel() && !(dados.frases?.length > limiteFrases) &&
      sessao.salvar(dados, geracao);
    const ctx = {
      ...servicos, raiz, signal,
      async salvar(dados) {
        // O ACK de outro item da fila pode limpar o erro antes do ACK da cena.
        if (rota.nome !== 'cena' || (!erro?.repetivel && !reenvio)) return salvar(dados);
        if (!disponivel()) return false;
        const id = rota.argumento;
        const pendente = gravacaoDaCena(sessao.dados, id);
        const anterior = gravacaoDaCena(confirmados(), id);
        if (gravacaoDaCena(dados, id).conteudo !== pendente.conteudo ||
            (pendente.conteudo === anterior.conteudo && pendente.quando === anterior.quando)) return false;
        await (reenvio ?? repetir());
        if (!disponivel()) return false;
        const confirmado = gravacaoDaCena(confirmados(), id);
        return confirmado.conteudo === pendente.conteudo && confirmado.quando === pendente.quando;
      },
      get conta() { return disponivel() ? sessao.conta : undefined; },
      get dados() { return disponivel() ? sessao.dados : {}; },
      get confirmados() { return disponivel() ? confirmados() : {}; },
      ir: (nome, argumento) => disponivel() && ir(nome, argumento),
      aoSair: fn => { atual.sair = fn; },
      aoVoltar: fn => { atual.voltar = fn; },
      // Roda depois que a navegação põe no alto uma etapa recém-aberta.
      aoComecarNoAlto: fn => { atual.comecarNoAlto = fn; },
      // Roda na volta ao aplicativo, com a tela à vista e depois de repostos a rolagem e o foco.
      aoReaparecer: fn => { atual.reaparecer = fn; },
      // Roda ao esconder o aplicativo, já fora da vista e antes de o áudio parar. Sai com o `signal` de quem pediu.
      aoOcultar: (fn, signal) => atual.saida.addEventListener('ocultar', () => fn(), { signal }),
      aoConfirmarDados: fn => { atual.confirmar = fn; },
      avisar: texto => { if (disponivel()) avisar(texto); },
      sessaoExpirada: () => { if (vigente()) expirar(); },
      perguntar: async textos => disponivel() && pergunta.perguntar(textos),
      falar: async (...args) => !pergunta.aberta && disponivel() && await audio.falar(...args) && disponivel(),
      pararAudio: () => { if (vigente()) audio.pararAudio(); },
      montarVoz: (local, opcoes) => vigente() ? audio.montarVoz(local, {
        ...opcoes, conta: sessao.conta, signal: opcoes.signal ? AbortSignal.any([signal, opcoes.signal]) : signal
      }) : undefined,
      guardar({ en, pt, origem }) {
        const dados = ctx.dados;
        const frase = { id: crypto.randomUUID(), en, pt, origem };
        return salvar({ ...dados, frases: [...(dados.frases ?? []), frase] });
      },
      ajustarLetra(grande) {
        const dados = ctx.dados;
        return salvar({ ...dados, preferencias: { ...dados.preferencias, grande } });
      }
    };
    atual.ctx = ctx;
    letra(confirmados().preferencias?.grande);
    publicar();
    atual.desmontar = telas[rota.nome](ctx, rota.argumento, sessao);
  }

  function atualizar() {
    if (!liberada()) return publicar();
    const confirmouBoasVindas = rota.nome === 'inicio' && !pagina?.boasVindas &&
      confirmados().preferencias?.boasVindas;
    if (!pagina || remontar || confirmouBoasVindas) {
      mudou = remontar = false;
      return montar();
    }
    if (mudou) {
      mudou = false;
      letra(confirmados().preferencias?.grande);
      const atual = pagina;
      // Uma notificação do componente não faz parte da gravação.
      Promise.resolve().then(() => {
        if (pagina === atual && liberada()) return atual.confirmar?.();
      }).catch(() => {});
    }
    if (lugar) return reaparecer();
    publicar();
  }

  function focarTitulo() {
    const titulo = raiz.querySelector('h1');
    // A tela que perdeu a sessão já saiu quando a pergunta dela se fecha.
    if (!titulo) return;
    titulo.tabIndex = -1;
    titulo.focus({ preventScroll: true });
  }
  const statusDaVoz = () => raiz.querySelector('.voz > [role="status"]');
  // Desmontar apaga o lugar guardado. Só a mesma tela, com a conta conferida, volta a ele.
  function reaparecer() {
    const { foco, topo, mesa, texto } = lugar;
    lugar = undefined;
    const status = statusDaVoz(), recado = status?.textContent;
    const novo = recado && recado !== texto;
    if (novo) status.textContent = '';
    publicar();
    // Cada etapa da conversa nasce numa `.mesa` nova. A que abriu com a página oculta começa no alto, e dali a tela pode descer.
    const mesmaEtapa = raiz.querySelector('.mesa') === mesa;
    documento.defaultView.scrollTo(0, mesmaEtapa ? topo : 0);
    foco?.focus({ preventScroll: true });
    if (documento.activeElement !== foco) focarTitulo();
    if (!mesmaEtapa) pagina.comecarNoAlto?.();
    pagina.reaparecer?.();
    // O leitor de tela só anuncia o que muda numa região já exposta. Por isso o recado entra depois da tela.
    if (novo) setTimeout(() => {
      if (status.textContent) return;
      status.textContent = recado;
      status.scrollIntoView({ block: 'nearest' });
    }, 150);
  }

  // Devolve uma promessa só quando a tela precisa perguntar antes de sair.
  function ir(nome, argumento, registrar = true) {
    if (!liberada() || !Object.hasOwn(telas, nome) || pergunta.aberta) return false;
    // A tela que já está aberta continua como está, então não há o que perguntar.
    if (rota.nome === nome && rota.argumento === argumento) return true;
    const atual = pagina;
    const resposta = atual?.sair?.();
    if (resposta === false) return false;
    if (!resposta?.then) return abrir(nome, argumento, registrar);
    return resposta.then(saiu => saiu && pagina === atual && liberada() && abrir(nome, argumento, registrar));
  }

  function abrir(nome, argumento, registrar) {
    rota = { nome, argumento };
    avisoSessao = '';
    if (!erro?.repetivel) erro = undefined;
    if (registrar) aoNavegar(rota);
    montar();
    return true;
  }

  function invalidar() {
    montavel = false;
    erro = erroConsulta = undefined;
    avisoSessao = '';
    remontar = false;
    desmontar();
    letra(false);
    publicar();
  }

  function expirar() {
    expirada = true;
    verificada = false;
    sessao?.fechar();
    rota = { nome: 'inicio' };
    invalidar();
  }

  function aoMudar(motivo) {
    montavel = true;
    if (!motivo && erro?.repetivel) { aviso = ''; remontar ||= rota.nome === 'conta'; }
    if (reenvio && rota.nome === 'conta' && (remontar || motivo === 'apagada')) verificada = false;
    if (motivo === 'apagada') avisoSessao = 'Dados apagados da conta.';
    mudou = true;
    if (motivo !== 'recarregada') erro = undefined;
    if (verificada) erroConsulta = undefined;
    if (sessao) atualizar();
  }

  async function iniciar() {
    const numero = consulta;
    sessao = await abrirSessao({
      aoMudar, aoInvalidar: invalidar, aoExpirar: expirar,
      // Com a tela aberta, a conta respondeu e o recado da conferência anterior deixa de valer.
      aoConferir() {
        if (!verificada) return;
        erroConsulta = undefined;
        publicar();
      },
      aoErro(mensagem, repetivel) {
        const falha = { mensagem, repetivel };
        if (mensagem === falhaConsulta) erroConsulta = falha;
        else erro = falha;
        publicar();
      }
    });
    if (oculta || expirada) return;
    if (numero !== consulta) return conferir();
    verificada = montavel;
    atualizar();
  }

  async function conferir() {
    if (!sessao || oculta || expirada) return false;
    const numero = ++consulta;
    const ok = await sessao.conferir();
    if (numero !== consulta || expirada || !ok) return false;
    verificada = true;
    erroConsulta = undefined;
    atualizar();
    return true;
  }

  async function repetir() {
    if (reenvio || oculta || !(erroConsulta ?? erro)?.repetivel) return false;
    reenvio = Promise.resolve().then(recuperar);
    publicar();
    return reenvio;
  }

  async function recuperar() {
    try {
      if ((!verificada || erroConsulta) && !await conferir()) return false;
      if (!erro?.repetivel) return true;
      const ok = await sessao.repetir();
      if (rota.nome === 'conta' && (ok || !verificada)) {
        const conferiu = await conferir();
        return ok && conferiu;
      }
      return ok;
    } finally {
      reenvio = undefined;
      publicar();
    }
  }

  function visibilidade(escondida) {
    oculta = escondida;
    if (!oculta) return conferir();
    pergunta.fechar();
    consulta++;
    if (liberada()) lugar = {
      foco: documento.activeElement, topo: documento.defaultView.scrollY,
      mesa: raiz.querySelector('.mesa'), texto: statusDaVoz()?.textContent
    };
    verificada = false;
    publicar();
    // A tela interrompe a própria escuta aqui. Num ouvinte só dela, o fim do áudio já teria chegado como falha.
    pagina?.saida.dispatchEvent(new Event('ocultar'));
    audio.pararAudio();
  }

  return {
    iniciar, ir, repetir, visibilidade,
    voltar: () => liberada() && !pergunta.aberta && pagina.voltar?.(),
    comecarNoAlto: () => pagina?.comecarNoAlto?.(),
    ajustarLetra: grande => pagina?.ctx.ajustarLetra(grande),
    limparAviso: () => avisar('')
  };
}
