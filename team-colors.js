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
  // Color pairs only, keyed by the same team IDs as the saved NFL directory.
  // These are for original patterned badges, not for replacing game-card colors.
  const nflBadgeColors={
    "1":["#a71930","#000000"], // ATL
    "2":["#00338d","#d50a0a"], // BUF
    "3":["#0b162a","#c83803"], // CHI
    "4":["#fb4f14","#000000"], // CIN
    "5":["#472a08","#ff3c00"], // CLE
    "6":["#002a5c","#b0b7bc"], // DAL
    "7":["#0a2343","#fc4c02"], // DEN
    "8":["#0076b6","#bbbbbb"], // DET
    "9":["#203731","#ffb612"], // GB
    "10":["#4495d2","#001532"], // TEN
    "11":["#003b75","#ffffff"], // IND
    "12":["#e31837","#ffb612"], // KC
    "13":["#000000","#a5acaf"], // LV
    "14":["#003594","#ffd100"], // LAR
    "15":["#008e97","#fc4c02"], // MIA
    "16":["#4f2683","#ffc62f"], // MIN
    "17":["#002a5c","#c60c30"], // NE
    "18":["#d3bc8d","#000000"], // NO
    "19":["#003c7f","#c9243f"], // NYG
    "20":["#115740","#ffffff"], // NYJ
    "21":["#06424d","#000000"], // PHI
    "22":["#a40227","#ffffff"], // ARI
    "23":["#000000","#ffb612"], // PIT
    "24":["#0080c6","#ffc20e"], // LAC
    "25":["#aa0000","#b3995d"], // SF
    "26":["#002a5c","#69be28"], // SEA
    "27":["#bd1c36","#3e3a35"], // TB
    "28":["#5a1414","#ffb612"], // WSH
    "29":["#0085ca","#000000"], // CAR
    "30":["#007487","#d7a22a"], // JAX
    "33":["#29126f","#000000"], // BAL
    "34":["#021018","#eb0028"], // HOU
  };
  function palette(team,league,{badge=false}={}){
    const table=badge?nflBadgeColors:nfl;
    const id=String(team?.id);
    const fallback=league==="football/nfl"&&Object.hasOwn(table,id)?table[id]:[];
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
    card.querySelectorAll(".game-market-grid tbody tr").forEach(row=>set(row,row.sectionRowIndex===0?left:right));
    card.querySelectorAll(".scoreline").forEach((row,i)=>set(row,roster[i]?.homeAway==="away"?left:right));
    return card;
  }
  const api={palette,contrast,paint};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else scope.BGTeamColors=api;
})(globalThis);
