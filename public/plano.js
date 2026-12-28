'use strict';
// Trocas sociais curtas, resolução de um imprevisto e opinião com justificativa.
// O índice identifica o cenário. A ordem de ensino independe da ordem dos áudios.
const ordem = [1,2,0];
const objetivos = [
  'Dar uma opinião sobre um filme e explicar o motivo.',
  'Acertar o dia e o horário de um encontro.',
  'Pedir um lugar no avião e negociar outra opção.'
];
const desafios = [
  ['I loved the film, but the ending was so sad. What did you think?', 'Adorei o filme, mas o final foi tão triste. O que você achou?',
    'O que ele achou triste?', ['O final do filme.', 'A trilha sonora.'],0,
    'Diga se gostou do final e explique por quê.', 'I liked it because it felt real.'],
  ['I thought the film was a bit too long. Would you recommend it?', 'Achei o filme um pouco longo demais. Você recomendaria?',
    'O que incomodou o Charles?', ['A atuação.', 'A duração do filme.'],1,
    'Diga se recomendaria o filme e por quê.', 'Yes, because the story is beautiful.'],
  ['I’m busy on Friday. Could we meet on Saturday morning instead?', 'Estou ocupado na sexta. Podemos nos encontrar no sábado de manhã?',
    'Quando ele quer se encontrar?', ['Na sexta à tarde.', 'No sábado de manhã.'],1,
    'Diga se você pode e sugira um horário.', 'Saturday works for me. How about ten?'],
  ['The café closes at five. Does four o’clock work for you?', 'O café fecha às cinco. Às quatro está bom para você?',
    'A que horas ele sugeriu o encontro?', ['Às quatro.', 'Às cinco.'],0,
    'Confirme o horário ou proponha outra hora.', 'Four is perfect. See you then!'],
  ['The window seats are all taken. Would an aisle seat be all right?', 'Os assentos na janela estão ocupados. Pode ser no corredor?',
    'Qual lugar ele está oferecendo?', ['Um no corredor.', 'Um na janela.'],0,
    'Aceite o lugar ou peça outra opção.', 'An aisle seat is fine, thank you.'],
  ['I have two seats together at the back. Would you like those?', 'Tenho dois lugares juntos lá atrás. Você gostaria desses?',
    'Onde estão os lugares juntos?', ['Na frente.', 'Na parte de trás.'],1,
    'Diga se esses lugares servem para você.', 'Yes, we’d like to sit together.']
];
const autonomias=['Quero praticar mais','Respondi com ajuda','Respondi sozinha'];
// Reutilizar a habilidade em outra situação é opcional e não conta como avaliação.
const extensoes = [
  ['Quero entender uma fala curta de uma comédia. Depois me pergunte o que aconteceu.',
   'Quero explicar a uma amiga por que gostei de uma série. Me ajude a começar.',
   'Vamos comparar dois filmes. Você gostou mais do primeiro. Quero defender o segundo.'],
  ['Convide-me para almoçar. Quero treinar como entender o dia e a hora.',
   'Quero mudar o horário de uma consulta. Me ajude a propor outra hora.',
   'Vamos marcar um passeio. O dia que eu sugerir não serve para você. Vamos achar outro.'],
  ['Na estação, diga o horário e a plataforma do trem. Veja se eu entendi.',
   'Quero pedir outro quarto no hotel porque o meu é barulhento. Me ajude com o pedido.',
   'Você trabalha na recepção do hotel. Meu quarto ainda não está pronto. Vamos negociar uma solução.']
];
function sugestaoLivre(id,ultimo){
  return extensoes[id][!ultimo.escuta?0:ultimo.fala===2?2:1];
}
const dataCurta=ms=>new Date(ms).toLocaleDateString('pt-BR',{day:'numeric',month:'short'});
const dia=ms=>new Date(ms).setHours(0,0,0,0);
function proximo(registros,agora){
  const ultimos=ordem.map(id=>registros[id].at(-1));
  const vencido=ultimos.filter(r=>r&&r.rever<=agora).sort((a,b)=>a.rever-b.rever)[0];
  if(vencido)return ordem[ultimos.indexOf(vencido)];
  return ordem.find(id=>!registros[id].length)??ordem.reduce((a,b)=>registros[a].at(-1).rever<=registros[b].at(-1).rever?a:b);
}
function intervalo(antes,escuta,fala,agora){
  if(!escuta||fala<2)return 1;
  if(antes?.escuta&&antes.fala===2){
    if(dia(agora)<antes.rever)return antes.dias;
    return Math.min(14,antes.dias===3?7:14);
  }
  return 3;
}
function registro(antes,escuta,fala,agora){
  const dias=intervalo(antes,escuta,fala,agora);
  const data=new Date(agora);
  data.setDate(data.getDate()+dias);
  return {quando:agora,escuta,fala,dias,rever:dia(data)};
}
function resumo(r){
  return (r.escuta?'Entendi de primeira':'Revisei a fala')+' · '+autonomias[r.fala];
}
function progressoDoTema(serie){
  const ultimo=serie.at(-1);
  if(!ultimo.escuta)return 'Na próxima vez, tente ouvir sem ler.';
  if(ultimo.fala!==2)return 'Na próxima vez, tente responder antes de abrir a dica.';
  const anterior=serie.at(-2);
  if(anterior?.escuta && anterior.fala===2 && ultimo.quando>=anterior.rever){
    return 'Você conseguiu de novo, mesmo depois de alguns dias.';
  }
  return 'Na revisão, tente responder a outra pergunta sem ajuda.';
}
function carregarPlano(){
  const dados=read('plano',null);
  return temas.map((_,i)=>Array.isArray(dados?.[i])?dados[i].filter(r=>r&&Number.isFinite(r.quando)&&Number.isFinite(r.rever)&&autonomias[r.fala]):[]);
}
function iniciarRevisao(){
  const id=topic*2+historico[topic].length%2;
  prova={id,escuta:true,dica:false,terminou:false};
  show('check',21+id);
}
function primeiraEscuta(tentativa){
  return tentativa.escuta && tentativa.terminou && tentativa.opcao===desafios[tentativa.id][4];
}
function avaliarEscuta(){
  const [en,,,opcoes]=desafios[prova.id];
  const i=21+prova.id;
  const cabecalho='<h1>Agora, só de ouvido</h1><p id="texto-en" lang="en" hidden>'+en+'</p>'+waveform(i)+
    '<div class="controls">'+button('play:'+i,'Ouvir','volume')+button('slow:'+i,'Devagar','slow')+
    button('text','Ver texto','book','','aria-expanded="false" aria-controls="texto-en"')+'</div>';
  return stage(cabecalho,'talk teste')+'<section class="answers"><h2>'+desafios[prova.id][2]+'</h2>'+
    '<div class="choices">'+opcoes.map((s,n)=>button('pick:'+n,s,null,'choice')).join('')+'</div></section>';
}
function avaliarFala(){
  const [en,pt,,,correta,missao,modelo]=desafios[prova.id];
  const ouviu=prova.opcao===correta;
  const entrada=ouviu?'Isso mesmo!':'Vamos ouvir esse trecho de novo?';
  return stage('<div class="speaker">'+entrada+'</div><h1 lang="en">'+en+'</h1><p id="translation">'+pt+'</p>'+
    '<div class="controls">'+button('play:'+(21+prova.id),'Ouvir','volume')+button('slow:'+(21+prova.id),'Devagar','slow')+'</div>','talk teste')+
    '<section class="answers"><h2>'+missao+'</h2><p>Responda em voz alta, no seu tempo.</p>'+
    button('hint','Quero uma dica','chat','light')+'<p id="hint" lang="en" hidden>'+modelo+'</p>'+
    '<div class="rates"><h3>Como foi responder?</h3><div class="choices">'+[2,1,0].map(n=>button('rate:'+n,autonomias[n],null,'choice')).join('')+'</div></div></section>';
}
function salvarTentativa(fala){
  const serie=historico[topic];
  serie.push(registro(serie.at(-1),prova.escuta,prova.dica?Math.min(1,fala):fala,Date.now()));
  write('plano',historico);
  show('done');
}
function reverEm(r){
  if(r.rever<=Date.now())return 'Revisar hoje';
  return 'Revisão em '+dataCurta(r.rever);
}
function painel(){
  const total=historico.flat().length;
  return '<section class="paper progress"><div class="intro">'+object(3)+'<div><h1>Meu progresso</h1><p>'+
    (total?'Veja o que você entendeu e como se sentiu ao responder.':'Depois da primeira conversa, você vai ouvir uma pergunta nova e contar como foi responder.')+
    '</p></div></div><ol>'+ordem.map(id=>{
      const tentativas=historico[id], fim=tentativas.at(-1);
      return '<li>'+object(id)+'<div><h2>'+temas[id].assunto+'</h2><p>'+objetivos[id]+'</p>'+
        (fim?'<p class="result">'+resumo(fim)+'</p><p>'+progressoDoTema(tentativas)+'</p><p>'+reverEm(fim)+'</p><details><summary>Ver histórico ('+tentativas.length+')</summary>'+
        tentativas.slice().reverse().map(r=>'<p>'+dataCurta(r.quando)+' · '+resumo(r)+'</p>').join('')+'</details>':'')+
        '</div><a class="light" href="#'+temas[id].id+'">'+(fim?'Revisar':'Começar')+'</a></li>';
    }).join('')+'</ol><details class="explain"><summary>Como funciona meu plano?</summary><p>Você começa com convites simples, depois resolve um imprevisto e, por fim, dá uma opinião. As tarefas se inspiram nos níveis A2 e B1 do Quadro Europeu de Referência para Línguas.</p>'+
    '<p>Em cada conversa, você ouve uma fala nova. “Entendi de primeira” significa que você acertou na primeira escuta, sem ler ou repetir. Na fala, vale a sua própria avaliação. O Charles não dá nota à sua voz.</p>'+
    '<p>Se você precisar de ajuda, a revisão volta no dia seguinte. Quando entender de primeira e responder sozinha, o intervalo passa para três dias. Nas revisões seguintes, ele pode aumentar para sete e depois catorze dias.</p>'+
    '<p>O progresso fica salvo neste navegador. A prática livre não muda os resultados do plano.</p></details></section>';
}
