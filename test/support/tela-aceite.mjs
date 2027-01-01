import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { setImmediate } from 'node:timers/promises';
import { runInThisContext } from 'node:vm';
import { origem } from './artefato-aceite.mjs';

// Navegador mínimo para usar as telas que o pacote serve. Não calcula CSS nem layout:
// um nó está à vista se nenhum `hidden`, `inert`, `details` fechado ou `dialog` fechado o esconde.
const vazias = new Set(['meta', 'link', 'img', 'br', 'input']);
const focalizaveis = new Set(['button', 'textarea', 'select', 'input', 'a', 'summary']);
// Os ícones que as telas pediram, para conferir no SVG servido.
export const icones = new Set();
const limpar = texto => texto.replaceAll('\u00AD', '').replace(/\s+/g, ' ').trim();

export class Alvo {
  #ouvintes = [];
  addEventListener(tipo, fn, opcoes = {}) {
    const { capture = false, once = false, signal } = typeof opcoes === 'boolean' ? { capture: opcoes } : opcoes;
    if (signal?.aborted) return;
    const ouvinte = { tipo, fn, capture, once };
    this.#ouvintes.push(ouvinte);
    signal?.addEventListener('abort', () => this.#retirar(ouvinte), { once: true });
  }
  removeEventListener(tipo, fn) {
    this.#ouvintes = this.#ouvintes.filter(ouvinte => ouvinte.tipo !== tipo || ouvinte.fn !== fn);
  }
  #retirar(ouvinte) { this.#ouvintes = this.#ouvintes.filter(outro => outro !== ouvinte); }
  acionar(evento, captura) {
    for (const ouvinte of [...this.#ouvintes]) {
      if (ouvinte.tipo !== evento.type || ouvinte.capture !== captura) continue;
      if (ouvinte.once) this.#retirar(ouvinte);
      ouvinte.fn.call(this, evento);
    }
    if (!captura) this['on' + evento.type]?.(evento);
  }
  // Como o navegador entrega um evento: as microtarefas de cada ouvinte terminam antes do seguinte.
  // O `dispatchEvent` chama todos em sequência, e o que um deles deixou em `await` só continua depois do último.
  async entregar(evento) {
    const ouvintes = this.#ouvintes.filter(({ tipo }) => tipo === evento.type);
    for (const ouvinte of [...ouvintes.filter(({ capture }) => capture), ...ouvintes.filter(({ capture }) => !capture)]) {
      if (!this.#ouvintes.includes(ouvinte)) continue;
      if (ouvinte.once) this.#retirar(ouvinte);
      ouvinte.fn.call(this, evento);
      await setImmediate();
    }
  }
  caminho() { return [this]; }
  dispatchEvent(evento) {
    Object.defineProperty(evento, 'target', { value: this, configurable: true });
    const caminho = this.caminho();
    for (const alvo of caminho.toReversed()) alvo.acionar(evento, true);
    for (const alvo of evento.bubbles ? caminho : [this]) alvo.acionar(evento, false);
    return !evento.defaultPrevented;
  }
}

class Texto {
  constructor(valor) { this.textContent = String(valor); }
}

function combina(no, seletor) {
  const niveis = seletor.split(' > ');
  const proprio = niveis.pop();
  const partes = proprio.match(/^[\w-]+|\.[\w-]+|#[\w-]+|\[[\w-]+(?:="[^"]*")?\]/g);
  assert.equal(partes?.join(''), proprio, 'Seletor sem suporte na tela de teste: ' + seletor);
  if (niveis.length && !(no.pai && combina(no.pai, niveis.join(' > ')))) return false;
  return partes.every(parte => {
    if (parte.startsWith('.')) return no.classList.contains(parte.slice(1));
    if (parte.startsWith('#')) return no.id === parte.slice(1);
    if (!parte.startsWith('[')) return no.tag === parte;
    const [, nome, valor] = parte.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    return valor === undefined ? no.atributos.has(nome) : no.atributos.get(nome) === valor;
  });
}

class No extends Alvo {
  constructor(tag, doc) {
    super();
    // Fora da impressão: uma comparação que falha percorreria a árvore sem fim.
    Object.defineProperties(this, {
      ownerDocument: { value: doc },
      pai: { value: null, writable: true }
    });
    this.tag = tag;
    this.childNodes = [];
    this.atributos = new Map();
    this.style = {};
    this.disabled = this.checked = this.readOnly = this.inert = this.open = false;
  }
  get tagName() { return this.tag.toUpperCase(); }
  get children() { return this.childNodes.filter(no => no instanceof No); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get isConnected() { return this === this.ownerDocument.documentElement || Boolean(this.pai?.isConnected); }
  get textContent() { return this.childNodes.map(no => no.textContent).join(''); }
  set textContent(texto) { this.replaceChildren(...texto === '' ? [] : [texto]); }
  set innerHTML(_) { assert.fail('A tela deve criar nós e usar texto literal.'); }
  get value() {
    if (this.tag === 'select') return this.valor ?? this.children[0]?.value ?? '';
    return this.valor ?? '';
  }
  set value(valor) { this.valor = String(valor); }
  get selectedOptions() { return this.children.filter(opcao => opcao.value === this.value); }
  get hidden() { return this.atributos.has('hidden'); }
  set hidden(valor) { if (valor) this.atributos.set('hidden', ''); else this.atributos.delete('hidden'); }
  get dataset() {
    return Object.fromEntries([...this.atributos].filter(([nome]) => nome.startsWith('data-'))
      .map(([nome, valor]) => [nome.slice(5), valor]));
  }
  get classList() {
    const nomes = new Set(this.className.split(/\s+/).filter(Boolean));
    const gravar = () => { this.className = [...nomes].join(' '); };
    return {
      contains: nome => nomes.has(nome),
      add(nome) { nomes.add(nome); gravar(); },
      toggle(nome, ligar = !nomes.has(nome)) {
        if (ligar) nomes.add(nome); else nomes.delete(nome);
        gravar();
        return ligar;
      }
    };
  }
  setAttribute(nome, valor) {
    this.atributos.set(nome, String(valor));
    if (this.tag === 'use' && nome === 'href') icones.add(valor.split('#')[1]);
  }
  getAttribute(nome) { return this.atributos.get(nome) ?? null; }
  removeAttribute(nome) { this.atributos.delete(nome); }
  #inserir(nos, indice) {
    const novos = nos.map(no => no instanceof No || no instanceof Texto ? no : new Texto(no));
    for (const no of novos) no.remove?.();
    this.childNodes.splice(Math.min(indice, this.childNodes.length), 0, ...novos);
    for (const no of novos) if (no instanceof No) no.pai = this;
    this.ownerDocument.mudou(this);
  }
  append(...nos) { this.#inserir(nos, this.childNodes.length); }
  prepend(...nos) { this.#inserir(nos, 0); }
  insertBefore(no, seguinte) {
    no.remove();
    this.#inserir([no], seguinte ? this.childNodes.indexOf(seguinte) : this.childNodes.length);
  }
  replaceChildren(...nos) {
    for (const no of this.children) no.pai = null;
    this.childNodes = [];
    this.#inserir(nos, 0);
  }
  replaceWith(...nos) {
    const { pai } = this, indice = pai.childNodes.indexOf(this);
    this.remove();
    pai.#inserir(nos, indice);
  }
  remove() {
    if (!this.pai) return;
    const { pai } = this;
    pai.childNodes.splice(pai.childNodes.indexOf(this), 1);
    this.pai = null;
    this.ownerDocument.sairDoTopo(this);
    this.ownerDocument.mudou(pai);
  }
  contains(no) {
    for (let atual = no; atual; atual = atual.pai) if (atual === this) return true;
    return false;
  }
  *nos() {
    for (const filho of this.children) {
      yield filho;
      yield* filho.nos();
    }
  }
  querySelectorAll(seletor) { return [...this.nos()].filter(no => combina(no, seletor)); }
  querySelector(seletor) { return this.querySelectorAll(seletor)[0] ?? null; }
  caminho() {
    const caminho = [];
    for (let no = this; no; no = no.pai) caminho.push(no);
    const { ownerDocument: doc } = this;
    return this.isConnected ? [...caminho, doc, doc.defaultView] : caminho;
  }
  aVista() {
    if (!this.isConnected) return false;
    for (let no = this; no; no = no.pai) {
      if (no.hidden || no.inert || no.tag === 'noscript' || (no.tag === 'dialog' && !no.open)) return false;
      if (no.pai?.tag === 'details' && !no.pai.open && no.tag !== 'summary') return false;
    }
    return true;
  }
  textoAVista() {
    if (!this.aVista()) return '';
    return this.childNodes.map(no => no instanceof No ? no.textoAVista() : no.textContent)
      .join(this.children.length ? '\n' : '');
  }
  // Com um diálogo modal aberto, o resto da página continua à vista, mas não recebe toque nem foco.
  aoAlcance() { return this.aVista() && (this.ownerDocument.modal?.contains(this) ?? true); }
  closest(seletor) {
    for (let no = this; no; no = no.pai) if (combina(no, seletor)) return no;
    return null;
  }
  showModal() {
    if (this.open || !this.isConnected) throw new DOMException('O diálogo já está aberto ou fora da página.', 'InvalidStateError');
    this.focoAnterior = this.ownerDocument.activeElement;
    this.open = true;
    this.ownerDocument.modais.push(this);
    [...this.nos()].find(no => focalizaveis.has(no.tag))?.focus();
  }
  // O foco volta na hora. O evento `close` só chega depois, numa tarefa própria.
  close() {
    if (!this.open) return;
    this.open = false;
    this.ownerDocument.sairDoTopo(this);
    this.focoAnterior.focus();
    void setImmediate().then(() => this.dispatchEvent(new Event('close')));
  }
  get rotulo() { return limpar(this.getAttribute('aria-label') ?? this.textoAVista()); }
  // Como no navegador, só um controle ou quem tem tabindex recebe o foco.
  focus() {
    if (!this.aoAlcance() || this.disabled || !(focalizaveis.has(this.tag) || this.tabIndex !== undefined)) return;
    this.ownerDocument.focado = this;
    this.dispatchEvent(new Event('focusin', { bubbles: true }));
  }
  scrollIntoView() {}
  click() {
    if (this.disabled) return;
    if (this.type === 'checkbox') this.checked = !this.checked;
    const seguiu = this.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    if (this.type === 'checkbox') this.dispatchEvent(new Event('change', { bubbles: true }));
    if (seguiu && this.tag === 'summary') this.pai.open = !this.pai.open;
    if (seguiu && this.tag === 'a' && this.download) {
      this.ownerDocument.baixados.push({ nome: this.download, blob: resolveObjectURL(this.href) });
    }
  }
}
for (const [propriedade, atributo = propriedade] of [['id'], ['className', 'class'], ['name'], ['type'], ['lang'],
  ['href'], ['src'], ['download']]) {
  Object.defineProperty(No.prototype, propriedade, {
    get() { return this.atributos.get(atributo) ?? ''; },
    set(valor) { this.atributos.set(atributo, String(valor)); }
  });
}

export class Documento extends Alvo {
  baixados = [];
  modais = [];
  hidden = false;
  #observadores = new Set();
  constructor(html, janela) {
    super();
    Object.defineProperty(this, 'defaultView', { value: janela });
    const pilha = [];
    for (const [, fecha, tag, atributos, texto] of html.matchAll(/<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([\w-]+)([^>]*)>|([^<]+)/gi)) {
      if (texto) { if (texto.trim()) pilha.at(-1).append(texto); continue; }
      if (!tag) continue;
      if (fecha) { assert.equal(pilha.pop().tag, tag); continue; }
      const no = new No(tag, this);
      for (const [, nome, valor = ''] of atributos.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) no.setAttribute(nome, valor);
      if (pilha.length) pilha.at(-1).append(no);
      else Object.defineProperty(this, 'documentElement', { value: no });
      if (!vazias.has(tag)) pilha.push(no);
    }
    assert.equal(pilha.length, 0);
  }
  get body() { return this.documentElement.querySelector('body'); }
  get activeElement() { return this.focado?.aVista() && !this.focado.disabled ? this.focado : this.body; }
  get modal() { return this.modais.at(-1); }
  sairDoTopo(no) { this.modais = this.modais.filter(modal => modal !== no); }
  // Esc e o voltar do Android com um diálogo aberto. Sem toque recente, o navegador fecha sem oferecer o `cancel`.
  pedirFechamento({ comCancel = true } = {}) {
    const { modal } = this;
    if (!comCancel || modal.dispatchEvent(new Event('cancel', { cancelable: true }))) modal.close();
  }
  createElement(tag) { return new No(tag, this); }
  createElementNS(_, tag) { return new No(tag, this); }
  getElementById(id) { return this.documentElement.querySelector('#' + id); }
  caminho() { return [this, this.defaultView]; }
  observar(observador) { this.#observadores.add(observador); return () => this.#observadores.delete(observador); }
  mudou(no) { for (const { raiz, avisar } of this.#observadores) if (raiz.contains(no)) avisar(); }
}

const espera = 5_000;
let classicosLidos = false;

// `requisitar` fala com o Worker do pacote. `provedor` responde ao que o Worker manda para fora.
export function criarNavegador(t, { pacote, requisitar, provedor }) {
  const originais = new Map();
  const instalar = (nome, valor) => {
    if (!originais.has(nome)) originais.set(nome, Object.getOwnPropertyDescriptor(globalThis, nome));
    Object.defineProperty(globalThis, nome, { value: valor, configurable: true, writable: true });
  };
  // A tela pode salvar depois do último passo do teste, e a resposta ainda precisa do documento.
  // Cada chamada guarda o método e o caminho, para o prazo dizer qual ficou pendente.
  const emCurso = new Map();
  async function assentar() {
    const fim = Date.now() + espera;
    // A volta antes de conferir deixa o próximo salvamento da fila sair.
    do {
      assert.ok(Date.now() < fim, 'Pedidos da tela sem resposta no fim do teste');
      await setImmediate();
    } while (emCurso.size);
  }
  // Contar envios pede a tela quieta: a sessão manda um por vez, e o da fila só sai depois da resposta do anterior.
  // A quietude se mede em voltas, e 31 voltas passam em menos de um milissegundo: um envio agendado com
  // `setTimeout` de 5 ms já escapa, e esperar por tempo somaria a mesma pausa a cada contagem.
  // Há prazos do aplicativo que levam a pedidos. Na abertura da conversa guiada, se o arquivo de áudio falha e o
  // aparelho não tem voz local em inglês, o prazo de 1,2 s da fala (public/voz.js) termina em um salvamento.
  // O prazo de 20 s da conta (public/sessao.js) pode levar a uma nova leitura dela, como na abertura em que a página
  // foi ocultada e voltou. Na tela da conta, essa leitura pode repetir um salvamento que ficou sem confirmação.
  // O teste que passar por esses caminhos avança o relógio antes de contar.
  async function aquietar() {
    const fim = Date.now() + espera;
    let quietas = 0, saidas, saiuEm;
    while (quietas < 30) {
      if (Date.now() >= fim) {
        const ultimo = Date.now() - saiuEm < 1_000 && navegador.pedidos.at(-1);
        const pendentes = [...emCurso.values()];
        assert.fail('A tela não ficou quieta.' +
          (ultimo ? ` Não param de sair pedidos; o último foi ${ultimo.metodo} ${ultimo.url}.` : '') +
          (pendentes.length ? ` Pendentes: ${pendentes.join(', ')}.` : ''));
      }
      await setImmediate();
      if (navegador.pedidos.length !== saidas) saiuEm = Date.now();
      quietas = emCurso.size || navegador.pedidos.length !== saidas ? 0 : quietas + 1;
      saidas = navegador.pedidos.length;
    }
  }
  t.after(async () => {
    await assentar();
    for (const [nome, descritor] of originais) {
      if (descritor) Object.defineProperty(globalThis, nome, descritor);
      else delete globalThis[nome];
    }
  });

  const navegador = {
    papel: 'dona', armazenado: new Map(), pedidos: [], externos: [], tocados: [], falados: [],
    microfone: true, trilhasVivas: 0, abrir
  };
  const enviados = rota => navegador.pedidos.filter(({ metodo, url }) => metodo !== 'GET' && url.startsWith(rota));
  navegador.enviados = enviados;
  navegador.aquietar = aquietar;

  async function abrir() {
    const { html, classicos, entrada } = pacote.novaAba();
    const janela = new Alvo();
    const doc = new Documento(html, janela);
    const entradas = [{ estado: null }];
    let posicao = 0, saiu = false;
    const historico = {
      pushState(estado) { entradas.splice(++posicao, Infinity, { estado }); },
      replaceState(estado) { entradas[posicao] = { estado }; },
      go(passos) {
        void setImmediate().then(() => {
          if (posicao + passos < 0) { saiu = true; return; }
          posicao += passos;
          janela.dispatchEvent(Object.assign(new Event('popstate'), { state: entradas[posicao].estado }));
        });
      }
    };

    async function atender(destino, opcoes = {}) {
      if (/^https:/.test(destino)) {
        navegador.externos.push({ destino, ...opcoes });
        return provedor(destino, opcoes);
      }
      const { method: metodo = 'GET', body: corpo, headers } = opcoes;
      navegador.pedidos.push({ metodo, url: destino, corpo, headers });
      opcoes.signal?.throwIfAborted();
      const resposta = await requisitar(destino, { ...opcoes, papel: navegador.papel });
      opcoes.signal?.throwIfAborted();
      return resposta;
    }
    // A chamada entra na lista já na entrada, antes de qualquer espera dentro dela.
    function seguir(destino, opcoes) {
      const pedido = atender(destino, opcoes);
      const sair = () => emCurso.delete(pedido);
      emCurso.set(pedido, `${opcoes?.method ?? 'GET'} ${destino}`);
      pedido.then(sair, sair);
      return pedido;
    }

    Object.assign(janela, {
      location: { pathname: '/', reload() {} }, crypto, scrollY: 0, scrollTo(_, topo) { this.scrollY = topo; },
      fetch: seguir,
      MutationObserver: class {
        constructor(fn) { this.fn = fn; }
        observe(raiz) {
          let marcado = false;
          this.parar = doc.observar({ raiz, avisar: () => {
            if (marcado) return;
            marcado = true;
            queueMicrotask(() => { marcado = false; if (this.parar) this.fn(); });
          } });
        }
        disconnect() { this.parar?.(); this.parar = null; }
      }
    });
    const globais = {
      document: doc, window: janela, history: historico, location: janela.location, fetch: janela.fetch,
      MutationObserver: janela.MutationObserver, requestAnimationFrame: fn => setImmediate().then(fn),
      navigator: { onLine: true, mediaDevices: { async getUserMedia() {
        // O teste pode segurar a permissão com uma promessa.
        if (navegador.permissao) await navegador.permissao;
        if (!navegador.microfone) throw new DOMException('Acesso negado.', 'NotAllowedError');
        navegador.trilhasVivas++;
        let viva = true;
        return { getTracks: () => [{ stop() { if (viva) navegador.trilhasVivas--; viva = false; } }] };
      } } },
      localStorage: { getItem: chave => navegador.armazenado.get(chave) ?? null },
      Audio: class {
        constructor(arquivo) { this.arquivo = arquivo; }
        async play() {
          // O áudio só toca se o pacote servir o arquivo pedido.
          const existe = this.arquivo.startsWith('blob:') || (await requisitar(this.arquivo)).status === 200;
          if (!existe) throw new Error('Arquivo ausente: ' + this.arquivo);
          navegador.tocados.push([this.arquivo, this.playbackRate]);
          void setImmediate().then(() => this.onended?.());
        }
        pause() {} load() {} removeAttribute() {}
      },
      speechSynthesis: Object.assign(new Alvo(), {
        getVoices: () => [{ localService: true, lang: 'en-GB' }], cancel() {},
        speak(fala) {
          navegador.falados.push([fala.texto, fala.rate]);
          void setImmediate().then(() => fala.onend?.());
        }
      }),
      SpeechSynthesisUtterance: class { constructor(texto) { this.texto = texto; } },
      MediaRecorder: class {
        static isTypeSupported() { return true; }
        constructor(_, { mimeType }) { Object.assign(this, { mimeType, state: 'inactive' }); }
        start() { this.state = 'recording'; }
        stop() {
          this.state = 'inactive';
          void setImmediate().then(() => {
            this.ondataavailable?.({ data: new Blob(['áudio sintético'], { type: this.mimeType }) });
            this.onstop?.();
          });
        }
      },
      OfflineAudioContext: class {
        async decodeAudioData() {
          return { length: 4, numberOfChannels: 1, getChannelData: () => [0.2, -0.2, 0, 0.1] };
        }
      }
    };
    for (const [nome, valor] of Object.entries(globais)) instalar(nome, valor);
    // Os scripts clássicos declaram constantes globais, que só podem ser lidas uma vez por processo.
    if (!classicosLidos) for (const fonte of classicos) runInThisContext(fonte);
    classicosLidos = true;
    await import(entrada);

    const texto = () => limpar(doc.body.textoAVista());
    async function esperar(condicao, mensagem) {
      const fim = Date.now() + espera;
      while (!condicao()) {
        assert.ok(Date.now() < fim, mensagem() + '\nNa tela: ' + texto().slice(0, 600));
        await setImmediate();
      }
    }
    const controles = rotulo => [...doc.documentElement.nos()].filter(no =>
      ['button', 'summary', 'label'].includes(no.tag) && no.aoAlcance() && no.rotulo === rotulo);
    const tela = {
      doc, texto,
      get titulo() { return limpar(doc.getElementById('app').querySelector('h1')?.textContent ?? ''); },
      get foco() { return doc.activeElement; },
      get saiu() { return saiu; },
      // Onde a pessoa está no histórico do navegador e quantas entradas ele tem.
      get historico() { return [posicao, entradas.length]; },
      get pergunta() {
        const { modal } = doc;
        return modal && { titulo: modal.querySelector('h2').textContent, frase: modal.querySelector('p').textContent,
          botoes: modal.querySelectorAll('button').map(no => no.textContent) };
      },
      get rolagem() { return janela.scrollY; },
      rolar(topo) { janela.scrollY = topo; },
      // Como ao trocar de aplicativo no aparelho: a página avisa que foi ocultada e depois que voltou.
      alternar(oculta) {
        doc.hidden = oculta;
        doc.dispatchEvent(new Event('visibilitychange'));
        // O navegador tira o foco do que deixa de ser exibido.
        if (oculta) doc.focado = undefined;
      },
      // A troca de `alternar`, com um ouvinte por vez. Com `pagina`, a saída é o `pagehide`, e a volta é o `pageshow`
      // de uma página que o navegador guardou.
      async trocarDeAplicativo(oculta, pagina = false) {
        if (pagina) {
          await janela.entregar(Object.assign(new Event(oculta ? 'pagehide' : 'pageshow'), { persisted: true }));
        } else {
          doc.hidden = oculta;
          await doc.entregar(new Event('visibilitychange'));
        }
        if (oculta) doc.focado = undefined;
      },
      focar(rotulo) {
        const [controle] = controles(rotulo);
        assert.ok(controle, 'Controle ausente: ' + rotulo);
        controle.focus();
      },
      tem: rotulo => controles(rotulo).length > 0,
      ate: esperar,
      ver: trecho => esperar(() => texto().includes(trecho), () => 'Não apareceu: ' + trecho),
      async tocar(rotulo, onde = 0) {
        await esperar(() => controles(rotulo)[onde], () => 'Controle ausente: ' + rotulo);
        const controle = controles(rotulo)[onde];
        controle.focus();
        controle.click();
        await setImmediate();
      },
      async escrever(valor) {
        const [campo] = [...doc.documentElement.nos()].filter(no => no.tag === 'textarea' && no.aoAlcance());
        assert.ok(campo && !campo.readOnly, 'Nenhum campo de texto livre à vista');
        campo.focus();
        campo.value = valor;
        campo.dispatchEvent(new Event('input', { bubbles: true }));
      },
      async escolher(nome, valor) {
        const campo = doc.documentElement.querySelector(`select[name="${nome}"]`);
        assert.ok(campo.aVista() && campo.children.some(opcao => opcao.value === valor), nome + ' sem ' + valor);
        campo.value = valor;
        campo.dispatchEvent(new Event('change', { bubbles: true }));
      },
      async voltar() {
        historico.go(-1);
        for (let i = 0; i < 6; i++) await setImmediate();
      },
      async gravar(rotulo) {
        await tela.tocar(rotulo);
        await tela.ver('Gravando no aparelho');
        assert.equal(navegador.trilhasVivas, 1, 'O microfone deve estar ligado ao gravar');
        await tela.tocar('Parar gravação');
        await tela.ver('Ouvir minha gravação');
        assert.equal(navegador.trilhasVivas, 0, 'O microfone deve desligar ao parar');
      },
      fechar() {
        janela.dispatchEvent(new Event('pagehide'));
        doc.getElementById('app').replaceChildren();
      }
    };
    await esperar(() => !texto().includes('Aguarde um instante'), () => 'A conta não respondeu');
    return tela;
  }
  return navegador;
}
