import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avisoPratica, avisoPronuncia, avisoTranscricao, configurarFixture, configPronuncia, fala, modeloCharles,
  modeloPronuncia } from './servicos-fixture.mjs';
import { empacotarParaAceite } from './support/artefato-aceite.mjs';
import { semResposta, simularRelogio } from './support/relogio.mjs';
import { criarNavegador, icones } from './support/tela-aceite.mjs';

const envioComAnalise = 'Enviar áudio para transcrever e conferir a clareza';
const ateResponder = 'A gravação está só neste aparelho. Ouvir minha gravação Gravar de novo Descartar ' +
  'Responder ao Charles Para usar sua voz, confira antes como o áudio será enviado. Ver como transcrever';
const gravacaoPronta = tela => tela.doc.documentElement.querySelector('.voz').rotulo;
const dicaAisle = { tipo: 'dica', trecho: 'aisle', dica: 'Em “aisle”, o “s” não tem som.' };
const daPratica = 'O diálogo e os rascunhos desta prática serão descartados.';
const perguntas = {
  livre: { titulo: 'Sair da conversa?', frase: daPratica, botoes: ['Continuar a conversa', 'Sair e descartar'] },
  guiada: { titulo: 'Sair desta resposta?', frase: 'O rascunho e a gravação desta resposta serão descartados.',
    botoes: ['Continuar respondendo', 'Sair e descartar'] },
  gravando: { titulo: 'Pausar agora?', frase: 'A gravação será descartada.', botoes: ['Continuar gravando', 'Pausar e descartar'] },
  parada: { titulo: 'Pausar agora?', frase: 'A gravação será descartada.', botoes: ['Voltar à gravação', 'Pausar e descartar'] },
  mudar: { titulo: 'Mudar de assunto?', frase: daPratica, botoes: ['Manter este assunto', 'Mudar e descartar'] }
};
const comServicos = () => ({ ...configurarFixture(), CHARLES_PRONUNCIA: JSON.stringify(configPronuncia) });

// A volta à entrada mede o recado, e a tela falsa não mede nada. Zerado, ele fica como fora da vista.
function semMedidas(t, tela) {
  const elementos = Object.getPrototypeOf(tela.doc.body);
  elementos.getBoundingClientRect = () => ({ top: 0, bottom: 0, height: 0 });
  t.after(() => { delete elementos.getBoundingClientRect; });
}

