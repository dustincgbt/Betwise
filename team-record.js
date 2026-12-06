(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./game-days.js'));
  else root.BGTeamRecord=factory(root.BGGameDays);
})(globalThis,function(days){
  'use strict';
  const HOUR=3600000, GAME=2*HOUR, OFF=24*HOUR, KEY='bg-team-records-v1';
  const recordPattern=/^\d{1,3}[-–]\d{1,3}(?:[-–]\d{1,3})?$/;
  function summary(raw){
    const text=typeof raw==='string'?raw.trim().split(/,\s*\d+\s+PTS$/i)[0]:'';
    return recordPattern.test(text)?text.replaceAll('–','-'):'';
  }
  function fromTeam(data,id){
    const team=data?.team;
    if(String(team?.id)!==String(id))return '';
    const overall=(team.record?.items||[]).find(x=>x.type==='total'||x.description==='Overall Record');
    return summary(overall?.summary)||summary(team.recordSummary);
  }
  function fromStandings(data,id,league){
    const pending=[data];
    while(pending.length){
      const group=pending.pop();
      if(!group)continue;
      for(const item of group.standings?.entries||[]){
        if(String(item.team?.id)!==String(id))continue;
        const stats=item.stats||[], total=summary(stats.find(s=>s.name==='overall')?.displayValue);
        const number=name=>stats.find(s=>s.name===name)?.value;
        const wins=number('wins'),losses=number('losses'),ot=number('otLosses'),ties=number('ties');
        const valid=n=>Number.isInteger(n)&&n>=0;
        if(league==='hockey/nhl'&&[wins,losses,ot].every(valid))return [wins,losses,ot].join('-');
        if(total)return total;
        if([wins,losses].every(valid))return [wins,losses,...(valid(ties)&&ties>0?[ties]:[])].join('-');
      }
      if(Array.isArray(group.children))pending.push(...group.children);
    }
    return '';
  }
  function observedDays(events,id,now){
    const today=days.dayKey(new Date(now));
    const dates=new Set();
    for(const e of events||[]){
      const c=e?.competitions?.[0],st=c?.status?.type||e?.status?.type;
      if(!(c?.competitors||[]).some(side=>String(side.team?.id??side.id)===String(id)))continue;
      if(/cancel|postpon|suspend/i.test(st?.name||st?.description||''))continue;
      const day=e.timeValid===false?String(e.date||'').slice(0,10):days.eventDay(e);
      if(days.parse(day)&&day>=today)dates.add(day);
      if(st?.state==='in')dates.add(today);
    }
    return [...dates].sort();
  }
  function nextCheck(snapshot,now){
    const today=days.dayKey(new Date(now));
    const gameDates=snapshot.games||[],next=gameDates.find(day=>day>today);
    const midnight=next?+new Date(next+'T00:00:00'):Infinity;
    return Math.min(snapshot.checked+(gameDates.includes(today)?GAME:OFF),midnight);
  }
  function mount({badge,base,standingsBase,get,doc}){
    let key='', teamId='', league='', timer, controller, pending=false;
    const memory=new Map(),safeParse=()=>{try{return JSON.parse(doc.defaultView.localStorage.getItem(KEY)||'{}')||{}}catch{return {}}};
    function cached(){
      const data=memory.get(key)||safeParse()[key],now=Date.now();
      return data&&data.checked<=now&&data.checked>now-7*OFF&&Array.isArray(data.games)?data:null;
    }
    function keep(data){
      memory.set(key,data);
      const cache=safeParse();cache[key]=data;
      const recent=Object.entries(cache).sort(([,a],[,b])=>(b?.checked||0)-(a?.checked||0)).slice(0,60);
      try{doc.defaultView.localStorage.setItem(KEY,JSON.stringify(Object.fromEntries(recent)))}catch{}
    }
    function paint(data,refreshing=false){
      const record=summary(data?.record);
      badge.hidden=!key;
      const season=typeof data?.season==='string'&&/^\d{4}(?:-\d{2})?$/.test(data.season)?' · '+data.season:'';
      badge.textContent=record?('Record '+record+season+(data.stale?' (last known)':'')):(refreshing?'Loading record…':'Record unavailable');
      badge.title=record?'ESPN · Checked '+new Date(data.checked).toLocaleString():'';
    }
    const plan=when=>{clearTimeout(timer);if(!doc.hidden&&key)timer=setTimeout(refresh,Math.max(40,when-Date.now()));};
    async function refresh(){
      if(doc.hidden||!key||pending)return;
      clearTimeout(timer);
      const previous=cached(),now=Date.now();
      if(previous&&nextCheck(previous,now)>now){paint(previous);plan(nextCheck(previous,now));return;}
      pending=true;
      const activeKey=key,id=teamId,sport=league,abort=controller=new AbortController();
      paint(previous,true);
      const read=url=>get(url,{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(9000)])});
      const safe=url=>abort.signal.aborted?Promise.resolve(null):read(url).catch(()=>null);
      const teamPath=base+sport+'/teams/'+encodeURIComponent(id);
      const standingPath=standingsBase+sport+'/standings';
      const prefNhl=sport==='hockey/nhl';
      const [info,preferred]=await Promise.all([safe(teamPath),prefNhl?safe(standingPath):null]);
      if(abort.signal.aborted||activeKey!==key)return;
      const team=String(info?.team?.id)===String(id)?info.team:null;
      let record=prefNhl?fromStandings(preferred,id,sport):fromTeam(info,id), season='';
      if(!record){
        let board=prefNhl?preferred:await safe(standingPath);
        if(board?.season?.year&&Date.parse(board.season.startDate)>now){
          board=await safe(standingPath+'?season='+(board.season.year-1));
        }
        record=fromStandings(board,id,sport);
        if(record&&Date.parse(board?.season?.endDate)<now)season=board.season.displayName||String(board.season.year||'');
      }
      const today=days.dayKey(new Date(now)),tomorrow=days.shift(today,1);
      const nextEvents=Array.isArray(team?.nextEvent)?team.nextEvent:[];
      const known=observedDays(nextEvents,id,now);
      let more=[];
      if(!known.includes(today)&&!previous?.games.includes(today)){
        const schedule=await safe(teamPath+'/schedule');
        if(String(schedule?.team?.id)===String(id))more=observedDays(schedule.events,id,now);
        else{
          const extras=sport==='football/college-football'?'&groups=80':sport.endsWith('college-basketball')?'&groups=50':'';
          const boardDay=date=>safe(base+sport+'/scoreboard?limit=1000&dates='+date.replaceAll('-','')+extras);
          const board=await Promise.all([boardDay(today),...(!known.includes(tomorrow)?[boardDay(tomorrow)]:[])]);
          more=observedDays(board.flatMap(b=>b?.events||[]),id,now);
        }
      }
      if(abort.signal.aborted||activeKey!==key)return;
      const dates=[...new Set([...known,...more,...(previous?.games.includes(today)?[today]:[])])].sort().slice(0,16);
      const stale=!record&&!!previous?.record;
      const data={record:record||(stale?previous.record:''),season:season||(stale?previous.season:''),stale,games:dates,checked:Date.now()};
      pending=false;keep(data);paint(data);plan(nextCheck(data,Date.now()));
    }
    function select(sport,id){
      const match=sport&&id?sport+'/'+id:'';
      if(key===match)return;
      clearTimeout(timer);controller?.abort();pending=false;
      key=match;teamId=id;league=sport;
      if(!key){badge.hidden=true;badge.textContent='';badge.title='';return;}
      paint(cached(),true);refresh();
    }
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden)clearTimeout(timer);else refresh();});
    doc.defaultView.addEventListener('focus',refresh);
    return {select};
  }
  return {summary,fromTeam,fromStandings,observedDays,nextCheck,mount};
});
