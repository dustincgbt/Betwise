window.BGMatchups = (() => {
  "use strict";
  const byId=id=>document.getElementById(id);
  const teamMenu=byId("match-team"), eventMenu=byId("match-event"), status=byId("matchup-status"),
    cardHost=byId("matchup-card"), props=byId("match-player-area"), sideMenu=byId("match-roster-team"),
    playerMenu=byId("match-player"), playerPanel=byId("match-player-props"), playerStatus=byId("match-player-status");
  const n=(tag,txt,cls)=>{
    const e=document.createElement(tag);
    if(txt!=null)e.textContent=txt;
    if(cls)e.className=cls;
    return e;
  };
  const choices=(menu,empty)=>{
    menu.replaceChildren(new Option(empty,""));
    menu.disabled=true;
  };
  const entries=d=>(d?.events||[]).filter(e=>e?.competitions?.[0]?.competitors?.length===2);
  const gameState=e=>e?.status?.type?.state||e?.competitions?.[0]?.status?.type?.state;
  const markDate=date=>date.toISOString().slice(0,10).replaceAll("-","");
  const teamId=t=>String(t?.team?.id??t?.id??"");
  const config={};
  const schedules=new Map();
  let league="", generation=0, matchToken=0, rosterToken=0, playerToken=0, games=[], picked=null, rosterPlayers=[];
  function teamSchedule(id){
    const key=league+"/"+id, saved=schedules.get(key);
    if(saved&&Date.now()-saved.at<180000)return saved.data;
    const current=config.get(config.base+league+"/teams/"+encodeURIComponent(id)+"/schedule");
    schedules.set(key,{at:Date.now(),data:current});
    current.catch(()=>schedules.delete(key));
    return current;
  }
  function resetMatch(){
    matchToken++;rosterToken++;playerToken++;picked=null;
    cardHost.replaceChildren();props.hidden=true;playerPanel.replaceChildren();
    config.draftKings?.(null);
  }
  function sync(newLeague){
    if(newLeague===league)return;
    league=newLeague;
    const token=++generation;
    resetMatch();games=[];
    choices(teamMenu,"Choose a team");choices(eventMenu,"Choose a matchup");
    status.textContent="Choose a team to see its next scheduled game.";
    const setTeams=items=>{
      if(token!==generation||teamMenu.value)return;
      const list=[...new Map(items.filter(t=>t?.id&&t.displayName).map(t=>[String(t.id),t])).values()];
      choices(teamMenu,"Choose a team");
      list.sort((a,b)=>a.displayName.localeCompare(b.displayName)).forEach(t=>teamMenu.add(new Option(t.displayName,t.id)));
      teamMenu.disabled=!list.length;
    };
    setTeams(config.backup(league));
    if(teamMenu.disabled)status.textContent="The team directory couldn’t load. Try refreshing.";
  }
  async function chooseTeam(){
    const id=teamMenu.value, token=++generation;
    resetMatch();games=[];choices(eventMenu,"Choose a matchup");
    if(!id){status.textContent="Choose a team to see its next scheduled game.";return}
    status.textContent="Loading the team’s schedule…";
    try{
      const d=await teamSchedule(id);
      if(token!==generation)return;
      const schedule=entries(d).filter(e=>Number.isFinite(Date.parse(e.date))&&e.competitions[0].competitors.some(t=>teamId(t)===id));
      const current=schedule.filter(e=>gameState(e)==="in" || (gameState(e)==="pre"&&Date.parse(e.date)>Date.now()-2*60*60*1000)).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
      const recent=schedule.filter(e=>gameState(e)==="post").sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
      games=current.slice(0,15);
      const earlier=recent.slice(0,4);
      for(const e of games)eventMenu.add(new Option(e.name+" · "+new Date(e.date).toLocaleDateString(),e.id));
      if(earlier.length){
        const group=n("optgroup");group.label="Recent games · research only";
        for(const e of earlier)group.append(new Option(e.name+" · "+new Date(e.date).toLocaleDateString(),e.id));
        eventMenu.append(group);
      }
      games.push(...earlier);eventMenu.disabled=!games.length;
      if(!games.length){status.textContent="No games listed for this team right now.";return}
      if(!current.length){status.textContent="No upcoming games are listed. Choose a recent result for research.";return}
      eventMenu.value=current[0].id;
      chooseEvent(d);
    }catch{
      if(token===generation)status.textContent="Couldn’t load this team’s schedule. Try the team again in a moment.";
    }
  }
  function selectScoreboardGame(event, newLeague){
    const comp=event?.competitions?.[0], state=gameState(event), id=String(event?.id??"");
    if(typeof newLeague!=="string"||!/^\d{1,20}$/.test(id)||!["pre","in"].includes(state)||
       !Number.isFinite(Date.parse(event.date))||comp?.competitors?.length!==2)return false;
    sync(newLeague);
    const known=new Set([...teamMenu.options].map(o=>o.value));
    const candidate=["home","away"].map(side=>teamId(comp.competitors.find(x=>x.homeAway===side)))
      .find(team=>team&&known.has(team));
    if(!candidate){
      status.textContent="This matchup’s teams aren’t in the league directory yet.";
      return false;
    }
    teamMenu.value=candidate;
    const token=++generation;
    resetMatch();
    games=[event];choices(eventMenu,"Choose a matchup");
    const option=x=>new Option((x.name||x.shortName||"Matchup")+" · "+new Date(x.date).toLocaleDateString(),String(x.id));
    eventMenu.add(option(event));eventMenu.value=id;eventMenu.disabled=false;
    chooseEvent(undefined,true);
    // Populate the rest of the team schedule without changing the user's
    // exact scoreboard selection or waiting to show the requested matchup.
    teamSchedule(candidate).then(d=>{
      if(token!==generation||eventMenu.value!==id)return;
      const others=entries(d).filter(e=>String(e.id)!==id&&Number.isFinite(Date.parse(e.date))&&
        e.competitions[0].competitors.some(t=>teamId(t)===candidate));
      const current=others.filter(e=>gameState(e)==="in"||
        (gameState(e)==="pre"&&Date.parse(e.date)>Date.now()-2*60*60*1000)).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,14);
      const recent=others.filter(e=>gameState(e)==="post").sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,4);
      games.push(...current,...recent);
      for(const e of current)eventMenu.add(option(e));
      if(recent.length){
        const group=n("optgroup");group.label="Recent games · research only";
        for(const e of recent)group.append(option(e));
        eventMenu.append(group);
      }
    }).catch(()=>{});
    return true;
  }
  function rates(d,id,anchor){
    const nums=[];
    for(const e of entries(d).filter(x=>gameState(x)==="post"&&Date.parse(x.date)<anchor).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))){
      const c=e.competitions[0].competitors, own=c.find(x=>teamId(x)===id), opponent=c.find(x=>teamId(x)!==id);
      const score=x=>x?.score?.value??x?.score;
      const a=score(own),b=score(opponent);
      if(a==null||b==null||a===""||b===""||!Number.isFinite(Number(a))||!Number.isFinite(Number(b)))continue;
      nums.push([Number(a),Number(b)]);if(nums.length===5)break;
    }
    if(nums.length<3)return null;
    return {for:nums.reduce((v,r)=>v+r[0],0)/nums.length,against:nums.reduce((v,r)=>v+r[1],0)/nums.length,n:nums.length};
  }
  async function project(e,c,box,token,saved){
    const [away,home]=["away","home"].map(side=>c.competitors.find(t=>t.homeAway===side));
    const names=[away,home].map(t=>t.team?.abbreviation||t.team?.shortDisplayName);
    const ids=[teamId(away),teamId(home)], currentId=teamMenu.value;
    try{
      const schedulesData=await Promise.all(ids.map(id=> id===currentId&&saved ? saved : teamSchedule(id)));
      if(token!==matchToken)return;
      const times=schedulesData.map((d,i)=>rates(d,ids[i],Date.parse(e.date)));
      const a=times[0],b=times[1];
      if(!a||!b||names.some(x=>!x))throw Error("insufficient");
      const scores=[(a.for+b.against)/2,(b.for+a.against)/2];
      const margin=Math.abs(scores[0]-scores[1]),winner=margin<.05?"Too close to call":names[scores[0]>scores[1]?0:1]+" −"+margin.toFixed(1);
      const stat=(label,value)=>{const d=n("div");d.append(n("dt",label),n("dd",value));return d;};
      const grid=n("dl",null,"projection-values");
      grid.append(stat("Projected score",names[0]+" "+scores[0].toFixed(1)+" · "+names[1]+" "+scores[1].toFixed(1)),stat("Projected winner / spread",winner),stat("Model total",(scores[0]+scores[1]).toFixed(1)));
      const details=n("details",null,"line-method");details.append(n("summary","How the projection works"),n("p","Averages each team’s scoring and the opponent’s points allowed over its last "+a.n+" / "+b.n+" games. No injury, venue or lineup adjustment. Not a sportsbook line."));
      box.replaceChildren(n("h4","Better Gamblers projection"),grid,details);
    }catch{
      if(token===matchToken)box.replaceChildren(n("h4","Better Gamblers projection"),n("p","Not enough recent final scores to estimate a score for this matchup."));
    }
  }
  let displayedLines=null, refreshingLines=false;
  async function refreshLines(){
    const m=displayedLines;
    if(refreshingLines||!m||m.picked!==picked||picked.state!=="pre"||Date.now()>=Date.parse(picked.startsAt)||!m.card.isConnected)return;
    refreshingLines=true;
    try {
      const data=await config.get(config.base+picked.league+"/summary?event="+encodeURIComponent(picked.id),{cache:"no-cache",signal:AbortSignal.timeout(12000)});
      if(m.picked!==picked||!m.card.isConnected)return;
      const fresh=BGGameMarkets.summaryOdds(m.event,m.competition,data);
      if(!fresh.length)return;
      const next={...m.competition,odds:fresh};
      const signature=JSON.stringify(BGGameMarkets.marketBoard(next,picked.league).rows);
      const current=m.card.querySelector(".bg-game-price-section");
      if(signature!==m.signature&&current&&!current.contains(document.activeElement)){
        const replacement=config.gameCard(m.event,next,picked.league,true).querySelector(".bg-game-price-section");
        if(replacement){current.replaceWith(replacement);m.signature=signature;}
      }
    }catch{/* Keep existing prices when the source is temporarily unavailable. */}
    finally{refreshingLines=false;}
  }
  async function chooseEvent(saved, fromScoreboard=false){
    resetMatch();
    const token=matchToken, l=league, e=games.find(x=>String(x.id)===eventMenu.value);
    if(!e){status.textContent="Choose a matchup.";return}
    const comp=e.competitions[0], state=gameState(e);
    if(state!=="pre"&&state!=="in"){status.textContent="Completed game · research only";cardHost.append(config.gameCard(e,comp,l));return}
    status.textContent="Loading game lines and player selections…";
    const starts=new Date(e.date), day=markDate(new Date(+starts-6*3600000));
    let event=e,c=comp;
    try{
      if(!fromScoreboard){
      const d=await config.get(config.base+l+"/scoreboard?dates="+day);
      if(token!==matchToken)return;
      const found=(d.events||[]).find(row=>String(row.id)===String(e.id));
      if(found?.competitions?.[0]){event=found;c=found.competitions[0];}
      }
    }catch{}
    if(token!==matchToken)return;
    if(gameState(event)==="pre"&&!c.odds?.length){
      try{
        const d=await config.get(config.base+l+"/summary?event="+encodeURIComponent(e.id));
        if(token!==matchToken)return;
        if(Array.isArray(d.pickcenter)&&d.pickcenter.length)c={...c,odds:d.pickcenter};
      }catch{}
    }
    if(token!==matchToken)return;
    const t=c.competitors.map(x=>({...x.team,id:teamId(x),homeAway:x.homeAway})).filter(x=>x.id);
    picked={id:String(e.id),league:l,teams:t,startsAt:e.date,state:gameState(event)};
    const card=config.gameCard(event,c,l,true);
    if(gameState(event)==="pre"){
      const box=n("section",null,"line-projection");box.append(n("h4","Better Gamblers projection"),n("p","Checking recent scores…"));
      card.insertBefore(box,card.lastElementChild);project(event,c,box,token,saved);
    }
    cardHost.append(card);
    displayedLines={picked,event,competition:c,card,signature:JSON.stringify(BGGameMarkets.marketBoard(c,l).rows)};
    status.textContent=gameState(event)==="pre"?"Tap a game line to add it, or open Player props for more choices.":"Game in progress · pregame odds may not be available.";
    config.draftKings?.(picked,{open:fromScoreboard,host:card});
    choices(sideMenu,"Choose a roster");choices(playerMenu,"Choose a player");
    t.forEach(x=>sideMenu.add(new Option(x.displayName||x.name||"Team",x.id)));
    sideMenu.disabled=!t.length;props.hidden=!t.length;
    if(t.some(x=>x.id===teamMenu.value)){sideMenu.value=teamMenu.value;chooseRoster()}
  }
  const rosterCache=new Map();
  function getRoster(league,id){
    if(typeof league!=="string"||!/^\d{1,18}$/.test(String(id)))return Promise.reject(Error("Invalid roster"));
    const key=league+"/"+id, cached=rosterCache.get(key);
    if(cached&&cached.until>Date.now())return cached.result;
    if(rosterCache.size>=24)rosterCache.delete(rosterCache.keys().next().value);
    const result=config.get(config.base+league+"/teams/"+encodeURIComponent(id)+"/roster").catch(error=>{
      if(rosterCache.get(key)?.result===result)rosterCache.delete(key);
      throw error;
    });
    rosterCache.set(key,{until:Date.now()+120000,result});
    return result;
  }
  async function inspectPlayer(team,player){
    const game=picked;
    if(!game||!game.teams.some(t=>t.id===String(team)))return;
    sideMenu.value=String(team);
    await chooseRoster();
    if(game!==picked||sideMenu.value!==String(team))return;
    const heading=byId("ai-predictions-title");
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});heading.closest("section").scrollIntoView({block:"start"});}
    if(![...playerMenu.options].some(o=>o.value===String(player))){playerStatus.textContent="This player is no longer on the returned roster.";return;}
    playerMenu.value=String(player);choosePlayer();
  }
  async function chooseRoster(){
    const token=++rosterToken, match=picked, id=sideMenu.value;
    playerToken++;rosterPlayers=[];choices(playerMenu,"Choose a player");playerPanel.replaceChildren();
    if(!id||!match){playerStatus.textContent="Choose one of the teams in this matchup.";return}
    playerStatus.textContent="Loading the roster…";
    try{
      const d=await getRoster(match.league,id);
      if(token!==rosterToken||match!==picked)return;
      rosterPlayers=(d.athletes||d.team?.athletes||[]).flatMap(x=>x.items||[x]).map(x=>x.athlete||x).filter(x=>x.id&&(x.displayName||x.fullName));
      rosterPlayers.sort((a,b)=>(a.displayName||a.fullName).localeCompare(b.displayName||b.fullName));
      for(const p of rosterPlayers)playerMenu.add(new Option((p.displayName||p.fullName)+(p.position?.abbreviation?" · "+p.position.abbreviation:""),p.id));
      playerMenu.disabled=!rosterPlayers.length;
      playerStatus.textContent=rosterPlayers.length?"Pick a player to see their available stat projections.":"No player roster is listed for this team.";
    }catch{
      if(token===rosterToken)playerStatus.textContent="Couldn’t load the roster just now. Listed game lines may still be available.";
    }
  }
  async function choosePlayer(){
    const token=++playerToken, match=picked,id=playerMenu.value, x=rosterPlayers.find(a=>String(a.id)===id);
    playerPanel.replaceChildren();
    if(!x||!match){playerStatus.textContent="Pick a player to see stat projections.";return}
    const athlete={id,name:x.displayName||x.fullName,league:match.league,teamId:sideMenu.value,position:x.position?.abbreviation,eventKey:match.id,forecastAt:match.startsAt,nextOpponent:match.teams.find(t=>String(t.id)!==sideMenu.value)};
    playerStatus.textContent="Loading recent stats for "+athlete.name+"…";
    try{
      const d=await config.get(config.core+match.league+"/athletes/"+encodeURIComponent(id)+"/gamelog");
      if(token!==playerToken||match!==picked)return;
      const h=n("h4",athlete.name+" · Prop research");
      playerPanel.append(h,n("p","Projections are research estimates. Use listed prices in the game card to add picks.","line-meta"));
      config.forecast(d,playerPanel,athlete);
      playerStatus.textContent="Compare eligible estimates with listed prices, or use the game card directly.";
    }catch{
      if(token===playerToken)playerStatus.textContent="Recent stats are unavailable for this player.";
    }
  }
  teamMenu.onchange=chooseTeam;
  eventMenu.onchange=()=>chooseEvent();
  sideMenu.onchange=chooseRoster;
  playerMenu.onchange=choosePlayer;
  return {connect(options){Object.assign(config,options)},sync,selectScoreboardGame,getRoster,inspectPlayer,refreshLines};
})();