test('aceite das telas que o pacote entrega', { timeout: 120_000 }, async t => {
  const pacote = await empacotarParaAceite(t);
  const { cenas, habilidades } = await pacote.modulo('cenas');

  function preparar(t, config = comServicos(), escutado = [], falhar = () => {}) {
    const base = pacote.abrir(t, config);
    const mudos = [];
    const navegador = criarNavegador(t, {
      pacote,
      requisitar(caminho, opcoes = {}) {
        if (caminho !== '/api/conta' || (opcoes.method ?? 'GET') !== mudos[0]) return base.requisitar(caminho, opcoes);
        mudos.shift();
        return semResposta(opcoes.signal);
      },
      provedor: async destino => {
        const falha = falhar();
        if (falha) return Response.json({ error: { message: 'falha sintética' } }, { status: falha });
        if (destino.includes('anthropic')) return modeloCharles();
        if (destino.endsWith('/v1/audio/transcriptions')) return Response.json({ text: 'Friday at ten is great.' });
        assert.ok(destino.endsWith('/v1/responses'), 'Destino inesperado: ' + destino);
        assert.ok(escutado.length, 'Análise de áudio sem resposta simulada');
        return modeloPronuncia(...escutado.shift());
      }
    });
    return { base, navegador, mudos, conta: async papel => (await base.requisitar('/api/conta', { papel })).json() };
  }
  async function entrar(navegador) {
    const tela = await navegador.abrir();
    await tela.ver('Boas-vindas!');
    await tela.tocar('Ir para meu plano');
    await tela.ver('Seu plano de conversas');
    return tela;
  }

  await t.test('o plano recebe a pessoa, leva às áreas do catálogo e conduz a guiada até a dica e o ensaio', async t => {
    const { navegador, conta } = preparar(t, comServicos(), [
      ['An aisle seat, please.', dicaAisle], ['Yes, that works for me.'], ['An aisle seat near the front, please.']
    ]);
    const tela = await navegador.abrir();
    assert.equal(tela.titulo, 'Boas-vindas!');
    await tela.tocar('Testar o som');
    await tela.ver('Deu para ouvir?');
    await tela.tocar('Ouvi');
    await tela.ver('Som conferido.');
    assert.deepEqual(navegador.tocados, [['/audio/3.mp3', 1]]);
    await tela.escolher('grande', 'grande');
    await tela.escolher('interesse', 'transporte');
    await tela.tocar('Ir para meu plano');
    await tela.ver('Seu plano de conversas');
    assert.equal(tela.doc.documentElement.classList.contains('large'), true);
    assert.deepEqual((await conta('dona')).dados.preferencias,
      { grande: true, ajuda: 'normal', boasVindas: true, interesse: 'transporte' });
    assert.equal(cenas.find(({ titulo }) => titulo === tela.titulo).habilidade, 'transporte');

    for (const area of new Set(habilidades.map(({ grupo }) => grupo))) {
      await tela.tocar(area);
      assert.equal(tela.titulo, 'O que você quer fazer?');
      assert.equal(tela.foco.textContent, area, 'A área escolhida recebe o foco');
      for (const { id, titulo, grupo } of habilidades) {
        assert.ok(tela.tem(titulo), titulo);
        if (grupo !== area) continue;
        await tela.tocar(titulo);
        assert.equal(tela.titulo, titulo);
        const daHabilidade = cenas.filter(({ habilidade }) => habilidade === id);
        assert.equal(daHabilidade.length, 4);
        for (const cena of daHabilidade) assert.ok(tela.tem(cena.titulo), cena.titulo);
        await tela.tocar('Voltar');
        assert.equal(tela.foco.textContent, area, 'Voltar retorna à área da habilidade');
      }
      await tela.tocar('Voltar');
      await tela.ver('Seu plano de conversas');
    }

    const cena = cenas.find(({ id }) => id === 'aeroporto');
    await tela.tocar('Viagens');
    await tela.tocar('Usar transporte');
    await tela.tocar(cena.titulo);
    assert.equal(tela.titulo, cena.escuta.pergunta);
    assert.ok(!tela.texto().includes(cena.abertura.en), 'A fala em inglês só aparece a pedido');
    assert.equal(tela.tem('Gravar minha resposta'), false, 'A resposta vem depois da escuta');
    await tela.tocar('Ouvir o Charles');
    await tela.ver(cena.escuta.opcoes[0]);
    // A tela falsa só aceita o foco em quem tem tabindex, como o navegador.
    assert.equal(tela.foco.getAttribute('aria-label'), cena.escuta.pergunta, 'O grupo das alternativas recebe o foco');
    const errada = cena.escuta.opcoes.find((_, i) => i !== cena.escuta.correta);
    await tela.tocar(errada);
    await tela.ver('Ainda não. Ouça ou leia de novo');
    assert.equal(tela.foco.textContent, 'Ouvir novamente');
    await tela.tocar('Devagar');
    await tela.ver(cena.escuta.opcoes[0]);
    assert.equal(tela.foco.getAttribute('aria-label'), cena.escuta.pergunta);
    await tela.tocar(cena.escuta.opcoes[cena.escuta.correta]);
    await tela.ver('Sua vez');
    assert.deepEqual(navegador.tocados.slice(1),
      [['/audio/cenas/aeroporto-abertura.mp3', 1], ['/audio/cenas/aeroporto-abertura.mp3', 0.78]]);
    await tela.tocar('Guardar frase');
    await tela.ver('Frase guardada.');

    for (const [i, titulo] of ['Mudança de planos', 'Confirme o combinado', cena.desfecho].entries()) {
      if (i) {
        await tela.tocar('Ouvir');
        await tela.ver('Sua vez');
      }
      await tela.gravar('Gravar minha resposta');
      assert.equal(gravacaoPronta(tela), `${ateResponder} Só praticar, sem enviar Prefiro escrever`);
      await navegador.aquietar();
      assert.equal(navegador.enviados('/api/pronuncia').length, i, 'Gravar não envia o áudio');
      await tela.tocar('Ver como transcrever');
      await tela.ver(avisoPronuncia.finalidade);
      assert.ok(tela.texto().includes(avisoPronuncia.retencao));
      await navegador.aquietar();
      assert.equal(navegador.enviados('/api/pronuncia').length, i, 'Ler o aviso não envia o áudio');
      await tela.tocar(envioComAnalise);
      await tela.tocar('Confirmar resposta');
      await tela.ver(titulo);
    }
    await navegador.aquietar();
    assert.equal(navegador.enviados('/api/pronuncia').length, 3);
    assert.equal(navegador.enviados('/api/transcricao').length, 0);

    await tela.ver('Ver dica para sua fala');
    assert.ok(tela.texto().includes('Você entendeu após ouvir de novo ou devagar.'));
    await navegador.aquietar();
    const envios = navegador.enviados('/api/').length;
    await tela.tocar('Ver dica para sua fala');
    assert.equal(tela.titulo, dicaAisle.trecho);
    assert.ok(tela.texto().includes(dicaAisle.dica));
    await tela.tocar('Ouvir trecho');
    assert.deepEqual(navegador.falados, [['aisle', 1]]);
    await tela.gravar('Gravar meu ensaio');
    assert.equal(tela.tem('Ver como transcrever'), false, 'O ensaio da dica não oferece envio');
    await tela.tocar('Ouvir minha gravação');
    await navegador.aquietar();
    assert.equal(navegador.enviados('/api/').length, envios, 'O ensaio fica no aparelho');
    await tela.voltar();
    assert.equal(tela.titulo, cena.desfecho, 'O voltar do aparelho fecha a dica');

    await navegador.aquietar();
    const { dados } = await conta('dona');
    const [resultado] = dados.progresso;
    assert.deepEqual([resultado.id, resultado.escuta, resultado.modo, resultado.resolveu],
      ['aeroporto', 'repetida', 'fala', true]);
    assert.doesNotMatch(JSON.stringify(dados), /aisle seat|som|trecho|dica/, 'Áudio, resposta e dica ficam fora da conta');
    tela.fechar();
  });

  await t.test('voltar de outro aplicativo na guiada devolve o recado, o lugar e o foco', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    const cafe = cenas.find(({ id }) => id === 'cafe');
    const recado = 'A gravação foi descartada ao ocultar a página.';
    await tela.tocar('Começar a conversa');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar(cafe.escuta.opcoes[cafe.escuta.correta]);
    await tela.tocar('Gravar minha resposta');
    await tela.ver('Gravando no aparelho');

    // Com a tela escondida, o aparelho pode perder a rolagem e o foco.
    tela.rolar(120);
    tela.alternar(true);
    assert.equal(navegador.trilhasVivas, 0, 'Ocultar a página desliga o microfone');
    tela.rolar(0);
    tela.alternar(false);
    await tela.ver(recado);
    assert.equal(tela.rolagem, 120, 'A volta devolve a posição');
    assert.equal(tela.foco.tagName, 'H1', 'Sem “Parar gravação”, o foco vai para o título');
    assert.equal(tela.tem('Parar gravação') || tela.tem('Ouvir minha gravação'), false, 'A captura foi descartada');
    await navegador.aquietar();
    assert.deepEqual([navegador.enviados('/api/transcricao'), navegador.enviados('/api/pronuncia'), navegador.externos],
      [[], [], []], 'O áudio não é enviado');

    tela.focar('Gravar minha resposta');
    tela.rolar(80);
    tela.alternar(true);
    tela.rolar(0);
    tela.alternar(false);
    await tela.ver(recado);
    assert.equal(tela.rolagem, 80, 'A volta devolve a posição');
    assert.equal(tela.foco.rotulo, 'Gravar minha resposta', 'O foco volta ao controle');
    tela.fechar();
  });

  await t.test('o Menu aberto com o som tocando continua aberto quando o som termina', async t => {
    const { navegador } = preparar(t);
    const tela = await navegador.abrir();
    const menu = tela.doc.getElementById('menu');
    // Segura o som para o toque no Menu acontecer antes do fim.
    function segurarSom() {
      const tocar = globalThis.Audio.prototype.play;
      const fim = Promise.withResolvers();
      globalThis.Audio.prototype.play = async function () { await fim.promise; return tocar.call(this); };
      return () => { globalThis.Audio.prototype.play = tocar; fim.resolve(); };
    }

    await tela.ver('Boas-vindas!');
    let terminar = segurarSom();
    await tela.tocar('Testar o som');
    await tela.tocar('Menu');
    assert.equal(tela.texto().includes('Deu para ouvir?'), false);
    terminar();
    await tela.ver('Deu para ouvir?');
    assert.deepEqual([menu.open, tela.foco.rotulo, tela.tem('Ouvi'), tela.tem('Não ouvi')], [true, 'Menu', true, true]);
    await tela.tocar('Ir para meu plano');
    await tela.ver('Seu plano de conversas');

    const cafe = cenas.find(({ id }) => id === 'cafe');
    const [alternativa] = cafe.escuta.opcoes;
    await tela.tocar('Começar a conversa');
    terminar = segurarSom();
    await tela.tocar('Ouvir o Charles');
    await tela.tocar('Menu');
    assert.equal(tela.tem(alternativa), false);
    terminar();
    await tela.ver(alternativa);
    assert.deepEqual([menu.open, tela.foco.rotulo], [true, 'Menu']);

    await tela.tocar('Menu');
    assert.deepEqual([menu.open, tela.foco.rotulo], [false, 'Menu'], 'Fechar o Menu não recupera o foco pulado');
    await tela.tocar('Ajuda para ouvir');
    await tela.tocar('Ouvir novamente');
    await tela.ate(() => tela.foco.getAttribute('aria-label') === cafe.escuta.pergunta,
      () => 'Com o Menu fechado, o grupo das alternativas recebe o foco');
    assert.equal(menu.open, false);
    tela.fechar();
  });

  await t.test('conta sem resposta na abertura, na volta e ao pausar oferece “Tentar de novo” aos 20 s', async t => {
    const { navegador, mudos, conta } = preparar(t);
    const relogio = simularRelogio(t);
    const falha = 'Não foi possível conferir a conta. Tente de novo.';
    async function vencer(tela, recado) {
      await relogio.avancar(19_999);
      assert.equal(tela.tem('Tentar de novo'), false);
      assert.equal(tela.texto().includes(recado), false);
      await relogio.avancar(1);
      assert.ok(tela.texto().includes(recado));
      assert.equal(tela.tem('Tentar de novo'), true);
    }

    mudos.push('GET');
    const abertura = navegador.abrir();
    while (mudos.length) await relogio.avancar(0);
    await relogio.avancar(20_000);
    const tela = await abertura;
    assert.ok(tela.texto().includes(falha));
    assert.equal(tela.texto().includes('Boas-vindas!'), false);
    await tela.tocar('Tentar de novo');
    await tela.ver('Boas-vindas!');
    assert.equal(tela.tem('Tentar de novo'), false);
    await tela.tocar('Ir para meu plano');
    await tela.ver('Seu plano de conversas');

    mudos.push('GET');
    tela.alternar(true);
    tela.alternar(false);
    await vencer(tela, falha);
    assert.equal(tela.texto().includes('Seu plano de conversas'), false);
    await tela.tocar('Tentar de novo');
    await tela.ver('Seu plano de conversas');
    assert.equal(tela.texto().includes(falha), false);

    const cafe = cenas.find(({ id }) => id === 'cafe');
    await tela.tocar('Começar a conversa');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar(cafe.escuta.opcoes[cafe.escuta.correta]);
    await tela.ver('Sua vez');
    await tela.ate(() => !relogio.armados, () => 'As gravações da escuta não terminaram');
    // Ninguém escolhe a resposta e pausa no mesmo milissegundo. O passo usa o instante para se identificar.
    const { now } = Date;
    t.mock.method(Date, 'now', () => now() + 1_000);
    mudos.push('PUT');
    await tela.tocar('Pausar');
    await tela.tocar('Sair e continuar depois');
    await vencer(tela, 'Ainda não foi salvo. Toque em “Sair e continuar depois” para salvar.');
    assert.equal(tela.titulo, 'Conversa em pausa');
    const [envio] = navegador.enviados('/api/conta').slice(-1);
    await tela.tocar('Sair e continuar depois');
    await tela.ver('Seu plano de conversas');
    await navegador.aquietar();
    assert.equal(navegador.enviados('/api/conta').at(-1).corpo, envio.corpo);
    assert.deepEqual((await conta('dona')).dados, JSON.parse(envio.corpo).dados);
    assert.equal(tela.tem('Tentar de novo'), false);
    assert.equal(relogio.armados, 0);
    tela.fechar();
  });

  await t.test('a resposta da prática livre que chega com a página oculta aparece na volta, com uma reserva só', async t => {
    const base = pacote.abrir(t, comServicos());
    const chegou = Promise.withResolvers();
    let portao = Promise.withResolvers();
    t.after(() => portao.resolve());
    const recebidos = [], sinais = [];
    const navegador = criarNavegador(t, {
      pacote,
      async requisitar(caminho, opcoes) {
        const envio = opcoes?.method === 'POST' && caminho === '/api/pratica';
        if (envio) sinais.push(opcoes.signal);
        const resposta = await base.requisitar(caminho, opcoes);
        if (envio) recebidos.push(resposta.status);
        return resposta;
      },
      async provedor() { chegou.resolve(); await portao.promise; return modeloCharles(); }
    });
    const reservas = () => base.sqlite.prepare('SELECT servico FROM charles_reservas_ia').all().map(({ servico }) => servico);
    const tela = await entrar(navegador);
    await tela.tocar('Prática livre');
    await tela.tocar('No hotel Trocar de quarto');
    await tela.tocar('Começar a conversa');
    await chegou.promise;
    assert.deepEqual(reservas(), ['pratica'], 'A reserva já saiu quando a pessoa troca de aplicativo');

    tela.alternar(true);
    assert.ok(!tela.texto().includes('Enviando…'), 'A página oculta não mostra a conversa');
    portao.resolve();
    await tela.ate(() => tela.titulo === fala.ingles, () => 'A resposta não entrou na conversa');
    assert.ok(!tela.texto().includes(fala.ingles), 'A resposta chegou antes da volta');
    tela.alternar(false);
    await tela.ver(fala.ingles);
    await tela.ver('Sua vez');
    assert.equal(tela.foco.tagName, 'H1', 'O botão de envio saiu da tela, e o foco vai para a fala');
    assert.ok(!tela.texto().includes('interrompida'));
    await navegador.aquietar();
    assert.deepEqual([recebidos, reservas(), navegador.externos.length], [[200], ['pratica'], 1]);
    assert.deepEqual([navegador.tocados, navegador.falados, navegador.trilhasVivas], [[], [], 0]);

    portao = Promise.withResolvers();
    await tela.tocar('Escrever');
    await tela.escrever('Tomorrow is fine.');
    await tela.tocar('Conferir antes de enviar');
    await tela.tocar('Enviar resposta');
    tela.alternar(true);
    tela.alternar(false);
    await tela.ver('Enviando…');
    assert.equal(sinais.at(-1).aborted, false);
    await tela.tocar('Meu plano');
    assert.deepEqual(tela.pergunta, perguntas.livre);
    assert.equal(sinais.at(-1).aborted, false, 'A pergunta não cancela o envio');
    await tela.tocar('Sair e descartar');
    await tela.ver('Seu plano de conversas');
    assert.equal(sinais.at(-1).aborted, true, 'Sair da prática cancela o envio');
    portao.resolve();
    tela.fechar();
  });

  await t.test('na volta, a etapa que mudou com a página oculta começa no alto e a mesma etapa mantém a rolagem', async t => {
    const base = pacote.abrir(t, comServicos());
    let consultaMuda = true, retido;
    const navegador = criarNavegador(t, {
      pacote,
      requisitar(caminho, opcoes = {}) {
        if (caminho !== '/api/pratica' || opcoes.method === 'POST' || !consultaMuda) return base.requisitar(caminho, opcoes);
        consultaMuda = false;
        return semResposta(opcoes.signal);
      },
      async provedor() {
        if (!retido) return modeloCharles();
        retido.chegou.resolve();
        return retido.resposta.promise;
      }
    });
    const tela = await entrar(navegador);
    semMedidas(t, tela);
    const enviando = () => tela.doc.getElementById('app').textContent.includes('Enviando…');
    async function enviar(rotulo) {
      retido = { chegou: Promise.withResolvers(), resposta: Promise.withResolvers() };
      await tela.tocar(rotulo);
      await retido.chegou.promise;
    }
    // Com o app escondido, o documento encolhe e o aparelho perde a rolagem.
    function ocultar(topo) {
      tela.rolar(topo);
      tela.alternar(true);
      tela.rolar(0);
    }
    async function responder(resposta) {
      retido.resposta.resolve(resposta);
      retido = undefined;
      await tela.ate(() => !enviando(), () => 'O envio não terminou');
    }
    async function escrever() {
      await tela.tocar('Escrever');
      await tela.escrever('Tomorrow is fine.');
      await tela.tocar('Conferir antes de enviar');
    }

    await tela.tocar('Prática livre');
    await tela.ver('Consultando o aviso…');
    ocultar(90);
    tela.alternar(false);
    await tela.ver('A solicitação foi interrompida.');
    assert.equal(tela.rolagem, 90, 'A consulta cancelada não muda a etapa');
    await tela.tocar('Ler aviso e tentar reconectar');

    await tela.tocar('No hotel Trocar de quarto');
    await enviar('Começar a conversa');
    ocultar(150);
    tela.alternar(false);
    await tela.ver('Enviando…');
    assert.equal(tela.rolagem, 150, 'O envio em curso não muda a etapa');
    ocultar(200);
    await responder(Response.json({ error: { message: 'falha sintética' } }, { status: 500 }));
    tela.alternar(false);
    await tela.ver('Começar a conversa');
    assert.equal(tela.rolagem, 200, 'A falha não muda a etapa');

    await enviar('Começar a conversa');
    ocultar(300);
    await responder(modeloCharles());
    tela.alternar(false);
    await tela.ver(fala.ingles);
    assert.equal(tela.rolagem, 0, 'A resposta ao tema abre outra etapa');

    await escrever();
    await enviar('Enviar resposta');
    ocultar(300);
    await responder(modeloCharles());
    tela.alternar(false);
    await tela.ver(fala.ingles);
    assert.equal(tela.rolagem, 0, 'A resposta do turno abre outra etapa');

    for (let turno = 2; turno <= 6; turno++) {
      await escrever();
      await tela.tocar('Enviar resposta');
      await tela.ate(() => !enviando(), () => 'O envio não terminou');
    }
    await enviar('Confirmar resumo e continuar');
    ocultar(300);
    await responder(modeloCharles());
    tela.alternar(false);
    await tela.ver('Sua vez');
    assert.equal(tela.tem('Confirmar resumo e continuar'), false);
    assert.equal(tela.rolagem, 0, 'A resposta ao resumo abre outra etapa');
    tela.fechar();
  });

  await t.test('na etapa da fala, a volta ao app e o voltar do aparelho descem do alto até “Escrever”', async t => {
    const base = pacote.abrir(t, comServicos());
    let retido;
    const navegador = criarNavegador(t, {
      pacote, requisitar: base.requisitar,
      async provedor() {
        retido?.chegou.resolve();
        await retido?.soltar.promise;
        return modeloCharles();
      }
    });
    const tela = await entrar(navegador);
    // Com as posições medidas em 390 × 720. Quem não está à vista mede zero, como no navegador.
    const { defaultView: janela } = tela.doc;
    const elementos = Object.getPrototypeOf(tela.doc.body);
    janela.innerHeight = 720;
    elementos.getBoundingClientRect = function () {
      const [topo, fim] = (this.aVista() && { 'fala-contexto': [292, 319], 'pratica-meios': [761, 881] }[this.className]) || [0, 0];
      const rolagem = topo && janela.scrollY;
      return { top: topo - rolagem, bottom: fim - rolagem, height: fim - topo };
    };
    t.after(() => { delete elementos.getBoundingClientRect; });

    await tela.tocar('Prática livre');
    await tela.tocar('No hotel Trocar de quarto');
    retido = { chegou: Promise.withResolvers(), soltar: Promise.withResolvers() };
    await tela.tocar('Começar a conversa');
    await retido.chegou.promise;
    tela.rolar(300);
    tela.alternar(true);
    tela.rolar(0);
    retido.soltar.resolve();
    await tela.ate(() => tela.titulo === fala.ingles, () => 'A resposta não entrou na conversa');
    assert.equal(tela.rolagem, 0);
    tela.alternar(false);
    await tela.ver('Sua vez');
    assert.equal(tela.rolagem, 173, 'A fala que chegou com a página oculta');
    assert.equal(tela.foco.tagName, 'H1');

    tela.rolar(40);
    tela.alternar(true);
    tela.rolar(0);
    tela.alternar(false);
    await tela.ver('Sua vez');
    assert.equal(tela.rolagem, 40, 'A mesma etapa mantém a rolagem');

    await tela.tocar('Pausar');
    await tela.ver('Conversa em pausa');
    assert.equal(tela.rolagem, 0, 'A pausa começa no alto');
    await tela.voltar();
    await tela.ver('Sua vez');
    await tela.ate(() => tela.rolagem === 173, () => `O voltar do aparelho parou em ${tela.rolagem}`);
    assert.equal(tela.foco.tagName, 'H1');

    await tela.tocar('Meu plano');
    await tela.tocar('Sair e descartar');
    await tela.ver('Seu plano de conversas');
    tela.fechar();
  });

  await t.test('o resumo que chega com o app escondido desce na volta, e “Encerrar” pergunta no diálogo', async t => {
    const base = pacote.abrir(t, comServicos());
    let retido;
    const navegador = criarNavegador(t, {
      pacote, requisitar: base.requisitar,
      async provedor() {
        retido?.chegou.resolve();
        await retido?.soltar.promise;
        return modeloCharles();
      }
    });
    const tela = await entrar(navegador);
    // Com as posições do protótipo em 390 × 720. Quem não está à vista mede zero, como no navegador.
    const { defaultView: janela } = tela.doc;
    const elementos = Object.getPrototypeOf(tela.doc.body);
    janela.innerHeight = 720;
    elementos.getBoundingClientRect = function () {
      const medidas = { 'H2 Conferir e continuar': [717, 741], 'BUTTON Encerrar': [1119, 1163] };
      const [topo, fim] = (this.aVista() && medidas[`${this.tagName} ${this.textContent}`]) || [0, 0];
      const rolagem = topo && janela.scrollY;
      return { top: topo - rolagem, bottom: fim - rolagem, height: fim - topo };
    };
    t.after(() => { delete elementos.getBoundingClientRect; });

    async function responder(resposta) {
      await tela.tocar('Escrever');
      await tela.escrever(resposta);
      await tela.tocar('Conferir antes de enviar');
      await tela.tocar('Enviar resposta');
    }
    // A sexta resposta sai, a pessoa troca de aplicativo, e o resumo chega com ele escondido.
    async function chegarEscondido(focoAntes) {
      for (let turno = 1; turno <= 5; turno++) {
        await responder('Tomorrow is fine.');
        await tela.ver('Sua vez');
      }
      retido = { chegou: Promise.withResolvers(), soltar: Promise.withResolvers() };
      t.after(() => retido?.soltar.resolve());
      await responder('See you on Friday.');
      await retido.chegou.promise;
      if (focoAntes) tela.focar(focoAntes);
      tela.alternar(true);
      tela.rolar(0);
      retido.soltar.resolve();
      retido = undefined;
      await tela.ate(() => tela.titulo === fala.ingles, () => 'A resposta não entrou na conversa');
      assert.equal(tela.rolagem, 0);
      tela.alternar(false);
      await tela.ver('Conferir e continuar');
      await tela.ate(() => tela.rolagem === 455, () => `A volta parou em ${tela.rolagem}`);
    }

    await tela.tocar('Prática livre');
    await tela.tocar('No hotel Trocar de quarto');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
    await chegarEscondido();
    assert.equal(tela.foco.tagName, 'H1', 'O botão de envio saiu da tela, e o foco vai para a fala');

    const campo = () => [...tela.doc.documentElement.nos()].find(no => no.tag === 'textarea' && no.aVista());
    await tela.escrever('Falta confirmar o horário.');
    await tela.tocar('Encerrar');
    assert.deepEqual(tela.pergunta, perguntas.livre);
    const antes = campo();
    await tela.tocar('Continuar a conversa');
    assert.equal(tela.pergunta, undefined);
    assert.ok(campo() === antes, 'A etapa não é remontada');
    assert.equal(campo().value, 'Falta confirmar o horário.');
    assert.equal(tela.foco.rotulo, 'Encerrar');
    assert.equal(tela.rolagem, 455);

    // Com o foco na barra de navegação, a volta o devolve à barra.
    await tela.tocar('Confirmar resumo e continuar');
    await tela.ver('Sua vez');
    await chegarEscondido('Meu plano');
    assert.equal(tela.foco.rotulo, 'Meu plano');

    await tela.tocar('Encerrar');
    await tela.tocar('Sair e descartar');
    await tela.ver('Seu plano de conversas');
    tela.fechar();
  });

  await t.test('a falha do envio do resumo que chega escondida ou atrás de “Sair da conversa?” vem à janela depois', async t => {
    const base = pacote.abrir(t, comServicos());
    let retido, contaFora = false;
    const navegador = criarNavegador(t, {
      pacote,
      requisitar(caminho, opcoes = {}) {
        if (!contaFora || caminho !== '/api/conta') return base.requisitar(caminho, opcoes);
        contaFora = false;
        return Response.json({ erro: 'Falha sintética' }, { status: 503 });
      },
      async provedor() {
        if (!retido) return modeloCharles();
        retido.chegou.resolve();
        await retido.soltar.promise;
        return Response.json({ error: { message: 'falha sintética' } }, { status: 500 });
      }
    });
    const tela = await entrar(navegador);
    const app = tela.doc.getElementById('app'), recusa = 'Não consegui responder agora.';
    // Com a página em 455, o recado passa 65 px da borda. Ele fica inteiro, com a folga, em 1240 + 12 - 720.
    const { defaultView: janela } = tela.doc;
    const elementos = Object.getPrototypeOf(tela.doc.body);
    const pedidos = [], rolarPagina = janela.scrollTo;
    janela.innerHeight = 720;
    janela.scrollTo = function (x, y) { pedidos.push(y); rolarPagina.call(this, x, y); };
    elementos.getBoundingClientRect = function () {
      const recado = this.getAttribute('role') === 'status' && this.textContent.startsWith(recusa);
      const medidas = { 'H2 Conferir e continuar': [717, 741], 'BUTTON Encerrar': [1260, 1304] };
      const [topo, fim] = (this.aVista() && (recado ? [1180, 1240] : medidas[`${this.tagName} ${this.textContent}`])) || [0, 0];
      const rolagem = topo && janela.scrollY;
      return { top: topo - rolagem, bottom: fim - rolagem, height: fim - topo };
    };
    t.after(() => { delete elementos.getBoundingClientRect; });

    await tela.tocar('Prática livre');
    await tela.tocar('No hotel Trocar de quarto');
    await tela.tocar('Começar a conversa');
    for (let turno = 1; turno <= 6; turno++) {
      await tela.ver('Sua vez');
      await tela.tocar('Escrever');
      await tela.escrever('Tomorrow is fine.');
      await tela.tocar('Conferir antes de enviar');
      await tela.tocar('Enviar resposta');
    }
    await tela.ver('Conferir e continuar');

    async function confirmar() {
      retido = { chegou: Promise.withResolvers(), soltar: Promise.withResolvers() };
      t.after(() => retido?.soltar.resolve());
      tela.rolar(455);
      await tela.tocar('Confirmar resumo e continuar');
      await retido.chegou.promise;
      assert.ok(app.textContent.includes('Enviando…'));
      pedidos.length = 0;
    }
    async function falhar() {
      retido.soltar.resolve();
      retido = undefined;
      await tela.ate(() => app.textContent.includes(recusa), () => 'A falha não chegou');
      await navegador.aquietar();
    }
    function ocultar() {
      tela.alternar(true);
      tela.rolar(0);
    }
    async function voltar() {
      tela.alternar(false);
      await tela.ver('Conferir e continuar');
      await navegador.aquietar();
    }

    await confirmar();
    ocultar();
    await falhar();
    await voltar();
    assert.deepEqual(pedidos, [455, 532], 'A volta repõe a rolagem e traz o recado');
    assert.equal(tela.foco.rotulo, 'Confirmar resumo e continuar');
    tela.rolar(300);
    ocultar();
    await voltar();
    assert.equal(tela.rolagem, 300, 'A segunda volta só repõe a rolagem');

    await confirmar();
    ocultar();
    contaFora = true;
    tela.alternar(false);
    await tela.ver('Tentar de novo');
    await falhar();
    assert.deepEqual(pedidos, [], 'A falha chega com o app à vista e a tela ainda fechada');
    await tela.tocar('Tentar de novo');
    await tela.ver('Conferir e continuar');
    await navegador.aquietar();
    assert.deepEqual(pedidos, [455, 532], 'A tela reaparece depois de “Tentar de novo”');
    assert.equal(tela.foco.rotulo, 'Confirmar resumo e continuar');

    async function falharPerguntando() {
      await confirmar();
      await tela.tocar('Encerrar');
      assert.deepEqual(tela.pergunta, perguntas.livre);
      await falhar();
      assert.deepEqual(pedidos, [], 'A página fica parada atrás da pergunta');
      assert.equal(tela.foco.rotulo, 'Continuar a conversa');
    }
    const fechamentos = {
      'Continuar a conversa': () => tela.tocar('Continuar a conversa'),
      Esc: () => tela.doc.pedirFechamento(),
      'voltar do aparelho': () => tela.doc.pedirFechamento({ comCancel: false })
    };
    for (const [caso, fechar] of Object.entries(fechamentos)) {
      await falharPerguntando();
      await fechar();
      await navegador.aquietar();
      assert.equal(tela.pergunta, undefined, caso);
      assert.deepEqual(pedidos, [532], caso);
      assert.equal(tela.foco.rotulo, 'Encerrar', caso);
    }

    await falharPerguntando();
    ocultar();
    await navegador.aquietar();
    assert.deepEqual(pedidos, [], 'Esconder o app fecha a pergunta, e o recado espera a volta');
    await voltar();
    assert.equal(tela.pergunta, undefined);
    assert.deepEqual(pedidos, [455, 532]);
    assert.equal(tela.foco.rotulo, 'Encerrar');

    await falharPerguntando();
    await tela.tocar('Sair e descartar');
    await tela.ver('Seu plano de conversas');
    await navegador.aquietar();
    assert.ok(!pedidos.includes(532), 'A saída não traz o recado');
    tela.fechar();
  });

  for (const [quando, antesDeConferir] of [['com a página escondida', false], ['antes de a conta ser conferida', true]]) {
    await t.test(`a falha ao salvar das boas-vindas e da pausa que chega ${quando} vem à janela na volta, uma vez`, async t => {
      const base = pacote.abrir(t, comServicos());
      let gravacao, leitura;
      const navegador = criarNavegador(t, {
        pacote,
        async requisitar(caminho, opcoes = {}) {
          if (caminho === '/api/conta' && opcoes.method === 'PUT' && gravacao) {
            const { gravou, chegou, soltar } = gravacao;
            if (gravou) await base.requisitar(caminho, opcoes);
            chegou.resolve();
            await soltar.promise;
            return Response.json({ erro: 'Falha sintética' }, { status: 503 });
          }
          if (caminho === '/api/conta') await leitura?.promise;
          return base.requisitar(caminho, opcoes);
        }
      });
      const tela = await navegador.abrir();
      const app = tela.doc.getElementById('app');
      const { defaultView: janela } = tela.doc;
      const elementos = Object.getPrototypeOf(tela.doc.body);
      const pedidos = [], rolarPagina = janela.scrollTo;
      const salvar = 'Ir para meu plano', sair = 'Sair e continuar depois';
      const recusa = 'Não foi possível salvar suas escolhas. Tente de novo ou abra a Ajuda.';
      const naoSalvo = 'Ainda não foi salvo. Toque em “Sair e continuar depois” para salvar.';
      janela.innerHeight = 720;
      janela.scrollTo = function (x, y) { pedidos.push(y); rolarPagina.call(this, x, y); };
      // Com a página em 455, o começo do trecho está à vista e o fim passa 65 px da borda. Ele cabe em 1240 + 12 - 720.
      elementos.getBoundingClientRect = function () {
        const medidas = { [`${salvar}Ajuda`]: [1100, 1160], [recusa]: [1180, 1240], [naoSalvo]: [1100, 1140], [sair]: [1184, 1240] };
        const [topo, fim] = (this.aVista() && medidas[this.textContent]) || [0, 0];
        const rolagem = topo && janela.scrollY;
        return { top: topo - rolagem, bottom: fim - rolagem, height: fim - topo };
      };
      t.after(() => { delete elementos.getBoundingClientRect; });

      async function falharEVoltar(botao, recado, gravou = false) {
        gravacao = { gravou, chegou: Promise.withResolvers(), soltar: Promise.withResolvers() };
        t.after(() => { gravacao?.soltar.resolve(); leitura?.resolve(); });
        tela.rolar(455);
        await tela.tocar(botao);
        await gravacao.chegou.promise;
        pedidos.length = 0;
        tela.alternar(true);
        tela.rolar(0);
        if (antesDeConferir) {
          leitura = Promise.withResolvers();
          tela.alternar(false);
        }
        gravacao.soltar.resolve();
        gravacao = undefined;
        await tela.ate(() => app.textContent.includes(recado), () => 'A falha não chegou');
        assert.equal(app.hidden, true, 'A falha chega com a tela fechada');
        if (antesDeConferir) {
          leitura.resolve();
          leitura = undefined;
        } else {
          await navegador.aquietar();
          assert.deepEqual(pedidos, [], 'Escondida, a página fica parada');
          tela.alternar(false);
        }
      }
      async function voltarDeNovo(texto) {
        pedidos.length = 0;
        tela.rolar(300);
        tela.alternar(true);
        tela.rolar(0);
        tela.alternar(false);
        await tela.ver(texto);
        await navegador.aquietar();
        assert.deepEqual(pedidos, [300], 'A segunda volta só repõe a rolagem');
      }
      async function falharNaVolta(botao, recado) {
        await falharEVoltar(botao, recado);
        await tela.ver(recado);
        await navegador.aquietar();
        assert.deepEqual(pedidos, [455, 532], 'A volta repõe a rolagem e traz o recado e o botão');
        assert.equal(tela.foco.rotulo, botao);
        await voltarDeNovo(recado);
      }

      await falharNaVolta(salvar, recusa);
      await tela.tocar('Tentar de novo');
      await tela.ver('Seu plano de conversas');
      const cafe = cenas.find(({ id }) => id === 'cafe');
      await tela.tocar('Começar a conversa');
      await tela.tocar('Ouvir o Charles');
      await tela.tocar(cafe.escuta.opcoes[cafe.escuta.correta]);
      await tela.ver('Sua vez');
      await tela.tocar('Pausar');
      await navegador.aquietar();
      await falharNaVolta(sair, naoSalvo);

      await t.test('na pausa, com o passo gravado e só a resposta perdida, a volta não move a página', async () => {
        // O passo anterior sai da fila antes, para o próximo toque enviar o seu.
        await tela.tocar('Tentar de novo');
        await navegador.aquietar();
        assert.equal(app.textContent.includes(naoSalvo), false);
        await falharEVoltar(sair, naoSalvo, true);
        await tela.ver('Conversa em pausa');
        await navegador.aquietar();
        assert.deepEqual(pedidos, [455], 'A volta só repõe a rolagem');
        assert.equal(app.textContent.includes(naoSalvo), false);
        assert.equal(tela.foco.rotulo, sair);
        await voltarDeNovo('Conversa em pausa');
      });

      await t.test('no segundo toque em sair, com o passo gravado e só a resposta perdida, a volta não traz o recado', async () => {
        await falharEVoltar(sair, naoSalvo);
        await tela.ver(naoSalvo);
        await navegador.aquietar();
        await falharEVoltar(sair, naoSalvo, true);
        await tela.ver('Conversa em pausa');
        await navegador.aquietar();
        assert.deepEqual(pedidos, [455], 'A volta só repõe a rolagem');
        assert.equal(app.textContent.includes(naoSalvo), false);
        assert.equal(tela.foco.rotulo, sair);
        await voltarDeNovo('Conversa em pausa');
      });

      await t.test('na cena aberta de novo com o passo na fila, gravado e só a resposta perdida, a volta não traz o recado', async () => {
        await falharEVoltar(sair, naoSalvo);
        await tela.ver(naoSalvo);
        await navegador.aquietar();
        await tela.tocar('Meu plano');
        await tela.ver('Seu plano de conversas');
        await tela.tocar('Retomar a conversa');
        await tela.ver('Sua vez');
        await tela.tocar('Pausar');
        await navegador.aquietar();
        assert.ok(tela.tem('Tentar de novo'), 'O passo continua na fila');
        assert.equal(app.textContent.includes(naoSalvo), false);
        await falharEVoltar(sair, naoSalvo, true);
        await tela.ver('Conversa em pausa');
        await navegador.aquietar();
        assert.deepEqual(pedidos, [455], 'A volta só repõe a rolagem');
        assert.equal(app.textContent.includes(naoSalvo), false);
        assert.equal(tela.foco.rotulo, sair);
        await voltarDeNovo('Conversa em pausa');
      });
      tela.fechar();
    });
  }

  await t.test('voltar sem nada mudar mantém a mesa e a rolagem nas telas com mesa', async t => {
    const base = pacote.abrir(t, comServicos());
    let reter = false, gravacao;
    const navegador = criarNavegador(t, {
      pacote,
      async requisitar(caminho, opcoes) {
        const resposta = await base.requisitar(caminho, opcoes);
        if (!reter || caminho !== '/api/conta' || opcoes?.method !== 'PUT') return resposta;
        reter = false;
        gravacao = Promise.withResolvers();
        await gravacao.promise;
        return resposta;
      },
      provedor: async () => modeloCharles()
    });
    const tela = await navegador.abrir();
    const app = tela.doc.getElementById('app');
    const mesa = () => app.querySelector('.mesa');
    let topo = 100;
    async function sairEVoltar(onde, durante) {
      const antes = mesa();
      assert.ok(antes, onde + ': sem mesa');
      tela.rolar(++topo);
      tela.alternar(true);
      tela.rolar(0);
      await durante?.();
      tela.alternar(false);
      await tela.ver(tela.titulo);
      assert.ok(mesa() === antes, onde + ': a mesa foi refeita');
      assert.equal(tela.rolagem, topo, onde + ': a rolagem não voltou');
    }

    await sairEVoltar('Boas-vindas');
    await tela.tocar('Ir para meu plano');
    await tela.ver('Seu plano de conversas');
    await sairEVoltar('Plano');
    const cafe = cenas.find(({ id }) => id === 'cafe');
    await tela.tocar('Começar a conversa');
    await sairEVoltar('Guiada, escuta');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar(cafe.escuta.opcoes[cafe.escuta.correta]);
    await tela.ver('Sua vez');
    await sairEVoltar('Guiada, resposta');
    // A conta confirma a frase com a página oculta, e a cena recebe o aviso na volta.
    reter = true;
    await tela.tocar('Guardar frase');
    await tela.ate(() => gravacao, () => 'A frase não foi enviada');
    await sairEVoltar('Guiada, frase confirmada', async () => {
      gravacao.resolve();
      await tela.ate(() => app.textContent.includes('Frase guardada.'), () => 'A frase não foi confirmada');
    });
    for (const resposta of ['Friday at ten is great.', 'Eleven is fine.', 'See you on Friday at eleven.']) {
      if (!tela.tem('Escrever')) await tela.tocar('Ouvir');
      await tela.tocar('Escrever');
      await tela.escrever(resposta);
      await sairEVoltar('Guiada, ' + tela.titulo);
      await tela.tocar('Responder');
    }
    await tela.ver(cafe.desfecho);
    await sairEVoltar('Guiada, resultado');

    await tela.tocar('Prática livre');
    await tela.tocar('No hotel Trocar de quarto');
    await sairEVoltar('Prática livre, conferência');
    await tela.tocar('Começar a conversa');
    await tela.ver(fala.ingles);
    await sairEVoltar('Prática livre, conversa');
    await tela.tocar('Escrever');
    await tela.escrever('Tomorrow is fine.');
    await sairEVoltar('Prática livre, resposta');
    tela.fechar();
  });

  await t.test('o ensaio local e a escrita levam a conversa ao progresso e ao caderno sem envio de áudio', async t => {
    const { navegador, conta } = preparar(t);
    const tela = await entrar(navegador);
    const cafe = cenas.find(({ id }) => id === 'cafe');
    assert.equal(tela.titulo, cafe.titulo);
    await tela.tocar('Meu progresso');
    await tela.ver('Quando concluir uma conversa do plano');
    await tela.tocar('Voltar ao meu plano');
    await tela.tocar('Começar a conversa');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar(cafe.escuta.opcoes[cafe.escuta.correta]);
    await tela.gravar('Gravar minha resposta');
    await tela.tocar('Só praticar, sem enviar');
    await tela.ver('Você praticou em voz alta e nada foi enviado. Pode gravar de novo ou seguir a conversa.');
    assert.equal(tela.foco.rotulo, 'Seguir a conversa');
    for (const resposta of ['Friday at ten is great.', 'Eleven is fine.', 'See you on Friday at eleven.']) {
      if (!tela.tem('Escrever')) await tela.tocar('Ouvir');
      await tela.tocar('Escrever');
      await tela.escrever(resposta);
      await tela.tocar('Responder');
    }
    await tela.ver(cafe.desfecho);
    assert.ok(tela.texto().includes('Você confirmou o combinado por escrito.'));
    const convite = 'Com o combinado confirmado, na próxima revisão tente responder falando.';
    assert.ok(tela.texto().includes(convite), 'Quem resolveu por escrito e sem ajuda é convidado a falar no resultado');
    await navegador.aquietar();
    assert.deepEqual(navegador.externos, []);

    await tela.tocar('Menu');
    await tela.tocar('Meu progresso');
    await tela.ver('Entendeu de primeira.');
    assert.ok(tela.texto().includes(convite), 'O progresso repete o convite para falar');
    assert.ok(tela.texto().includes('Combinar horários'));
    const eixos = tela.doc.getElementById('app').querySelectorAll('.perfil-evidencia');
    assert.deepEqual(eixos.map(eixo => eixo.textoAVista().split('\n')), [
      ['Escuta', 'Rever em 3 dias', 'Entendeu de primeira.'],
      ['Conversa', 'Rever amanhã', 'Resolveu a situação em inglês.']
    ]);
    assert.equal(tela.tem('Revisar: Usar transporte'), false, 'Só aparece o que a pessoa praticou');

    await tela.tocar('Frases');
    await tela.ver('Durante uma conversa, toque em “Guardar frase”');
    await tela.tocar('Escolher uma conversa');
    await tela.tocar('Usar transporte');
    await tela.tocar('Janela ou corredor?');
    await tela.tocar('Guardar frase');
    await tela.ver('Frase guardada.');
    await tela.tocar('Frases');
    const { abertura } = cenas.find(({ id }) => id === 'aeroporto');
    assert.ok(tela.texto().includes(abertura.en) && !tela.texto().includes(abertura.pt));
    await tela.tocar('Mostrar tradução');
    assert.ok(tela.texto().includes(abertura.pt));
    navegador.tocados.length = 0;
    await tela.tocar('Devagar');
    await tela.ate(() => navegador.tocados.length, () => 'O áudio não tocou');
    assert.deepEqual(navegador.tocados, [['/audio/cenas/aeroporto-abertura.mp3', 0.78]]);
    await tela.tocar('Retirar das frases');
    await tela.ver('Frase retirada.');
    assert.deepEqual((await conta('dona')).dados.frases, []);
    await tela.tocar('Desfazer');
    await tela.ver('Frase restaurada.');
    assert.equal((await conta('dona')).dados.frases[0].en, abertura.en);
    await tela.tocar('Usar em uma conversa');
    await tela.ver('É esse o tema?');
    assert.equal(tela.doc.documentElement.querySelector('blockquote').textContent, abertura.en);
    await navegador.aquietar();
    assert.equal(navegador.enviados('/api/pratica').length, 0);
    await tela.tocar('Prática livre');
    assert.deepEqual(tela.pergunta, perguntas.livre, 'A aba abre a prática sem a frase, que é outra tela');
    await tela.tocar('Sair e descartar');
    assert.equal(tela.titulo, 'O que vamos praticar?', 'A prática recomeça');
    tela.fechar();
  });

  await t.test('na resposta da prática livre, a linha conta o tempo e o limite diz por que a gravação parou', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    await tela.tocar('Prática livre');
    await tela.ver('Dizer meu tema');
    await tela.tocar('No hotel Trocar de quarto');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
    await navegador.aquietar();
    // O relógio simulado entra com a tela quieta, e o monotônico anda junto dele.
    const relogio = simularRelogio(t);
    let agora = 5_000;
    t.mock.method(performance, 'now', () => agora);
    const linha = () => tela.doc.documentElement.querySelector('.voz-tempo');
    await tela.tocar('Gravar minha resposta');
    await tela.ver('Gravando no aparelho');
    assert.equal(linha()?.textContent, '0:00 de 0:30');
    assert.equal(relogio.armados, 2, 'o limite e a contagem');
    agora += 1_000;
    await relogio.avancar(1_000);
    assert.equal(linha()?.textContent, '0:01 de 0:30');
    agora += 29_000;
    await relogio.avancar(29_000);
    await tela.ver('A gravação parou sozinha aos 30 segundos, o limite de cada resposta. Ela está só neste aparelho.');
    assert.equal(linha(), null);
    assert.ok(tela.tem('Ouvir minha gravação') && tela.tem('Ver como transcrever'));
    assert.equal(relogio.armados, 0);
    assert.equal(navegador.trilhasVivas, 0);
    await navegador.aquietar();
    assert.equal(navegador.enviados('/api/pronuncia').length, 0, 'Gravar não envia o áudio');
    tela.fechar();
  });

  await t.test('a prática livre convida, mostra o aviso antes de enviar, conversa e retoma com o resumo', async t => {
    const quarto = 'Could I have a quieter room, please?';
    const dica = { tipo: 'dica', trecho: 'quieter', dica: 'Diga o começo de “quieter” mais devagar.' };
    const { navegador, conta } = preparar(t, comServicos(), [[quarto, dica]]);
    const tela = await entrar(navegador);
    const enviados = () => navegador.enviados('/api/pratica');
    const corpo = i => JSON.parse(enviados()[i].corpo);
    await tela.tocar('Prática livre');
    await tela.ver('Dizer meu tema');
    assert.equal(tela.titulo, 'O que vamos praticar?');
    await tela.tocar('No hotel Trocar de quarto');
    assert.equal(tela.titulo, 'É esse o tema?');
    await tela.ver(`Ao confirmar, você envia o tema para ${avisoPratica.processador}.`);
    assert.ok(tela.texto().includes(avisoPratica.retencao));
    await tela.voltar();
    assert.equal(tela.titulo, 'O que vamos praticar?', 'O voltar do aparelho retorna uma etapa');
    await tela.tocar('Escrever');
    const tema = 'I would like a quieter room at my hotel.';
    await tela.escrever(tema);
    await tela.tocar('Conferir antes de enviar');
    assert.equal(tela.doc.documentElement.querySelector('blockquote').textContent, tema);
    await navegador.aquietar();
    assert.equal(enviados().length, 0, 'Nada sai antes da confirmação');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
    assert.equal(tela.titulo, fala.ingles);
    assert.deepEqual(corpo(0), { tema, historico: [] });

    await tela.gravar('Gravar minha resposta');
    assert.equal(gravacaoPronta(tela), `${ateResponder} Prefiro escrever`);
    await tela.tocar('Ver como transcrever');
    await tela.tocar(envioComAnalise);
    await tela.ver('Foi isso que você disse?');
    assert.equal(tela.titulo, 'Foi isso que você disse?');
    assert.equal(tela.foco.textContent, 'Foi isso que você disse?');
    assert.equal(tela.tem('Usar este texto'), false);
    await navegador.aquietar();
    assert.equal(enviados().length, 1, 'A transcrição também passa pela conferência');
    await tela.tocar('Enviar resposta');
    await tela.ver('Sua vez');
    for (let i = 2; i <= 6; i++) {
      await tela.tocar('Escrever');
      await tela.escrever('Resposta escrita ' + i);
      await tela.tocar('Conferir antes de enviar');
      await tela.tocar('Enviar resposta');
      await tela.ver(i < 6 ? 'Sua vez' : 'Conferir e continuar');
    }
    await navegador.aquietar();
    assert.equal(corpo(6).historico.length, 12);
    assert.equal(corpo(6).historico[1].texto, quarto);
    assert.doesNotMatch(enviados().map(({ corpo }) => corpo).join(), /mais devagar/, 'A dica não vai ao professor');

    const envios = navegador.enviados('/api/').length;
    await tela.tocar('Ver dica para sua fala');
    assert.equal(tela.titulo, dica.trecho);
    await tela.gravar('Gravar meu ensaio');
    await tela.tocar('Descartar');
    await navegador.aquietar();
    assert.equal(navegador.enviados('/api/').length, envios);
    await tela.tocar('Voltar à conversa');
    const resumo = 'Pedi um quarto mais silencioso. Falta saber quando trocar.';
    await tela.escrever(resumo);
    await tela.tocar('Confirmar resumo e continuar');
    await tela.ver('Gravar minha resposta');
    assert.deepEqual(corpo(7), { tema: resumo, historico: [] });
    const responder = async () => {
      await tela.tocar('Escrever');
      await tela.escrever('Tomorrow is fine.');
      await tela.tocar('Conferir antes de enviar');
      await tela.tocar('Enviar resposta');
    };
    await responder();
    await tela.ver('Sua vez');
    assert.deepEqual([corpo(8).tema, corpo(8).historico.length], [resumo, 2], 'A rodada nova segue do resumo');

    await tela.tocar('Bloquear novos envios');
    await tela.ver('Novos envios bloqueados.');
    assert.equal(tela.tem('Gravar minha resposta'), false);
    await responder();
    await navegador.aquietar();
    assert.equal(enviados().length, 9, 'Com o bloqueio, confirmar não envia');
    await tela.tocar('Voltar');
    await tela.tocar('Meu plano');
    assert.deepEqual(tela.pergunta, perguntas.livre);
    await tela.tocar('Continuar a conversa');
    assert.equal(tela.pergunta, undefined);
    assert.equal(tela.titulo, fala.ingles, 'O botão verde mantém a conversa');
    await tela.tocar('Meu plano');
    await tela.tocar('Sair e descartar');
    await tela.ver('Seu plano de conversas');
    await navegador.aquietar();
    assert.doesNotMatch(JSON.stringify((await conta('dona')).dados), /quieter|silencioso|Resposta escrita/);
    tela.fechar();
  });

  await t.test('a resposta falada espera o aviso em cada envio, é descartada ao ocultar e cede ao “Pausar e descartar”', async t => {
    const base = pacote.abrir(t, comServicos());
    const disse = 'Foi isso que você disse?';
    const duvida = { tipo: 'duvida', trecho: 'ten', alternativa: 'two' };
    const escutado = [['Friday at ten.', duvida], ['Friday at nine.'], ['Friday at eight.'], ['Friday at seven.'], ['Friday at six.']];
    let portao;
    t.after(() => portao?.resolve());
    const navegador = criarNavegador(t, {
      pacote,
      requisitar: (caminho, opcoes) => base.requisitar(caminho, opcoes),
      async provedor(destino) {
        if (destino.includes('anthropic')) return modeloCharles();
        await portao?.promise;
        return modeloPronuncia(...escutado.shift());
      }
    });
    const tela = await entrar(navegador);
    await tela.tocar('Prática livre');
    await tela.tocar('No hotel Trocar de quarto');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
    // O que a pessoa lê no instante de cada envio, de áudio ou de texto.
    const lidos = [], janela = tela.doc.defaultView;
    for (const dono of [globalThis, janela]) {
      const { fetch } = dono;
      dono.fetch = (url, opcoes) => {
        // O Worker do pacote usa o mesmo `fetch` para falar com o provedor, e esse pedido não sai da tela.
        if (opcoes?.method === 'POST' && url.startsWith('/api/')) lidos.push([url, tela.texto()]);
        return fetch(url, opcoes);
      };
    }
    const transcrever = async rotulo => {
      if (rotulo) await tela.gravar(rotulo);
      else {
        await tela.ver('Gravando no aparelho');
        await tela.tocar('Parar gravação');
      }
      await tela.tocar('Ver como transcrever');
      await tela.ver('Confira como o áudio será usado antes de enviar.');
      assert.ok(tela.texto().includes(avisoPronuncia.retencao), 'O aviso do áudio vem inteiro antes do envio');
      await tela.tocar(envioComAnalise);
    };
    await transcrever('Gravar minha resposta');
    await tela.ver(disse);
    const titulo = tela.doc.getElementById('app').querySelector('h1');
    assert.equal(tela.doc.getElementById(titulo.getAttribute('aria-describedby')).textContent, 'Entendi ten. Você quis dizer two?');
    await tela.tocar('Gravar de novo');
    await navegador.aquietar();
    assert.equal(lidos.length, 1, 'Gravar de novo não envia');
    await transcrever();
    await tela.ver('Friday at nine.');
    await navegador.aquietar();
    assert.deepEqual(lidos.map(([url]) => url), ['/api/pronuncia', '/api/pronuncia']);

    tela.alternar(true);
    tela.alternar(false);
    await tela.ver('A gravação foi descartada ao ocultar a página.');
    assert.equal(tela.titulo, fala.ingles);
    assert.equal(tela.doc.documentElement.querySelector('.voz > [role="status"]').textContent,
      'A gravação foi descartada ao ocultar a página.');
    assert.ok(tela.tem('Gravar minha resposta') && tela.tem('Prefiro escrever'));
    assert.equal(tela.tem('Retomar minha resposta'), false);

    portao = Promise.withResolvers();
    await transcrever('Gravar minha resposta');
    await tela.ver('Transcrevendo e conferindo a clareza…');
    await tela.tocar('Pausar');
    assert.deepEqual(tela.pergunta, perguntas.parada);
    portao.resolve();
    await tela.ate(() => tela.titulo === disse, () => 'A transcrição não chegou atrás da pergunta');
    assert.deepEqual(tela.pergunta, perguntas.parada, 'A pergunta continua aberta');
    await tela.tocar('Pausar e descartar');
    await tela.ver('Conversa em pausa');
    await tela.tocar('Retomar a conversa');
    assert.equal(tela.tem('Retomar minha resposta'), false);

    await transcrever('Gravar minha resposta');
    await tela.ver('Friday at seven.');
    await navegador.aquietar();
    assert.equal(navegador.enviados('/api/pratica').length, 1, 'Nenhuma chegada enviou o texto');
    await tela.tocar('Enviar resposta');
    await tela.ver('Sua vez');
    await navegador.aquietar();
    const [url, lido] = lidos.at(-1);
    assert.equal(url, '/api/pratica');
    assert.ok(lido.includes(`Ao confirmar, você envia o tema, esta resposta e as falas desta rodada para ${avisoPratica.processador}.`));
    assert.equal(JSON.parse(navegador.enviados('/api/pratica')[1].corpo).historico[1].texto, 'Friday at seven.');
    assert.equal(lidos.length, 5, 'Quatro áudios e um texto');

    // Com os envios bloqueados não há gravador. O recado do descarte tem uma linha na tela e muda de novo depois que ela volta.
    await transcrever('Gravar minha resposta');
    await tela.ver('Friday at six.');
    await tela.tocar('Bloquear novos envios');
    tela.alternar(true);
    const semGravador = 'A gravação foi descartada ao ocultar a página. Novos envios bloqueados. Você pode reler o aviso quando quiser.';
    const linhas = [...tela.doc.documentElement.nos()].filter(no => no.getAttribute('role') === 'status');
    const descarte = linhas.find(no => no.textContent === semGravador), estado = linhas[linhas.indexOf(descarte) + 1];
    assert.ok(descarte, 'O recado já está na tela escondida');
    assert.equal(estado.textContent, '', 'O recado de bloqueio saiu da outra linha');
    tela.alternar(false);
    await tela.ate(() => !tela.doc.getElementById('app').hidden && !descarte.textContent, () => 'O recado não saiu na volta');
    await tela.ver(semGravador);
    assert.deepEqual([tela.titulo, tela.foco.rotulo], [fala.ingles, 'Ler aviso e tentar reconectar'], 'O foco volta ao botão que a pessoa usou');
    assert.equal(tela.tem('Retomar minha resposta'), false);
    await navegador.aquietar();
    assert.equal(lidos.length, 6, 'Só o áudio novo saiu');
    assert.equal(descarte.textContent, semGravador, 'O recado volta na mesma linha');
    await tela.tocar('Ler aviso e tentar reconectar');
    await tela.ver('Bloquear novos envios');
    assert.deepEqual([descarte.isConnected, estado.isConnected, tela.texto().includes(semGravador)], [false, true, false],
      'Com o aviso de volta, a tela não diz mais que há bloqueio');
    tela.fechar();
  });

  // Um professor que só responde quando o teste manda.
  function comProfessorRetido(t) {
    const base = pacote.abrir(t, comServicos());
    const sinais = [];
    let retido, recusa;
    const navegador = criarNavegador(t, {
      pacote,
      async requisitar(caminho, opcoes = {}) {
        if (caminho !== '/api/pratica' || opcoes.method !== 'POST') return base.requisitar(caminho, opcoes);
        sinais.push(opcoes.signal);
        const resposta = await base.requisitar(caminho, opcoes);
        return recusa ?? resposta;
      },
      async provedor() {
        if (!retido) return modeloCharles();
        retido.chegou.resolve();
        return retido.resposta.promise;
      }
    });
    return {
      navegador, sinais,
      reter() {
        retido = { chegou: Promise.withResolvers(), resposta: Promise.withResolvers() };
        t.after(() => retido?.resposta.resolve(modeloCharles()));
        return retido.chegou.promise;
      },
      responder(resposta = modeloCharles()) {
        retido.resposta.resolve(resposta);
        retido = undefined;
      },
      // A sessão termina antes de a resposta sair do servidor.
      recusar() {
        recusa = new Response(null, { status: 401 });
        this.responder();
      }
    };
  }
  async function conversar(tela) {
    await tela.tocar('Prática livre');
    await tela.tocar('No hotel Trocar de quarto');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
  }
  async function escreverResposta(tela) {
    await tela.tocar('Escrever');
    await tela.escrever('Tomorrow is fine.');
  }
  async function chegarAResposta(tela) {
    const cafe = cenas.find(({ id }) => id === 'cafe');
    await tela.tocar('Começar a conversa');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar(cafe.escuta.opcoes[cafe.escuta.correta]);
    await tela.ver('Sua vez');
  }
  // O título do plano é o da conversa sugerida, que não muda sem um resultado novo.
  const plano = cenas.find(({ id }) => id === 'cafe').titulo;
  const campoAVista = tela => [...tela.doc.documentElement.nos()].find(no => no.tag === 'textarea' && no.aVista());

  await t.test('sair da prática livre pergunta em cada caminho, e só o segundo botão sai', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    const saidas = [
      ['Meu plano', plano, []], ['Frases', 'Minhas frases', []], ['Ajuda', 'Ajuda', ['Menu']],
      ['Encerrar', plano, []], ['Ver outras conversas', 'O que você quer fazer?', []]
    ];
    for (const [saida, destino, caminho] of saidas) {
      await tela.tocar('Meu plano');
      if (saida === 'Ver outras conversas') {
        await tela.tocar('Prática livre');
        await tela.tocar('No hotel Trocar de quarto');
        await tela.tocar('Bloquear novos envios');
      } else await conversar(tela);
      if (saida === 'Encerrar') await tela.tocar('Pausar');
      const { titulo } = tela;
      tela.rolar(140);
      for (const [resposta, fica] of [['Continuar a conversa', true], ['Sair e descartar', false]]) {
        const historico = tela.historico;
        for (const passo of [...caminho, saida]) await tela.tocar(passo);
        assert.deepEqual(tela.pergunta, perguntas.livre, saida);
        assert.equal(tela.foco.textContent, 'Continuar a conversa', 'O botão verde recebe o foco');
        assert.equal(tela.titulo, titulo);
        assert.equal(tela.doc.getElementById('menu').open, false, 'A pergunta fecha o menu');
        await tela.tocar(resposta);
        assert.equal(tela.pergunta, undefined);
        assert.equal(tela.doc.documentElement.querySelector('dialog'), null);
        assert.equal(tela.titulo, fica ? titulo : destino, saida);
        if (!fica) assert.deepEqual(tela.historico, [historico[0] + 1, historico[0] + 2]);
        else {
          assert.deepEqual(tela.historico, historico);
          assert.equal(tela.rolagem, 140);
          assert.equal(tela.foco.rotulo, caminho[0] ?? saida, 'O foco volta a quem abriu ou ao botão Menu');
        }
      }
    }
    await tela.tocar('Prática livre');
    await tela.tocar('Meu plano');
    assert.equal(tela.pergunta, undefined, 'Sem nada a perder, a saída segue direto');
    assert.equal(tela.titulo, plano);
    tela.fechar();
  });

  await t.test('a aba da conversa aberta não pergunta e deixa a tela como está', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    await conversar(tela);
    tela.rolar(140);
    const { historico, titulo } = tela;
    const mesa = tela.doc.documentElement.querySelector('.mesa');
    await tela.tocar('Prática livre');
    assert.equal(tela.pergunta, undefined);
    assert.deepEqual([tela.titulo, tela.historico, tela.rolagem], [titulo, historico, 140]);
    assert.ok(tela.doc.documentElement.querySelector('.mesa') === mesa, 'A tela não é remontada');
    await tela.tocar('Meu plano');
    assert.deepEqual(tela.pergunta, perguntas.livre);
    await tela.tocar('Continuar a conversa');
    await tela.voltar();
    assert.deepEqual(tela.pergunta, perguntas.livre, 'O voltar do aparelho continua perguntando');
    tela.fechar();
  });

  await t.test('na espera da permissão do microfone, sem nada a perder, nenhuma saída pergunta', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    async function pedirMicrofone(rotulo) {
      const permissao = Promise.withResolvers();
      navegador.permissao = permissao.promise;
      await tela.tocar(rotulo);
      await tela.ver('Aguardando acesso ao microfone…');
      return async () => {
        navegador.permissao = undefined;
        permissao.resolve();
        await new Promise(setImmediate);
      };
    }
    async function semMicrofone(conceder) {
      await conceder();
      assert.equal(navegador.trilhasVivas, 0, 'A permissão tardia não liga o microfone');
      assert.equal(tela.texto().includes('Gravando no aparelho'), false);
    }

    await tela.tocar('Prática livre');
    let conceder = await pedirMicrofone('Dizer meu tema');
    await tela.tocar('Frases');
    assert.deepEqual([tela.pergunta, tela.titulo], [undefined, 'Minhas frases']);
    await semMicrofone(conceder);
    await tela.tocar('Prática livre');
    conceder = await pedirMicrofone('Dizer meu tema');
    await tela.voltar();
    assert.deepEqual([tela.pergunta, tela.titulo], [undefined, 'Minhas frases']);
    await semMicrofone(conceder);

    await conversar(tela);
    conceder = await pedirMicrofone('Gravar minha resposta');
    await tela.tocar('Meu plano');
    assert.deepEqual(tela.pergunta, perguntas.livre, 'A conversa ainda se perde ao sair');
    await tela.tocar('Continuar a conversa');
    await tela.tocar('Pausar');
    assert.deepEqual([tela.pergunta, tela.titulo], [undefined, 'Conversa em pausa']);
    await semMicrofone(conceder);
    await tela.tocar('Retomar a conversa');
    assert.equal(tela.titulo, fala.ingles);
    conceder = await pedirMicrofone('Gravar minha resposta');
    await conceder();
    await tela.ver('Gravando no aparelho');
    await tela.tocar('Pausar');
    assert.deepEqual(tela.pergunta, perguntas.gravando, 'Com a permissão, há áudio a perder');
    await tela.tocar('Pausar e descartar');
    await tela.tocar('Meu plano');
    await tela.tocar('Sair e descartar');

    await chegarAResposta(tela);
    conceder = await pedirMicrofone('Gravar minha resposta');
    await tela.tocar('Pausar');
    assert.deepEqual([tela.pergunta, tela.titulo], [undefined, 'Conversa em pausa']);
    await semMicrofone(conceder);
    await tela.tocar('Retomar a conversa');
    conceder = await pedirMicrofone('Gravar minha resposta');
    await tela.tocar('Frases');
    assert.deepEqual([tela.pergunta, tela.titulo], [undefined, 'Minhas frases']);
    await semMicrofone(conceder);
    tela.fechar();
  });

  await t.test('sair de uma resposta guiada pergunta com rascunho ou gravação, e pausar segue as mesmas escolhas', async t => {
    const { navegador, conta } = preparar(t);
    const tela = await entrar(navegador);
    await chegarAResposta(tela);
    await escreverResposta(tela);
    const { titulo } = tela;
    for (const caminho of [['Frases'], ['Menu', 'Ajuda']]) {
      tela.rolar(160);
      for (const passo of caminho) await tela.tocar(passo);
      assert.deepEqual(tela.pergunta, perguntas.guiada, caminho.join());
      await tela.tocar('Continuar respondendo');
      assert.deepEqual([tela.pergunta, tela.titulo, tela.rolagem, tela.foco.rotulo], [undefined, titulo, 160, caminho[0]]);
      assert.equal(campoAVista(tela).value, 'Tomorrow is fine.');
    }
    // Da pausa, manter devolve a resposta com o texto, e não a pausa.
    for (const caminho of [['Sair e continuar depois'], ['Frases'], ['Menu', 'Ajuda']]) {
      await tela.tocar('Pausar');
      assert.deepEqual([tela.pergunta, tela.titulo, tela.foco.rotulo], [undefined, 'Conversa em pausa', 'Conversa em pausa']);
      for (const passo of caminho) await tela.tocar(passo);
      assert.deepEqual(tela.pergunta, perguntas.guiada, caminho.join());
      await tela.tocar('Continuar respondendo');
      assert.deepEqual([tela.pergunta, tela.titulo], [undefined, titulo], caminho.join());
      assert.ok(tela.foco === campoAVista(tela), caminho.join());
      assert.equal(campoAVista(tela).value, 'Tomorrow is fine.');
    }
    await tela.tocar('Pausar');
    await tela.tocar('Sair e continuar depois');
    await tela.tocar('Sair e descartar');
    await tela.ver('Seu plano de conversas');
    assert.ok((await conta('dona')).dados.pendentes.cafe, 'A pausa ficou salva');

    await tela.tocar('Retomar a conversa');
    assert.equal(tela.titulo, titulo);
    await tela.tocar('Pausar');
    await tela.tocar('Sair e continuar depois');
    await tela.ver('Seu plano de conversas');
    assert.equal(tela.pergunta, undefined, 'Sem rascunho, a saída segue direto');

    await tela.tocar('Retomar a conversa');
    await tela.tocar('Gravar minha resposta');
    await tela.ver('Gravando no aparelho');
    await tela.tocar('Frases');
    assert.deepEqual(tela.pergunta, perguntas.guiada);
    await tela.tocar('Continuar respondendo');
    assert.equal(navegador.trilhasVivas, 1, 'A gravação continua');
    await tela.tocar('Frases');
    await tela.tocar('Sair e descartar');
    assert.deepEqual([tela.titulo, navegador.trilhasVivas], ['Minhas frases', 0]);
    tela.fechar();
  });

  await t.test('a pausa da guiada volta ao mesmo ponto pelo botão, pelo voltar do aparelho e pela pergunta que se fecha', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    await chegarAResposta(tela);
    // Posições sintéticas em uma janela de 720 px. Quem não está à vista não move a página, como no navegador.
    const { defaultView: janela } = tela.doc;
    const elementos = Object.getPrototypeOf(tela.doc.body);
    const { scrollIntoView } = elementos;
    elementos.scrollIntoView = function ({ block }) {
      const meio = this.tag === 'textarea' ? 1100 : this.textContent === 'Sua vez' ? 900 : 300;
      if (!this.aVista()) return;
      if (block === 'center') janela.scrollY = meio - 360;
      else janela.scrollY = Math.max(janela.scrollY, meio - 700);
    };
    t.after(() => { elementos.scrollIntoView = scrollIntoView; });
    const { titulo, historico } = tela;
    const naPausa = async () => {
      await tela.tocar('Pausar');
      assert.deepEqual([tela.titulo, tela.rolagem, tela.foco.rotulo], ['Conversa em pausa', 0, 'Conversa em pausa']);
      assert.equal(tela.doc.getElementById('navegacao').querySelector('[aria-current="page"]').rotulo, 'Meu plano');
    };
    const conferir = (alvo, rolagem, como) => {
      assert.deepEqual([tela.titulo, tela.foco.tagName, tela.rolagem, tela.historico], [titulo, alvo, rolagem, historico], como);
    };

    await naPausa();
    await tela.tocar('Retomar a conversa');
    conferir('H2', 540, 'botão');
    await naPausa();
    await tela.voltar();
    await tela.ate(() => tela.rolagem === 540, () => `O voltar do aparelho parou em ${tela.rolagem}`);
    conferir('H2', 540, 'voltar do aparelho');

    await escreverResposta(tela);
    await naPausa();
    await tela.voltar();
    await tela.ate(() => tela.rolagem === 740, () => `O voltar do aparelho parou em ${tela.rolagem}`);
    conferir('TEXTAREA', 740, 'voltar do aparelho, com o campo aberto');
    assert.equal(campoAVista(tela).value, 'Tomorrow is fine.');

    // Ocultar o app fecha a pergunta, que vale como manter.
    await naPausa();
    await tela.tocar('Sair e continuar depois');
    assert.deepEqual(tela.pergunta, perguntas.guiada);
    tela.alternar(true);
    assert.equal(tela.pergunta, undefined);
    tela.alternar(false);
    await tela.ver('Sua vez');
    conferir('TEXTAREA', 740, 'app oculto com a pergunta aberta');
    assert.equal(campoAVista(tela).value, 'Tomorrow is fine.');

    // Sem pergunta aberta, ocultar o app não tira a pausa da tela.
    await naPausa();
    tela.alternar(true);
    tela.alternar(false);
    await tela.ver('Conversa em pausa');
    assert.equal(tela.titulo, 'Conversa em pausa');
    tela.fechar();
  });

  await t.test('“Pausar” na guiada pergunta com gravação em curso, pronta ou transcrita, e o descarte desliga o microfone', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    await chegarAResposta(tela);
    const { titulo } = tela;
    for (const [aVista, pergunta, seguir] of [
      ['Gravando no aparelho', perguntas.gravando, async () => tela.tocar('Gravar minha resposta')],
      ['Ouvir minha gravação', perguntas.parada, async () => tela.gravar('Gravar minha resposta')],
      ['Confirmar resposta', perguntas.parada, async () => {
        await tela.gravar('Gravar minha resposta');
        await tela.tocar('Ver como transcrever');
        await tela.tocar('Quero só transcrever');
        await tela.tocar('Enviar áudio só para transcrever');
      }]
    ]) {
      await seguir();
      await tela.ver(aVista);
      const ligadas = navegador.trilhasVivas;
      await tela.tocar('Pausar');
      assert.deepEqual(tela.pergunta, pergunta, aVista);
      await tela.tocar(pergunta.botoes[0]);
      assert.deepEqual([tela.pergunta, tela.titulo, navegador.trilhasVivas, tela.foco.rotulo], [undefined, titulo, ligadas, 'Pausar']);
      assert.ok(tela.texto().includes(aVista), 'Manter deixa a gravação como estava');
      await tela.tocar('Pausar');
      await tela.tocar('Pausar e descartar');
      assert.deepEqual([tela.titulo, tela.foco.rotulo, navegador.trilhasVivas], ['Conversa em pausa', 'Conversa em pausa', 0]);
      await tela.tocar('Retomar a conversa');
      assert.deepEqual([tela.tem(aVista), tela.tem('Gravar minha resposta')], [false, true]);
    }

    await tela.tocar('Menu');
    await tela.tocar('Ajuda');
    assert.ok(tela.texto().includes('Pedir ajuda Em “Ajuda para responder”, abra “Ver pista” para ter uma ideia. ' +
      'Em “Ver exemplo de resposta”, você pode ouvir uma resposta e praticar. Guardar uma frase'));
    tela.fechar();
  });

  await t.test('pausar com gravação e mudar de assunto perguntam com os textos de cada caso', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    await conversar(tela);
    await tela.tocar('Gravar minha resposta');
    await tela.ver('Gravando no aparelho');
    await tela.tocar('Pausar');
    assert.deepEqual(tela.pergunta, perguntas.gravando);
    await tela.tocar('Continuar gravando');
    assert.deepEqual([navegador.trilhasVivas, tela.foco.rotulo], [1, 'Pausar']);
    await tela.tocar('Parar gravação');
    await tela.ver('Ouvir minha gravação');
    await tela.tocar('Pausar');
    assert.deepEqual(tela.pergunta, perguntas.parada);
    await tela.tocar('Voltar à gravação');
    assert.ok(tela.tem('Ouvir minha gravação'));
    await tela.tocar('Pausar');
    await tela.tocar('Pausar e descartar');
    assert.equal(tela.titulo, 'Conversa em pausa');

    await tela.tocar('Mudar de assunto');
    assert.deepEqual(tela.pergunta, perguntas.mudar);
    await tela.tocar('Manter este assunto');
    assert.deepEqual([tela.titulo, tela.foco.rotulo], ['Conversa em pausa', 'Mudar de assunto']);
    await tela.tocar('Retomar a conversa');
    assert.equal(tela.tem('Ouvir minha gravação'), false, 'A gravação foi descartada');
    await tela.tocar('Pausar');
    assert.equal(tela.pergunta, undefined, 'Sem gravação, a pausa segue direto');
    await tela.tocar('Mudar de assunto');
    await tela.tocar('Mudar e descartar');
    assert.equal(tela.titulo, 'O que vamos praticar?');
    assert.equal(tela.tem('Retomar meu tema'), false);
    tela.fechar();
  });

  await t.test('Esc e o voltar do Android valem como o botão verde, e o toque fora não fecha a pergunta', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    await conversar(tela);
    for (const comCancel of [true, false]) {
      await tela.tocar('Menu');
      await tela.tocar('Ajuda');
      tela.doc.modal.click();
      await tela.ver('Sair da conversa?');
      assert.deepEqual(tela.pergunta, perguntas.livre, 'O toque fora não fecha');
      assert.equal(tela.tem('Pausar'), false, 'O conteúdo de trás não recebe toque');
      tela.focar('Sair e descartar');
      tela.doc.pedirFechamento({ comCancel });
      await tela.ate(() => tela.foco.rotulo === 'Menu', () => 'O foco não voltou ao botão Menu');
      assert.deepEqual([tela.pergunta, tela.titulo], [undefined, fala.ingles]);
    }
    tela.fechar();
  });

  await t.test('o voltar do aparelho mantém a tela enquanto pergunta e acerta o histórico nas duas respostas', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    await tela.tocar('Frases');
    const visitas = [
      ['Minhas frases', () => conversar(tela), perguntas.livre],
      [plano, async () => { await chegarAResposta(tela); await escreverResposta(tela); }, perguntas.guiada]
    ];
    for (const [anterior, preparar, pergunta] of visitas) {
      if (tela.titulo !== anterior) await tela.tocar('Meu plano');
      const [origem] = tela.historico;
      await preparar();
      const { titulo } = tela;
      const antes = tela.historico;
      assert.deepEqual(antes, [origem + 1, origem + 2]);
      await tela.voltar();
      assert.deepEqual(tela.pergunta, pergunta);
      assert.deepEqual([tela.titulo, tela.historico], [titulo, antes], 'O app fica na tela');
      // No computador, o voltar chega à página mesmo com a pergunta aberta.
      await tela.voltar();
      assert.deepEqual([tela.pergunta, tela.titulo, tela.historico], [pergunta, titulo, antes]);
      assert.equal(tela.doc.modais.length, 1, 'Uma pergunta por vez');
      await tela.tocar(pergunta.botoes[0]);
      assert.deepEqual([tela.pergunta, tela.titulo, tela.historico], [undefined, titulo, antes]);

      await tela.voltar();
      await tela.tocar('Sair e descartar');
      await tela.ate(() => tela.historico[0] === origem, () => 'O histórico não chegou ao destino');
      assert.deepEqual([tela.titulo, tela.historico, tela.pergunta], [anterior, antes.with(0, origem), undefined]);
      await tela.voltar();
      assert.deepEqual([tela.historico[0], tela.saiu], origem ? [origem - 1, false] : [0, true], 'O voltar seguinte anda uma entrada');
      assert.equal(tela.pergunta, undefined);
    }
    tela.fechar();
  });

  await t.test('a resposta que chega com a pergunta aberta entra na conversa, sem áudio, e o foco vai ao título', async t => {
    const { navegador, sinais, reter, responder } = comProfessorRetido(t);
    const tela = await entrar(navegador);
    await conversar(tela);
    for (const [saida, foco] of [['Meu plano', 'Meu plano'], ['Ver outras conversas', fala.ingles]]) {
      await escreverResposta(tela);
      await tela.tocar('Conferir antes de enviar');
      if (foco === fala.ingles) {
        // O botão “Ver outras conversas” aparece depois de uma falha e continua à vista no novo envio.
        const falhou = reter();
        await tela.tocar('Enviar resposta');
        await falhou;
        responder(Response.json({ error: { message: 'falha sintética' } }, { status: 500 }));
        await tela.ver('Ver outras conversas');
      }
      const chegou = reter();
      await tela.tocar('Enviar resposta');
      await chegou;
      await tela.tocar(saida);
      assert.deepEqual(tela.pergunta, perguntas.livre);
      responder();
      await tela.ate(() => tela.titulo === fala.ingles, () => 'A resposta não entrou na conversa');
      assert.equal(sinais.at(-1).aborted, false, 'A pergunta não cancela o envio');
      assert.deepEqual(tela.pergunta, perguntas.livre);
      assert.equal(tela.foco.textContent, 'Continuar a conversa');
      await tela.tocar('Continuar a conversa');
      assert.equal(tela.foco.rotulo, foco);
      assert.ok(tela.tem('Gravar minha resposta'));
      assert.deepEqual([navegador.tocados, navegador.falados], [[], []]);
    }
    tela.fechar();
  });

  await t.test('a gravação que para no limite com a pergunta aberta continua pronta', async t => {
    const { navegador } = preparar(t);
    const relogio = simularRelogio(t);
    const tela = await entrar(navegador);
    await conversar(tela);
    await tela.tocar('Gravar minha resposta');
    await tela.ver('Gravando no aparelho');
    await tela.tocar('Pausar');
    await relogio.avancar(30_000);
    assert.equal(navegador.trilhasVivas, 0, 'A gravação parou sozinha');
    assert.deepEqual(tela.pergunta, perguntas.gravando);
    assert.equal(tela.foco.textContent, 'Continuar gravando');
    await tela.tocar('Continuar gravando');
    assert.ok(tela.tem('Ouvir minha gravação'));
    await tela.tocar('Pausar');
    assert.deepEqual(tela.pergunta, perguntas.parada);
    await tela.tocar('Pausar e descartar');
    assert.equal(tela.titulo, 'Conversa em pausa');
    tela.fechar();
  });

  await t.test('ocultar a página ou perder a sessão fecha a pergunta como o botão verde', async t => {
    const professor = comProfessorRetido(t);
    const { navegador } = professor;
    const tela = await entrar(navegador);
    await conversar(tela);
    tela.rolar(130);
    for (const caminho of [['Meu plano'], ['Menu', 'Ajuda']]) {
      for (const passo of caminho) await tela.tocar(passo);
      assert.deepEqual(tela.pergunta, perguntas.livre);
      tela.alternar(true);
      assert.equal(tela.pergunta, undefined);
      tela.alternar(false);
      await tela.ver(fala.ingles);
      assert.deepEqual([tela.pergunta, tela.rolagem, tela.foco.rotulo], [undefined, 130, caminho[0]]);
    }
    tela.alternar(true);
    tela.alternar(false);
    await tela.ver(fala.ingles);
    assert.equal(tela.pergunta, undefined, 'Ocultar não abre a pergunta');

    // Quem abriu a pergunta foi um botão da tela que a sessão perdida retira.
    await escreverResposta(tela);
    await tela.tocar('Conferir antes de enviar');
    for (const fim of ['falha', 'sessão']) {
      const chegou = professor.reter();
      await tela.tocar('Enviar resposta');
      await chegou;
      if (fim === 'falha') {
        professor.responder(Response.json({ error: { message: 'falha sintética' } }, { status: 500 }));
        await tela.ver('Ver outras conversas');
      }
    }
    await tela.tocar('Ver outras conversas');
    assert.deepEqual(tela.pergunta, perguntas.livre);
    professor.recusar();
    await tela.ver('Sua sessão terminou.');
    assert.equal(tela.pergunta, undefined);
    assert.equal(tela.foco.rotulo, 'Abrir minha conta');
    tela.fechar();
  });

  await t.test('o limite de frases e o texto que a conta recusa ficam na tela, sem envio', async t => {
    const limite = 'Você já guardou 128 frases, o limite da conta. Retire uma em Frases para guardar outra.';
    const recusa = 'A conta não guarda texto com “data:” colado a uma vírgula nem com “blob:”. ';
    const assentar = async () => {
      for (let i = 0; i < 30; i++) await new Promise(setImmediate);
    };
    const semEnvio = async (tela, navegador, rotulo, recado) => {
      await navegador.aquietar();
      const antes = navegador.enviados('/api/conta').length;
      await tela.tocar(rotulo);
      await assentar();
      await navegador.aquietar();
      assert.ok(tela.texto().includes(recado), rotulo + ': ' + tela.texto());
      assert.equal(navegador.enviados('/api/conta').length, antes, rotulo);
      assert.equal(tela.tem('Tentar de novo'), false);
    };
    const nosDe = tela => [...tela.doc.documentElement.nos()];
    // O recado vem logo depois do botão ou do grupo de ações dele, e o recado da tela não o repete.
    function aoLado(tela, rotulo, recado, noGrupo = true) {
      const botao = nosDe(tela).findLast(no => no.tag === 'button' && no.aVista() && no.rotulo === rotulo);
      const vizinho = noGrupo ? botao.pai : botao;
      const proximo = vizinho.pai.children[vizinho.pai.children.indexOf(vizinho) + 1];
      assert.equal(proximo.aVista() && proximo.textContent, recado, rotulo);
      assert.equal(proximo.getAttribute('role'), 'status');
      const outros = nosDe(tela).filter(no => no.getAttribute('role') === 'status' && no.className !== 'erro');
      assert.ok(outros.every(no => !no.textContent.includes(recado)), 'O recado da tela não repete a recusa');
    }
    async function livre(tela, tema) {
      await tela.tocar('Prática livre');
      await tela.tocar('Escrever');
      await tela.escrever(tema);
      await tela.tocar('Conferir antes de enviar');
    }

    const cheia = preparar(t);
    const { conta: dona } = await cheia.conta('dona');
    const semente = await cheia.base.requisitar('/api/conta', {
      papel: 'dona', method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conta: dona, revisao: 0, operacao: crypto.randomUUID(), dados: {
        preferencias: { boasVindas: true, grande: false, ajuda: 'normal' },
        frases: Array.from({ length: 128 }, (_, i) =>
          ({ id: 'f' + i, en: 'Phrase ' + i + '.', pt: 'Frase ' + i + '.', origem: 'livre' }))
      } })
    });
    assert.equal(semente.status, 200);
    const cafe = cenas.find(({ id }) => id === 'cafe');
    let tela = await cheia.navegador.abrir();
    const botaoAVista = rotulo => [...tela.doc.documentElement.nos()]
      .find(no => no.tag === 'button' && no.aVista() && no.rotulo === rotulo);
    await tela.tocar('Começar a conversa');
    await semEnvio(tela, cheia.navegador, 'Guardar frase', limite);
    assert.ok(!tela.texto().includes(cafe.abertura.en), 'A recusa não mostra o texto');
    assert.equal(botaoAVista('Ver texto').getAttribute('aria-expanded'), 'false');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar(cafe.escuta.opcoes[cafe.escuta.correta]);
    await tela.ver('Sua vez');
    await tela.tocar('Escrever');
    await tela.escrever('Friday at ten is great.');
    const campo = () => [...tela.doc.documentElement.nos()].find(no => no.tag === 'textarea' && no.aVista());
    await semEnvio(tela, cheia.navegador, 'Guardar frase', limite);
    assert.equal(campo().value, 'Friday at ten is great.');
    await tela.tocar('Ajuda para responder');
    await tela.tocar('Ver exemplo de resposta');
    await cheia.navegador.aquietar();
    const antes = cheia.navegador.enviados('/api/conta').length;
    await tela.tocar('Guardar frase', 1);
    await assentar();
    await cheia.navegador.aquietar();
    // Um recado na fala, que foi recusada antes, e outro no exemplo.
    assert.equal(tela.texto().split(limite).length, 3);
    const doExemplo = nosDe(tela).findLast(no => no.tag === 'button' && no.aVista() && no.rotulo === 'Guardar frase').pai;
    assert.equal(doExemplo.pai.children[doExemplo.pai.children.indexOf(doExemplo) + 1].textContent, limite);
    assert.equal(cheia.navegador.enviados('/api/conta').length, antes);
    assert.equal(campo().value, 'Friday at ten is great.');
    tela.fechar();

    tela = await cheia.navegador.abrir();
    await livre(tela, 'I would like a quieter room at my hotel.');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
    await semEnvio(tela, cheia.navegador, 'Guardar frase', limite);
    aoLado(tela, 'Guardar frase', limite);
    assert.equal(tela.texto().split(limite).length, 2, 'O recado aparece uma vez só');
    await tela.tocar('Ver exemplo');
    await semEnvio(tela, cheia.navegador, 'Guardar exemplo', limite);
    aoLado(tela, 'Guardar exemplo', limite, false);
    assert.equal(tela.texto().split(limite).length, 3, 'Um recado em cada botão recusado');
    assert.equal(tela.titulo, fala.ingles);
    assert.equal((await cheia.conta('dona')).dados.frases.length, 128);
    tela.fechar();

    const desligada = preparar(t, {});
    tela = await entrar(desligada.navegador);
    const tema = 'Quero remarcar a consulta para outra data:sexta,10h.';
    await livre(tela, tema);
    await semEnvio(tela, desligada.navegador, 'Guardar tema na conta', recusa + 'Mude esse trecho para guardar.');
    aoLado(tela, 'Guardar tema na conta', recusa + 'Mude esse trecho para guardar.', false);
    assert.equal(tela.doc.documentElement.querySelector('blockquote').textContent, tema);
    await tela.tocar('Editar texto');
    assert.equal(campo().value, tema);
    tela.fechar();

    const { base } = preparar(t);
    const navegador = criarNavegador(t, {
      pacote, requisitar: base.requisitar,
      provedor: async () => modeloCharles({ ...fala, ingles: 'Open blob:x now.' })
    });
    tela = await entrar(navegador);
    await livre(tela, 'I would like a quieter room at my hotel.');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
    await semEnvio(tela, navegador, 'Guardar frase', recusa + 'Por isso esta frase não foi guardada.');
    assert.equal(tela.titulo, 'Open blob:x now.');
    tela.fechar();

    tela = await navegador.abrir();
    await livre(tela, 'data:sexta,10h.');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
    await tela.tocar('Bloquear novos envios');
    await semEnvio(tela, navegador, 'Guardar tema na conta', recusa + 'Mude esse trecho para guardar.');
    aoLado(tela, 'Guardar tema na conta', recusa + 'Mude esse trecho para guardar.', false);
    assert.equal(tela.titulo, 'Open blob:x now.');
  });

  await t.test('a conta importa, exporta, isola, retoma depois de reiniciar o Worker e apaga', async t => {
    const { base, navegador, conta } = preparar(t);
    navegador.armazenado.set('charles.assunto', 'Tema antigo de teste').set('charles.frases', '[1]');
    let tela = await entrar(navegador);
    await tela.tocar('Menu');
    await tela.tocar('Conta e privacidade');
    await tela.tocar('Revisar registros');
    await tela.tocar('Importar selecionados');
    await tela.ver('Marque os registros que quer importar.');
    await tela.tocar('Tema guardado: Tema antigo de teste');
    const [, marca] = tela.doc.documentElement.querySelectorAll('input');
    marca.click();
    await tela.tocar('Importar selecionados');
    await tela.ver('Registros importados.');
    let { dados } = await conta('dona');
    assert.equal(dados.frases[0].id, 'legado-frase-1');
    assert.equal(dados.legado.importado, true);

    await tela.tocar('Meu plano');
    await tela.tocar('Começar a conversa');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar('Sexta às dez');
    await tela.tocar('Escrever');
    await tela.escrever('Friday at ten is great.');
    await tela.tocar('Responder');
    await tela.ver('Mudança de planos');
    await tela.tocar('Pausar');
    await tela.ver('Retomar a conversa');
    await navegador.aquietar();
    dados = (await conta('dona')).dados;
    assert.equal(dados.pendentes.cafe.etapa, 'virada');
    tela.fechar();

    navegador.papel = 'aluna';
    tela = await entrar(navegador);
    assert.equal(tela.tem('Retomar a conversa'), false);
    await tela.tocar('Frases');
    await tela.ver('Durante uma conversa, toque em “Guardar frase”');
    await tela.tocar('Menu');
    await tela.tocar('Conta e privacidade');
    assert.equal(tela.tem('Revisar registros'), false, 'Só a conta proprietária revê os registros antigos');
    assert.deepEqual((await conta('dona')).dados, dados);
    tela.fechar();

    base.usarWorker(await pacote.reiniciar());
    navegador.papel = 'dona';
    tela = await navegador.abrir();
    await tela.tocar('Retomar a conversa');
    assert.equal(tela.titulo, 'Mudança de planos');
    await tela.tocar('Menu');
    await tela.tocar('Conta e privacidade');
    assert.equal(tela.tem('Revisar registros'), false, 'A importação acontece uma vez');
    await tela.tocar('Baixar meus dados');
    await tela.ate(() => tela.doc.baixados.length, () => 'O arquivo não foi baixado');
    const [arquivo] = tela.doc.baixados;
    assert.equal(arquivo.nome, 'teacher-charles.json');
    assert.deepEqual(JSON.parse(await arquivo.blob.text()), dados);

    await tela.tocar('Apagar meus dados');
    await tela.tocar('Cancelar');
    await navegador.aquietar();
    assert.deepEqual((await conta('dona')).dados, dados);
    await tela.tocar('Apagar meus dados');
    await tela.tocar('Apagar da conta');
    await tela.ver('Dados apagados da conta.');
    assert.deepEqual((await conta('dona')).dados, {});
    assert.deepEqual((await conta('aluna')).dados.preferencias, { grande: false, ajuda: 'normal', boasVindas: true });
    tela.fechar();
    tela = await navegador.abrir();
    assert.equal(tela.titulo, 'Boas-vindas!');
    tela.fechar();
  });

  await t.test('uma conta que troca no meio do uso não vê os dados da anterior', async t => {
    const { navegador } = preparar(t);
    const tela = await entrar(navegador);
    navegador.papel = 'aluna';
    await tela.tocar('Menu');
    await tela.tocar('Conta e privacidade');
    await tela.tocar('Baixar meus dados');
    await tela.ver('Sua sessão terminou.');
    assert.equal(tela.doc.baixados.length, 0);
    assert.equal(tela.titulo, '');
    assert.ok(tela.tem('Abrir minha conta'));
    tela.fechar();
  });

  await t.test('com os serviços desligados, as telas oferecem o plano, a escrita e o ensaio', async t => {
    const { navegador } = preparar(t, {});
    const tela = await entrar(navegador);
    await tela.tocar('Prática livre');
    await tela.ver('A conversa livre está indisponível.');
    assert.equal(tela.tem('Dizer meu tema'), false);
    await tela.tocar('No café Combinar um horário');
    await tela.tocar('Começar a conversa');
    await navegador.aquietar();
    assert.equal(navegador.enviados('/api/pratica').length, 0);
    await tela.tocar('Praticar com os áudios');
    assert.deepEqual(tela.pergunta, perguntas.livre);
    await tela.tocar('Sair e descartar');
    assert.equal(tela.titulo, 'Quando Charles propõe o café?');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar('Sexta às dez');
    navegador.microfone = false;
    await tela.tocar('Gravar minha resposta');
    await tela.ver('O microfone está bloqueado. Você pode escrever ou ver como liberar o acesso.');
    // Na página montada, o passo só fica à vista com “Ver instruções” aberto.
    await tela.ver('Volte para esta tela e toque em Gravar minha resposta.');
    navegador.microfone = true;
    await tela.gravar('Gravar minha resposta');
    await tela.tocar('Ver como transcrever');
    await tela.ver('A transcrição está indisponível. Você pode continuar por escrito ou se ouvir.');
    assert.ok(tela.tem('Prefiro escrever') && tela.tem('Só praticar, sem enviar'));
    await navegador.aquietar();
    assert.deepEqual([navegador.externos, navegador.enviados('/api/transcricao')], [[], []]);
    tela.fechar();
  });

  await t.test('a falha do provedor encerra os envios da gravação, e a recusa antes da reserva permite repetir', async t => {
    const cafe = cenas.find(({ id }) => id === 'cafe');
    for (const [comAnalise, recado] of [
      [false, 'A transcrição está indisponível agora. Você pode regravar mais tarde ou escrever.'],
      [true, 'A transcrição com análise de clareza está indisponível agora. Você pode regravar mais tarde ou escrever.']
    ]) for (const status of [429, 503]) {
      await t.test(`${status} ${comAnalise ? 'com' : 'sem'} análise`, async t => {
        const config = comAnalise ? comServicos() : configurarFixture();
        const servico = comAnalise ? 'pronuncia' : 'transcricao';
        const envio = comAnalise ? envioComAnalise : 'Enviar áudio para transcrever';
        let falha = status;
        const { base, navegador } = preparar(t, config, [['Friday at ten is great.']], () => falha);
        const chaves = () => navegador.enviados('/api/' + servico).map(({ headers }) => headers['Idempotency-Key']);
        const reservas = () => base.sqlite.prepare('SELECT operacao FROM charles_reservas_ia WHERE servico = ? ORDER BY operacao')
          .all(servico).map(({ operacao }) => operacao);
        const tela = await entrar(navegador);
        await tela.tocar('Começar a conversa');
        await tela.tocar('Ouvir o Charles');
        await tela.tocar(cafe.escuta.opcoes[cafe.escuta.correta]);

        // Limite e serviço desligado recusam antes da reserva: a mesma gravação segue valendo.
        await tela.gravar('Gravar minha resposta');
        await tela.tocar('Ver como transcrever');
        await tela.ver(envio);
        const variavel = status === 503 ? 'CHARLES_TRANSCRICAO' : 'CHARLES_IA_LIMITES';
        const anterior = base.env[variavel];
        if (status === 503) delete base.env[variavel];
        else base.env[variavel] = JSON.stringify({ ...JSON.parse(anterior), diarioConta: 1 });
        await tela.tocar(envio);
        await tela.ver('indisponível agora. Você pode tentar mais tarde ou escrever.');
        await navegador.aquietar();
        assert.deepEqual([reservas(), navegador.externos], [[], []]);
        base.env[variavel] = anterior;

        await tela.tocar('Ver como transcrever');
        await tela.tocar(envio);
        await tela.ver(recado);
        await navegador.aquietar();
        assert.equal(chaves().length, 2);
        assert.equal(chaves()[0], chaves()[1]);
        assert.deepEqual(reservas(), [chaves()[1]]);
        assert.equal(tela.tem('Ver como transcrever'), false);
        for (const saida of ['Ouvir minha gravação', 'Gravar de novo', 'Prefiro escrever']) assert.ok(tela.tem(saida), saida);

        falha = 0;
        await tela.gravar('Gravar de novo');
        await tela.tocar('Ver como transcrever');
        await tela.tocar(envio);
        await tela.ver('Confirmar resposta');
        await navegador.aquietar();
        assert.equal(chaves().length, 3);
        assert.notEqual(chaves()[2], chaves()[1]);
        assert.deepEqual(reservas(), chaves().slice(1).sort());
        assert.equal(navegador.externos.length, 2);
        tela.fechar();
      });
    }
  });

  await t.test('sair do aplicativo com um áudio tocando vale como tocar no botão de parar', async t => {
    const { id, titulo, escuta } = cenas.find(({ id }) => id === 'aeroporto');
    const gravacaoDescartada = 'A gravação foi descartada ao ocultar a página.';
    // Os dois jeitos de sair, com o segundo argumento de `trocarDeAplicativo`.
    const saidas = { visibilitychange: false, pagehide: true };
    const recados = tela => [...tela.doc.documentElement.nos()]
      .filter(no => no.getAttribute('role') === 'status' && no.aVista() && no.textContent).map(no => no.textContent);
    // O arquivo e a voz do aparelho só terminam quando alguém os interrompe.
    function segurarAudio() {
      const { prototype } = globalThis.Audio, { play } = prototype;
      const sintetizador = globalThis.speechSynthesis, { speak } = sintetizador;
      prototype.play = () => new Promise(() => {});
      sintetizador.speak = () => {};
      return () => { prototype.play = play; sintetizador.speak = speak; };
    }
    // Sai e volta com a página rolada até 120. Devolve quantas gravações na conta a saída causou.
    async function sairEVoltar(navegador, tela, pagina) {
      await navegador.aquietar();
      const salvos = navegador.enviados('/api/conta').length;
      tela.rolar(120);
      await tela.trocarDeAplicativo(true, pagina);
      assert.equal(tela.doc.getElementById('app').hidden, true);
      tela.rolar(0);
      await tela.trocarDeAplicativo(false, pagina);
      await tela.ate(() => !tela.doc.getElementById('app').hidden, () => 'A tela não voltou');
      await navegador.aquietar();
      return navegador.enviados('/api/conta').length - salvos;
    }

    async function abrirGuiada(tela) {
      await tela.tocar('Viagens');
      await tela.tocar('Usar transporte');
      await tela.tocar(titulo);
      assert.equal(tela.titulo, escuta.pergunta);
    }
    async function escutar(tela) {
      await abrirGuiada(tela);
      await tela.tocar('Ouvir o Charles');
      await tela.ver(escuta.opcoes[0]);
    }
    async function chegarASuaVez(tela) {
      await escutar(tela);
      await tela.tocar(escuta.opcoes[escuta.correta]);
      await tela.ver('Sua vez');
    }
    async function falar(tela) {
      await tela.gravar('Gravar minha resposta');
      await tela.tocar('Ver como transcrever');
      await tela.tocar(envioComAnalise);
    }
    async function abrirDicaDaGuiada(tela) {
      await chegarASuaVez(tela);
      for (const etapa of ['abertura', 'virada', 'confirmacao']) {
        if (etapa !== 'abertura') {
          await tela.tocar('Ouvir');
          await tela.ver('Sua vez');
        }
        await falar(tela);
        await tela.tocar('Confirmar resposta');
      }
      await tela.tocar('Ver dica para sua fala');
    }
    async function abrirDicaDaPratica(tela) {
      await conversar(tela);
      await falar(tela);
      await tela.tocar('Enviar resposta');
      for (let i = 2; i <= 6; i++) {
        await escreverResposta(tela);
        await tela.tocar('Conferir antes de enviar');
        await tela.tocar('Enviar resposta');
      }
      await tela.tocar('Ver dica para sua fala');
    }
    const falasDaGuiada = [['An aisle seat, please.', dicaAisle], ['Yes, that works for me.'], ['An aisle seat near the front, please.']];

    for (const [lugar, abrir, rotulos, escutado] of [
      ['a primeira escuta da conversa guiada', abrirGuiada, ['Ouvir o Charles', 'Devagar']],
      ['a escuta repetida da conversa guiada', escutar, ['Ouvir novamente', 'Devagar']],
      ['o exemplo de resposta da conversa guiada', async tela => {
        await chegarASuaVez(tela);
        await tela.tocar('Ajuda para responder');
        await tela.tocar('Ver exemplo de resposta');
      }, ['Ouvir exemplo', 'Ouvir exemplo devagar']],
      ['a dica da conversa guiada', abrirDicaDaGuiada, ['Ouvir trecho', 'Devagar'], falasDaGuiada],
      ['a fala do Charles na prática livre', conversar, ['Ouvir', 'Devagar']],
      ['a dica da prática livre', abrirDicaDaPratica, ['Ouvir trecho', 'Devagar'], [['An aisle seat, please.', dicaAisle]]],
      ['uma frase guardada', async tela => {
        await abrirGuiada(tela);
        await tela.tocar('Guardar frase');
        await tela.ver('Frase guardada.');
        await tela.tocar('Frases');
        await tela.ver('Retirar das frases');
      }, ['Ouvir', 'Devagar']]
    ]) for (const [evento, pagina] of Object.entries(saidas)) await t.test(`${lugar}, ${evento}`, async t => {
      const { navegador } = preparar(t, comServicos(), [...escutado ?? []]);
      const tela = await entrar(navegador);
      await abrir(tela);
      const soltar = segurarAudio();
      const parar = lugar === 'uma frase guardada' ? 'Parar áudio' : 'Parar';
      for (const rotulo of rotulos) {
        await tela.tocar(rotulo);
        await tela.tocar(parar);
        const parada = [recados(tela), tela.texto()];
        await tela.tocar(rotulo);
        assert.equal(tela.foco.rotulo, parar);
        const salvos = await sairEVoltar(navegador, tela, pagina);
        assert.deepEqual([recados(tela), tela.texto()], parada, rotulo);
        assert.equal(salvos, 0, rotulo + ': a saída não grava na conta');
        assert.deepEqual([tela.foco.rotulo, tela.rolagem], [rotulo, 120], 'O foco e a rolagem voltam');
        if (abrir === abrirGuiada) assert.equal(tela.tem(escuta.opcoes[0]), false, 'As alternativas continuam escondidas');
      }
      soltar();
      tela.fechar();
    });

    // A decisão sobre este recado está na #175.
    for (const lugar of ['nas boas-vindas', 'em Ajustes']) for (const [evento, pagina] of Object.entries(saidas)) {
      await t.test(`o teste de som ${lugar} continua dizendo que o som não tocou, ${evento}`, async t => {
        const { navegador } = preparar(t);
        const tela = lugar === 'em Ajustes' ? await entrar(navegador) : await navegador.abrir();
        if (lugar === 'em Ajustes') {
          await tela.tocar('Menu');
          await tela.tocar('Ajustes');
        }
        const soltar = segurarAudio();
        await tela.tocar('Testar o som');
        assert.equal(tela.foco.rotulo, 'Parar o som');
        await sairEVoltar(navegador, tela, pagina);
        assert.deepEqual(recados(tela), ['O som não tocou. Você pode tentar de novo.']);
        assert.equal(tela.texto().includes('Deu para ouvir?'), false);
        assert.equal(tela.foco.rotulo, 'Testar o som');
        soltar();
        tela.fechar();
      });
    }

    const gravarAte = {
      async 'a gravação em curso'(tela, rotulo) {
        await tela.tocar(rotulo);
        await tela.ver('Gravando no aparelho');
      },
      'a gravação pronta': (tela, rotulo) => tela.gravar(rotulo)
    };
    for (const [momento, lugar, abrir, rotulo, escutado] of [
      ['a gravação em curso', 'na conversa guiada', chegarASuaVez, 'Gravar minha resposta'],
      ['a gravação em curso', 'na prática livre', conversar, 'Gravar minha resposta'],
      ['a gravação em curso', 'no ensaio da dica', abrirDicaDaGuiada, 'Gravar meu ensaio', falasDaGuiada],
      ['a gravação pronta', 'no ensaio da dica', abrirDicaDaGuiada, 'Gravar meu ensaio', falasDaGuiada]
    ]) for (const [evento, pagina] of Object.entries(saidas)) {
      await t.test(`${momento} ${lugar} é descartada com o recado de sempre, ${evento}`, async t => {
        const { navegador } = preparar(t, comServicos(), [...escutado ?? []]);
        const tela = await entrar(navegador);
        await abrir(tela);
        const aberta = tela.titulo;
        await gravarAte[momento](tela, rotulo);
        const pronta = momento === 'a gravação pronta';
        assert.deepEqual([navegador.trilhasVivas, tela.tem('Ouvir minha gravação')], [pronta ? 0 : 1, pronta]);
        await navegador.aquietar();
        const audios = () => ['/api/pronuncia', '/api/transcricao'].map(rota => navegador.enviados(rota).length);
        const antes = audios();
        await sairEVoltar(navegador, tela, pagina);
        await tela.ver(gravacaoDescartada);
        assert.equal(tela.doc.documentElement.querySelector('.voz > [role="status"]').textContent, gravacaoDescartada);
        assert.equal(tela.titulo, aberta);
        assert.equal(navegador.trilhasVivas, 0);
        assert.deepEqual([tela.tem('Parar gravação'), tela.tem('Ouvir minha gravação'), tela.tem(rotulo)], [false, false, true]);
        assert.deepEqual(audios(), antes, 'O áudio não é enviado');
        assert.deepEqual([tela.foco.tagName, tela.rolagem], ['H1', 120]);
        tela.fechar();
      });
    }

    for (const [evento, pagina] of Object.entries(saidas)) {
      await t.test(`a transcrição que a pessoa não enviou é descartada com o recado de sempre, ${evento}`, async t => {
        const { navegador } = preparar(t, comServicos(), [['Friday at ten.']]);
        const tela = await entrar(navegador);
        await conversar(tela);
        await falar(tela);
        await tela.ver('Foi isso que você disse?');
        await sairEVoltar(navegador, tela, pagina);
        await tela.ver(gravacaoDescartada);
        assert.deepEqual([tela.titulo, tela.tem('Gravar minha resposta'), tela.tem('Retomar minha resposta')],
          [fala.ingles, true, false]);
        assert.equal(navegador.enviados('/api/pratica').length, 1, 'A transcrição não é enviada');
        tela.fechar();
      });

      await t.test(`a consulta do aviso da prática livre é interrompida com o recado de sempre, ${evento}`, async t => {
        const { navegador } = preparar(t);
        const tela = await entrar(navegador);
        semMedidas(t, tela);
        const janela = tela.doc.defaultView, { fetch } = janela;
        janela.fetch = (url, opcoes) => url === '/api/pratica' ? semResposta(opcoes.signal) : fetch(url, opcoes);
        await tela.tocar('Prática livre');
        await tela.ver('Consultando o aviso…');
        await sairEVoltar(navegador, tela, pagina);
        assert.deepEqual(recados(tela), ['A solicitação foi interrompida. Você pode tentar de novo.']);
        tela.fechar();
      });

      await t.test(`a consulta interrompida na entrada traz o recado à janela na volta, ${evento}`, async t => {
        const { navegador } = preparar(t);
        const tela = await entrar(navegador);
        const janela = tela.doc.defaultView, { fetch, scrollTo: rolarPagina } = janela;
        const elementos = Object.getPrototypeOf(tela.doc.body), pedidos = [];
        janela.fetch = (url, opcoes) => url === '/api/pratica' ? semResposta(opcoes.signal) : fetch(url, opcoes);
        janela.scrollTo = function (x, y) { pedidos.push(y); rolarPagina.call(this, x, y); };
        // A medida no Chrome em 320 × 640 com letra maior: o recado nasce de 656 a 752, abaixo da janela.
        janela.innerHeight = 640;
        elementos.getBoundingClientRect = function () {
          const recado = this.aVista() && this.getAttribute('role') === 'status' && this.textContent.startsWith('A solicitação');
          const [topo, fim] = recado ? [656 - janela.scrollY, 752 - janela.scrollY] : [0, 0];
          return { top: topo, bottom: fim, height: fim - topo };
        };
        t.after(() => { delete elementos.getBoundingClientRect; });
        await tela.tocar('Prática livre');
        await tela.ver('Consultando o aviso…');
        tela.rolar(0);
        await tela.trocarDeAplicativo(true, pagina);
        pedidos.length = 0;
        await tela.trocarDeAplicativo(false, pagina);
        await tela.ate(() => !tela.doc.getElementById('app').hidden, () => 'A tela não voltou');
        await navegador.aquietar();
        assert.deepEqual(pedidos, [0, 124], 'A volta repõe a rolagem e desce até o recado ficar a 12 px da borda');
        assert.deepEqual([tela.foco.tagName, tela.titulo], ['H1', 'O que vamos praticar?']);
        tela.fechar();
      });

      // Lugares do recado no documento, a partir das medidas no Chrome em 320 × 640 com letra maior.
      // Cada etapa tem a rolagem na saída, o lugar, onde a volta para e um botão que a identifica.
      for (const [etapa, abrir, rolada, lugar, alvo, marca] of [
        ['conferência do tema', async tela => {
          await tela.tocar('Prática livre');
          await tela.tocar('No hotel Trocar de quarto');
        }, 0, [687, 782], 154, 'Começar a conversa'],
        ['conversa', async tela => {
          await conversar(tela);
          await escreverResposta(tela);
          await tela.tocar('Conferir antes de enviar');
          await tela.tocar('Enviar resposta');
          await tela.tocar('Voltar');
          await tela.tocar('Ler aviso e tentar reconectar');
        }, 600, [391, 486], 383, 'Escrever'],
        ['resumo', async tela => {
          await conversar(tela);
          for (let turno = 1; turno <= 6; turno++) {
            await escreverResposta(tela);
            await tela.tocar('Conferir antes de enviar');
            await tela.tocar('Enviar resposta');
          }
          await tela.tocar('Confirmar resumo e continuar');
          await tela.tocar('Ler aviso e tentar reconectar');
        }, 600, [553, 648], 545, 'Confirmar resumo e continuar']
      ]) await t.test(`a consulta interrompida traz o recado à janela na volta, ${etapa}, ${evento}`, async t => {
        const { navegador } = preparar(t);
        const tela = await entrar(navegador);
        semMedidas(t, tela);
        const janela = tela.doc.defaultView, { fetch, scrollTo: rolarPagina } = janela;
        const elementos = Object.getPrototypeOf(tela.doc.body), pedidos = [];
        // Na conversa e no resumo, o 503 do último envio tira o aviso. A consulta seguinte não responde.
        const recusado = { conversa: 2, resumo: 8 }[etapa];
        let envios = 0;
        janela.fetch = (url, opcoes) => {
          if (url !== '/api/pratica') return fetch(url, opcoes);
          if (opcoes.method === 'POST') {
            return ++envios === recusado ? Promise.resolve(Response.json({}, { status: 503 })) : fetch(url, opcoes);
          }
          return !recusado || envios === recusado ? semResposta(opcoes.signal) : fetch(url, opcoes);
        };
        janela.scrollTo = function (x, y) { pedidos.push(y); rolarPagina.call(this, x, y); };
        janela.innerHeight = 640;
        // Todo recado à vista tem tamanho desde antes do toque. Sem isso, a falha do 503 ficaria em espera
        // no resumo, e a volta rolaria por causa dela.
        elementos.getBoundingClientRect = function () {
          const recado = this.aVista() && this.getAttribute('role') === 'status' && this.textContent;
          const [topo, fim] = recado ? lugar.map(ponto => ponto - janela.scrollY) : [0, 0];
          return { top: topo, bottom: fim, height: fim - topo };
        };
        await abrir(tela);
        const focado = tela.doc.activeElement;
        assert.equal(focado.tagName, etapa === 'conferência do tema' ? 'H1' : 'BUTTON');
        tela.rolar(rolada);
        await tela.trocarDeAplicativo(true, pagina);
        pedidos.length = 0;
        await tela.trocarDeAplicativo(false, pagina);
        await tela.ate(() => !tela.doc.getElementById('app').hidden, () => 'A tela não voltou');
        await navegador.aquietar();
        assert.deepEqual(recados(tela), ['A solicitação foi interrompida. Você pode tentar de novo.']);
        assert.deepEqual(pedidos, [rolada, alvo], 'A volta repõe a rolagem e traz o recado');
        assert.ok(tela.tem(marca), 'A etapa continua a mesma');
        assert.equal(tela.doc.activeElement, focado);
        tela.fechar();
      });
    }
  });

  await t.test('os ícones pedidos pelas telas existem no desenho servido', async t => {
    const svg = await (await pacote.abrir(t).requisitar('/img/icones.svg')).text();
    const desenhos = new Set([...svg.matchAll(/<symbol id="([^"]+)"/g)].map(([, id]) => id));
    assert.ok(icones.size > 10, 'As telas anteriores precisam ter pedido os ícones');
    assert.deepEqual([...icones].filter(nome => !desenhos.has(nome)), []);
  });
});
