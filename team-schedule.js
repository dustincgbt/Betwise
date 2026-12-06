(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./game-days.js'));
  else root.BGTeamSchedule=factory(root.BGGameDays);
})(globalThis,function(days){
  'use strict';
  const monthFormat=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric'});
  const dayFormat=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric'});
  const timeFormat=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  const validMonth=month=>typeof month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&days.parse(month+'-01');
  function shiftMonth(month,delta){
    const date=validMonth(month);if(!date)return '';
    date.setMonth(date.getMonth()+delta);return days.dayKey(date).slice(0,7);
  }
  function monthDays(month){
    if(!validMonth(month))return [];
    const out=[];
    for(let date=month+'-01';date.startsWith(month);date=days.shift(date,1))out.push(date);
    return out;
  }
  function games(boards,{month='',teamId='',exactDates=null}={}){
    const found=new Map();
    const rank={pre:0,in:1,post:2};
    for(const board of boards)for(const event of board?.events||[]){
      const c=event.competitions?.[0], id=event.id;
      const home=c?.competitors?.find(x=>x.homeAway==='home'),away=c?.competitors?.find(x=>x.homeAway==='away');
      const name=side=>side?.team?.displayName||side?.team?.shortDisplayName||side?.team?.name;
      if(!id||!name(home)||!name(away)||!Number.isFinite(Date.parse(event.date)))continue;
      if(teamId&&![home,away].some(side=>String(side.team?.id??side.id)===String(teamId)))continue;
      const date=event.timeValid===false&&days.parse(String(event.date).slice(0,10))?String(event.date).slice(0,10):days.eventDay(event);
      if((month&&!date.startsWith(month))||(exactDates&&!exactDates.has(date)))continue;
      const status=c.status?.type||event.status?.type||{}, state=status.state;
      const candidate={id,date,when:event.date,timeValid:c.timeValid!==false&&event.timeValid!==false,home:name(home),away:name(away),
        state,status:status.shortDetail||status.description||'',neutral:c.neutralSite===true,
        homeScore:home.score?.displayValue??home.score?.value??home.score,
        awayScore:away.score?.displayValue??away.score?.value??away.score,
        phase:event.seasonType?.name||event.season?.type?.name||board?.requestedSeason?.name||'',
        venue:c.venue?.fullName||''};
      if(!found.has(String(id))||(rank[state]??-1)>(rank[found.get(String(id)).state]??-1))found.set(String(id),candidate);
    }
    return [...found.values()].sort((a,b)=>a.date.localeCompare(b.date)||Date.parse(a.when)-Date.parse(b.when)||a.away.localeCompare(b.away));
  }
  async function teamSeason(read,league,id,season){
    const url=league+'/teams/'+encodeURIComponent(id)+'/schedule', first=await read(url+(season?'?season='+season:'')), picked=first.requestedSeason;
    if(!Array.isArray(first.events)||String(first.team?.id)!==String(id))throw Error('No team schedule');
    let year=Number(season||picked?.year||first.season?.year), partial=false;
    if(season&&first.events.length&&String(picked?.year??first.season?.year)!==String(season))throw Error('Wrong season');
    const boards=[first], type=Number(picked?.type);
    if(year){
      // ESPN serves some leagues by phase, while some return multiple phases in the same response.
      await Promise.all([2,1,3].filter(n=>n!==type).map(async n=>{
        try{
          const data=await read(url+'?season='+year+'&seasontype='+n);
          if(!Array.isArray(data.events)||String(data.team?.id)!==String(id))throw Error('Wrong team');
          if(data.events.length&&Number(data.requestedSeason?.year)!==year)return;
          if(data.events.length&&Number(data.requestedSeason?.type)!==n)return;
          boards.push(data);
        } catch(e){partial=true}
      }));
    }
    boards.sort((a,b)=>({2:0,1:1,3:2}[a.requestedSeason?.type]??3)-({2:0,1:1,3:2}[b.requestedSeason?.type]??3));
    return {rows:games(boards,{teamId:id}),label:picked?.displayName||String(year||''),partial};
  }
  async function mapLimited(values,n,fn){
    let cursor=0;
    await Promise.all(Array.from({length:Math.min(n,values.length)},async()=>{while(cursor<values.length)await fn(values[cursor++]);}));
  }
  async function leagueMonth(read,league,month,teamId='',signal){
    const calendar=monthDays(month);if(!calendar.length)return {rows:[],partial:false};
    const football=league==='football/college-football';
    const groups=football?['80','81']:[league.endsWith('college-basketball')?'50':''];
    const conferences=['1','4','5','8','9','12','15','17','18','37','151'];
    const boards=[];let partial=false;
    const readBoard=async(date,group)=>{
      const result=await read(league+'/scoreboard?limit=1000&dates='+date.replaceAll('-','')+(group?'&groups='+group:''));
      if(!Array.isArray(result.events))throw Error('No scoreboard');
      return result;
    };
    const cap=(board,group)=>board.events.length>=(football&&(group==='80'||group==='81')?25:1000);
    const fallback=new Set();
    await Promise.all(groups.map(async group=>{
      try{
        const board=await readBoard(month,group);boards.push(board);
        if(cap(board,group))fallback.add(group);
      }catch(e){fallback.add(group)}
    }));
    // ESPN groups by its own dates; adjacent boards keep late games at month edges from dropping out.
    const edge=[days.shift(calendar[0],-1),days.shift(calendar.at(-1),1)];
    const daily=groups.flatMap(group=>[...(fallback.has(group)?calendar:[]),...edge].map(date=>[date,group]));
    await mapLimited(daily,5,async([date,group])=>{
      if(signal?.aborted)return;
      try{
        const board=await readBoard(date,group);boards.push(board);
        if(cap(board,group)&&group==='80'){
          // The FBS aggregate can truncate at 25 on busy Saturdays. Include individual FBS conferences.
          for(const sub of conferences){
            if(signal?.aborted)return;
            try{boards.push(await readBoard(date,sub))}catch(e){partial=true}
          }
        }else if(cap(board,group))partial=true;
      }catch(e){partial=true}
    });
    return {rows:games(boards,{month,teamId}),partial};
  }
  function mount({panel,scope,season,month,monthControls,seasonControls,prev,next,heading,status,list,more,get,base,context}){
    let controller, token=0, rows=[], shown=0, group='';
    const cache=new Map(),ttl=5*60*1000;
    const make=(tag,text,cls)=>{const el=panel.ownerDocument.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el};
    const validScore=value=>typeof value==='number'?Number.isFinite(value):typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value);
    function append(){
      for(const row of rows.slice(shown,shown+60)){
        const date=days.parse(row.date);
        if(row.date!==group){group=row.date;list.append(make('h4',dayFormat.format(date),'schedule-day'));}
        const card=make('article','','schedule-game');
        const name=make('strong',row.away+(row.neutral?' vs. ':' @ ')+row.home);
        const result=(row.state==='post'||row.state==='in')&&validScore(row.awayScore)&&validScore(row.homeScore)?row.awayScore+'–'+row.homeScore:'';
        const when=row.state==='pre'&&!/postpon|cancel|suspend/i.test(row.status)
          ? row.timeValid?timeFormat.format(new Date(row.when)):'Time TBD'
          : row.status;
        const meta=[result,when,row.venue,row.phase].filter(Boolean).join(' · ');
        card.append(name);if(meta)card.append(make('div',meta,'schedule-game-meta'));list.append(card);
      }
      shown=Math.min(shown+60,rows.length);more.hidden=shown>=rows.length;
    }
    function close(){
      token++;controller?.abort();panel.hidden=true;list.replaceChildren();more.hidden=true;status.textContent='';
    }
    function start(){
      scope.value='team';season.value='';month.value=days.dayKey(new Date()).slice(0,7);panel.hidden=false;return load();
    }
    async function load(){
      controller?.abort();
      const abort=controller=new AbortController(),version=++token,ctx=context();
      if(panel.hidden||!ctx.id)return;
      const read=async path=>{
        if(abort.signal.aborted)throw Error('Closed');
        const time=Date.now(), previous=cache.get(path);
        if(previous?.until>time)return previous.data;
        const data=await get(base+path,{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(8500)])});
        if(cache.size>=200)cache.delete(cache.keys().next().value);
        cache.set(path,{data,until:time+ttl});return data;
      };
      let byTeam=scope.value==='team',fallback=byTeam&&ctx.league.endsWith('college-softball');
      let selectedMonth=month.value;
      if(!validMonth(selectedMonth))month.value=selectedMonth=days.dayKey(new Date()).slice(0,7);
      seasonControls.hidden=!byTeam||fallback;monthControls.hidden=byTeam&&!fallback;
      heading.textContent=(byTeam?ctx.team:ctx.leagueName)+' schedule';
      list.replaceChildren();rows=[];shown=0;group='';more.hidden=true;
      status.textContent='Loading schedule…';
      try{
        let data,when='';
        if(byTeam&&!fallback){
          try{data=await teamSeason(read,ctx.league,ctx.id,season.value);when=data.label;}
          catch(e){if(abort.signal.aborted)return;fallback=true;}
        }
        if(!byTeam||fallback){
          monthControls.hidden=false;
          if(fallback)seasonControls.hidden=true;
          data=await leagueMonth(read,ctx.league,selectedMonth,byTeam?ctx.id:'',abort.signal);
          when=monthFormat.format(days.parse(selectedMonth+'-01'));
        }
        if(version!==token||abort.signal.aborted)return;
        rows=data.rows;
        const count=rows.length===1?'1 game':rows.length+' games';
        status.textContent=(rows.length?count+' · '+when:'No published games found'+(when?' for '+when:'')+'.')
          +(fallback?' Team season feed unavailable. Browse published matchups by month.':'')
          +(data.partial?' Some schedule data couldn’t load or was limited by the source.':'');
        append();
      }catch(e){if(version===token&&!abort.signal.aborted)status.textContent='Schedule unavailable. Try changing the season or month.';}
    }
    for(const control of [scope,season,month])control.addEventListener('change',load);
    function turn(delta){month.value=shiftMonth(month.value,delta)||days.dayKey(new Date()).slice(0,7);load();}
    prev.addEventListener('click',()=>turn(-1));next.addEventListener('click',()=>turn(1));more.addEventListener('click',append);
    return {start,close};
  }
  return {monthDays,shiftMonth,games,teamSeason,leagueMonth,mount};
});
