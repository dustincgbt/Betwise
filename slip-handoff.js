window.BGSlip = (() => {
  "use strict";
  const api = "https://betwise-api.dustinabbitt03.workers.dev";
  const $ = (id) => document.getElementById(id);
  const button = $("open-dk"), status = $("handoff-status"), link = $("open-dk-ready");
  const retryText = "You can still copy the picks as text.";
  let generation = 0, getGameLink = null;
  function safeLink(raw) {
    try {
      const u = new URL(raw);
      return u.origin === "https://www.gambly.com" && !u.username && !u.password && !u.hash &&
        u.pathname.startsWith("/deeplink/odds/") && u.searchParams.get("utm_campaign") === "betwise" ? u.href : null;
    } catch { return null; }
  }
  function choose(legs, now = Date.now()) {
    if (!legs.length) return {reason:"Add a pick to start."};
    const direct=legs.length===1 && getGameLink?.(legs[0]);
    if(direct)return {href:direct};
    if (legs.length > 20) return {reason:"Only up to 20 supported picks can transfer at once."};
    if (legs.some(l=>!l.dk)) return {reason:"No exact link for the full slip. Use Copy for QuickPickBot instead."};
    if (legs.some(l=>!Number.isSafeInteger(l.dk.offer?.until) || l.dk.offer.until <= now)) return {reason:"Some lines expired. Reload the DraftKings picks and add them again, or copy the slip."};
    if (new Set(legs.map(l=>l.dk.offer.event)).size!==legs.length) return {reason:"Same-game picks can’t be imported on this plan. You can still copy them."};
    const refs=legs.map(l=>l.dk.offer);
    if (legs.length===1) {
      const href=safeLink(legs[0].dk.href);
      if (!href || !new URL(href).pathname.startsWith("/deeplink/odds/1/")) return {reason:"No exact link for this selection. You can still copy it."};
      return {href};
    }
    return {refs};
  }
  let current = [];
  const resetLink = () => {link.hidden=true;link.removeAttribute("href");};
  function update(legs,resolveGameLink=getGameLink) {
    getGameLink=resolveGameLink;
    generation++;
    current=legs.slice();
    syncPicked();
    resetLink();
    const pick=choose(current);
    const visible=current.length>0;
    button.hidden=!visible||!!pick.reason;
    $("copyslip").classList.toggle("slip-secondary-copy",visible&&!pick.reason);
    button.disabled=!!pick.reason;
    button.textContent="Open in DraftKings";
    status.textContent=pick.reason||(current.length===1?"Opens this pick for review. Confirm the current line in DraftKings.":"Opens only if DraftKings can import every pick. Confirm the current lines there.");
  }
  button.addEventListener("click",async()=>{
    const pick=choose(current), token=++generation;
    resetLink();
    if(pick.reason) {update(current);return}
    if(pick.href) { window.recordSlipMetric?.("draftkings");window.location.assign(pick.href);return }
    button.disabled=true;
    button.textContent="Checking selections…";
    status.textContent="Checking whether all picks can transfer.";
    try {
      const r=await fetch(api+"/api/draftkings-slip",{
        method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify({picks:pick.refs}),
        signal:AbortSignal.timeout(12000)
      });
      const result=await r.json();
      if(token!==generation)return;
      if(!r.ok || result.status!=="ready" || !safeLink(result.href)) {
        status.textContent=result.status==="not_supported"
          ? "DraftKings couldn’t import every pick. Nothing was sent. "+retryText
          : result.status==="refresh_required"
          ? "The lines expired. Reload the DraftKings picks, or copy your slip."
          : "The sportsbook link isn’t available right now. "+retryText;
        return;
      }
      if(choose(current).reason) {status.textContent="These lines expired before they could open. "+retryText;return}
      link.href=safeLink(result.href);
      link.hidden=false;
      status.textContent="All picks are ready. If DraftKings doesn’t open automatically, use the link below.";
      // Count the confirmed outbound attempt once, not again if the backup link is used.
      window.recordSlipMetric?.("draftkings");
      window.location.assign(link.href);
    } catch {
      if(token===generation)status.textContent="The sportsbook link isn’t available right now. "+retryText;
    } finally {
      if(token===generation){button.disabled=!!choose(current).reason;button.textContent="Open in DraftKings";}
    }
  });
  link.addEventListener("click",event=>{
    if(choose(current).reason){event.preventDefault();update(current);}
  });
  const shelf=$("dk-board"), shelfHome=$("dk-board-home"), list=$("dk-board-lines"), load=$("dk-load"), checkTransfer=$("dk-check-transfer"), hint=$("dk-board-status"),
    tabHost=$("dk-position-tabs"), description=$("dk-feed-scope"), pickStatus=$("dk-pick-status"),
    compareHost=$("dk-closest"),viewSwitch=$("dk-view-switch"),byMarket=$("dk-by-market"),byPlayer=$("dk-by-player"),checked=$("dk-last-checked"), teamHost=$("dk-team-tabs"), positionStep=$("dk-position-step"), playerStep=$("dk-player-step");
  const BOARD_SPORTS={
    "football/nfl":{route:"nfl",scope:"NFL quarterback, skill-position, and kicker props"},
    "basketball/nba":{route:"nba",scope:"NBA free throws made"},
    "hockey/nhl":{route:"nhl",scope:"NHL shots on goal"}
  };
  const refreshMs=30000;
  let lastOddsRequest=-Infinity, timer=null, queued=null, loadedProfile="";
  let lineCoverage={profile:"",until:0};
  const verifiedProfiles=new Map();
  const nflGame=()=>currentGame?.league==="football/nfl";
  const wanted=()=>nflGame()?board.nflRoute(position):"";
  let epoch=0, currentGame=null, teamId="", position="", offers=[], players=[], oddsNote="", started=false,
      pendingOdds=false, slowOdds=false, pendingRosters=false, comparison=null, addPick, config={};
  let groupMode="player", selectedPlayerId="", selectedMarket="";
  const expandedByPosition=new Map();
  const quoteId=(id,points)=>JSON.stringify([String(id),String(points)]);
  const listedBooks=new Set(["DraftKings","FanDuel","BetMGM","Caesars","Fanatics","TheScore US"]);
  const lookupKey=o=>JSON.stringify([normalize(o.player),o.market.toLowerCase(),o.line,o.side,o.book]);
  const localKey=(game,o)=>"listed-prop/"+game.id+"/"+lookupKey(o);
  const normalize=s=>String(s||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g," ").trim();
  const board=BGMatchupPropBoard;
  let session;try{session=window.localStorage;}catch{}
  const stored=board.snapshotStore(session);
  const nflProfiles=["nfl-quarterbacks","nfl-skill","nfl-kickers"];
  const early=board.earlyFeed(async profile=>{
    if(document.hidden)return {r:null,data:null,arrivedAt:Date.now()};
    const url=api+"/api/site-props/"+profile+(nflProfiles.includes(profile)?"?recent=1":"");
    const r=await fetch(url,{cache:"no-cache",signal:AbortSignal.timeout(43000)}).catch(()=>null);
    return {r,data:r?await r.json().catch(()=>null):null,arrivedAt:Date.now()};
  });
  const warmed=new Map();
  function warmLeague(league){
    if(document.hidden||!BOARD_SPORTS[league])return;
    const now=Date.now();
    if(warmed.has(league)&&now-warmed.get(league)<75000)return;
    warmed.set(league,now);
    // Queue the priority groups once on a visible NFL page. A clicked position
    // moves to the front of the same queue and joins any request already running.
    const profiles=league==='football/nfl'?nflProfiles:[BOARD_SPORTS[league].route];
    for(const profile of profiles)early.get(profile).catch(()=>{});
  }
  const keyFor=(game,profile)=>[game.league,game.id,game.startsAt,profile].join("|");
  const shortTime=ms=>new Date(ms).toLocaleTimeString();
  function checkedAt(at){
    checked.dateTime=new Date(at).toISOString();checked.textContent="Last received "+shortTime(at);checked.hidden=false;
  }
  const visibleOdds=o=>(o.offer?.until||o.until)+board.displayMs-board.freshMs>Date.now();
  function restoreProfile(){
    const profile=wanted()||(!nflGame()?BOARD_SPORTS[currentGame?.league]?.route:"");if(!profile||!currentGame||!isPregame()||profile===loadedProfile)return;
    const key=keyFor(currentGame,profile), saved=stored.get(key);
    lineCoverage={profile,until:verifiedProfiles.get(key)||0};
    offers=saved?.rows||[];oddsNote="";checked.hidden=!saved;
    if(saved){checkedAt(saved.at);if(!saved.fresh)oddsNote="Showing last known lines while checking for updates.";}
    loadedProfile=saved?.fresh?profile:"";
  }
  const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  const isPregame=()=>currentGame?.state!=="in"&&Date.parse(currentGame?.startsAt)>Date.now();
  function syncPicked(){
    if(inlineReviewButton){
      inlineReviewButton.hidden=surface!=="games"||!current.length||typeof config.reviewSlip!=="function";
      inlineReviewButton.textContent="Review slip ("+current.length+")";
    }
    const ids=new Set(current.flatMap(x=>[x.propKey,x.dk?.offer?quoteId(x.dk.offer.id,x.dk.offer.points):null]).filter(Boolean));
    for(const btn of list.querySelectorAll("[data-quote]")){
      const selected=ids.has(btn.dataset.quote)||ids.has(btn.dataset.localQuote);
      btn.setAttribute("aria-pressed",String(selected));
      btn.querySelector(".dk-quote-state").textContent=selected?(btn.dataset.canUpgrade==="true"?"Link pick":"Added"):"";
    }
  }
  function sameMatch(row,game){
    if(!Number.isFinite(Date.parse(row.startsAt))||Math.abs(Date.parse(row.startsAt)-Date.parse(game.startsAt))>3*60*60*1000)return false;
    const parts=String(row.matchup||"").split(/\s+@\s+/);
    if(parts.length!==2)return false;
    return ["away","home"].every((side,i)=>{
      const t=game.teams.find(x=>x.homeAway===side);
      if(!t)return false;
      const names=[t.abbreviation,t.name,t.shortDisplayName,t.displayName].map(normalize).filter(x=>x.length>=2);
      const padded=" "+normalize(parts[i])+" ";
      return names.some(name=>padded.includes(" "+name+" "));
    });
  }
  async function checkQuickPick(picks,getSummary){
    const checker=window.BGSlipLineCheck, summaries=new Map(), feeds=new Map();
    const fetchSummary=(ref)=>{
      const id=ref.league+'/'+ref.event;
      if(!summaries.has(id))summaries.set(id,Promise.resolve().then(()=>getSummary(ref.league,ref.event)).catch(()=>null));
      return summaries.get(id);
    };
    const propProfile=ref=>{
      if(ref.league!=='football/nfl')return BOARD_SPORTS[ref.league]?.route;
      if(/pass|interception|completion/i.test(ref.market))return 'nfl-quarterbacks';
      if(/kick|field goal|extra point/i.test(ref.market))return 'nfl-kickers';
      return 'nfl-skill';
    };
    const fetchFeed=profile=>{
      if(!feeds.has(profile))feeds.set(profile,early.get(profile,{priority:true,force:true}).catch(()=>null));
      return feeds.get(profile);
    };
    return Promise.all(picks.map(async pick=>{
      const ref=checker.clean(pick.lineRef), now=Date.now();
      if(!ref||pick.draft)return {status:'unsupported'};
      if(Date.parse(ref.startsAt)<=now)return {status:'started'};
      if(ref.kind!=='prop')return checker.evaluate(ref,await fetchSummary(ref),Date.now());
      const profile=propProfile(ref);
      if(!profile)return {status:'unsupported'};
      const [summary,feed]=await Promise.all([fetchSummary(ref),fetchFeed(profile)]);
      const currentTime=Date.now();
      const contest=summary?.header?.competitions?.find(c=>c?.date||c?.startDate);
      const state=contest?.status?.type?.state||summary?.header?.status?.type?.state;
      if(state==='in'||state==='post'||Date.parse(ref.startsAt)<=currentTime)return {status:'started'};
      if(String(summary?.header?.id)!==ref.event||state!=='pre'||
        Date.parse(contest?.date||contest?.startDate)!==Date.parse(ref.startsAt)||
        /cancel|postpon|suspend/i.test(contest?.status?.type?.name||''))return {status:'unavailable'};
      const checkedAt=Date.parse(feed?.data?.checkedAt||feed?.data?.asOf);
      if(!feed?.r?.ok||feed.r.headers.get('X-Prop-Snapshot')==='recent'||
         !Number.isFinite(checkedAt)||checkedAt>currentTime||currentTime-checkedAt>board.freshMs||
         feed?.data?.league!==BOARD_SPORTS[ref.league].route||
         !Array.isArray(feed?.data?.rows))return {status:'unavailable'};
      const game={startsAt:ref.startsAt,teams:(contest.competitors||[]).map(t=>({...t.team,homeAway:t.homeAway}))};
      const quotes=feed.data.rows.filter(row=>sameMatch(row,game)).map(row=>({...row,market:row.market||feed.data.market}));
      return {...checker.verifyPropQuote(ref,quotes,pick.p,currentTime),validUntil:Math.min(checkedAt+board.freshMs,Date.parse(ref.startsAt))};
    }));
  }
  function render(){
    if(!currentGame)return;
    const team=currentGame.teams.find(t=>String(t.id)===teamId);
    const teamName=t=>t.shortDisplayName||t.name||t.displayName||t.abbreviation||"Team";
    function filterButtons(host,entries,key,select){
      const focus=host.contains(document.activeElement)?document.activeElement.dataset.key:"";
      host.replaceChildren(...entries.map(entry=>{
        const b=el("button",entry.label);b.type="button";b.dataset.key=entry.key;
        b.setAttribute("aria-label",entry.name);
        b.setAttribute("aria-pressed",String(entry.key===key));
        b.onclick=()=>{select(entry.key);pickStatus.textContent="";render();};
        return b;
      }));
      if(focus)[...host.children].find(b=>b.dataset.key===focus)?.focus({preventScroll:true});
    }
    filterButtons(teamHost,currentGame.teams.map(t=>({
      key:String(t.id),label:teamName(t),name:t.displayName||teamName(t)
    })),teamId,id=>{if(teamId!==id){comparison=null;selectedPlayerId=selectedMarket="";teamId=id;position="";}});
    const view=board.teamView(offers.filter(visibleOdds),players,teamId,position,currentGame.league);
    if(nflGame())view.positions=view.positions.filter(({key})=>board.nflRoute(key));
    positionStep.hidden=tabHost.hidden=!team||!view.positions.length;
    filterButtons(tabHost,view.positions.map(({key,priced})=>({
      key,label:key+(priced?" · "+priced:""),
      name:board.tabName(key,currentGame.league)+" ("+key+")"+(priced?", "+priced+" with listed odds":"")
    })),position,key=>{if(key!==position){comparison=null;selectedPlayerId=selectedMarket="";}position=key;if(nflGame()){restoreProfile();requestSelected();}});
    compareHost.hidden=!comparison;
    if(comparison&&!compareHost.firstElementChild){
      const title=el("h4","Closest listed odds");
      title.tabIndex=-1;
      const details=el("p","", "dk-closest-note"),clear=el("button","Show all lines for this position");
      clear.type="button";
      clear.onclick=()=>{comparison=null;render();tabHost.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});};
      compareHost.append(title,details,clear);
    }
    if(comparison)compareHost.querySelector("p").textContent=
      comparison.name+" · "+comparison.market+" · Projection: "+comparison.target.toFixed(1)+
      ". Ranked by distance from the projection, not by value. Tap the odds only if you want that exact line.";
    const compareRows=comparison?view.rows.filter(p=>p.id===comparison.playerId&&p.teamId===comparison.teamId).map(p=>({
      ...p,markets:board.closestMarkets(p.markets,comparison)
    })):view.rows;
    const groupView=nflGame()&&!comparison&&groupMode==="market";
    viewSwitch.hidden=Boolean(comparison)||!nflGame()||!view.rows.length;
    byMarket.setAttribute("aria-pressed",String(groupMode==="market"));byPlayer.setAttribute("aria-pressed",String(groupMode==="player"));
    playerStep.hidden=Boolean(comparison)||!view.rows.length;
    playerStep.textContent=groupView?"3. Choose a bet type":"3. Choose a player";
    const focused=list.contains(document.activeElement)?document.activeElement:null;
    const quoteFocus=focused?.dataset.localQuote,groupFocus=focused?.dataset.marketKey,playerFocus=focused?.dataset.playerChoice,marketFocus=focused?.dataset.playerMarket;
    list.replaceChildren();
    function marketRow(player,m){
      const row=el("div",null,"dk-market-row"),label=el("div",groupView?"":m.market,"dk-market-label"),buttons=el("div",null,"dk-quote-actions");
      if(comparison)label.append(el("span",m.delta===0?" · Same line as projection":" · "+Math.abs(m.delta).toFixed(1)+(m.delta>0?" above projection":" below projection"),"dk-market-distance"));
      for(const o of m.offers){
        const b=el("button",null,"dk-quote"); b.type="button";
        b.dataset.localQuote=localKey(currentGame,o);
        if(o.offer)b.dataset.quote=quoteId(o.offer.id,o.offer.points);
        else b.dataset.quote=b.dataset.localQuote;
        b.dataset.canUpgrade=String(Boolean(o.offer&&current.some(p=>p.propKey===b.dataset.localQuote&&!p.dk)));
        const milestone=nflGame()&&o.side==="Over"&&o.line>=0&&o.line%1===.5;
        b.append(el("span",milestone?(o.line+.5)+"+":(o.side==="Over"?"Over ":"Under ")+o.line,"dk-quote-line"),
          el("span","","dk-quote-state"));
        const stale=(o.offer?.until||o.until)<=Date.now();
        b.disabled=stale||!isPregame();
        b.setAttribute("aria-label",(b.disabled?"Expired price for ":"Add ")+player.name+" "+o.side+" "+o.line+" "+m.market);
        if(stale)b.title="Last seen price. Wait for a fresh line before adding.";

        b.onclick=()=>{
          if(!isPregame()||(o.offer?.until||o.until)<=Date.now()){pickStatus.textContent="This price is no longer available to add. Refresh odds for a current line.";return;}
          const added=addPick?.({
            name:player.name+" · "+o.side+" "+o.line+" "+m.market,
            matchup:o.matchup,p:o.price,event:currentGame.id,propKey:b.dataset.localQuote,
            lineRef:window.BGSlipLineCheck?.captureProp({game:currentGame,player:player.name,quote:o}),
            ...(o.offer?{dk:{href:o.href,offer:o.offer}}:{})
          });
          pickStatus.textContent=added?player.name+" added to your Bet Slip.":"That price is already in your Bet Slip.";
          syncPicked();
        };
        buttons.append(b);
      }
      if(!groupView)row.append(label);row.append(buttons);if(player.id&&player.teamId)window.BGPropResearch?.mount(row,currentGame,player,m);return row;
    }
    const scope=BOARD_SPORTS[currentGame.league], available=compareRows.some(p=>p.markets.length>0);
    function renderPlayer(player){
      const row=el("li",null,"dk-player-row"), header=el("div",null,"dk-player-heading");
      const playerView=!groupView&&!comparison;
      const opened=!playerView||selectedPlayerId===player.id;
      if(playerView){
        const name=el("button",player.name,"dk-player-research");name.type="button";name.dataset.playerChoice=player.id;
        name.setAttribute("aria-expanded",String(opened));
        name.onclick=()=>{selectedPlayerId=opened?"":player.id;selectedMarket="";render();};header.append(name);
      }else header.append(el("strong",player.name));
      if(player.depthLabel)header.append(el("span",player.depthLabel+(player.depthSlot!==player.position?" · "+player.depthSlot:""),"dk-player-depth"));
      if(playerView){
        const now=Date.now(), profile=nflGame()?wanted():scope?.route;
        const coverage=board.playerLineBadge(player.markets,{
          now,pregame:isPregame(),supported:Boolean(profile),checking:pendingOdds||queued!==null,
          confirmed:lineCoverage.profile===profile&&lineCoverage.until>now
        });
        const status=el("span",coverage.label,"dk-player-line-badge");status.dataset.kind=coverage.kind;
        header.append(status);
      }
      if(!player.markets.length&&!pendingOdds&&canInspectPlayer()){
        const stats=el("button","Full projections","dk-player-research");stats.type="button";
        stats.setAttribute("aria-label","Full projections for "+player.name);
        stats.onclick=()=>inspectPlayer(player.teamId,player.id);
        header.append(stats);
      }
      row.append(header);
      if(!opened)return row;
      if(player.markets.length){
        let selections=board.distinctSelections(player.markets,Date.now());
        if(playerView){
          const markets=[...new Set(selections.map(m=>m.market))];
          if(!markets.includes(selectedMarket))selectedMarket=markets[0];
          const marketTabs=el("div",null,"dk-player-market-tabs");marketTabs.setAttribute("aria-label","Listed stat markets");
          for(const market of markets){
            const b=el("button",market);b.type="button";b.dataset.playerMarket=market;b.setAttribute("aria-pressed",String(market===selectedMarket));
            b.onclick=()=>{selectedMarket=market;render();};marketTabs.append(b);
          }
          row.append(marketTabs);selections=selections.filter(m=>m.market===selectedMarket);
        }
        if(groupView){
          const wrap=el("div",null,"dk-line-stack");
          wrap.append(...selections.map(m=>marketRow(player,m)));row.append(wrap);
        }else row.append(...selections.map(m=>marketRow(player,m)));
      }
      else if(!pendingOdds&&!comparison){
        if(player.id&&player.teamId)window.BGPropResearch?.mount(row,currentGame,player);
      }
      return row;
    }
    const groups=groupView?board.marketGroups(view.rows,position):[];
    if(groups.length){
      const posKey=teamId+"/"+position;
      if(!expandedByPosition.has(posKey))expandedByPosition.set(posKey,new Set([groups[0].key]));
      const expanded=expandedByPosition.get(posKey);
      for(const group of groups){
        const li=el("li",null,"dk-market-group"), details=el("details"), summary=el("summary");
        const count=group.players.length;
        summary.dataset.marketKey=group.key;
        summary.append(el("span",group.title,"dk-market-category"),el("span",count+" "+(count===1?"player":"players"),"dk-market-count"));
        const rows=el("ul",null,"dk-market-players");
        rows.setAttribute("aria-label",group.title+" players");
        rows.append(...group.players.map(renderPlayer));
        details.open=expanded.has(group.key);
        details.addEventListener("toggle",()=>{if(details.isConnected){if(details.open)expanded.add(group.key);else expanded.delete(group.key);}});
        details.append(summary,rows);li.append(details);list.append(li);
      }
    }else list.append(...compareRows.map(renderPlayer));
    hint.textContent=!team?"Choose either team to see its player positions.":
      pendingRosters&&!view.positions.length?"Loading "+teamName(team)+" roster…":
      !view.positions.length?"The "+teamName(team)+" roster isn’t available right now.":
      !position?"Choose a position. The number shows how many players have listed odds.":
      (pendingOdds||queued!==null)?(slowOdds?"The odds feed is taking longer than usual. Prices will appear automatically if it responds.":"Checking listed prop prices…"):
      available?(oddsNote||""):
      oddsNote||"No listed odds for "+teamName(team)+" "+position+" right now.";
    if(comparison&&!available&&!pendingOdds&&queued===null){
      hint.textContent=pendingRosters?"Checking that player’s roster…":
        oddsNote.startsWith("Couldn’t load")?oddsNote:
        !isPregame()?"This matchup has started. No pregame prices can be added.":
        "No current listed prices for this player and market. The projection is not a price.";
    }
    if(!comparison&&position&&available&&view.rows.flatMap(p=>p.markets.flatMap(m=>m.offers)).some(o=>(o.offer?.until||o.until)<=Date.now()))hint.textContent+=" Grayed-out lines are last known and can’t be added.";
    if(position&&view.rows.some(p=>p.depthRank))hint.textContent+=" ESPN depth chart order; not a confirmed game lineup.";
    else if(position&&!pendingRosters)hint.textContent+=" No depth order available for this position.";
    if(position&&!pendingRosters&&view.unassigned)hint.textContent+=" Prices we couldn’t match to either roster aren’t shown.";
    load.hidden=!scope||!isPregame()||(nflGame()&&!wanted());load.disabled=pendingOdds||queued!==null;
    checkTransfer.hidden=load.hidden||(nflGame()&&position!=="QB");checkTransfer.disabled=pendingOdds||queued!==null;
    syncPicked();
    if(quoteFocus)Array.from(list.querySelectorAll("[data-local-quote]"))
      .find(b=>b.dataset.localQuote===quoteFocus)?.focus({preventScroll:true});
    else if(groupFocus)Array.from(list.querySelectorAll("[data-market-key]"))
      .find(b=>b.dataset.marketKey===groupFocus)?.focus({preventScroll:true});
    else if(playerFocus)Array.from(list.querySelectorAll("[data-player-choice]")).find(b=>b.dataset.playerChoice===playerFocus)?.focus({preventScroll:true});
    else if(marketFocus)Array.from(list.querySelectorAll("[data-player-market]")).find(b=>b.dataset.playerMarket===marketFocus)?.focus({preventScroll:true});
  }
  function requestSelected(force=false){
    if(!nflGame()||!wanted()||!isPregame()||pendingOdds||queued!==null||document.hidden||shelf.hidden||!shelf.open)return;
    if(!force&&loadedProfile===wanted()&&Date.now()-lastOddsRequest<refreshMs)return;
    const wait=Math.max(0,6100-(Date.now()-lastOddsRequest));
    if(!wait){loadPrices(false,true,force);return;}
    const token=epoch;
    queued=setTimeout(()=>{queued=null;if(token===epoch&&!document.hidden&&shelf.open&&shelf.getClientRects().length)loadPrices(false,true,force);},wait);
  }
  async function loadPrices(signed=false,automatic=false,force=false){
    const scope=BOARD_SPORTS[currentGame?.league],game=currentGame,token=epoch;
    const profile=nflGame()?wanted():"";
    if(!scope||!isPregame()||pendingOdds||(nflGame()&&!profile))return;
    lastOddsRequest=Date.now();pendingOdds=true;slowOdds=false;oddsNote="";if(!automatic)pickStatus.textContent="";
    offers=offers.filter(visibleOdds);
    render();
    const slow=setTimeout(()=>{if(token===epoch&&pendingOdds){slowOdds=true;render();}},7500);
    try{
      const route=signed?"draftkings-props/":"site-props/";
      const wide=!signed&&Boolean(profile);
      const standard=api+"/api/"+route+scope.route;
      const url=wide?api+"/api/site-props/"+profile+"?recent=1":standard;
      const request=()=>fetch(url,{cache:"no-cache",signal:AbortSignal.timeout(scope.route==="nba"?22000:43000)});
      const requestedAt=Date.now();
      let fallbackUsed=false;
      let {r,data,arrivedAt}=!signed?await early.get(profile||scope.route,{priority:true,force}):{r:await request().catch(()=>null),data:null,arrivedAt:Date.now()};
      if(!signed&&!wide&&r&&[429,503,504].includes(r.status)&&Date.now()-requestedAt<12000&&token===epoch){
        const header=r.headers.get("Retry-After");
        const parsed=header==null?0:/^\d+$/.test(header)?Number(header)*1000:Date.parse(header)-Date.now();
        const wait=Math.max(6000,Number.isFinite(parsed)?parsed:0);
        if(wait<=12000){
          await r.body?.cancel().catch(()=>{});
          if(token===epoch){slowOdds=true;render();}
          await new Promise(resolve=>setTimeout(resolve,wait));
          if(token!==epoch||(profile&&profile!==wanted()))return;
          lastOddsRequest=Date.now();
          r=await fetch(url,{cache:"no-cache",signal:AbortSignal.timeout(Math.max(1000,43000-(Date.now()-requestedAt)))}).catch(()=>null);
          data=null;arrivedAt=Date.now();
        }
      }
      if(!wide&&r&&!data)data=await r.json().catch(()=>null);
      if(token!==epoch||!isPregame())return;
      if(wide&&profile!=="nfl-kickers"&&(!r||(r.ok&&Array.isArray(data?.rows)&&!data.rows.some(row=>sameMatch(row,game)))||r.status===404||(r.status===503&&Date.now()-requestedAt<12000&&!r.headers.get("Retry-After")))){
        if(profile!==wanted())return;
        fallbackUsed=true;
        ({r,data,arrivedAt}=await early.get(profile==="nfl-skill"?"nfl-expanded":"nfl",{priority:true,force}));
      }
      if(token!==epoch||!isPregame())return;
      if(!r?.ok||data?.league!==scope.route||!Array.isArray(data.rows))throw Error("unavailable");
      const at=Date.parse(data.asOf),now=Date.now();
      if(Number.isFinite(at)&&now-at>10*60000)throw Error("stale");
      const serverAt=Date.parse(data.checkedAt);
      const receivedAt=[serverAt,at].find(t=>Number.isFinite(t)&&t<=now)??arrivedAt;
      const historical=r.headers.get("X-Prop-Snapshot")==="recent";
      const until=historical?Math.min(now,receivedAt+board.freshMs):receivedAt+board.freshMs, fresh=[];
      const matchupRows=data.rows.filter(r=>sameMatch(r,game));
      for(const row of matchupRows.slice(0,850)){
        const market=String(row.market||data.market||"").trim().slice(0,100);
        if(!listedBooks.has(row.book)||typeof row.player!=="string"||!row.player.trim()||!market||
          !["Over","Under"].includes(row.side)||!Number.isFinite(row.line)||!Number.isInteger(row.price)||Math.abs(row.price)<100)continue;
        if(signed){
          const href=safeLink(row.href);
          if(row.book!=="DraftKings"||!href||!Number.isSafeInteger(row.offer?.until)||row.offer.until<=now||
             !new URL(href).pathname.startsWith("/deeplink/odds/1/"))continue;
          fresh.push({...row,href,market});
        }else fresh.push({player:row.player,book:row.book,market,side:row.side,line:row.line,price:row.price,matchup:row.matchup,until});
      }
      if(!signed)window.BGSlipLineCheck?.rememberProps(game,fresh,{at:receivedAt,stale:historical});
      if(signed){
        const verified=new Map(fresh.map(row=>[lookupKey(row),row]));
        offers=offers.map(row=>{
          const quote=verified.get(lookupKey(row));
          if(!quote)return row;
          verified.delete(lookupKey(row));return quote;
        }).concat([...verified.values()]);
        oddsNote=fresh.length?"Matching DraftKings offers are ready. Tap a price to save or link that pick.":
          "No exact DraftKings transfer links for this matchup right now.";
      }else{
        const snapshotProfile=profile||scope.route;
        if(fresh.length)stored.set(keyFor(game,snapshotProfile),receivedAt,fresh);
        if(profile&&profile!==wanted())return;
        const coverageKey=keyFor(game,snapshotProfile);
        if(verifiedProfiles.size>=32&&!verifiedProfiles.has(coverageKey))verifiedProfiles.delete(verifiedProfiles.keys().next().value);
        lineCoverage={profile:snapshotProfile,until:historical||fallbackUsed||matchupRows.length>850?0:receivedAt+board.freshMs};
        verifiedProfiles.set(coverageKey,lineCoverage.until);
        loadedProfile=snapshotProfile;
        const signedByKey=new Map(offers.filter(o=>o.offer?.until>now).map(o=>[lookupKey(o),o]));
        checkedAt(receivedAt);
        if(historical)oddsNote="Showing the last received board while the feed refreshes.";
        const previous=offers;
        offers=fresh.map(row=>{
          const exact=signedByKey.get(lookupKey(row));
          return !historical&&exact?.price===row.price?exact:row;
        });
        if(fresh.length&&previous.length){
          const latestKeys=new Set(fresh.map(lookupKey));
          const lastSeen=previous.filter(o=>visibleOdds(o)&&!latestKeys.has(lookupKey(o)))
            .map(({offer,href,...row})=>({...row,until:Math.min(now,offer?.until||row.until)}));
          offers=offers.concat(lastSeen);
        }
        if(!fresh.length&&previous.length){
          // A temporarily empty response must not erase the last useful board.
          // A market omitted by the new response is not a currently selectable line.
          offers=previous.filter(visibleOdds).map(({offer,href,...row})=>({...row,until:Math.min(now,offer?.until||row.until)}));
          const key=keyFor(game,snapshotProfile), snapshot=stored.get(key);
          if(snapshot&&offers.length)stored.set(key,snapshot.at,offers);
          oddsNote="No current lines returned. Showing the last known lines for reference.";
        }
      }
    }catch{
      if(token===epoch&&!signed&&(!profile||profile===wanted())){
        const coverageProfile=profile||scope.route;
        lineCoverage={profile:coverageProfile,until:0};verifiedProfiles.delete(keyFor(game,coverageProfile));
      }
      if(token===epoch)oddsNote=signed?"Couldn’t check DraftKings transfer right now. Listed prices can still be saved as research picks.":
      "Couldn’t load fresh prop odds. Use Refresh prop odds to try again.";}
    finally{clearTimeout(slow);if(token===epoch){pendingOdds=false;slowOdds=false;offers=isPregame()?offers.filter(visibleOdds):[];if(nflGame()&&wanted()&&wanted()!==profile){restoreProfile();requestSelected();}render();}}
  }
  async function loadRoster(){
    const token=epoch,game=currentGame;
    if(!game||typeof config.getRoster!=="function")return;
    pendingRosters=true;render();
    const depth=Promise.all(game.teams.map(t=>board.getDepth(game.league,t.id)));
    const result=await Promise.allSettled(game.teams.map(t=>config.getRoster(game.league,t.id)));
    if(token!==epoch)return;
    players=result.flatMap((r,i)=>r.status==="fulfilled"?board.roster(r.value,game.teams[i]):[]);
    pendingRosters=false;
    render();
    const charts=await depth;if(token!==epoch)return;
    players=game.teams.flatMap((t,i)=>board.applyDepth(players.filter(p=>p.teamId===String(t.id)),charts[i],t.id,game.league));render();
  }
  function refreshVisibleOdds(){
    if(document.hidden||!currentGame||!shelf.open||shelf.hidden||!shelf.getClientRects().length)return;
    if(!isPregame()){
      clearInterval(timer);timer=null;offers=[];
      oddsNote="This matchup has started. This panel doesn’t list live odds.";render();
      return;
    }
    if(nflGame()){requestSelected();return;}
    if(Date.now()-lastOddsRequest>=refreshMs&&!pendingOdds)loadPrices(false,true);
  }
  document.addEventListener("visibilitychange",refreshVisibleOdds);
  function begin(){
    if(!currentGame||!shelf.open||started)return;
    started=true;
    loadRoster();
    if(BOARD_SPORTS[currentGame.league]&&isPregame()){
      if(!nflGame()){restoreProfile();loadPrices(false,true);}timer=setInterval(refreshVisibleOdds,refreshMs);
    }
    else{
      oddsNote=isPregame()?"Automatic prop prices aren’t available for this league. You can still browse player research.":
        "This matchup has started. This panel doesn’t list live odds.";
      render();
    }
  }
  function addStatDraft(player,stat,threshold){
    if(!currentGame||!isPregame()||player?.eventKey!==currentGame.id||
       !currentGame.teams.some(t=>String(t.id)===String(player.teamId)))return false;
    const game=currentGame, names=["away","home"].map(side=>{
      const t=game.teams.find(x=>x.homeAway===side);
      return t?.displayName||t?.shortDisplayName||t?.abbreviation;
    });
    const item=BGSlipReview.draftPick(player.name,stat,threshold,{id:game.id,matchup:names.every(Boolean)?names.join(" @ "):""});
    return Boolean(item&&addPick?.(item));
  }
  function findClosest(player,market,target){
    const pos=String(player?.position||"").toUpperCase(),key=pos==="PK"?"K":pos==="HB"?"RB":pos;
    if(!currentGame||shelf.hidden||!isPregame()||!nflGame()||player?.eventKey!==currentGame.id||
       !currentGame.teams.some(t=>String(t.id)===String(player.teamId))||
       !board.forecastMarket(key,market)||!Number.isFinite(target))return false;
    const prior=loadedProfile;
    comparison={name:player.name,playerId:String(player.id),teamId:String(player.teamId),market,target};
    teamId=comparison.teamId;position=key;
    shelf.open=true;begin();
    if(prior!==wanted())restoreProfile();
    requestSelected();render();
    compareHost.querySelector("h4")?.focus({preventScroll:true});
    compareHost.scrollIntoView({block:"start"});
    return true;
  }
  let surface="slip", inlineMount=null, builderMount=null;
  const inlineReviewButton=el("button","Review slip (0)");
  inlineReviewButton.type="button";inlineReviewButton.hidden=true;
  inlineReviewButton.onclick=()=>config.reviewSlip?.();
  shelf.querySelector(".dk-board-actions")?.append(inlineReviewButton);
  const identity=game=>game?game.league+"|"+game.id:"";
  const boardIdentity=game=>identity(game)+"|"+(game?.startsAt||"")+"|"+(game?.state||"");
  function park(){
    if(shelf.parentNode!==shelfHome)shelfHome.append(shelf);
    shelf.open=false;shelf.hidden=true;
  }
  function mount(mountPoint){
    const game=mountPoint?.game,host=mountPoint?.host,open=Boolean(mountPoint?.open);
    if(!game||!host){park();return;}
    const changed=boardIdentity(game)!==boardIdentity(currentGame);
    if(changed){
      clearInterval(timer);clearTimeout(queued);queued=null;timer=null;loadedProfile="";
      epoch++;comparison=null;teamId="";position="";offers=[];players=[];oddsNote="";
      lineCoverage={profile:"",until:0};
      compareHost.hidden=true;compareHost.replaceChildren();expandedByPosition.clear();selectedPlayerId=selectedMarket="";groupMode="player";
      started=false;pendingOdds=false;slowOdds=false;pendingRosters=false;pickStatus.textContent="";
      teamHost.replaceChildren();tabHost.replaceChildren();list.replaceChildren();checked.hidden=true;
    }
    if(changed)currentGame=game;
    const opening=changed||shelf.hidden||!shelf.open;
    if(shelf.parentNode!==host)host.insertBefore(shelf,host.querySelector(".line-projection")||null);
    shelf.hidden=false;
    if(changed||opening||surface==="games")shelf.open=open;
    const scope=BOARD_SPORTS[game.league]?.scope;
    description.textContent=scope?(nflGame()?"Free feed · "+scope+". Loading starts before you open this panel. Older lines may appear for reference while we refresh.":"Free feed · "+scope+". Coverage varies by matchup."):
      "Browse both rosters by position. This league doesn’t have automatic prop prices in our current feed.";
    if(changed||opening)render();else syncPicked();
    if(open){begin();if(!changed&&opening)refreshVisibleOdds();}
  }
  function forMatchup(game,{open=false,host=null}={}){
    builderMount=game&&host?{game,host,open}:null;
    if(surface==="slip")mount(builderMount);
  }
  function showInline(game,host,{inspectPlayer=null}={}){
    if(!game||!host)return false;
    inlineMount={game,host,open:true,inspectPlayer};
    if(surface==="games")mount(inlineMount);
    return true;
  }
  function hideInline(){
    inlineMount=null;
    if(surface==="games")park();
  }
  function showSurface(next){
    if(surface===next)return;
    if(surface==="slip"&&builderMount&&shelf.parentNode===builderMount.host)builderMount.open=shelf.open;
    surface=next;
    const nextMount=next==="games"?inlineMount:next==="slip"?builderMount:null;
    mount(nextMount?.host?.isConnected===false?null:nextMount);
  }
  function inlineGameKey(){return identity(inlineMount?.game);}
  function inspectPlayer(teamId,playerId){
    const callback=surface==="games"?inlineMount?.inspectPlayer:config.inspectPlayer;
    return callback?.(teamId,playerId);
  }
  function canInspectPlayer(){
    return typeof (surface==="games"?inlineMount?.inspectPlayer:config.inspectPlayer)==="function";
  }
  shelf.addEventListener("toggle",begin);
  byMarket.onclick=()=>{groupMode="market";render();};
  byPlayer.onclick=()=>{groupMode="player";render();};
  function connect(add,options={}){addPick=add;config=options;load.onclick=()=>{begin();if(nflGame()){requestSelected(true);render();}else loadPrices();};checkTransfer.onclick=()=>loadPrices(true);}
  return {update,connect,choose,safeLink,forMatchup,findClosest,addStatDraft,warmLeague,checkQuickPick,showInline,hideInline,inlineGameKey,showSurface};
})();
