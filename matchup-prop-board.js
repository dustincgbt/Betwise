(function(root){
  "use strict";
  const normalize=s=>String(s||"").toLowerCase().normalize("NFKD").replace(/\p{Diacritic}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
  const preferred={football:"QB RB FB WR TE K P OL OT OG C G T DE DT NT DL EDGE LB OLB ILB MLB CB DB S FS SS LS",basketball:"PG SG G SF PF F C G-F F-C",baseball:"SP RP P C 1B 2B 3B SS LF CF RF OF DH IF DP UT",hockey:"C LW RW F D G"};
  const names={QB:"Quarterbacks",RB:"Running backs",FB:"Fullbacks",WR:"Wide receivers",TE:"Tight ends",K:"Kickers",P:"Pitchers or punters",PG:"Point guards",SG:"Shooting guards",G:"Guards",SF:"Small forwards",PF:"Power forwards",F:"Forwards",C:"Centers or catchers",LW:"Left wings",RW:"Right wings",D:"Defense",SP:"Starting pitchers",RP:"Relief pitchers",OF:"Outfielders",IF:"Infielders"};
  // Prefer the player's own lineup slot, then grouped positions. Never infer a
  // starter from alphabetical order, sportsbook coverage, or a special unit.
  const slots={WR:/^WR[1-9]?$/,K:/^(K|PK)$/,RB:/^(RB|HB)$/,P:/^(P|SP)$/,SP:/^(P|SP)$/,
    RP:/^(RP|CL)$/,OF:/^(LF|CF|RF|OF)$/,IF:/^(1B|2B|3B|SS|IF)$/,
    G:/^(G|PG|SG)$/,F:/^(F|SF|PF)$/,D:/^(D|LD|RD|DE|DT)$/,
    'G-F':/^(PG|SG|SF|PF|F|G)$/,'F-C':/^(PF|SF|F|C)$/,
    DE:/^(LDE|RDE|DE|EDGE)$/,DT:/^(LDT|RDT|DT|NT)$/,CB:/^(LCB|RCB|CB|NB)$/,
    LB:/^(LB|WLB|SLB|MLB|ILB|OLB)$/,OLB:/^(OLB|WLB|SLB)$/,ILB:/^(ILB|MLB)$/,
    OL:/^(LT|RT|LG|RG|C|OL)$/,OT:/^(LT|RT|OT)$/,OG:/^(LG|RG|OG)$/,
    T:/^(LT|RT|T)$/,S:/^(FS|SS|S)$/,DB:/^(CB|LCB|RCB|NB|FS|SS|S|DB)$/};
  function depthFor(data,teamId,league){
    if(!Array.isArray(data?.depthchart)||String(data?.team?.id)!==String(teamId))return new Map();
    const positions=new Map();
    for(const chart of data.depthchart){
      if(/power play|penalty kill|kick return|punt return/i.test(chart?.name||''))continue;
      for(const [raw,slot] of Object.entries(chart?.positions||{})){
        const key=raw.toUpperCase();
        if(['H','PR','KR'].includes(key)||!Array.isArray(slot?.athletes))continue;
        slot.athletes.forEach((p,i)=>{
          const id=String(p?.id||'');if(!/^\d{1,18}$/.test(id))return;
          const rank=Number.isInteger(p.rank)&&p.rank>0&&p.rank<25?p.rank:i+1;
          if(!positions.has(id))positions.set(id,[]);
          positions.get(id).push({key,rank});
        });
      }
    }
    return positions;
  }
  function depthInfo(map,id,position,league){
    const rows=(map.get(String(id))||[]).filter(row=>row.key===position||slots[position]?.test(row.key));
    if(!rows.length)return {};
    rows.sort((a,b)=>Number(b.key===position)-Number(a.key===position)||a.rank-b.rank||a.key.localeCompare(b.key));
    const {rank,key}=rows[0],label=league==='hockey/nhl'&&position!=='G'?'Line '+rank:
      league.startsWith('baseball/')&&['P','SP','RP'].includes(position)?'Chart #'+rank:
      rank===1?'Starter':rank===2?'1st backup':rank===3?'2nd backup':rank===4?'3rd backup':(rank-1)+'th backup';
    return {depthRank:rank,depthSlot:key,depthLabel:label};
  }
  const depthOrder=(a,b)=>(a.depthRank??99)-(b.depthRank??99)||
    (a.depthSlot||'').localeCompare(b.depthSlot||'')||a.name.localeCompare(b.name);
  const depths=new Map();
  function getDepth(league,id){
    if(!/^[a-z-]+\/[a-z-]+$/.test(league)||!/^\d{1,18}$/.test(String(id)))return Promise.resolve(null);
    const key=league+'/'+id,now=Date.now();if(depths.get(key)?.until>now)return depths.get(key).job;
    if(depths.size>=40)depths.delete(depths.keys().next().value);
    const job=fetch('/api/depth/'+key,{signal:AbortSignal.timeout(7500)}).then(r=>r.ok?r.json():null).catch(()=>null);
    depths.set(key,{until:now+600000,job});return job;
  }
  function applyDepth(players,depth,team,league){
    const map=depthFor(depth,team,league);
    return players.map(p=>({...p,...depthInfo(map,p.id,p.position,league)}));
  }
  function roster(data,team){
    const raw=(data?.athletes||data?.team?.athletes||[]);
    if(!Array.isArray(raw))return [];
    const rows=raw.flatMap(a=>Array.isArray(a?.items)?a.items:[a]).map(a=>a?.athlete||a);
    const result=new Map();
    for(const a of rows){
      const id=String(a?.id||""),name=a?.displayName||a?.fullName;
      if(!/^\d{1,18}$/.test(id)||typeof name!=="string"||!name.trim())continue;
      const p=String(a.position?.abbreviation||"").toUpperCase().trim();
      const position=/^[A-Z0-9-]{1,7}$/.test(p)?(p==="HB"?"RB":p==="PK"?"K":p):"Other";
      if(!result.has(id))result.set(id,{id,name,position,teamId:String(team.id),team:team.abbreviation||team.shortDisplayName||team.displayName||""});
    }
    return [...result.values()];
  }
  function firstInitial(s){const [first,...rest]=normalize(s).split(" ");return first&&rest.length?first[0]+" "+rest.join(" "):"";}
  function identify(label,players){
    const exact=players.filter(p=>normalize(p.name)===normalize(label));
    if(exact.length)return exact.length===1?exact[0]:null;
    const dropSuffix=s=>normalize(s).replace(/ (?:jr|sr|i{2,3}|iv|v)$/,"");
    const base=dropSuffix(label);
    const suffix=base.includes(" ")?players.filter(p=>dropSuffix(p.name)===base):[];
    if(suffix.length)return suffix.length===1?suffix[0]:null;
    const alias=firstInitial(label);
    const partial=alias?players.filter(p=>firstInitial(p.name)===alias):[];
    return partial.length===1?partial[0]:null;
  }
  function tabs(players,offers,league){
    const group=new Set([...players.map(p=>p.position),...offers.map(o=>identify(o.player,players)?.position||"Other")]);
    const order=(preferred[String(league).split("/")[0]]||"").split(" ");
    const number=x=>x==="Other"?1000:order.includes(x)?order.indexOf(x):999;
    return [...group].sort((a,b)=>number(a)-number(b)||a.localeCompare(b));
  }
  function tabName(position,league){
    if(position==="C")return league.startsWith("baseball/")?"Catchers":"Centers";
    if(position==="G"&&league==="hockey/nhl")return "Goaltenders";
    if(position==="P")return league.startsWith("baseball/")?"Pitchers":"Punters";
    return names[position]||position;
  }
  function cards(offers,players,position){
    const group=new Map();
    for(const o of offers){
      const p=identify(o.player,players),pos=p?.position||"Other";
      if(position!=="All"&&position!==pos)continue;
      const key=JSON.stringify([p?.teamId||"",p?.id||normalize(o.player),o.market,o.line,o.book||""]);
      if(!group.has(key))group.set(key,{name:p?.name||o.player,team:p?.team||"",teamId:p?.teamId||"",playerId:p?.id||"",position:pos,market:o.market,line:o.line,book:o.book||"",offers:[]});
      const choices=group.get(key).offers;
      if(!choices.some(x=>x.side===o.side))choices.push(o);
    }
    return [...group.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.market.localeCompare(b.market)||a.line-b.line)
      .map(x=>({...x,offers:x.offers.sort((a,b)=>a.side==="Over"?-1:b.side==="Over"?1:0)}));
  }
  function teamView(offers,players,teamId,position,league){
    const team=players.filter(p=>p.teamId===String(teamId));
    const marketsByPlayer=new Map();
    let unassigned=0;
    for(const market of cards(offers,players,"All")){
      if(!market.teamId){unassigned+=market.offers.length;continue;}
      if(market.teamId!==String(teamId))continue;
      if(!marketsByPlayer.has(market.playerId))marketsByPlayer.set(market.playerId,[]);
      marketsByPlayer.get(market.playerId).push(market);
    }
    const positions=tabs(team,[],league).map(key=>({
      key, priced:team.filter(p=>p.position===key&&marketsByPlayer.has(p.id)).length
    }));
    const rows=team.filter(p=>p.position===position)
      .map(p=>({...p,markets:marketsByPlayer.get(p.id)||[]}))
      .sort(depthOrder);
    return {positions,rows,unassigned};
  }
  const nflPositionRoutes=Object.freeze({QB:"nfl-quarterbacks",RB:"nfl-skill",WR:"nfl-skill",TE:"nfl-skill",K:"nfl-kickers"});
  function nflRoute(position){return Object.hasOwn(nflPositionRoutes,position)?nflPositionRoutes[position]:"";}
  // One shared request per profile, even when the warmup and a click ask together.
  function earlyFeed(fetchProfile,{now=Date.now, gap=6100, ttl=75000, maxInFlight=2, schedule=setTimeout}={}){
    const jobs=new Map(), local=new Map(), queue=[];
    let active=0, nextStart=0, waiting=false;
    function pump(){
      if(active>=maxInFlight||waiting||!queue.length)return;
      const delay=nextStart-now();
      if(delay>0){waiting=true;schedule(()=>{waiting=false;pump();},delay);return;}
      const job=queue.shift();active++;nextStart=now()+gap;
      Promise.resolve().then(()=>fetchProfile(job.profile)).then(value=>{
        if(value?.r?.ok&&Array.isArray(value.data?.rows))local.set(job.profile,{value,until:now()+ttl});
        job.resolve(value);
      },job.reject).finally(()=>{jobs.delete(job.profile);active--;pump();});
      pump();
    }
    function get(profile,{priority=false,force=false}={}){
      const running=jobs.get(profile);
      if(running){
        const i=queue.indexOf(running);
        if(priority&&i>0){queue.splice(i,1);queue.unshift(running);}
        return running.promise;
      }
      const cached=local.get(profile);
      if(!force&&cached?.until>now())return Promise.resolve(cached.value);
      const job={profile};
      job.promise=new Promise((resolve,reject)=>Object.assign(job,{resolve,reject}));
      jobs.set(profile,job);
      if(priority)queue.unshift(job);else queue.push(job);
      pump();return job.promise;
    }
    return {get};
  }
  const freshMs=90000, displayMs=10*60000;
  function snapshotStore(storage,now=Date.now){
    const key="bg-prop-snapshots-v1";
    let data={};
    try{data=JSON.parse(storage?.getItem(key)||"{}")||{};}catch{}
    const recent=(v,t)=>Number.isFinite(v?.at)&&v.at<=t&&t-v.at<=displayMs&&Array.isArray(v.rows);
    function get(id){
      const v=Object.hasOwn(data,id)?data[id]:null,t=now();
      return recent(v,t)?{at:v.at,rows:v.rows,fresh:t-v.at<freshMs&&v.rows.some(r=>r.until>t)}:null;
    }
    function set(id,at,rows){
      if(!Number.isFinite(at)||!Array.isArray(rows)||!rows.length)return;
      const t=now();
      data=Object.fromEntries(Object.entries({...data,[id]:{at,rows:rows.slice(0,850)}})
        .filter(([,v])=>recent(v,t)).sort((a,b)=>b[1].at-a[1].at).slice(0,8));
      try{storage?.setItem(key,JSON.stringify(data));}catch{}
    }
    function clear(id){
      delete data[id];
      try{storage?.setItem(key,JSON.stringify(data));}catch{}
    }
    return {get,set,clear};
  }
  const propMarkets={
    "Passing yards":["passingyards","passyards"],
    "Passing touchdowns":["passingtouchdowns","passtds","passingtds"],
    "Completions":["passingcompletions","completions"],
    "Passing attempts":["passattempts","passingattempts"],
    "Interceptions thrown":["interceptionsthrown","passinginterceptions","interceptions"],
    "Rushing yards":["rushingyards","rushyards"],
    "Rushing attempts":["rushingattempts","rushattempts","rushingcarries"],
    "Receiving yards":["receivingyards","recyards"],
    "Receptions":["receptions"],
    "Field goals made":["fieldgoalsmade"],
    "Extra points made":["extrapointsmade"],
    "Kicking points":["kickingpoints","totalkickingpoints"]
  };
  const perPosition={
    QB:["Passing yards","Passing touchdowns","Completions","Passing attempts","Interceptions thrown","Rushing yards"],
    RB:["Rushing yards","Rushing attempts","Receiving yards","Receptions"],
    WR:["Rushing yards","Rushing attempts","Receiving yards","Receptions"],
    TE:["Receiving yards","Receptions"],
    K:["Field goals made","Extra points made","Kicking points"]
  };
  function forecastMarket(position,...fields){
    const pos=String(position||"").toUpperCase();
    const allow=perPosition[pos==="PK"?"K":pos==="HB"?"RB":pos]||[];
    const tokens=fields.map(x=>normalize(x).replace(/ /g,""));
    return allow.find(label=>propMarkets[label].some(alias=>tokens.includes(alias)))||null;
  }
  function closestMarkets(marketRows,{market,target,now=Date.now(),maxLines=3}){
    if(typeof market!=="string"||!market||!Number.isFinite(target)||!Number.isInteger(maxLines)||maxLines<=0)return [];
    const matches=marketRows.filter(r=>r.market.toLowerCase()===market.toLowerCase()&&Number.isFinite(r.line))
      .map(r=>({...r,offers:r.offers.filter(o=>(o.offer?.until||o.until)>now)})).filter(r=>r.offers.length)
      .map(r=>({...r,delta:Math.round((r.line-target)*10000)/10000}))
      .sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta)||a.line-b.line||a.book.localeCompare(b.book));
    const lines=new Set();
    for(const r of matches){lines.add(r.line);if(lines.size===maxLines)break;}
    return matches.filter(r=>lines.has(r.line));
  }
  function marketGroups(rows,position){
    const map=new Map();
    for(const player of rows){
      const unique=new Map();
      for(const market of player.markets){
        const key=market.market.trim().toLowerCase();
        if(!key)continue;
        if(!map.has(key))map.set(key,{key,title:market.market,players:[]});
        if(!unique.has(key))unique.set(key,[]);
        unique.get(key).push(market);
      }
      for(const [key,markets] of unique)map.get(key).players.push({...player,markets});
    }
    const preferred=(perPosition[position]||[]).map(x=>x.toLowerCase());
    if(position==="RB")preferred.splice(2,0,"anytime touchdown scorer","total touchdowns");
    if(position==="WR"||position==="TE")preferred.unshift("receiving yards","receptions","anytime touchdown scorer","total touchdowns");
    const order=key=>preferred.includes(key)?preferred.indexOf(key):preferred.length;
    return [...map.values()].sort((a,b)=>order(a.key)-order(b.key)||a.title.localeCompare(b.title));
  }
  function distinctSelections(markets,now){
    const map=new Map();
    for(const m of markets){
      const key=JSON.stringify([m.market,m.line]);
      if(!map.has(key))map.set(key,{...m,offers:[]});
      const group=map.get(key);
      for(const o of m.offers){
        const index=group.offers.findIndex(x=>x.side===o.side);
        const score=x=>(x.offer?.until||x.until)>now?(x.offer?2:1):0;
        if(index<0)group.offers.push(o);
        else if(score(o)>score(group.offers[index]))group.offers[index]=o;
      }
    }
    return [...map.values()];
  }
  function playerLineBadge(markets,{now=Date.now(),pregame=true,supported=false,checking=false,confirmed=false}={}){
    if(!pregame)return {kind:"closed",label:"Pregame lines closed"};
    const names=new Set();
    let lastSeen=false;
    for(const row of markets||[]){
      const name=normalize(row.market);
      if(!name||!Array.isArray(row.offers)||!row.offers.length)continue;
      lastSeen=true;
      if(row.offers.some(o=>(o.offer?.until||o.until)>now))names.add(name);
    }
    const count=names.size;
    if(count)return {kind:"listed",label:count+(count===1?" market":" markets")};
    if(!supported)return {kind:"unsupported",label:"Lines not covered"};
    if(lastSeen)return {kind:"last-seen",label:"Last seen · read-only"};
    if(checking)return {kind:"checking",label:"Checking…"};
    if(confirmed)return {kind:"not-posted",label:"No line posted"};
    return {kind:"unavailable",label:"Lines unavailable"};
  }
  const api={playerLineBadge,roster,depthFor,depthInfo,depthOrder,getDepth,applyDepth,identify,tabs,tabName,cards,teamView,nflRoute,earlyFeed,snapshotStore,freshMs,displayMs,forecastMarket,closestMarkets,marketGroups,distinctSelections};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.BGMatchupPropBoard=api;
})(globalThis);
