'use strict';

window.praticaLivre = (() => {
  const ideiasIniciais = [
    'Quero comentar o final de um filme com uma amiga.',
    'Como peço uma troca de roupa numa loja?',
    'Quero pedir um quarto mais silencioso no hotel.'
  ];
  const chave = 'charles.assunto';
  const campos = ['ingles', 'traducao', 'dica', 'exemplo', 'sentido'];
  let ideias, area, pedido, tema, historico, resposta, conectado, leitura;

  function acao(id, texto, simbolo, classe = '') {
    return '<button type="button" data-livre="' + id + '" class="' + classe + '">' +
      (simbolo ? icon(simbolo) : '') + texto + '</button>';
  }

  function pararVoz() {
    if (!leitura) return;
    const { botao, original, fala } = leitura;
    leitura = null;
    fala.onend = fala.onerror = null;
    botao.innerHTML = original;
    botao.classList.remove('playing');
    window.speechSynthesis.cancel();
  }

  function ouvir(botao, texto, devagar) {
    const tocando = leitura?.botao === botao;
    pararVoz();
    if (tocando) return;
    const aviso = area.querySelector('.livre-audio');
    aviso.textContent = '';
    const falha = () => {
      pararVoz();
      aviso.textContent = 'Não foi possível tocar o áudio neste aparelho. Você pode continuar pelo texto.';
    };
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return falha();
    try {
      const fala = new SpeechSynthesisUtterance(texto);
      fala.lang = 'en-GB';
      fala.rate = devagar ? 0.7 : 0.92;
      leitura = { botao, fala, original: botao.innerHTML };
      botao.innerHTML = icon('stop') + 'Parar';
      botao.classList.add('playing');
      fala.onend = pararVoz;
      fala.onerror = falha;
      window.speechSynthesis.speak(fala);
    } catch { falha(); }
  }

  function sair() {
    pedido?.abort();
    pedido = null;
    pararVoz();
    area?.remove();
    area = resposta = null;
    tema = '';
    historico = [];
  }

  function estadoConexao(ativo, falhou = false) {
    conectado = ativo;
    const ajuda = area.querySelector('.livre-ajuda');
    ajuda.textContent = ativo ? 'Só o texto da conversa será enviado à Anthropic.' :
      (falhou ? 'Não consegui conectar agora. ' : 'A prática com IA ainda não está conectada. ') +
      'Você pode guardar o tema neste navegador.';
    const enviar = area.querySelector('button[type="submit"]');
    enviar.disabled = false;
    enviar.textContent = ativo ? 'Começar a conversa' : 'Guardar tema';
    area.querySelector('.livre-alternativa').hidden = ativo;
  }

  async function abrir(plano) {
    sair();
    if (plano) {
      ideias = ideiasIniciais.map((ideia, id) => {
        const ultimo = plano[id].at(-1);
        return ultimo ? sugestaoLivre(id, ultimo) : ideia;
      });
    }
    area = document.createElement('div');
    area.className = 'livre';
    document.getElementById('app').replaceChildren(area);
    area.innerHTML = stage(
      '<form class="livre-entrada"><h1><label for="livre-tema">O que você quer praticar?</label></h1>' +
      '<textarea id="livre-tema" placeholder="Pode escrever em português." maxlength="400" rows="3" required aria-describedby="livre-aviso"></textarea>' +
      '<button type="submit" class="main-action" disabled>Conectando…</button>' +
      '<p id="livre-aviso" class="livre-ajuda" role="status"></p>' +
      '<p class="livre-estado" role="status"></p>' +
      '<div class="livre-alternativa" hidden><a href="#inicio">Seguir meu plano</a>' +
      acao('checar', 'Reconectar', 'again') + '</div></form>', 'cover livre-inicio') +
      '<section class="answers"><h2>Quer uma ideia?</h2><div class="choices">' +
      ideias.map((t, i) => acao('ideia' + i, t, null, 'choice')).join('') + '</div></section>';
    area.addEventListener('click', clicar);
    area.addEventListener('submit', enviar);
    const campo = area.querySelector('textarea');
    try { campo.value = localStorage.getItem(chave) || ''; } catch { /* armazenamento opcional */ }
    campo.oninput = () => { area.querySelector('.livre-estado').textContent = ''; };
    await checar();
  }

  async function requisicao(opts) {
    const atual = new AbortController();
    pedido = atual;
    const tempo = setTimeout(() => atual.abort(), opts ? 45000 : 9000);
    try {
      const res = await fetch('/api/pratica', { ...opts, cache: 'no-store', signal: atual.signal });
      const dados = await res.json();
      if (pedido !== atual) return null;
      if (!res.ok) {
        return { erro: typeof dados?.erro === 'string' ? dados.erro : 'Não consegui responder. Tente de novo.' };
      }
      return dados || {};
    } catch {
      if (pedido !== atual) return null;
      return { erro: 'Não consegui conectar. Confira a internet e tente de novo.' };
    } finally {
      clearTimeout(tempo);
      if (pedido === atual) pedido = null;
    }
  }

  async function checar() {
    if (pedido) return;
    const botao = area.querySelector('button[type="submit"]');
    botao.disabled = true;
    botao.textContent = 'Conectando…';
    area.querySelector('.livre-estado').textContent = '';
    const dados = await requisicao();
    if (dados) {
      const ativo = dados.ativo === true && !Object.hasOwn(dados, 'versaoAviso');
      estadoConexao(ativo, typeof dados.ativo !== 'boolean');
    }
  }

  function conversa() {
    const fim = historico.length === 12;
    area.innerHTML = stage(
      '<div class="speaker"><span>Charles</span>' + acao('novo', 'Mudar de assunto', 'again') + '</div>' +
      '<h1 lang="en" tabindex="-1"></h1><p class="livre-traducao" id="livre-traducao" hidden></p>' +
      '<div class="controls">' + acao('ouvir', 'Ouvir', 'volume') + acao('devagar', 'Devagar', 'slow') +
      '<button type="button" data-livre="traduzir" aria-controls="livre-traducao" aria-expanded="false">' +
      icon('translate') + 'Traduzir</button></div><p class="livre-audio" role="status"></p>', 'talk') +
      '<section class="answers livre-turno">' +
      '<p class="livre-dica"></p>' +
      '<details><summary>Ver uma resposta possível</summary><p lang="en"></p><p class="livre-sentido"></p>' +
      acao('exemplo', 'Ouvir exemplo', 'volume', 'light') + '</details>' +
      (fim ? '<p>Fim desta rodada. Você pode rever a conversa ou começar outra.</p>' +
        acao('novo', 'Começar outra conversa', 'chat', 'main-action') :
        '<form><h2><label for="livre-resposta">Sua vez</label></h2>' +
        '<textarea id="livre-resposta" rows="2" maxlength="600" placeholder="Escreva em inglês ou peça ajuda em português." required></textarea>' +
        '<button class="main-action" type="submit">Enviar resposta</button><p class="livre-estado" role="status"></p></form>') +
      '<details><summary>Rever a conversa</summary><div class="livre-anterior"></div></details></section>';
    area.querySelector('h1').textContent = resposta.ingles;
    area.querySelector('.livre-traducao').textContent = resposta.traducao;
    area.querySelector('.livre-dica').textContent = resposta.dica;
    area.querySelector('details [lang]').textContent = resposta.exemplo;
    area.querySelector('.livre-sentido').textContent = resposta.sentido;
    const anterior = area.querySelector('.livre-anterior');
    const falas = [{ papel: 'aluna', texto: tema }, ...historico, { papel: 'charles', texto: resposta.ingles }];
    for (const { papel, texto } of falas) {
      const linha = document.createElement('p');
      const nome = document.createElement('strong');
      nome.textContent = papel === 'charles' ? 'Charles' : 'Você';
      const frase = document.createElement('span');
      if (papel === 'charles') frase.lang = 'en';
      frase.textContent = texto;
      linha.append(nome, frase);
      anterior.append(linha);
    }
    area.querySelector('h1').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (pedido) return;
    const form = evento.target;
    const campo = form.querySelector('textarea');
    const valor = campo.value.trim();
    const aviso = form.querySelector('.livre-estado');
    if (!valor) {
      aviso.textContent = 'Escreva uma frase para continuar.';
      campo.focus();
      return;
    }
    if (!conectado) {
      try {
        localStorage.setItem(chave, valor);
        aviso.textContent = 'Tema guardado. Ele vai aparecer aqui na próxima vez.';
      } catch {
        aviso.textContent = 'Este navegador não permite guardar o tema. Copie o texto antes de sair.';
      }
      return;
    }
    pararVoz();
    if (!resposta) tema = valor;
    const turno = resposta ? [...historico, { papel: 'charles', texto: resposta.ingles }, { papel: 'aluna', texto: valor }] : [];
    const botao = form.querySelector('button[type="submit"]');
    const titulo = botao.textContent;
    campo.readOnly = botao.disabled = true;
    botao.textContent = 'O Charles está respondendo…';
    aviso.textContent = '';
    const dados = await requisicao({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tema, historico: turno })
    });
    if (!dados) return;
    if (!campos.every(k => typeof dados[k] === 'string' && dados[k].trim())) {
      campo.readOnly = botao.disabled = false;
      botao.textContent = titulo;
      aviso.textContent = dados.erro || 'A resposta não chegou completa. Tente de novo.';
      return;
    }
    pararVoz();
    historico = turno;
    resposta = dados;
    conversa();
  }

  function clicar(evento) {
    const botao = evento.target.closest('[data-livre]');
    if (!botao) return;
    const id = botao.dataset.livre;
    if (id.startsWith('ideia')) {
      const campo = area.querySelector('textarea');
      if (campo.readOnly) return;
      campo.value = ideias[Number(id.slice(-1))];
      campo.oninput();
      campo.focus({ preventScroll: true });
      campo.scrollIntoView({ block: 'center' });
    } else if (id === 'novo') {
      abrir();
      area.querySelector('h1').tabIndex = -1;
      area.querySelector('h1').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } else if (id === 'checar') {
      checar();
    } else if (id === 'traduzir') {
      const pt = area.querySelector('.livre-traducao');
      pt.hidden = !pt.hidden;
      botao.setAttribute('aria-expanded', String(!pt.hidden));
      botao.innerHTML = icon('translate') + (pt.hidden ? 'Traduzir' : 'Ocultar');
    } else {
      ouvir(botao, id === 'exemplo' ? resposta.exemplo : resposta.ingles, id === 'devagar');
    }
  }

  window.addEventListener('pagehide', pararVoz);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pararVoz(); });
  return { abrir, sair };
})();
