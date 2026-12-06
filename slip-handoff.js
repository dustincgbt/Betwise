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
  const shelf=$("dk-board"), list=$("dk-board-lines"), load=$("dk-load"), league=$("dk-league"), hint=$("dk-board-status");
  let activeRequest=0, matchup=null;
  function forMatchup(game){
    matchup=game;
    activeRequest++;
    list.replaceChildren();
    shelf.hidden=true;
    shelf.open=false;
    load.disabled=false;
    if(!game)return;
    const sport={"football/nfl":"nfl","basketball/nba":"nba","hockey/nhl":"nhl"}[game.league];
    if(!sport)return;
    league.value=sport;
    shelf.hidden=false;
    hint.textContent="Load available DraftKings picks for this matchup.";
  }
  const normalize=s=>String(s||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g," ").trim();
  function sameMatch(row){
    if(!matchup)return false;
    if(!Number.isFinite(Date.parse(row.startsAt))||Math.abs(Date.parse(row.startsAt)-Date.parse(matchup.startsAt))>3*60*60*1000)return false;
    const parts=String(row.matchup||"").split(/\s+@\s+/);
    if(parts.length!==2)return false;
    return ["away","home"].every((side,i)=>{
      const t=matchup.teams.find(x=>x.homeAway===side);
      if(!t)return false;
      const names=[t.abbreviation,t.name,t.shortDisplayName].map(normalize).filter(x=>x.length>=2);
      const padded=" "+normalize(parts[i])+" ";
      return names.some(name=>padded.includes(" "+name+" "));
    });
  }
  league.onchange=()=>{activeRequest++;list.replaceChildren();hint.textContent="Load DraftKings picks for this league.";load.disabled=false;};
  function connect(add) {
    load.onclick=async()=>{
      const sport=league.value, token=++activeRequest;
      list.replaceChildren();
      load.disabled=true;
      hint.textContent="Looking up available picks…";
      try{
        const r=await fetch(api+"/api/draftkings-props/"+sport,{signal:AbortSignal.timeout(sport==="nba"?16000:36000)});
        const data=await r.json();
        if(token!==activeRequest)return;
        if(!r.ok||data.league!==sport||!Array.isArray(data.rows))throw Error("unavailable");
        for(const row of data.rows.filter(sameMatch).slice(0,30)){
          const href=safeLink(row.href);
          if(row.book!=="DraftKings"||!href||typeof row.player!=="string"||
             !["Over","Under"].includes(row.side)||!Number.isFinite(row.line)||!Number.isInteger(row.price)||
             !row.offer||row.offer.until<=Date.now()||!new URL(href).pathname.startsWith("/deeplink/odds/1/"))continue;
          const item=document.createElement("li"), label=document.createElement("div"), name=document.createElement("strong"),
            detail=document.createElement("span"), action=document.createElement("button");
          item.className="dk-market-row";name.textContent=row.player;
          detail.textContent=row.side+" "+row.line+" "+data.market.toLowerCase()+" · "+row.matchup;
          label.append(name,detail);
          action.type="button";action.textContent=(row.price>0?"+":"")+row.price+"  Add";
          action.setAttribute("aria-label","Add "+name.textContent+" "+row.side+" "+row.line+" "+data.market);
          action.onclick=()=>{
            if(row.offer.until<=Date.now()){hint.textContent="That line expired. Reload DraftKings picks.";return}
            hint.textContent=add({
              name:row.player+" · "+row.side+" "+row.line+" "+data.market,
              matchup:row.matchup,p:row.price,event:row.offer.event,dk:{href,offer:row.offer}
            })?"Pick added to your slip.":"That pick is already in your slip.";
          };
          item.append(label,action);list.append(item);
        }
        hint.textContent=list.children.length ? "Delayed odds. Confirm the current line in DraftKings." : "No eligible DraftKings picks for this matchup right now. You can still build and copy a slip.";
      }catch{
        if(token===activeRequest)hint.textContent="DraftKings picks aren’t available here right now. You can still build and copy a slip.";
      }finally{if(token===activeRequest)load.disabled=false;}
    };
  }
  return {update,connect,choose,safeLink,forMatchup};
})();
