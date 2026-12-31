import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avisoPratica, avisoPronuncia, avisoTranscricao, configurarFixture, configPronuncia, fala, modeloCharles,
  modeloPronuncia } from './servicos-fixture.mjs';
import { empacotarParaAceite } from './support/artefato-aceite.mjs';
import { semResposta, simularRelogio } from './support/relogio.mjs';
import { criarNavegador, icones } from './support/tela-aceite.mjs';

const envioComAnalise = 'Enviar áudio para transcrever e conferir a clareza';
const dicaAisle = { tipo: 'dica', trecho: 'aisle', dica: 'Em “aisle”, o “s” não tem som.' };
const comServicos = () => ({ ...configurarFixture(), CHARLES_PRONUNCIA: JSON.stringify(configPronuncia) });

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
    await tela.ver('O teste terminou.');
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
    const errada = cena.escuta.opcoes.find((_, i) => i !== cena.escuta.correta);
    await tela.tocar(errada);
    await tela.ver('Ainda não. Ouça ou leia de novo');
    await tela.tocar('Devagar');
    await tela.ver(cena.escuta.opcoes[0]);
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
      assert.equal(navegador.enviados('/api/pronuncia').length, i, 'Gravar não envia o áudio');
      await tela.tocar('Ver como transcrever');
      await tela.ver(avisoPronuncia.finalidade);
      assert.ok(tela.texto().includes(avisoPronuncia.retencao));
      assert.equal(navegador.enviados('/api/pronuncia').length, i, 'Ler o aviso não envia o áudio');
      await tela.tocar(envioComAnalise);
      await tela.tocar('Confirmar resposta');
      await tela.ver(titulo);
    }
    assert.equal(navegador.enviados('/api/pronuncia').length, 3);
    assert.equal(navegador.enviados('/api/transcricao').length, 0);

    await tela.ver('Ver dica para sua fala');
    assert.ok(tela.texto().includes('Você entendeu após ouvir de novo ou devagar.'));
    const envios = navegador.enviados('/api/').length;
    await tela.tocar('Ver dica para sua fala');
    assert.equal(tela.titulo, dicaAisle.trecho);
    assert.ok(tela.texto().includes(dicaAisle.dica));
    await tela.tocar('Ouvir trecho');
    assert.deepEqual(navegador.falados, [['aisle', 1]]);
    await tela.gravar('Gravar meu ensaio');
    assert.equal(tela.tem('Ver como transcrever'), false, 'O ensaio da dica não oferece envio');
    await tela.tocar('Ouvir minha gravação');
    assert.equal(navegador.enviados('/api/').length, envios, 'O ensaio fica no aparelho');
    await tela.voltar();
    assert.equal(tela.titulo, cena.desfecho, 'O voltar do aparelho fecha a dica');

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
    await vencer(tela, 'Ainda não foi salvo. Toque em Pausar para salvar o que você fez.');
    const [envio] = navegador.enviados('/api/conta').slice(-1);
    await tela.tocar('Pausar');
    await tela.ver('Seu plano de conversas');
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
    await tela.tocar('Concluir ensaio local');
    await tela.ver('Você praticou em voz alta.');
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
    assert.deepEqual(navegador.externos, []);

    await tela.tocar('Menu');
    await tela.tocar('Meu progresso');
    await tela.ver('Entendeu de primeira.');
    assert.ok(tela.texto().includes(convite), 'O progresso repete o convite para falar');
    for (const trecho of ['Combinar horários', 'Respondeu por escrito.', 'Resolveu a situação em inglês.', 'Rever em 3 dias.']) {
      assert.ok(tela.texto().includes(trecho), trecho);
    }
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
    assert.equal(navegador.enviados('/api/pratica').length, 0);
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
    assert.equal(enviados().length, 0, 'Nada sai antes da confirmação');
    await tela.tocar('Começar a conversa');
    await tela.ver('Sua vez');
    assert.equal(tela.titulo, fala.ingles);
    assert.deepEqual(corpo(0), { tema, historico: [] });

    await tela.gravar('Gravar minha resposta');
    await tela.tocar('Ver como transcrever');
    await tela.tocar(envioComAnalise);
    await tela.tocar('Usar este texto');
    assert.equal(tela.titulo, 'Vamos conferir?');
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
    assert.equal(corpo(6).historico.length, 12);
    assert.equal(corpo(6).historico[1].texto, quarto);
    assert.doesNotMatch(enviados().map(({ corpo }) => corpo).join(), /mais devagar/, 'A dica não vai ao professor');

    const envios = navegador.enviados('/api/').length;
    await tela.tocar('Ver dica para sua fala');
    assert.equal(tela.titulo, dica.trecho);
    await tela.gravar('Gravar meu ensaio');
    await tela.tocar('Descartar');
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
    assert.equal(enviados().length, 9, 'Com o bloqueio, confirmar não envia');
    await tela.tocar('Voltar');
    navegador.aceitar = false;
    await tela.tocar('Meu plano');
    assert.equal(navegador.perguntas.length, 1, 'Sair pede confirmação');
    assert.match(navegador.perguntas.at(-1), /serão descartados/);
    assert.equal(tela.titulo, fala.ingles, 'Cancelar mantém a conversa');
    navegador.aceitar = true;
    await tela.tocar('Meu plano');
    await tela.ver('Seu plano de conversas');
    assert.doesNotMatch(JSON.stringify((await conta('dona')).dados), /quieter|silencioso|Resposta escrita/);
    tela.fechar();
  });

  await t.test('o limite de frases e o texto que a conta recusa ficam na tela, sem envio', async t => {
    const limite = 'Você já guardou 128 frases, o limite da conta. Retire uma em Frases para guardar outra.';
    const recusa = 'A conta não guarda texto com “data:” colado a uma vírgula nem com “blob:”. ';
    const assentar = async () => {
      for (let i = 0; i < 30; i++) await new Promise(setImmediate);
    };
    const semEnvio = async (tela, navegador, rotulo, recado) => {
      await assentar();
      const antes = navegador.enviados('/api/conta').length;
      await tela.tocar(rotulo);
      await assentar();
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
    await tela.tocar('Ver exemplo de resposta');
    await assentar();
    const antes = cheia.navegador.enviados('/api/conta').length;
    await tela.tocar('Guardar frase', 1);
    await assentar();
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
    assert.equal(navegador.enviados('/api/pratica').length, 0);
    await tela.tocar('Praticar com os áudios');
    assert.equal(tela.titulo, 'Quando Charles propõe o café?');
    await tela.tocar('Ouvir o Charles');
    await tela.tocar('Sexta às dez');
    navegador.microfone = false;
    await tela.tocar('Gravar minha resposta');
    await tela.ver('O microfone está bloqueado. Você pode escrever ou ver como liberar o acesso.');
    navegador.microfone = true;
    await tela.gravar('Gravar minha resposta');
    await tela.tocar('Ver como transcrever');
    await tela.ver('A transcrição está indisponível. Você pode continuar por escrito ou se ouvir.');
    assert.ok(tela.tem('Prefiro escrever') && tela.tem('Concluir ensaio local'));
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
        assert.deepEqual([reservas(), navegador.externos], [[], []]);
        base.env[variavel] = anterior;

        await tela.tocar('Ver como transcrever');
        await tela.tocar(envio);
        await tela.ver(recado);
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
        assert.equal(chaves().length, 3);
        assert.notEqual(chaves()[2], chaves()[1]);
        assert.deepEqual(reservas(), chaves().slice(1).sort());
        assert.equal(navegador.externos.length, 2);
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
