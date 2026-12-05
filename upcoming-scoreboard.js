window.BGUpcoming = (() => {
  "use strict";
  const el=id=>document.getElementById(id);
  const cache=new Map(), rendered={key:"",signature:""};
  let settings;
  function start(seed,day,league){
    const key=league+"@"+day;
    const cached=cache.get(key);
    if(cached&&Date.now()-cached.at<240000)return cached.promise;
    const promise=(async()=>{
      const boards=seed.map(x=>x.data), checked=new Set(seed.map(x=>x.date));
      const wanted=BGGameDays.candidateDays(boards,day,league);
      let missing=0;
      for(let i=0;i<wanted.length;i+=3){
        const slice=wanted.slice(i,i+3), batch=slice.filter(d=>!checked.has(d));
        if(batch.length){
          for(const item of await Promise.allSettled(batch.map(d=>settings.request(league,d)))){
            if(item.status==="fulfilled")boards.push(item.value);
            else missing++;
          }
        }
        const next=BGGameDays.upcoming(boards,day);
        // A later provider date can still contain a late game on the last
        // local day, so finish the next date before returning both groups.
        if(next.length>=2&&slice.at(-1)>next.at(-1)[0])break;
      }
      if(BGGameDays.upcoming(boards,day).length<2) {
        // An off-season can last months. Consult the next published season
        // rather than stopping at the end of the near-term daily boards.
        const year=Number(day.slice(0,4))+1;
        try {
          const schedule=await settings.season(league,year);
          boards.push(schedule);
          const next=BGGameDays.upcoming(boards,day);
          const needed=[...new Set(next.flatMap(([date])=>BGGameDays.nearby(date)).filter(d=>d>day))].filter(d=>!checked.has(d));
          for(let i=0;i<needed.length;i+=3)for(const item of await Promise.allSettled(needed.slice(i,i+3).map(d=>settings.request(league,d)))) {
            if(item.status==="fulfilled")boards.push(item.value);
            else missing++;
          }
        } catch {missing++}
      }
      return {groups:BGGameDays.upcoming(boards,day),missing};
    })();
    if(cache.size>=24)cache.delete(cache.keys().next().value);
    cache.set(key,{at:Date.now(),promise});
    return promise;
  }
  async function draw(seed,day,league,hasToday){
    const key=league+"@"+day, root=el("next-games"), status=el("next-games-status");
    const todayBox=el("games-today");
    if(rendered.key!==key){root.replaceChildren();status.textContent="Looking for the next scheduled games…";}
    todayBox.hidden=!hasToday;
    let result;
    try{result=await start(seed,day,league)}
    catch{if(settings.matches(day,league))status.textContent="Couldn’t load the upcoming schedule. Try Refresh games.";return}
    if(!settings.matches(day,league))return;
    const {groups,missing}=result;
    // Re-read today’s cards rather than letting an older concurrent draw hide them.
    const hasTodayNow=el("games").childElementCount>0;
    todayBox.hidden=!hasTodayNow;
    status.textContent=groups.length
      ? (!hasTodayNow?"Next scheduled games":"")+
        (missing?(hasTodayNow?"Some future dates couldn’t be checked.":" · Some dates couldn’t be checked."):"")
      : (missing?"Couldn’t verify upcoming games. Try Refresh games.":"The schedule doesn’t list upcoming games for this league yet. Try another league or open Past Games.");
    const signature=JSON.stringify(groups);
    if(rendered.key===key&&rendered.signature===signature&&root.childElementCount===groups.length)return;
    const n=settings.node;
    root.replaceChildren(...groups.map(([date,events],i)=>{
      const section=n("section","","next-game-day");
      const title=n("h3",i===0?"Next game day":"Game day after that","games-day-label");
      const local=BGGameDays.parse(date), line=n("p",local.toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric",...(date.slice(0,4)!==day.slice(0,4)?{year:"numeric"}:{})}),"next-game-date");
      const list=n("div","","next-game-list");
      list.append(...events.map(e=>{
        const card=settings.card(e,league);
        if(e.competitions?.[0]?.timeValid===false){
          const time=card.querySelector(".line-meta");
          if(time)time.textContent=line.textContent+" · Time TBD";
        }
        return card;
      }));
      section.append(title,line,list);return section;
    }));
    rendered.key=key;rendered.signature=signature;
  }
  return {connect(opts){settings=opts},clear(){cache.clear()},draw};
})();
