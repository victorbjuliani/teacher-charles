window.criarGravador = function (onChange) {
  let estado = 'inativo';
  let sessao = 0;
  let microfone, gravador, audio, url;

  function mudar(novo, mensagem = '') {
    estado = novo;
    onChange(novo, mensagem);
  }

  function aoOcultar() {
    if (document.hidden) limpar();
  }

  function desligarMicrofone() {
    microfone?.getTracks().forEach(faixa => faixa.stop());
    microfone = null;
  }

  function pausar() {
    if (!audio) return;
    audio.onended = audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio = null;
  }

  function liberar() {
    // Invalida inclusive uma autorização que ainda está aberta no navegador.
    sessao++;
    document.removeEventListener('visibilitychange', aoOcultar);
    window.removeEventListener('pagehide', limpar);
    if (gravador?.state === 'recording') gravador.stop();
    gravador = null;
    desligarMicrofone();
    pausar();
    if (url) URL.revokeObjectURL(url);
    url = null;
  }

  function limpar() {
    liberar();
    if (estado !== 'inativo') mudar('inativo');
  }

  function falhar(mensagem) {
    liberar();
    mudar('erro', mensagem);
  }

  async function gravar() {
    if (estado === 'pedindo' || estado === 'gravando') return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      falhar('Este navegador não permite gravar. Você pode praticar em voz alta sem gravar.');
      return;
    }

    liberar();
    const id = sessao;
    document.addEventListener('visibilitychange', aoOcultar);
    window.addEventListener('pagehide', limpar);
    mudar('pedindo');
    try {
      const fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (id !== sessao) {
        fluxo.getTracks().forEach(faixa => faixa.stop());
        return;
      }
      microfone = fluxo;
      const partes = [];
      const captura = new MediaRecorder(fluxo);
      gravador = captura;
      captura.ondataavailable = evento => {
        if (id === sessao && evento.data.size) partes.push(evento.data);
      };
      captura.onerror = () => {
        if (id === sessao) falhar('A gravação foi interrompida. Tente gravar outra vez.');
      };
      captura.onstop = () => {
        if (id !== sessao) return;
        gravador = null;
        desligarMicrofone();
        if (!partes.length) {
          falhar('A gravação ficou vazia. Tente falar por mais alguns segundos.');
          return;
        }
        const type = partes[0].type || captura.mimeType;
        url = URL.createObjectURL(new Blob(partes, { type }));
        mudar('pronto');
      };
      captura.start();
      mudar('gravando');
    } catch (erro) {
      if (id !== sessao) return;
      if (erro.name === 'NotAllowedError' || erro.name === 'SecurityError') {
        falhar('Para gravar, permita o acesso ao microfone nas configurações do navegador.');
      } else {
        falhar('Não consegui usar o microfone. Confira se ele está disponível e tente de novo.');
      }
    }
  }

  function parar() {
    if (estado === 'pedindo') return limpar();
    if (gravador?.state !== 'recording') return;
    gravador.stop();
    desligarMicrofone();
  }

  async function ouvir() {
    if (estado === 'ouvindo') {
      pausar();
      mudar('pronto');
      return;
    }
    if (estado !== 'pronto') return;
    const player = new Audio(url);
    audio = player;
    const erro = () => {
      if (audio === player) falhar('Não consegui tocar o áudio. Tente gravar outra vez.');
    };
    player.onerror = erro;
    player.onended = () => {
      if (audio !== player) return;
      pausar();
      mudar('pronto');
    };
    mudar('ouvindo');
    try {
      await player.play();
    } catch {
      erro();
    }
  }

  return { gravar, parar, ouvir, limpar };
};
