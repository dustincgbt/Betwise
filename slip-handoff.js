window.BGSlip = (() => {
  "use strict";
  const api = "https://betwise-api.dustinabbitt03.workers.dev";
  const $ = (id) => document.getElementById(id);
  const button = $("open-dk"), status = $("handoff-status"), link = $("open-dk-ready");
  const retryText = "You can still copy the picks as text.";
  let generation = 0;
  function safeLink(raw) {
    try {
      const u = new URL(raw);
      return u.origin === "https://www.gambly.com" && !u.username && !u.password && !u.hash &&
        u.pathname.startsWith("/deeplink/odds/") && u.searchParams.get("utm_campaign") === "betwise" ? u.href : null;
    } catch { return null; }
  }
  function choose(legs, now = Date.now()) {
    if (!legs.length) return {reason:"Add a pick to start."};
    if (legs.length > 20) return {reason:"Only up to 20 supported picks can transfer at once."};
    if (legs.some(l=>!l.dk)) return {reason:"This slip includes research picks that DraftKings can’t import directly. Copy them as text or try the Pikkit option below."};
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
  function update(legs) {
    generation++;
    current=legs.slice();
    syncPicked();
    resetLink();
    const pick=choose(current);
    const visible=current.length>0;
    $("quickpick-fallback").hidden=!visible;
    button.hidden=!visible;
    button.disabled=!!pick.reason;
    button.textContent="Open in DraftKings";
    status.textContent=pick.reason||(current.length===1?"Opens this pick for review. Confirm the current line in DraftKings.":"Opens only if DraftKings can import every pick. Confirm the current lines there.");
  }
  button.addEventListener("click",async()=>{
    const pick=choose(current), token=++generation;
    resetLink();
    if(pick.reason) {button.disabled=true;status.textContent=pick.reason;return}
    if(pick.href) { window.location.assign(pick.href);return }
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
    research=$("dk-roster-research"), playerMenu=$("dk-research-player");
  const BOARD_SPORTS={
    "football/nfl":{route:"nfl",scope:"NFL passing yards"},
    "basketball/nba":{route:"nba",scope:"NBA free throws made"},
    "hockey/nhl":{route:"nhl",scope:"NHL shots on goal"}
  };
  let epoch=0, currentGame=null, position="All", offers=[], players=[], rosterNote="", oddsNote="", started=false,
      pendingOdds=false, pendingRosters=false, addPick, config={};
  const quoteId=(id,points)=>JSON.stringify([String(id),String(points)]);
  const listedBooks=new Set(["DraftKings","FanDuel","BetMGM","Caesars","Fanatics","TheScore US"]);
  const lookupKey=o=>JSON.stringify([normalize(o.player),o.market.toLowerCase(),o.line,o.side,o.book]);
  const localKey=(game,o)=>"listed-prop/"+game.id+"/"+lookupKey(o);
  const normalize=s=>String(s||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g," ").trim();
  const board=BGMatchupPropBoard;
  const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  const isPregame=()=>currentGame?.state!=="in"&&Date.parse(currentGame?.startsAt)>Date.now();
  function syncPicked(){
    const ids=new Set(current.flatMap(x=>[x.propKey,x.dk?.offer?quoteId(x.dk.offer.id,x.dk.offer.points):null]).filter(Boolean));
    for(const btn of list.querySelectorAll("[data-quote]")){
      const selected=ids.has(btn.dataset.quote)||ids.has(btn.dataset.localQuote);
      btn.setAttribute("aria-pressed",String(selected));
      btn.querySelector(".dk-quote-state").textContent=selected?(btn.dataset.canUpgrade==="true"?"Link pick":"Added"):"Add";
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
  function render(){
    if(!currentGame)return;
    const positions=board.tabs(players,offers,currentGame.league);
    const allMarkets=board.cards(offers,players,"All");
    if(position!=="All"&&!positions.includes(position))position="All";
    const oldFocus=tabHost.contains(document.activeElement)?document.activeElement.dataset.position:"";
    tabHost.replaceChildren(...["All",...positions].map(key=>{
      const count=allMarkets.reduce((a,c)=>a+(key==="All"||c.position===key?c.offers.length:0),0);
      const b=el("button",key+(count?" "+count:""));b.type="button";
      b.dataset.position=key;b.setAttribute("aria-pressed",String(key===position));
      b.setAttribute("aria-label",key==="All"?"All positions":board.tabName(key,currentGame.league)+" ("+key+")");
      b.onclick=()=>{position=key;pickStatus.textContent="";render();};
      return b;
    }));
    if(oldFocus)[...tabHost.children].find(b=>b.dataset.position===oldFocus)?.focus({preventScroll:true});
    const markets=position==="All"?allMarkets:allMarkets.filter(m=>m.position===position);
    list.replaceChildren();
    for(const m of markets){
      const row=el("li",null,"dk-market-row"),label=el("div",null,"dk-market-label"),buttons=el("div",null,"dk-quote-actions");
      label.append(el("strong",m.name),el("span",[m.team,m.position!=="Other"?m.position:"",m.market,m.book].filter(Boolean).join(" · ")));
      for(const o of m.offers){
        const b=el("button",null,"dk-quote"); b.type="button";
        b.dataset.localQuote=localKey(currentGame,o);
        if(o.offer)b.dataset.quote=quoteId(o.offer.id,o.offer.points);
        else b.dataset.quote=b.dataset.localQuote;
        b.dataset.canUpgrade=String(Boolean(o.offer&&current.some(p=>p.propKey===b.dataset.localQuote&&!p.dk)));
        const price=(o.price>0?"+":"")+o.price;
        b.append(el("span",(o.side==="Over"?"O ":"U ")+o.line,"dk-quote-line"),
          el("strong",price),el("span","Add","dk-quote-state"));
        b.setAttribute("aria-label","Add "+m.name+" "+o.side+" "+o.line+" "+m.market+" at "+price);
        b.onclick=()=>{
          if(!isPregame()||(o.offer?.until||o.until)<=Date.now()){pickStatus.textContent="This price is no longer available to add. Refresh odds for a current line.";return;}
          const added=addPick?.({
            name:m.name+" · "+o.side+" "+o.line+" "+m.market+" ("+o.book+")",
            matchup:o.matchup,p:o.price,event:currentGame.id,propKey:b.dataset.localQuote,
            ...(o.offer?{dk:{href:o.href,offer:o.offer}}:{})
          });
          pickStatus.textContent=added?m.name+" added to your Bet Slip.":"That price is already in your Bet Slip.";
          syncPicked();
        };
        buttons.append(b);
      }
      row.append(label,buttons);list.append(row);
    }
    const scope=BOARD_SPORTS[currentGame.league];
    hint.textContent=(!started?"Open this panel to see the matchup’s players.":
      pendingOdds?"Checking listed prop prices…":
      markets.length?(oddsNote||"Tap a listed price to add it as a research pick. Exact DraftKings transfer is separate."):
      oddsNote||"No priced props are listed for "+(position==="All"?"this matchup":position)+" right now.")+
      (pendingRosters?" Loading player positions…":rosterNote?" "+rosterNote:"");
    const prior=playerMenu.value, roster=players.filter(p=>position==="All"||p.position===position)
      .sort((a,b)=>a.name.localeCompare(b.name));
    playerMenu.replaceChildren(new Option("Choose a player",""),...roster.map(p=>new Option(p.name+(p.team?" · "+p.team:""),p.teamId+"/"+p.id)));
    if([...playerMenu.options].some(o=>o.value===prior))playerMenu.value=prior;
    research.hidden=!roster.length;
    $("dk-view-research").disabled=!playerMenu.value;
    load.hidden=!scope||!isPregame();load.disabled=pendingOdds;
    checkTransfer.hidden=load.hidden;checkTransfer.disabled=pendingOdds;
    syncPicked();
  }
  async function loadPrices(signed=false){
    const scope=BOARD_SPORTS[currentGame?.league],game=currentGame,token=epoch;
    if(!scope||!isPregame()||pendingOdds)return;
    pendingOdds=true;oddsNote="";pickStatus.textContent="";if(!signed)offers=[];render();
    try{
      const route=signed?"draftkings-props/":"site-props/";
      const r=await fetch(api+"/api/"+route+scope.route,{signal:AbortSignal.timeout(scope.route==="nba"?22000:50000)});
      const data=await r.json();
      if(token!==epoch)return;
      if(!r.ok||data.league!==scope.route||!Array.isArray(data.rows))throw Error("unavailable");
      const at=Date.parse(data.asOf),now=Date.now();
      if(Number.isFinite(at)&&now-at>10*60000)throw Error("stale");
      const until=now+90000, fresh=[];
      for(const row of data.rows.filter(r=>sameMatch(r,game)).slice(0,180)){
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
      if(signed){
        const verified=new Map(fresh.map(row=>[lookupKey(row),row]));
        offers=offers.map(row=>{
          const quote=verified.get(lookupKey(row));
          if(!quote)return row;
          verified.delete(lookupKey(row));return quote;
        }).concat([...verified.values()]);
        oddsNote=fresh.length?"Matching DraftKings offers are ready. Tap a price to save or link that pick.":
          "No exact DraftKings transfer links for this matchup right now.";
      }else offers=fresh;
    }catch{if(token===epoch)oddsNote=signed?"Couldn’t check DraftKings transfer right now. Listed prices can still be saved as research picks.":
      "The prop feed couldn’t load. No prices are shown until the feed returns them.";}
    finally{if(token===epoch){pendingOdds=false;render();}}
  }
  async function loadRoster(){
    const token=epoch,game=currentGame;
    if(!game||typeof config.getRoster!=="function")return;
    pendingRosters=true;render();
    const result=await Promise.allSettled(game.teams.map(t=>config.getRoster(game.league,t.id)));
    if(token!==epoch)return;
    players=result.flatMap((r,i)=>r.status==="fulfilled"?board.roster(r.value,game.teams[i]):[]);
    pendingRosters=false;
    if(!players.length)rosterNote="Player positions are unavailable for this matchup.";
    else if(result.some(r=>r.status==="rejected"))rosterNote="One roster couldn’t load; some players may be ungrouped.";
    render();
  }
  function begin(){
    if(!currentGame||!shelf.open||started)return;
    started=true;
    loadRoster();
    if(BOARD_SPORTS[currentGame.league]&&isPregame())loadPrices();
    else{
      oddsNote=isPregame()?"Automatic prop prices aren’t available for this league. You can still browse player research.":
        "This matchup has started. This panel doesn’t list live odds.";
      render();
    }
  }
  function forMatchup(game,{open=false,host=null}={}){
    epoch++;currentGame=game;position="All";offers=[];players=[];rosterNote="";oddsNote="";
    started=false;pendingOdds=false;pendingRosters=false;pickStatus.textContent="";
    tabHost.replaceChildren();list.replaceChildren();research.hidden=true;
    if(host&&game)host.insertBefore(shelf,host.querySelector(".line-projection")||host.lastElementChild);
    else shelfHome.append(shelf);
    shelf.hidden=!game||!host;shelf.open=Boolean(game&&host&&open);
    if(!game)return;
    const scope=BOARD_SPORTS[game.league]?.scope;
    description.textContent=scope?"Current free-feed market: "+scope+". Other positions may have research but no listed price.":
      "Browse both rosters by position. This league doesn’t have automatic prop prices in our current feed.";
    render();if(open)begin();
  }
  shelf.addEventListener("toggle",begin);
  playerMenu.onchange=()=>{$("dk-view-research").disabled=!playerMenu.value;};
  $("dk-view-research").onclick=()=>{
    const [team,player]=playerMenu.value.split("/");
    if(team&&player)config.inspectPlayer?.(team,player);
  };
  function connect(add,options={}){addPick=add;config=options;load.onclick=()=>{begin();loadPrices();};checkTransfer.onclick=()=>loadPrices(true);}
  return {update,connect,choose,safeLink,forMatchup};
})();
