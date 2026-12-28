'use strict';
const $ = selector => document.querySelector(selector);
const main = $('#app'), audio = $('#voice');
const icons = {
  book:'<path d="M12 6C9 4 6 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2v15M17 3v7l2-1.5 1.5 1V4"/>',
  chat:'<path d="M14 16H8l-5 4 .9-5A7.5 7.5 0 0 1 9 2.5h5a7 7 0 0 1 0 14ZM8 8h8m-8 4h4"/><path d="M17 16l4 4-.8-6"/>',
  save:'<path d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5z"/>',
  saved:'<path d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5z" fill="currentColor"/>',
  play:'<path fill="currentColor" d="M6 5.1c0-1.4 1.2-2 2.4-1.4l12 7q1.6 1.3 0 2.6l-12 7c-1.2.6-2.4 0-2.4-1.4z"/>',
  pause:'<path stroke-width="5" d="M8 5v14M16 5v14"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  volume:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12"/>',
  translate:'<path d="M2 5h12M8 2v3M12 5c-1 5-5 10-10 13M5 9q2 4 6 6M12 21l5-12 5 12M14 17h6"/>',
  slow:'<path d="M3 16a7 7 0 0 1 14 0H3Zm1 0-1 3m10-3 2 3m1-8 1-3a3 3 0 1 1 3 5l-3 1m-7 2v3M2 13l1 1"/><circle cx="20" cy="9.5" r=".45"/>',
  again:'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
  check:'<path d="m4 12 5 5L20 6" stroke-width="2.5"/>',
  close:'<path d="m5 5 14 14M5 19 19 5"/>',
  waves:'<path d="M2 10v4m5-9v14m5-17v20m5-15v10m5-7v4" stroke-width="2.6"/>',
  coffee:'<path d="M3 9h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM17 10h2a3 3 0 0 1 0 6h-2M6 2v3m4-3v3m4-3v3"/>'
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.9" fill="none">'+icons[name]+'</svg>';
const button=(cmd,label,symbol,cls='',attr='')=>'<button class="'+cls+'" data-cmd="'+cmd+'" '+attr+'>'+(symbol?icon(symbol):'')+label+'</button>';
const object=i=>'<span class="object object-'+i+'" aria-hidden="true"></span>';
const navHome=$('#home-link'),navBook=$('#book-link');
const navFree=$('#free-link');
navHome.innerHTML=icon('coffee')+'Meu plano';
navFree.innerHTML=icon('chat')+'Prática livre';
navBook.innerHTML=icon('book')+'<span class="long-label">Minhas frases</span><span class="short-label">Frases</span>';

function read(key,fallback){
  try{return JSON.parse(localStorage.getItem('charles.'+key)) ?? fallback}catch{return fallback}
}
function write(key,value){
  try{localStorage.setItem('charles.'+key,JSON.stringify(value))}
  catch{notice('O navegador só vai guardar suas escolhas enquanto esta página estiver aberta.')}
}
let timer;
function notice(message){
  const box=$('#notice');
  box.textContent=message;
  clearTimeout(timer);
  timer=setTimeout(()=>box.textContent='',4400);
}
const list=read('frases',[]);
const favorites=new Set(Array.isArray(list)?list.filter(i=>Number.isInteger(i)&&falas[i]):[]);
function font(big){
  document.documentElement.classList.toggle('large',big);
  $('#letter').setAttribute('aria-pressed',String(big));
  $('#letter').setAttribute('aria-label',big?'Letra normal':'Letra maior');
  $('.type-label').textContent=big?'Letra normal':'Letra maior';
}
font(read('maior',false)===true);
$('#letter').onclick=()=>{
  const big=!document.documentElement.classList.contains('large');
  font(big);write('maior',big);
};

function flag(i){
  const saved=favorites.has(i);
  return button('save:'+i,saved?'Guardada':'Guardar',saved?'saved':'save','bookmark','aria-pressed="'+saved+'"');
}
function controls(i){
  return '<div class="controls">'+button('play:'+i,'Ouvir','volume')+button('slow:'+i,'Devagar','slow')+
    button('pt','Traduzir','translate','','aria-expanded="false" aria-controls="translation"')+'</div>';
}
function waveform(i){
  return '<div class="wave" aria-hidden="true">'+ondas[i].map(h=>'<b style="height:'+h+'px"></b>').join('')+'</div>';
}

const historico=carregarPlano();
let topic=proximo(historico,Date.now()), active=null, playing, animation, prova;
desafios.forEach(d=>falas.push(d.slice(0,2)));
const recorder=window.criarGravador(recordView);
let recorderState='inativo';
function markPlayer(){
  cancelAnimationFrame(animation);
  if(playing){
    playing.classList.remove('playing');
    playing.innerHTML=playing.dataset.original;
    playing=null;
  }
}
function stop(){
  audio.pause();audio.onended=null;
  markPlayer();
}
function play(i,slow=false){
  const key=(slow?'slow:':'play:')+i;
  const el=main.querySelector('[data-cmd="'+key+'"]');
  const cancel=playing && el===playing;
  stop();
  if(cancel)return;
  if(document.body.dataset.view==='check' && (slow||prova.tocou))prova.escuta=false;
  if(document.body.dataset.view==='check')prova.tocou=true;
  if(recorderState==='ouvindo')recorder.ouvir();
  if(recorderState==='gravando'||recorderState==='pedindo')recorder.parar();
  audio.src='audio/'+i+'.mp3';
  audio.playbackRate=slow ? .76 : 1;
  audio.preservesPitch=true;
  if(el){
    playing=el;
    el.dataset.original=el.innerHTML;
    el.innerHTML=icon('stop')+'Parar';
    el.classList.add('playing');
  }
  const bars=main.querySelectorAll('.wave b');
  function progress(){
    if(!bars.length)return;
    const ratio=audio.currentTime/audio.duration||0;
    bars.forEach((bar,index)=>bar.classList.toggle('past',index<ratio*bars.length));
    if(!audio.ended)animation=requestAnimationFrame(progress);
  }
  progress();
  audio.onended=()=>{
    markPlayer();
    bars.forEach(bar=>bar.classList.add('past'));
    if(document.body.dataset.view==='check')prova.terminou=true;
  };
  audio.play().catch(err=>{
    if(err.name==='AbortError')return;
    if(document.body.dataset.view==='check')prova.escuta=false;
    markPlayer();notice('O áudio não tocou. Confira o som do aparelho e toque em Ouvir.');
  });
}
function recordView(state,msg){
  recorderState=state;
  const box=$('#record');
  if(!box)return;
  const ready=state==='pronto'||state==='ouvindo';
  const listening=state==='ouvindo';
  const busy=state==='pedindo'||state==='gravando';
  const first=busy?button('stop',state==='pedindo'?'Cancelar':'Parar gravação','stop','recording'):
    ready?button('listen',listening?'Pausar':'Ouvir minha voz',listening?'pause':'play','light'):
    button('record','Gravar minha voz','mic','light');
  box.innerHTML='<div class="record-actions">'+first+(ready?button('record','Gravar de novo','mic'):'')+'</div><p>'+
    (msg||({pedindo:'Permita o uso do microfone para começar.',gravando:'Gravando… Fale no seu ritmo.',pronto:'A gravação será apagada ao sair desta tela.',ouvindo:'Ouvindo sua gravação…'}[state]||'Só você ouve. O áudio fica nesta tela.'))+'</p>';
  main.querySelectorAll('.controls button:not([data-cmd="pt"]),.response-next').forEach(el=>el.disabled=busy);
}
function shelf(){
  return '<section class="shelf"><div class="shelf-title"><h2>Seu plano de conversas</h2><a href="#progresso">'+icon('book')+'Meu progresso</a></div><div class="topics">'+
    ordem.map((i,n)=>{
      const r=historico[i].at(-1);
      const legenda=r?reverEm(r):i===topic?'Praticar agora':'Etapa '+(n+1);
      return '<a href="#'+temas[i].id+'" '+(i===topic?'aria-current="true"':'')+'>'+object(i)+'<div><span>'+temas[i].assunto+'</span><small>'+legenda+'</small></div></a>';
    }).join('')+'</div></section>';
}
function stage(content,cls=''){
  return '<section class="scene '+temas[topic].id+' '+cls+'"><div class="land" role="img" aria-label="'+temas[topic].local+'"></div>'+
    '<div class="set"><div class="bubble">'+content+'<svg class="tail" viewBox="0 0 60 65" aria-hidden="true"><path d="M0 0Q13 32 54 39Q64 42 54 47Q30 61 0 62Z"/></svg></div></div></section>';
}
function invite(){
  const t=temas[topic];
  const ultimo=historico[topic].at(-1);
  if(ultimo&&ultimo.rever<=Date.now())return stage('<h1>Vamos relembrar?</h1><p>Hoje vamos '+t.tarefa+' de novo. Ouça uma pergunta e responda do seu jeito.</p>'+button('review','Ouvir a pergunta','waves','main-action')+button('begin','Rever a conversa','again','repeat'),'cover')+shelf();
  return stage('<h1>'+t.titulo+'</h1><p>'+t.convite+'</p>'+button('begin','Ouvir o Charles','waves','main-action'),'cover')+shelf();
}
function quote(i,who){
  return '<div class="speaker"><span>'+who+'</span>'+flag(i)+'</div><h1 lang="en">'+falas[i][0]+'</h1>'+
    '<p id="translation" hidden>'+falas[i][1]+'</p>'+waveform(i)+controls(i);
}
function replyButtons(indices){
  return '<section class="answers"><h2>Como você responderia?</h2><p>Escolha uma ideia para ouvir em inglês.</p><div class="choices">'+indices.map(i=>
    button('choose:'+i,falas[i][1],'chat','choice')).join('')+'</div></section>';
}
function listenPage(step){
  const first=topic*3, second=active.branch+9;
  const i=step==='ask'?first:second;
  const choices=step==='ask'?[first+1,first+2]:[active.branch+15];
  return stage(quote(i,'Charles'),'talk')+
    (step==='ask'?replyButtons(choices):'<section class="answers"><h2>Sua vez</h2><p>Responda em voz alta ou ouça uma sugestão.</p><div class="choices">'+
      button('choose:'+choices[0],'Ouvir uma sugestão','volume','main-action')+button('finish','Já respondi','check','light')+'</div></section>');
}
function mimic(step){
  const i=step==='answer'?tipoResposta():active.branch+15;
  return stage(quote(i,'Uma forma de dizer'),'talk')+
    '<section class="answers"><h2>Experimente falar em voz alta</h2><div class="practice"><div id="record" aria-live="polite"></div>'+
    button(step==='answer'?'more':'finish',step==='answer'?'Ouvir a próxima pergunta':'Praticar sem ler','waves','main-action response-next')+'</div></section>';
}
function tipoResposta(){return topic*3+1+active.branch%2}
function phrase(i){
  return '<li><div><p lang="en">'+falas[i][0]+'</p><p>'+falas[i][1]+'</p></div><div class="row-actions">'+
    button('play:'+i,'Ouvir','volume')+button('slow:'+i,'Devagar','slow')+flag(i)+'</div></li>';
}
function recap(){
  const t=temas[topic];
  const ids=active?[topic*3,tipoResposta(),active.branch+9]:[];
  if(active?.example)ids.push(active.branch+15);
  const r=historico[topic].at(-1);
  const dados=active?ids:[21+prova.id];
  return '<section class="paper"><div class="intro">'+object(topic)+'<div><h1>Até o próximo café!</h1><p>Hoje você praticou como '+t.tarefa+'.</p></div></div>'+
    '<div class="recap"><strong>'+resumo(r)+'</strong><p>'+reverEm(r)+'</p><a href="#progresso">Meu progresso</a></div>'+
    '<div class="note"><span class="face"></span><p>'+t.dica+'</p></div><ul>'+dados.map(phrase).join('')+'</ul>'+
    '<div class="choices">'+button('begin','Praticar de novo','again','light')+button('next','Outra conversa','chat','main-action')+'</div></section>';
}
function book(){
  const empty=!favorites.size;
  return '<section class="paper '+(empty?'empty':'')+'"><div class="intro">'+object(3)+'<div><h1>Minhas frases</h1><p>'+
    (empty?'Durante a conversa, toque em “Guardar” para ouvir suas frases favoritas aqui.':'As frases que você guardou neste navegador.')+'</p></div></div>'+
    (empty?'':'<ul>'+[...favorites].reverse().map(phrase).join('')+'</ul>')+
    '<a class="main-action" href="#'+temas[topic].id+'">'+icon('chat')+'Voltar às conversas</a></section>';
}
function show(step,voice=null){
  stop();recorder.limpar();
  const current=step==='book'?navBook:step==='free'?navFree:navHome;
  for(const link of [navHome,navBook,navFree]){
    if(link===current)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  document.body.dataset.view=step;
  const pages={home:invite,book,done:recap,progress:painel,check:avaliarEscuta,speak:avaliarFala};
  if(step==='free')window.praticaLivre.abrir(historico);
  else if(pages[step])main.innerHTML=pages[step]();
  else main.innerHTML=['ask','more'].includes(step)?listenPage(step):mimic(step);
  if($('#record'))recordView('inativo');
  const heading=main.querySelector('h1');
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
  window.scrollTo(0,0);
  if(voice!==null)play(voice);
}
function route(){
  if(document.body.dataset.view==='free')window.praticaLivre.sair();
  const key=location.hash.slice(1);
  if(key==='livre'){topic=1;show('free');return}
  if(key==='progresso'){show('progress');return}
  const idx=temas.findIndex(t=>t.id===key);
  topic=idx!==-1?idx:proximo(historico,Date.now());
  if(key==='frases'){show('book');return}
  active=null;
  show('home');
}
document.addEventListener('click',event=>{
  const link=event.target.closest('a');
  if(link?.matches('.topics a[aria-current]')){
    event.preventDefault();
    main.querySelector('.main-action').click();
    return;
  }
  if(link&&link.hash===location.hash){event.preventDefault();route();return}
  const target=event.target.closest('[data-cmd]');
  if(!target)return;
  const [cmd,value]=target.dataset.cmd.split(':');
  const i=Number(value);
  switch(cmd){
    case 'begin':active={branch:topic*2,example:false};show('ask',topic*3);break;
    case 'choose':
      if(i<9){active.branch=topic*2+(i-1)%3;show('answer',i)}
      else{active.example=true;show('last',i)}
      break;
    case 'more':show('more',active.branch+9);break;
    case 'review':active=null;iniciarRevisao();break;
    case 'finish':iniciarRevisao();break;
    case 'text':{
      prova.escuta=false;
      const en=$('#texto-en');en.hidden=!en.hidden;
      target.setAttribute('aria-expanded',String(!en.hidden));
      target.innerHTML=icon('book')+(en.hidden?'Ver texto':'Ocultar');break;
    }
    case 'pick':
      prova.opcao=i;
      prova.escuta=primeiraEscuta(prova);
      show('speak',i===desafios[prova.id][4]?null:21+prova.id);break;
    case 'hint':
      prova.dica=true;$('#hint').hidden=false;target.hidden=true;
      $('[data-cmd="rate:2"]').hidden=true;break;
    case 'rate':salvarTentativa(i);break;
    case 'next':{
      const proxima=proximo(historico,Date.now());
      const outra=proxima===topic?ordem[(ordem.indexOf(topic)+1)%3]:proxima;
      const hash='#'+temas[outra].id;
      if(location.hash===hash)route();else location.hash=hash;
      break;
    }
    case 'play':case 'slow':play(i,cmd==='slow');break;
    case 'pt':{
      const tr=$('#translation');
      tr.hidden=!tr.hidden;
      target.innerHTML=icon('translate')+(tr.hidden?'Traduzir':'Ocultar');
      target.setAttribute('aria-expanded',String(!tr.hidden));
      break;
    }
    case 'save':{
      if(favorites.has(i))favorites.delete(i);else favorites.add(i);
      write('frases',[...favorites]);
      target.outerHTML=flag(i);
      main.querySelector('[data-cmd="save:'+i+'"]').focus({preventScroll:true});
      if(location.hash==='#frases'&&!favorites.has(i))notice('Frase retirada. Para desfazer, toque em Guardar.');
      break;
    }
    case 'record':stop();recorder.gravar();break;
    case 'stop':recorder.parar();break;
    case 'listen':stop();recorder.ouvir();break;
  }
});
window.addEventListener('hashchange',route);
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
route();
