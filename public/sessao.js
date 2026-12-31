import { avisoClareza } from './retorno-oral.js';
import { lerLegado, aplicarLegado } from './legado.js';
import { ilustrar } from './mesa-ui.js';

const objeto = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const semAcesso = status => status === 401 || status === 403;
const rejeitada = status => [400, 413, 415].includes(status);

async function envelope(resposta) {
  const valor = await resposta.json();
  if (typeof valor?.conta !== 'string' || !valor.conta ||
      typeof valor.dona !== 'boolean' || !Number.isSafeInteger(valor.revisao) ||
      valor.revisao < 0 || !objeto(valor.dados)) throw new Error('Resposta inválida da conta');
  return valor;
}

// O prazo tem sinal próprio porque o da sessão significa encerramento e não gera aviso.
async function pedirConta(opcoes, sessao) {
  const prazo = new AbortController();
  const signal = AbortSignal.any([sessao, prazo.signal]);
  let relogio;
  const estouro = new Promise((_, rejeitar) => {
    relogio = setTimeout(() => {
      prazo.abort();
      rejeitar(prazo.signal.reason);
    }, 20_000);
  });
  const leitura = fetch('/api/conta', { ...opcoes, cache: 'no-store', signal }).then(async resposta => ({
    status: resposta.status, nova: resposta.ok ? await envelope(resposta) : undefined
  }));
  try {
    return await Promise.race([leitura, estouro]);
  } finally {
    clearTimeout(relogio);
  }
}

export async function abrirSessao({ aoMudar, aoErro, aoExpirar, aoInvalidar = () => {}, aoConferir = () => {} }) {
  let estado, envio, geracao = 0, consulta = 0;
  let fechada = false, recuperando = true, pausada = false, apagando = false;
  let legadoBloqueado = false;
  let controle = new AbortController();
  const fila = [];

  function liberar(itens) {
    for (const item of itens) item.resolver(false);
  }
  function invalidar() {
    geracao++;
    controle.abort();
    controle = new AbortController();
    envio = undefined;
    liberar(fila.splice(0));
    pausada = apagando = false;
  }

  function fechar() {
    fechada = true;
    invalidar();
    estado = undefined;
  }
  function expirar() {
    fechar();
    aoExpirar();
    return false;
  }

  const outraSessao = nova => estado && (nova.conta !== estado.conta || nova.dona !== estado.dona);
  function aceitar(nova) {
    if (nova.revisao > 0 && Object.keys(nova.dados).length === 0) legadoBloqueado = true;
    estado = nova;
  }

  function recuperar() {
    invalidar();
    recuperando = true;
    aoInvalidar();
  }

  async function conferir(reenviar = true) {
    if (fechada) return false;
    const numero = ++consulta;
    const { signal } = controle;
    const atual = () => !signal.aborted && numero === consulta;
    let nova;
    try {
      const resposta = await pedirConta({}, signal);
      if (atual() && semAcesso(resposta.status)) return expirar();
      if (!resposta.nova) throw new Error('Conta indisponível');
      nova = resposta.nova;
    } catch {
      if (atual()) aoErro('Não foi possível conferir a conta. Tente de novo.', true);
      return false;
    }
    if (!atual()) return false;
    if (outraSessao(nova)) return expirar();
    if (recuperando) {
      const motivo = estado ? 'recarregada' : undefined;
      aceitar(nova);
      recuperando = false;
      aoMudar(motivo);
    } else if (nova.revisao > estado.revisao) {
      // O GET não identifica quem gravou a próxima revisão. O reenvio confirma pelo UUID.
      if (fila[0]?.corpo && nova.revisao === estado.revisao + 1) {
        if (!reenviar || !await sessao.repetir() || !atual()) return false;
        return conferir(false);
      }
      recuperar();
      aceitar(nova);
      recuperando = false;
      aoMudar('recarregada');
      aoErro('Os dados mudaram em outra aba. Confira o que ficou salvo.', false);
    }
    aoConferir();
    return true;
  }

  async function drenar(signal) {
    while (fila.length && !signal.aborted) {
      const item = fila[0];
      const { metodo, dados } = item;
      item.corpo ??= JSON.stringify({
        conta: estado.conta, revisao: estado.revisao, operacao: crypto.randomUUID(), dados
      });
      let resposta, nova;
      try {
        resposta = await pedirConta({
          method: metodo, headers: { 'Content-Type': 'application/json' }, body: item.corpo
        }, signal);
        nova = resposta.nova;
      } catch { /* Sem confirmação, preserve o corpo para repetir a mesma operação. */ }
      if (signal.aborted) return false;
      if (resposta && semAcesso(resposta.status)) return expirar();
      if (resposta?.status === 409) {
        recuperar();
        aoErro('Os dados mudaram em outra aba. Confira o que ficou salvo.', false);
        await conferir();
        return false;
      }
      if (nova && outraSessao(nova)) return expirar();
      if (resposta && rejeitada(resposta.status)) {
        const mensagem = resposta.status === 413 ? 'Os dados excedem o tamanho permitido.' :
          'Não foi possível salvar estes dados. Confira e tente de novo.';
        if (apagando && metodo === 'PUT') {
          fila.shift();
          item.resolver(false);
          continue;
        }
        invalidar();
        aoInvalidar();
        aoMudar('recarregada');
        aoErro(mensagem, false);
        return false;
      }
      if (nova?.revisao !== estado.revisao + 1) {
        pausada = true;
        envio = undefined;
        liberar(fila);
        aoErro(metodo === 'DELETE' ? 'A exclusão ainda não foi confirmada.' : 'Ainda não foi salvo.', true);
        return false;
      }
      aceitar(nova);
      fila.shift();
      item.resolver(true);
      if (metodo === 'DELETE') {
        apagando = false;
        aoMudar('apagada');
      } else if (!apagando) {
        aoMudar();
      }
    }
    if (!signal.aborted) envio = undefined;
    return !signal.aborted;
  }

  function enviar() {
    const { signal } = controle;
    envio ??= Promise.resolve().then(() => drenar(signal));
    return envio;
  }

  function enfileirar(metodo, dados) {
    return new Promise(resolver => {
      fila.push({ metodo, dados, resolver });
      enviar();
    });
  }

  function salvar(novos, esperada = geracao) {
    if (fechada || recuperando || pausada || apagando || esperada !== geracao) return Promise.resolve(false);
    try {
      if (!objeto(novos)) throw new Error('Dados inválidos');
      const dados = JSON.parse(JSON.stringify(novos));
      if (estado.dona && legadoBloqueado) dados.legado = { ignorado: true };
      return enfileirar('PUT', dados);
    } catch {
      aoErro('Não foi possível preparar os dados para salvar.', false);
      return Promise.resolve(false);
    }
  }

  function apagar() {
    if (fechada || recuperando || apagando) return Promise.resolve(false);
    geracao++;
    apagando = true;
    aoInvalidar();
    const enviada = fila[0]?.corpo ? 1 : 0;
    liberar(fila.splice(enviada));
    liberar(fila);
    pausada = false;
    return enfileirar('DELETE');
  }

  const sessao = {
    get conta() { return estado?.conta; },
    get dona() { return !recuperando && Boolean(estado?.dona); },
    get geracao() { return geracao; },
    // Cada ação compõe a partir do snapshot mais recente. O ACK é separado e a exportação é do servidor.
    get dados() { return structuredClone(recuperando || apagando ? {} : fila.at(-1)?.dados ?? estado?.dados ?? {}); },
    get podeReverLegado() {
      const marca = sessao.dados.legado;
      return sessao.dona && !apagando && !legadoBloqueado && !marca?.importado && !marca?.ignorado;
    },
    salvar, apagar, conferir, fechar,
    async repetir() {
      if (fechada) return false;
      if (recuperando || !fila.length) return conferir();
      pausada = false;
      return enviar();
    },
    exportar: () => JSON.stringify(recuperando || apagando ? {} : estado?.dados ?? {}, null, 2)
  };
  await conferir();
  return sessao;
}

