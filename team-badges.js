(function(scope){
  "use strict";
  const nfl=["","ATL","BUF","CHI","CIN","CLE","DAL","DEN","DET","GB","TEN","IND","KC","LV","LAR","MIA","MIN","NE","NO","NYG","NYJ","PHI","ARI","PIT","LAC","SF","SEA","TB","WSH","CAR","JAX","BAL","HOU"];
  const nflById=Object.fromEntries(nfl.slice(1,31).map((code,i)=>[String(i+1),code]));
  nflById["33"]="BAL";nflById["34"]="HOU";
  const name=t=>String(t?.displayName||t?.shortDisplayName||t?.name||"Team");
  const normalize=value=>String(value??"").toLocaleLowerCase().normalize("NFKD").replace(/\p{Diacritic}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
  function abbreviation(team,league){
    const provided=normalize(team?.abbreviation).replaceAll(" ","").toUpperCase();
    if(provided.length>=2&&provided.length<=6)return provided;
    if(league==="football/nfl"&&Object.hasOwn(nflById,String(team?.id)))return nflById[String(team.id)];
    const words=normalize(name(team)).split(" ").filter(Boolean);
    const guess=words.length>=3?words.slice(0,5).map(w=>w[0]).join(""):words[0]?.slice(0,3);
    return (guess||"TM").toUpperCase();
  }
  function match(team,league,query){
    const q=normalize(query);
    if(!q)return true;
    return [name(team),team?.shortDisplayName,team?.name,abbreviation(team,league)].some(x=>normalize(x).includes(q)) ||
      q.split(" ").every(token=>normalize(name(team)).includes(token));
  }
  function motif(team,league){
    const key=league+"/"+name(team);
    let hash=2166136261;
    for(const ch of key)hash=Math.imul(hash^ch.charCodeAt(0),16777619)>>>0;
    return ["prism","grid","orbit","drift"][hash%4];
  }
  function build(doc,team,league,onClick,withName=false){
    const label=name(team), badge=doc.createElement("button"), text=doc.createElement("span");
    const colors=scope.BGTeamColors.palette(team,league,{badge:true});
    badge.type="button";badge.className="bg-team-badge";badge.dataset.teamId=String(team.id);
    badge.dataset.motif=motif(team,league);
    badge.title=label+(team.customPalette?" · Original site palette":"");badge.setAttribute("aria-label",label);
    badge.style.setProperty("--badge-primary",colors.primary);
    badge.style.setProperty("--badge-accent",colors.accent);
    badge.style.setProperty("--badge-panel",colors.panel);
    text.className="bg-team-badge-code";text.textContent=abbreviation(team,league);text.setAttribute("aria-hidden","true");
    badge.append(text);
    if(withName){
      const full=doc.createElement("span");
      full.className="bg-team-badge-full";full.textContent=label;full.setAttribute("aria-hidden","true");badge.append(full);
    }
    badge.addEventListener("click",onClick);
    return badge;
  }
  function mark(container,active){
    for(const b of container.querySelectorAll(".bg-team-badge"))b.setAttribute("aria-pressed",String(b.dataset.teamId===String(active)));
  }
  const api={abbreviation,match,motif,build,mark};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else scope.BGTeamBadges=api;
})(globalThis);
