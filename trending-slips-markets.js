(function(root) {
  'use strict';
  // Original research combinations keyed to coverage of the matchup, not copied slips or wager counts.
  const leagues=new Set([
    'football/nfl','basketball/nba','baseball/mlb','hockey/nhl','football/college-football',
    'basketball/mens-college-basketball','basketball/womens-college-basketball','basketball/wnba',
    'baseball/college-baseball','baseball/college-softball'
  ]);
  const teamCode=x=>String(x??'').toUpperCase().trim();
  // Catalog entries are original research combinations, not copied slips or wager counts.
  function cleanCatalog(data){
    const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d));
    const validSource=x=>{
      try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password&&!!u.hostname;}catch{return false;}
    };
    const label=x=>typeof x==='string'&&x.trim().length>0&&x.length<=240;
    const validPick=s=>s&&[0,1].includes(s.row)&&(
      (s.kind===2&&s.line==='')||
      (s.kind===0&&typeof s.line==='string'&&/^[+-]?\d+(?:\.\d+)?$/.test(s.line))||
      (s.kind===1&&typeof s.line==='string'&&(s.row===0?/^O /:/^U /).test(s.line)&&/^[OU] \d+(?:\.\d+)?$/.test(s.line)));
    if(!validDay(data?.featuredOn)||!Array.isArray(data.features))throw Error('Invalid catalog');
    const features=data.features.slice(0,120).filter(f=>f&&leagues.has(f.league)&&typeof f.id==='string'&&/^\d{1,20}$/.test(f.id)&&validDay(f.day)&&
      typeof f.starts==='string'&&Number.isFinite(Date.parse(f.starts))&&Array.isArray(f.teams)&&f.teams.length===2&&
      f.teams.every(t=>typeof t==='string'&&/^[A-Z0-9&. -]{1,12}$/.test(t))&&f.teams[0]!==f.teams[1]&&label(f.title)&&label(f.context)&&
      Array.isArray(f.source)&&f.source.length===2&&label(f.source[0])&&validSource(f.source[1])&&
      Array.isArray(f.selections)&&f.selections.length>=2&&f.selections.length<=4&&f.selections.every(validPick)&&
      new Set(f.selections.map(x=>x.kind)).size===f.selections.length
    );
    return {featuredOn:data.featuredOn,features};
  }
  const isUpcoming=(feature,now)=>Date.parse(feature.starts)>now;
  function matchBoard(feature,data,marketBoard,now=Date.now()){
    if(!leagues.has(feature.league)||!isUpcoming(feature,now))return null;
    const event=data?.events?.find(event=>String(event.id)===feature.id);
    const competition=event?.competitions?.[0];
    if(!competition||competition.timeValid===false||Date.parse(event.date)!==Date.parse(feature.starts)||
      (event.status?.type?.state||competition.status?.type?.state)!=='pre'||
      event.status?.type?.completed||competition.status?.type?.completed)return null;
    const [away,home]=['away','home'].map(side=>teamCode(competition.competitors?.find(t=>t.homeAway===side)?.team?.abbreviation));
    if(away!==feature.teams[0]||home!==feature.teams[1])return null;
    const board=marketBoard(competition,feature.league);
    if(!board?.providerId)return null;
    return {event,competition,board,league:feature.league};
  }
  const validMarket=m=>m&&typeof m.name==='string'&&m.name.trim()&&typeof m.line==='string'&&
    Number.isInteger(m.price)&&Math.abs(m.price)>=100&&Math.abs(m.price)<=1000000;
  function preset(feature,result){
    const markets=feature.selections.map(s=>{
      const m=result.board.rows?.[s.row]?.markets?.[s.kind];
      return validMarket(m)&&m.line===s.line?m:null;
    });
    return markets.every(Boolean)?{...result,markets}:null;
  }
  function matchFeature(feature,data,marketBoard,now=Date.now()){
    const result=matchBoard(feature,data,marketBoard,now);
    return result?preset(feature,result):null;
  }
  const marketGroups=['Spread','Total','Moneyline'];
  function listedOptions(result){
    if(!result)return [];
    return [2,0,1].flatMap(kind=>[0,1].flatMap(row=>{
      const market=result.board.rows?.[row]?.markets?.[kind];
      return validMarket(market)?[{row,kind,market,providerId:result.board.providerId}]:[];
    }));
  }
  function recheckOption(result,option){
    if(!result||result.board.providerId!==option.providerId)return null;
    const m=result.board.rows?.[option.row]?.markets?.[option.kind];
    return validMarket(m)&&m.line===option.market.line&&m.name===option.market.name?{...result,markets:[m]}:null;
  }
  const displayName=m=>m.name.replace(/^.*? · (Over|Under) /,'$1 ');
  function mount({container,status,read,readCatalog,marketBoard,onReview,now=Date.now}){
    const doc=container.ownerDocument;
    const n=(tag,value,cls)=>{
      const el=doc.createElement(tag);
      if(value)el.textContent=value;
      if(cls)el.className=cls;
      return el;
    };
    let version=0;
    const stamp=t=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(t);
    function card(feature,listed,checkedAt,token,label){
      const el=n('article',null,'trending-card');
      const source=n('a',feature.source[0]);
      source.href=feature.source[1];source.target='_blank';source.rel='noopener noreferrer';
      const context=n('div',null,'trending-card-context');context.append(n('p',feature.context),source);
      el.append(n('span',label+' · Talked-about matchup','trending-badge'),n('h3',feature.title),
        n('p',stamp(Date.parse(feature.starts)),'trending-time'),context);
      const result=listed&&preset(feature,listed);
      const feedback=n('p',null,'trending-feedback');feedback.setAttribute('role','status');
      let busy=false;
      function bind(button,option=null){
        button.type='button';
        button.addEventListener('click',async()=>{
          if(busy)return;
          busy=true;button.disabled=true;feedback.textContent='Rechecking exact lines…';
          try{
            const current=matchBoard(feature,await read(feature.league,feature.day,{cache:'no-store',signal:AbortSignal.timeout(8000)}),marketBoard,now());
            if(token!==version||!el.isConnected)return;
            const verified=option?recheckOption(current,option):
              current&&current.board.providerId===listed.board.providerId&&preset(feature,current);
            if(!verified){feedback.textContent='A line is unavailable or has changed. Nothing was added.';return;}
            const message=onReview(verified,{single:!!option});
            if(message)feedback.textContent=message;
          }catch{if(token===version)feedback.textContent='Couldn’t verify the lines right now. Nothing was added.';}
          finally{busy=false;button.disabled=false;}
        });
      }
      if(result){
        const picks=n('ul'); result.markets.forEach(m=>picks.append(n('li',displayName(m))));
        const button=n('button','Review in Bet Slip');
        button.setAttribute('aria-label','Review in Bet Slip: '+feature.title);
        bind(button);
        el.append(picks,button);
      }else{
        el.append(n('p','The featured picks no longer match the listed lines. The prebuilt slip isn’t available to add.','trending-unavailable'));
      }
      const options=listedOptions(listed);
      if(options.length){
        const more=n('details',null,'trending-market-menu');
        more.append(n('summary','More game lines ('+options.length+')'));
        const hint=n('p','Add one line at a time. These are available game lines, not popularity rankings.','trending-time');
        more.append(hint);
        for(const kind of [2,0,1]){
          const group=options.filter(option=>option.kind===kind);
          if(!group.length)continue;
          const heading=kind===0?(feature.league==='hockey/nhl'?'Puck line':feature.league.startsWith('baseball/')?'Run line':'Spread'):marketGroups[kind];
          const wrap=n('div',null,'trending-market-options');
          for(const option of group){
            const button=n('button',displayName(option.market));
            button.setAttribute('aria-label','Add '+displayName(option.market)+' to Bet Slip: '+feature.title);
            bind(button,option);wrap.append(button);
          }
          more.append(n('h4',heading),wrap);
        }
        el.append(more,n('p','Lines checked '+stamp(checkedAt)+' · '+listed.board.provider+' via ESPN','trending-time'));
      }
      el.append(feedback);
      return el;
    }
    async function refresh(league,label){
      const token=++version;
      container.replaceChildren();
      status.textContent='Checking featured lines…';
      let catalog;
      try{catalog=cleanCatalog(await readCatalog());}
      catch{if(token===version){container.replaceChildren();status.textContent='Featured slips couldn’t load. Try Recheck featured lines, or browse Games.';}return;}
      if(token!==version)return;
      const {featuredOn,features}=catalog;
      const upcoming=features.filter(f=>f.league===league&&isUpcoming(f,now())).sort((a,b)=>Date.parse(a.starts)-Date.parse(b.starts)).slice(0,8);
      const empty='No upcoming featured slips for '+label+' right now. You can still browse its Games.';
      container.replaceChildren();
      if(!upcoming.length){status.textContent=empty;return;}
      const days=new Map([...new Set(upcoming.map(f=>f.day))].map(day=>[day,Promise.resolve().then(()=>read(league,day)).catch(()=>null)]));
      const verified=await Promise.all(upcoming.map(async f=>[f,matchBoard(f,await days.get(f.day),marketBoard,now())]));
      if(token!==version)return;
      const remaining=verified.filter(([f])=>isUpcoming(f,now()));
      const checkedAt=now();
      container.replaceChildren(...remaining.map(([f,result])=>card(f,result,checkedAt,token,label)));
      status.textContent=remaining.length?'Featured '+featuredOn+' · Listed lines are not confirmed sportsbook offers.':
        empty;
    }
    return {refresh};
  }
  const api={mount,matchFeature,matchBoard,listedOptions,recheckOption,isUpcoming,cleanCatalog};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.BGTrendingSlips=api;
})(globalThis);
