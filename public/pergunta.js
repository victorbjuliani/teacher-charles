// A pergunta antes de descartar, uma por vez. A resposta é `true` só no botão que descarta.
export function criarPergunta(documento, focarTitulo) {
  let concluir;

  function devolverFoco(quem) {
    // O menu se fecha quando a pergunta abre. O resumo do mesmo `details` é o botão “Menu”.
    for (const alvo of [quem, quem?.closest('details')?.firstElementChild]) {
      alvo?.focus({ preventScroll: true });
      if (documento.activeElement === alvo) return;
    }
    focarTitulo();
  }

  function perguntar({ titulo, frase, manter, descartar }) {
    if (concluir) return Promise.resolve(false);
    return new Promise(resolve => {
      const quem = documento.activeElement;
      const dialogo = documento.createElement('dialog');
      concluir = descartou => {
        concluir = dialogo.onclose = null;
        dialogo.close();
        dialogo.remove();
        devolverFoco(quem);
        resolve(descartou);
      };
      const criar = (tag, textContent, dados) => Object.assign(documento.createElement(tag), { textContent, ...dados });
      const botao = (texto, className, descartou) =>
        criar('button', texto, { type: 'button', className, onclick: () => concluir(descartou) });
      const verde = botao(manter, 'principal', false);
      dialogo.className = 'papel pergunta';
      dialogo.setAttribute('aria-labelledby', 'pergunta-titulo');
      dialogo.setAttribute('aria-describedby', 'pergunta-frase');
      dialogo.append(criar('h2', titulo, { id: 'pergunta-titulo' }), criar('p', frase, { id: 'pergunta-frase' }),
        verde, botao(descartar, 'simples', true));
      // Esc e o voltar do Android fecham o diálogo pelo navegador, que pode pular o `cancel` e avisar só aqui.
      dialogo.onclose = () => concluir(false);
      documento.body.append(dialogo);
      dialogo.showModal();
      verde.focus();
    });
  }

  return {
    perguntar,
    fechar: () => concluir?.(false),
    get aberta() { return Boolean(concluir); }
  };
}
