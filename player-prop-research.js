(function(root){
  'use strict';
  const clean=x=>String(x??'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
  const aliases={shotsongoal:['shots','shotsongoal','sog'],freethrowsmade:['freethrowsmade','ftm']};
  const completed=event=>event?.status?.type?.completed===true||/^[WLT]$/i.test(event?.gameResult||'');
  function column(data,player,market,board=root.BGMatchupPropBoard){
    const key=clean(market), targets=aliases[key]||[key];
    const hits=(data?.labels||[]).flatMap((code,i)=>{
      const fields=[data.names?.[i],data.displayNames?.[i],code];
      const exact=fields.slice(0,2).some(x=>targets.includes(clean(x)));
      const nfl=clean(board?.forecastMarket?.(player.position,...fields))===key;
      return key&&(exact||nfl)?[i]:[];
    });
    return hits.length===1?hits[0]:-1;
  }
  function makeFreeThrowsColumn(data,rows){
    const names=data?.names||[];
    if(names.includes('freeThrowsMade'))return {data,rows};
    const i=names.indexOf('freeThrowsMade-freeThrowsAttempted');
    if(i<0||names.lastIndexOf('freeThrowsMade-freeThrowsAttempted')!==i)return {data,rows};
    function at(values,value){const out=[...values];out[i]=value;return out}
    const normalized={...data,labels:at(data.labels||[],'FTM'),names:at(names,'freeThrowsMade'),displayNames:at(data.displayNames||[],'Free Throws Made')};
    return {data:normalized,rows:rows.map(row=>{
      const paired=typeof row.stats[i]==='string'?row.stats[i].trim().match(/^(\d{1,3})\s*[-–]\s*(\d{1,3})$/):null;
      const made=paired&&+paired[1]<=+paired[2]?+paired[1]:null;
      return {...row,stats:at(row.stats,made)};
    })};
  }
  function workloadColumn(data,position,league){
    const slot=String(position||'').toUpperCase();
    let aliases,label;
    if(league==='football/nfl'&&slot==='QB'){aliases=['passingattempts','passattempts'];label='pass attempts';}
    else if(league==='football/nfl'&&['RB','HB','FB'].includes(slot)){aliases=['rushingattempts','rushattempts','carries'];label='carries';}
    else if(league==='football/nfl'&&['WR','TE'].includes(slot)){aliases=['receivingtargets','targets'];label='targets';}
    else if(league==='basketball/nba'){aliases=['minutes','minutesplayed'];label='minutes';}
    else return null;
    const found=(data?.names||[]).flatMap((name,i)=>aliases.includes(clean(name))?[i]:[]);
    return found.length===1?{index:found[0],label}:null;
  }
  function grade(rows,line,side){
    if(!Number.isFinite(line)||!['Over','Under'].includes(side))return null;
    let hit=0,miss=0,push=0;
    for(const {value} of rows){
      if(!Number.isFinite(value))continue;
      if(value===line)push++;else if(side==='Over'?value>line:value<line)hit++;else miss++;
    }
    return {hit,miss,push};
  }
  function mount(host,game,player,market){
    const doc=host.ownerDocument, make=(name,value)=>{const el=doc.createElement(name);if(value)el.textContent=value;return el;};
    const priced=market&&Number.isFinite(market.line);
    const details=make('details'),summary=make('summary',priced?'Research '+market.market+' '+market.line:'Research '+player.name),body=make('div');
    details.className='bg-prop-research';body.setAttribute('aria-live','polite');details.append(summary,body);host.append(details);
    const key=[game.league,game.id,player.id,market?.market,market?.line].join('|');
    details.open=open.has(key);
    let version=0;
    async function show(){
      const current=++version;
      if(!details.open)return;
      body.replaceChildren(make('p','Checking ESPN history and injury report…'));
      const league=game.league, teamId=encodeURIComponent(player.teamId), playerId=encodeURIComponent(player.id);
      const [rawLog,report]=await Promise.all([
        get('https://site.web.api.espn.com/apis/common/v3/sports/'+league+'/athletes/'+playerId+'/gamelog'),
        get('https://site.api.espn.com/apis/site/v2/sports/'+league+'/injuries?team='+teamId)
      ]);
      if(!details.isConnected||!details.open||current!==version)return;
      body.replaceChildren();
      const cutoff=Math.min(Date.now(),Date.parse(game.startsAt)||Infinity);
      const {data,rows:all}=makeFreeThrowsColumn(rawLog,rawLog?root.BGPlayerForecast.games(rawLog,cutoff):[]);
      const history=make('div');
      function renderHistory(idx,name){
        history.replaceChildren();
        const recent=idx<0?[]:root.BGLineLab.stats(root.BGLineLab.samples(all,idx),{window:5}).rows;
        if(recent.length){
          history.append(make('p',name+' · Last '+recent.length+' logged values: '+recent.map(x=>x.value+(x.opponent?' vs '+x.opponent:'')).join(' · ')));
          if(priced)for(const side of new Set(market.offers.map(o=>o.side))){
            const score=grade(recent,market.line,side);if(!score)continue;
            history.append(make('p','Listed '+side+' '+market.line+': '+score.hit+' hit · '+score.miss+' missed'+(score.push?' · '+score.push+' landed exactly (possible push)':'')));
          }
          if(recent.length<5)history.append(make('p','Only '+recent.length+' comparable values in the last five completed games. Unlisted stats aren’t zero.'));
          const projected=root.BGPlayerForecast.stat(all.filter(x=>completed(x.event)),idx);
          if(projected)history.append(make('p','Model estimate: '+projected.prediction.toFixed(1)+' if playing'+
            (projected.error===null?'':' · average historical miss '+projected.error.toFixed(1))+'. Not a sportsbook line.'));
        }else history.append(make('p',!data?'ESPN game logs unavailable.':idx<0?(priced?'No comparable game-log stat for this exact market.':'No comparable game-log stats listed.'):'No completed games with a listed value in the last five.'));
        const work=workloadColumn(data,player.position,league);
        if(work&&work.index!==idx){
          const workload=root.BGLineLab.stats(root.BGLineLab.samples(all,work.index),{window:5}).rows;
          if(workload.length)history.append(make('p','Recent workload: '+workload.map(w=>w.value).join(' · ')+' '+work.label+' (newest first).'));
        }
      }
      if(priced)renderHistory(column(data,player,market.market),market.market);
      else{
        body.append(make('p','No listed line for this player right now. Game history and model estimates are still available.'));
        const available=data?root.BGLineLab.choices(data,all):[];
        if(available.length){
          const label=make('label','Statistic '),select=make('select');
          for(const choice of available){const option=make('option',choice.label);option.value=choice.id;select.append(option);}
          select.addEventListener('change',()=>{const choice=available.find(x=>x.id===select.value);if(choice)renderHistory(Number(choice.id),choice.label);});
          label.append(select);body.append(label);renderHistory(Number(available[0].id),available[0].label);
        }else renderHistory(-1,'');
      }
      body.append(history);
      const reported=root.BGTeamInjuries.teamRows(report,player.teamId);
      const matching=reported?.filter(x=>clean(x.name)===clean(player.name))||[];
      const status=matching.length===1?matching[0]:null;
      body.append(make('p',status?'ESPN report: '+status.status+(status.reason?' · '+status.reason:'')+(status.estimate?' · Est. return '+status.estimate:''):reported===null?'ESPN injury report unavailable. Availability unconfirmed.':'No matching ESPN injury entry. Availability unconfirmed.'));
      if(priced)body.append(make('p','This applies the displayed threshold to past games. It’s not a record of past picks or a forecast.'));
    }
    details.addEventListener('toggle',()=>{if(details.isConnected){if(details.open){open.add(key);if(open.size>25)open.delete(open.values().next().value);show();}else{open.delete(key);version++;}}});
    if(details.open)queueMicrotask(()=>{if(details.isConnected&&!version)show();});
  }
  const open=new Set(),cache=new Map();
  function get(url){
    const now=Date.now(),prior=cache.get(url);if(prior&&now<prior.until)return prior.promise;
    if(cache.size>=80)cache.delete(cache.keys().next().value);
    const cur={until:now+300000};
    cur.promise=fetch(url,{signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)throw Error(r.status);return r.json();}).catch(()=>{cur.until=Date.now()+30000;return null;});
    cache.set(url,cur);return cur.promise;
  }
  const api={mount,column,grade,workloadColumn,makeFreeThrowsColumn};if(typeof module==='object'&&module.exports)module.exports=api;else root.BGPropResearch=api;
})(globalThis);
