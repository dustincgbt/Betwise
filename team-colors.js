(function(scope) {
  "use strict";
  const panelBase="#111b26", lineBase="#151f2a", ink="#f6f9ff";
  const safe=(value)=>typeof value==="string"&&/^#?[0-9a-f]{6}$/i.test(value)?("#"+value.replace("#","").toLowerCase()):null;
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const color=channels=>"#"+channels.map(c=>Math.round(c).toString(16).padStart(2,"0")).join("");
  const mix=(base, accent, strength)=>color(rgb(base).map((channel,i)=>channel+(rgb(accent)[i]-channel)*strength));
  const luminance=hex=>rgb(hex).map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
    .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  // Use the feed's own team colors whenever present. The named fallbacks also
  // cover older Chicago and Green Bay events whose historical record lacks them.
  const nfl={
    "3":["#0b162a","#c83803"],
    "9":["#203731","#ffb612"]
  };
  function palette(team,league){
    const fallback=league==="football/nfl"?nfl[String(team?.id)]||[]:[];
    const primary=safe(team?.color)||fallback[0]||"#526478";
    const second=safe(team?.alternateColor)||fallback[1]||primary;
    const accent=second===primary?mix(primary,"#e9f1fb",.37):second;
    let panel=mix(panelBase,primary,.69);
    while(contrast(panel,ink)<5.5)panel=mix(panel,"#0b121b",.13);
    const row=mix(lineBase,primary,.29);
    const chip=mix(panelBase,accent,.23), hover=mix(panelBase,accent,.32);
    return {primary,accent,panel,row,chip,hover,ink};
  }
  function set(el,p){
    for(const part of ["primary","accent","panel","row","chip","hover"])el.style.setProperty("--team-"+part,p[part]);
  }
  function paint(card,competition,league){
    const roster=competition?.competitors||[];
    const away=roster.find(t=>t.homeAway==="away"),home=roster.find(t=>t.homeAway==="home");
    if(!away?.team||!home?.team)return card;
    const adapter=card.ownerDocument, left=palette(away.team,league),right=palette(home.team,league);
    const flags=adapter.createElement("div");
    flags.className="game-team-sides";
    // Decorative companion labels: the same identities remain in the title and scores.
    flags.setAttribute("aria-hidden","true");
    for(const [slot,team,colors] of [["Away",away.team,left],["Home",home.team,right]]){
      const cell=adapter.createElement("div"), kind=adapter.createElement("span"), name=adapter.createElement("strong");
      cell.className="game-team-side";
      kind.textContent=slot;name.textContent=team.shortDisplayName||team.abbreviation||team.displayName||slot;
      cell.append(kind,name);set(cell,colors);flags.append(cell);
    }
    card.classList.add("game-team-themed");
    card.style.setProperty("--away-panel",left.panel);
    card.style.setProperty("--home-panel",right.panel);
    card.style.setProperty("--away-primary",left.primary);
    card.style.setProperty("--home-primary",right.primary);
    card.style.setProperty("--away-accent",left.accent);
    card.style.setProperty("--home-accent",right.accent);
    const header=card.querySelector("h3");
    if(header)header.after(flags);
    card.querySelectorAll(".game-market-grid tbody tr").forEach((row,i)=>set(row,i===0?left:right));
    card.querySelectorAll(".scoreline").forEach((row,i)=>set(row,roster[i]?.homeAway==="away"?left:right));
    return card;
  }
  const api={palette,contrast,paint};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else scope.BGTeamColors=api;
})(globalThis);
