(function(scope){
  "use strict";
  const sports={football:"football",basketball:"basketball",hockey:"hockey",baseball:"baseball"};
  const colors=typeof module==="object"&&module.exports ? require("./team-colors.js") : scope.BGTeamColors;
  function describe(team,league){
    if(!team?.displayName||typeof league!=="string")return null;
    const family=league.split("/")[0];
    const sport=league==="baseball/college-softball"?"softball":Object.hasOwn(sports,family)?sports[family]:null;
    if(!sport)return null;
    const palette=colors.palette(team,league,{badge:true});
    const visibleAccent=[palette.accent,palette.primary,palette.ink].find(color=>colors.contrast(color,palette.panel)>=2.6);
    return {...palette,visibleAccent,sport,name:team.displayName,code:String(team.abbreviation||"").slice(0,6)};
  }
  function paint(doc,view,team,league){
    const body=doc.body, scene=doc.getElementById("team-backdrop");
    const chips=[...doc.querySelectorAll("[data-team-theme-view]")];
    const p=view==="research"||view==="slip"?describe(team,league):null;
    scene.hidden=!p;
    for(const chip of chips)chip.hidden=!p||chip.dataset.teamThemeView!==view;
    if(!p){
      delete body.dataset.teamContext;
      for(const key of ["panel","glow","rim","outline"])body.style.removeProperty("--context-"+key);
      return;
    }
    body.dataset.teamContext=view;
    body.style.setProperty("--context-panel",p.panel);
    body.style.setProperty("--context-glow",p.primary+"92");
    body.style.setProperty("--context-rim",p.visibleAccent+"55");
    body.style.setProperty("--context-outline",p.visibleAccent+"9c");
    const art="#bg-sport-"+p.sport;
    scene.querySelector("use").setAttribute("href",art);
    scene.querySelector(".team-backdrop-code").textContent=p.code;
    for(const chip of chips.filter(x=>!x.hidden)){
      chip.querySelector("use").setAttribute("href",art);
      chip.querySelector(".team-context-name").textContent=p.name;
    }
  }
  const api={describe,paint};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else scope.BGTeamBackdrop=api;
})(globalThis);
