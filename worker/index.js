function enviar(request,arquivo) {
  const [tipo,dados] = arquivo;
  const binario = atob(dados);
  const tamanho = binario.length;
  const headers = new Headers({
    'Content-Type':tipo,
    'X-Content-Type-Options':'nosniff',
    'Cache-Control':tipo.startsWith('text/')?'private, no-cache':'private, max-age=3600',
    'Referrer-Policy':'no-referrer',
    'Permissions-Policy':'microphone=(self), camera=(), geolocation=()',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'"
  });
  let inicio=0, fim=tamanho-1, status=200;
  if(tipo==='audio/mpeg'){
    headers.set('Accept-Ranges','bytes');
    const intervalo=request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/);
    if(intervalo){
      inicio=Number(intervalo[1]);
      if(intervalo[2])fim=Math.min(fim,Number(intervalo[2]));
      if(inicio>fim)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+tamanho}});
      headers.set('Content-Range','bytes '+inicio+'-'+fim+'/'+tamanho);
      status=206;
    }
  }
  const corpo=new Uint8Array(fim-inicio+1);
  for(let i=0;i<corpo.length;i++)corpo[i]=binario.charCodeAt(i+inicio);
  headers.set('Content-Length',String(corpo.length));
  return new Response(request.method==='HEAD'?null:corpo,{status,headers});
}
async function apiPrivada(request, env, url) {
  const id = request.headers.get('oai-authenticated-user-id') ?? '';
  if (!/^[^\s,]+$/.test(id)) return erroApi(401, 'Entre para acessar sua conta.');
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('origin') !== url.origin) {
    return erroApi(403, 'Abra o Teacher Charles para continuar.');
  }
  switch (url.pathname) {
    case '/api/conta': return apiConta(request, env, id);
    case '/api/pratica': return apiServico(request, env, id, servicoProfessor);
    case '/api/transcricao': return apiTranscricao(request, env, id, url);
    case '/api/pronuncia': return apiServico(request, env, id, servicoPronuncia, configurarPronuncia(env, url));
    default: return erroApi(404, 'Esta ação não está disponível.');
  }
}

async function enviarApi(request, env, url) {
  let resposta;
  try {
    resposta = await apiPrivada(request, env, url);
  } catch {
    resposta = erroApi(503, 'Não foi possível acessar o serviço. Tente de novo.');
  }
  const headers = new Headers(resposta.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(resposta.body, { status: resposta.status, headers });
}

export default {
  async fetch(request, env){
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === '/api' || pathname.startsWith('/api/')) return enviarApi(request, env, url);
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
    const entrada=arquivos[pathname==='/'?'/index.html':pathname];
    return entrada?enviar(request,entrada):new Response('Página não encontrada.',{status:404});
  }
};
