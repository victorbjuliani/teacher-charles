const tema = 'Quero simular o check-in no aeroporto e pedir um assento no corredor.';
const dadosAviso = ['processador', 'finalidade', 'retencao'];
const versaoValida = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const taxa = 16_000;
const cabecalhoWav = 44;
const mensagemSessao = 'A sessão de teste foi encerrada. Abra a página novamente.';
let sessaoEncerrada = false;
let conferenciaConta;

function requisitar(caminho, opcoes) {
  return fetch(caminho, { cache: 'no-store', mode: 'same-origin', redirect: 'error', ...opcoes });
}

function exigir(condicao) {
  if (!condicao) throw new Error('Verificação interrompida.');
}

function textoValido(valor) {
  return typeof valor === 'string' && valor.trim().length > 0;
}

async function consultar(caminho) {
  const resposta = await requisitar(caminho);
  exigir(resposta.ok);
  return resposta.json();
}

function encerrarSessao() {
  sessaoEncerrada = true;
  for (const id of ['transcricao', 'pratica']) {
    const secao = document.getElementById(id);
    secao.querySelector('button').disabled = true;
    secao.querySelector('[data-status]').textContent = mensagemSessao;
    for (const saida of secao.querySelectorAll('[data-resultado]')) {
      saida.textContent = '';
      saida.hidden = true;
    }
  }
}

async function conferirConta(contaAnterior) {
  try {
    const dados = await consultar('/api/conta');
    exigir(dados.conta === contaAnterior);
  } catch {
    encerrarSessao();
  }
}

async function prepararWav({ maxMs }) {
  const resposta = await requisitar('/audio/8.mp3');
  exigir(resposta.ok);
  const decodificador = new OfflineAudioContext(1, 1, taxa);
  const audio = await decodificador.decodeAudioData(await resposta.arrayBuffer());
  exigir(audio.length > 0 && audio.length <= maxMs * taxa / 1000);

  // O navegador converte para a taxa pedida na decodificação e mistura os canais na renderização.
  const contexto = new OfflineAudioContext(1, audio.length, taxa);
  const fonte = contexto.createBufferSource();
  fonte.buffer = audio;
  fonte.connect(contexto.destination);
  fonte.start();
  const amostras = (await contexto.startRendering()).getChannelData(0);
  const bytes = amostras.length * 2;
  const wav = new ArrayBuffer(cabecalhoWav + bytes);
  const view = new DataView(wav);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, wav.byteLength - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, taxa, true);
  view.setUint32(28, taxa * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, bytes, true);
  for (const [indice, amostra] of amostras.entries()) {
    const pcm = Math.max(-32768, Math.min(32767, Math.round(amostra * 32768)));
    view.setInt16(cabecalhoWav + indice * 2, pcm, true);
  }
  return wav;
}

async function prepararTeste(id, conta, { tipo, corpo, campos, validarLimite = () => true }) {
  const caminho = '/api/' + id;
  const secao = document.getElementById(id);
  const botao = secao.querySelector('button');
  const estado = secao.querySelector('[data-status]');
  const resultados = secao.querySelectorAll('[data-resultado]');
  try {
    const [contaAtual, aviso] = await Promise.all([conta, consultar(caminho)]);
    if (sessaoEncerrada) return;
    exigir(aviso.ativo === true && dadosAviso.every(campo => textoValido(aviso[campo])));
    exigir(typeof aviso.versaoAviso === 'string' && versaoValida.test(aviso.versaoAviso));
    exigir(validarLimite(aviso));
    for (const campo of dadosAviso) {
      secao.querySelector('[data-aviso="' + campo + '"]').textContent = aviso[campo];
    }
    secao.querySelector('dl').hidden = false;
    estado.textContent = 'Disponível para teste.';
    let enviado = false;
    botao.addEventListener('click', async () => {
      if (enviado || sessaoEncerrada) return;
      enviado = true;
      botao.disabled = true;
      estado.textContent = 'Teste em andamento.';
      const inicio = performance.now();
      let http = 'Sem resposta HTTP do serviço';
      try {
        const conteudo = await corpo(aviso);
        if (conferenciaConta) await conferenciaConta;
        if (sessaoEncerrada) return;
        const resposta = await requisitar(caminho, {
          method: 'POST',
          headers: {
            'Content-Type': tipo,
            'Idempotency-Key': crypto.randomUUID(),
            'X-Charles-Conta': contaAtual,
            'X-Charles-Aviso': aviso.versaoAviso
          },
          body: conteudo
        });
        if (sessaoEncerrada) return;
        http = 'HTTP ' + resposta.status;
        if (resposta.status === 401) encerrarSessao();
        if (resposta.status === 403) {
          conferenciaConta = conferirConta(contaAtual);
          await conferenciaConta;
        }
        exigir(resposta.status === 200);
        const dados = await resposta.json();
        if (sessaoEncerrada) return;
        exigir(campos.every(campo => textoValido(dados[campo])));
        resultados.forEach((elemento, indice) => {
          elemento.textContent = dados[campos[indice]].trim();
          elemento.hidden = false;
        });
        estado.textContent = 'Teste concluído. ';
      } catch {
        estado.textContent = 'Falha no teste. ';
      }
      estado.textContent += http + ' em ' + Math.round(performance.now() - inicio) + ' ms.';
      if (sessaoEncerrada) {
        estado.textContent += ' ' + mensagemSessao;
      } else if (http === 'HTTP 403') {
        estado.textContent += ' Recarregue a página e leia o aviso novamente.';
      }
    });
    botao.disabled = false;
  } catch {
    if (sessaoEncerrada) return;
    estado.textContent = 'Teste indisponível. Confira a sessão e a disponibilidade do serviço.';
  }
}

const conta = consultar('/api/conta').then(dados => {
  exigir(textoValido(dados.conta));
  return dados.conta;
});
void prepararTeste('transcricao', conta, {
  tipo: 'audio/wav',
  corpo: prepararWav,
  campos: ['texto'],
  validarLimite: ({ maxMs }) => Number.isSafeInteger(maxMs) && maxMs > 0 && maxMs <= 30_000
});
void prepararTeste('pratica', conta, {
  tipo: 'application/json',
  corpo: () => JSON.stringify({ tema, historico: [] }),
  campos: ['ingles', 'traducao', 'dica', 'exemplo', 'sentido']
});