function elemento(pai, tipo, texto = '', classe = '') {
  const item = document.createElement(tipo);
  item.textContent = texto;
  item.className = classe;
  pai.append(item);
  return item;
}

function botao(pai, texto, classe, acao) {
  const item = elemento(pai, 'button', texto, classe);
  item.type = 'button';
  item.addEventListener('click', acao);
  return item;
}

export function montarConta(container, sessao, avisar) {
  const tela = elemento(container, 'section', '', 'perfil-pagina conta-pagina');
  const topo = elemento(tela, 'header', '', 'perfil-topo');
  ilustrar(topo, 'caderno');
  const titulo = elemento(topo, 'h1', 'Conta e priva\u00adcidade');
  // O hífen opcional só parte o título na tela. O nome lido fica inteiro.
  titulo.setAttribute('aria-label', 'Conta e privacidade');
  const geracao = sessao.geracao;
  const vigente = () => tela.isConnected && sessao.geracao === geracao;
  titulo.tabIndex = -1;
  const dados = elemento(tela, 'section', '', 'perfil-bloco');
  elemento(dados, 'h2', 'Meus dados');
  elemento(dados, 'p', 'Baixe suas preferências, seu progresso, as práticas pausadas, as frases e o tema guardado na conta.');
  const acoes = elemento(dados, 'div', '', 'acoes');
  botao(acoes, 'Baixar meus dados', 'principal conta-exportar', async () => {
    if (!vigente() || !await sessao.conferir() || !vigente()) return;
    const url = URL.createObjectURL(new Blob([sessao.exportar()], { type: 'application/json' }));
    const link = elemento(tela, 'a');
    link.href = url;
    link.download = 'teacher-charles.json';
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  });
  const confirmacao = elemento(dados, 'div', '', 'conta-confirmacao');
  confirmacao.hidden = true;
  const excluir = botao(acoes, 'Apagar meus dados', 'simples', () => {
    confirmacao.hidden = false;
    acoes.hidden = true;
    cancelar.focus();
  });
  elemento(confirmacao, 'p', 'Isso apaga as preferências, o progresso, as práticas pausadas, as frases, o tema e os registros importados da conta. Você vai começar com a conta vazia.');
  const escolhas = elemento(confirmacao, 'div', '', 'acoes');
  const cancelar = botao(escolhas, 'Cancelar', 'apoio', () => {
    confirmacao.hidden = true;
    acoes.hidden = false;
    excluir.focus();
  });
  const confirmar = botao(escolhas, 'Apagar da conta', 'principal', async () => {
    if (!vigente() || confirmacao.hidden) return;
    confirmacao.hidden = true;
    acoes.hidden = false;
    excluir.disabled = true;
    titulo.focus();
    if (await sessao.apagar() && tela.isConnected) avisar('Dados apagados da conta.');
  });
  const privacidade = elemento(tela, 'section', '', 'perfil-bloco');
  elemento(privacidade, 'h2', 'Áudio e conversas');
  elemento(privacidade, 'p', 'O ensaio de voz fica neste aparelho. Quando você pede uma transcrição, a OpenAI recebe o trecho de áudio. Na prática livre, a Anthropic recebe o texto confirmado e o contexto da rodada.');
  elemento(privacidade, 'p', avisoClareza);
  elemento(privacidade, 'p', 'Você pode cancelar o envio e seguir com as atividades guiadas. Áudios, transcrições e conversas completas ficam fora do histórico da conta.');

  if (sessao.podeReverLegado) {
    const anterior = elemento(tela, 'section', '', 'perfil-bloco');
    elemento(anterior, 'h2', 'Registros da versão anterior');
    elemento(anterior, 'p', 'Marque só os registros que são seus. As tentativas antigas ficam separadas do progresso atual.');
    elemento(anterior, 'p', 'Você pode voltar depois. Se tocar em “Ignorar importação”, esta opção deixa de aparecer na sua conta.');
    const acoesLegado = elemento(anterior, 'div', '', 'acoes');
    const lista = elemento(anterior, 'div', '', 'conta-registros');
    async function decidir(registros) {
      if (!vigente() || !sessao.podeReverLegado) return;
      let novos = sessao.dados;
      try {
        if (registros) novos = aplicarLegado(novos, registros);
        else novos.legado = { ignorado: true };
      } catch {
        avisar('Selecione menos registros para respeitar o limite da conta.');
        return;
      }
      const salvo = await sessao.salvar(novos, geracao);
      if (salvo && vigente()) {
        const devolverFoco = anterior.contains(document.activeElement);
        anterior.remove();
        if (devolverFoco) titulo.focus();
        avisar(registros ? 'Registros importados.' : 'Importação descartada.');
      }
    }
    const revisar = botao(acoesLegado, 'Revisar registros', 'apoio', async () => {
      if (!vigente() || !sessao.podeReverLegado) return;
      const revisarTinhaFoco = document.activeElement === revisar;
      // O navegador pode devolver o foco ao body ao desabilitar o botão.
      const seguiuNaRevisao = foco => foco === revisar || (revisarTinhaFoco && foco === document.body);
      const devolverAoRevisar = () => { if (seguiuNaRevisao(document.activeElement)) revisar.focus(); };
      revisar.disabled = true;
      const conferida = await sessao.conferir();
      revisar.disabled = false;
      if (!conferida && vigente()) devolverAoRevisar();
      if (!conferida || !vigente() || !sessao.podeReverLegado) return;
      let registros;
      try {
        const revisoes = typeof desafios === 'undefined' ? [] : desafios;
        registros = lerLegado(localStorage, typeof falas === 'undefined' ? [] : falas, sessao.dados, revisoes);
      } catch {
        devolverAoRevisar();
        avisar('Este navegador não permitiu ler os registros anteriores.');
        return;
      }
      const focoAtual = document.activeElement;
      const focarResultado = seguiuNaRevisao(focoAtual);
      revisar.remove();
      if (!registros.length) {
        const vazio = elemento(lista, 'p', 'Nenhum registro disponível para importar neste navegador.');
        vazio.tabIndex = -1;
        if (focarResultado) vazio.focus();
        return;
      }
      const opcoes = registros.map(({ rotulo }) => {
        const linha = elemento(elemento(lista, 'div'), 'label');
        const campo = elemento(linha, 'input');
        campo.type = 'checkbox';
        linha.append(' ' + rotulo);
        return campo;
      });
      if (focarResultado) opcoes[0].focus();
      const estadoSelecao = elemento(lista, 'p');
      estadoSelecao.setAttribute('role', 'status');
      const escolhas = elemento(lista, 'div', '', 'acoes');
      for (const opcao of opcoes) opcao.addEventListener('change', () => { estadoSelecao.textContent = ''; });
      botao(escolhas, 'Importar selecionados', 'principal', () => {
        const escolhidos = registros.filter((_, i) => opcoes[i].checked);
        if (escolhidos.length) decidir(escolhidos);
        else estadoSelecao.textContent = 'Marque os registros que quer importar.';
      });
      ignorar.remove();
      escolhas.append(ignorar);
      if (focoAtual === ignorar) ignorar.focus();
    });
    const ignorar = botao(acoesLegado, 'Ignorar importação', 'simples', () => decidir(null));
  }
  titulo.focus();
  return () => tela.remove();
}
