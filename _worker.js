// Same-origin bridge: the ESPN depth chart endpoint does not send CORS headers.
const leagues=new Set(['football/nfl','football/college-football','basketball/nba','basketball/wnba','basketball/mens-college-basketball','basketball/womens-college-basketball','hockey/nhl','baseball/mlb','baseball/college-baseball','baseball/college-softball']);
const json=(value,status=200,age=0)=>Response.json(value,{status,headers:{'Cache-Control':age?'public, max-age='+age:'no-store','X-Content-Type-Options':'nosniff'}});
export default {async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname.startsWith('/api/metrics/')){
    const empty=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
    const event=url.pathname.slice('/api/metrics/'.length);
    if(url.origin!=='https://bettergamblers.com'||!['slip-built','draftkings','pikkit'].includes(event))return empty(404);
    if(request.method!=='POST')return empty(405);
    const site=request.headers.get('Sec-Fetch-Site');
    const length=request.headers.get('Content-Length');
    // The edge may expose an empty POST as a stream. Never read the body.
    if(request.headers.get('Origin')!==url.origin||(site&&site!=='same-origin')||
       request.headers.get('X-BG-Metric')!==event||url.search||(length&&length!=='0'))return empty(403);
    if(!env.SLIP_METRICS)return empty(503);
    try{
      if(event==='slip-built'){
        await env.SLIP_METRICS.prepare("INSERT INTO slip_build_counts(utc_day,total) VALUES(date('now'),1) ON CONFLICT(utc_day) DO UPDATE SET total=total+1").run();
      }else{
        await env.SLIP_METRICS.prepare("INSERT INTO slip_destination_counts(utc_day,destination,total) VALUES(date('now'),?,1) ON CONFLICT(utc_day,destination) DO UPDATE SET total=total+1").bind(event).run();
      }
      return empty(204);
    }catch{return empty(503);}
  }
  if(!url.pathname.startsWith('/api/depth/'))return env.ASSETS.fetch(request);
  const m=/^\/api\/depth\/([a-z-]+\/[a-z-]+)\/(\d{1,18})$/.exec(url.pathname);
  if(request.method!=='GET')return json({depthchart:[]},405);
  if(!m||!leagues.has(m[1]))return json({depthchart:[]},404);
  try{
    const key=new Request(url.origin+url.pathname);
    const cached=await caches.default.match(key);if(cached)return cached;
    const src=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+m[1]+'/teams/'+m[2]+'/depthcharts',{signal:AbortSignal.timeout(5500),headers:{Accept:'application/json'}});
    if(!src.ok)return json({depthchart:[]},src.status===404?404:503);
    const d=await src.json();
    if(!Array.isArray(d.depthchart)||String(d.team?.id)!==m[2])return json({depthchart:[]},404);
    const depthchart=d.depthchart.slice(0,14).map(c=>({name:String(c.name||'').slice(0,60),positions:Object.fromEntries(
      Object.entries(c.positions||{}).filter(([k])=>/^[a-z0-9-]{1,10}$/i.test(k)).slice(0,60).map(([k,v])=>[k,{athletes:(Array.isArray(v?.athletes)?v.athletes:[]).slice(0,24).map(a=>({id:String(a?.id||''),rank:a?.rank})).filter(a=>/^\d{1,18}$/.test(a.id))}])
    )}));
    const response=json({depthchart,team:{id:m[2]},timestamp:d.timestamp},200,1800);
    ctx.waitUntil(caches.default.put(key,response.clone()).catch(()=>{}));
    return response;
  }catch{return json({depthchart:[]},503);}
}};
