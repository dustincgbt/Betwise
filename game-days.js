(function (scope) {
  "use strict";
  const pad = n => String(n).padStart(2,"0");
  const dayKey = date => Number.isFinite(+date) ? date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate()) : "";
  function parse(key){
    if(typeof key!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(key))return null;
    const [y,m,d]=key.split("-").map(Number);
    if(y<1900)return null;
    const local=new Date(y,m-1,d,12);
    return dayKey(local)===key?local:null;
  }
  function shift(key, delta){
    const date=parse(key);if(!date)return "";
    date.setDate(date.getDate()+delta);
    return dayKey(date);
  }
  const state = e => e?.status?.type?.state || e?.competitions?.[0]?.status?.type?.state;
  function nearby(key) { return [-1,0,1].map(x=>shift(key,x)).filter(Boolean); }
  function uniqueGames(boards){
    const list=new Map();
    for(const board of boards) for(const e of (board?.events||[])){
      if(!e?.id || !e?.competitions?.[0] || !e.date || !Number.isFinite(Date.parse(e.date)))continue;
      const prior=list.get(String(e.id));
      if(!prior||rank(state(e))>rank(state(prior)))list.set(String(e.id),e);
    }
    function rank(s){return ({pre:0,in:1,post:2})[s]??-1;}
    return [...list.values()];
  }
  function collect(boards, day, view){
    const category=e=>state(e)==="in"?0:state(e)==="pre"?1:2;
    return uniqueGames(boards).filter(e=>{
      const when=dayKey(new Date(e.date));
      return view==="past" ? when===day&&state(e)==="post" : state(e)==="in"||when===day;
    }).sort((a,b)=>view==="past" ? Date.parse(b.date)-Date.parse(a.date) : category(a)-category(b)||Date.parse(a.date)-Date.parse(b.date));
  }
  function scoreboardSections(boards,day,carryovers=new Set()){
    const active=[], finals=[];
    for(const e of uniqueGames(boards)){
      const status=state(e), sameDay=eventDay(e)===day, id=String(e.id);
      if(status==="in"){
        active.push(e);
        if(!sameDay)carryovers.add(id);
      }else if(status==="post"){
        if(sameDay||carryovers.has(id))finals.push(e);
      }else if(sameDay){
        active.push(e);
      }
    }
    const priority=e=>state(e)==="in"?0:state(e)==="pre"?1:2;
    active.sort((a,b)=>priority(a)-priority(b)||Date.parse(a.date)-Date.parse(b.date));
    finals.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
    return {active,finals};
  }
  const scheduled=e=>state(e)==="pre"&&!/cancel|postpon|suspend|delay/i.test(
    e.status?.type?.name||e.competitions?.[0]?.status?.type?.name||""
  );
  function eventDay(e){
    const utc=String(e.date||"").slice(0,10);
    return e.competitions?.[0]?.timeValid===false&&parse(utc)?utc:dayKey(new Date(e.date));
  }
  function upcoming(boards, afterDay){
    const grouped=new Map();
    for(const e of uniqueGames(boards).filter(scheduled).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))){
      const day=eventDay(e);
      if(day<=afterDay)continue;
      if(!grouped.has(day))grouped.set(day,[]);
      grouped.get(day).push(e);
    }
    return [...grouped.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(0,2);
  }
  function candidateDays(boards, afterDay, league){
    const denseDates=[], markers=[];
    for(const board of boards){
      for(const info of (board.leagues||[])){
        const calendar=Array.isArray(info.calendar)?info.calendar:[];
        const simple=calendar.filter(x=>typeof x==="string").map(x=>x.slice(0,10)).filter(parse);
        // Long, daily calendars give actual active dates for NBA/NHL and similar leagues.
        if(simple.length>=35)denseDates.push(...simple.filter(d=>d>afterDay));
        else for(const marker of simple.filter(d=>d>afterDay))markers.push(marker,shift(marker,1),shift(marker,2));
        for(const segment of calendar.filter(x=>x&&typeof x==="object")){
          for(const period of (segment.entries||[])){
            const first=String(period.startDate||"").slice(0,10);
            if(parse(first)&&first>afterDay)markers.push(first,shift(first,1),shift(first,2));
          }
        }
      }
    }
    const days=Array.from({length:league.startsWith("football/")?21:10},(_,i)=>shift(afterDay,i+1));
    const dense=[...new Set(denseDates)].sort();
    const values=dense.length
      ? [days[0],...dense.slice(0,14)]
      : [...days,...[...new Set(markers)].sort().slice(0,16)];
    return [...new Set(values)].filter(d=>d>afterDay).sort();
  }
  const api={dayKey,parse,shift,state,nearby,collect,scoreboardSections,upcoming,candidateDays,eventDay};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else scope.BGGameDays=api;
})(globalThis);
