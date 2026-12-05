window.BetterGamblersResearch = (() => {
  "use strict";
  const key = "better-gamblers-player-watchlist-v1";
  const n = (tag, value, cls) => {
    const el = document.createElement(tag);
    if (value != null) el.textContent = value;
    if (cls) el.className = cls;
    return el;
  };
  const container = document.getElementById("tracked-players");
  const clean = (p) => {
    if (!p || !/^[0-9]{1,16}$/.test(String(p.id)) || typeof p.name !== "string" ||
        !Array.from(document.getElementById("league").options).some(x => x.value === p.league)) return null;
    const shorten = (s) => typeof s === "string" ? s.slice(0,120) : "";
    return {id:String(p.id), league:p.league, name:shorten(p.name), team:shorten(p.team),
      pos:shorten(p.pos), jersey:shorten(p.jersey), status:shorten(p.status),
      injuries:Array.isArray(p.injuries)?p.injuries.slice(0,6).map(x=>({status:shorten(x?.status||x?.type?.description)})):[],
      teamId:/^[0-9]{1,16}$/.test(String(p.teamId))?String(p.teamId):""};
  };
  let players = [];
  try {
    const value = JSON.parse(localStorage.getItem(key)||"[]");
    if (Array.isArray(value)) players=value.slice(0,40).map(clean).filter(Boolean);
  } catch {}
  const identity = (p) => p.league + "/" + p.id;
  let currentButton = null, open = null;
  function saved(p) { return players.some(row=>identity(row)===identity(p)); }
  function paint() {
    const parent = container.querySelector(".tracked-list");
    document.getElementById("tracked-count").textContent = players.length ? String(players.length)+" saved" : "On this device";
    parent.replaceChildren();
    if (!players.length) parent.append(n("p","Open any player’s profile and choose Follow player to keep them here."));
    for (const p of players) {
      const card = n("li", null, "tracked-player");
      const info = n("div");
      info.append(n("strong",p.name),n("span",[p.team,p.pos].filter(Boolean).join(" · ")||p.league.split("/").at(-1).toUpperCase()));
      const inspect = n("button","Next game");
      inspect.type="button";
      inspect.setAttribute("aria-label","Next game and projections for "+p.name);
      inspect.onclick=()=>open?.(p);
      const remove = n("button","Remove","tracked-remove");
      remove.type="button";
      remove.setAttribute("aria-label","Unfollow "+p.name);
      remove.onclick=()=>{toggle(p); (parent.querySelector("button") || container.querySelector("h3")).focus()};
      card.append(info,inspect,remove);
      parent.append(card);
    }
    if (currentButton) {
      const active = saved(currentButton.p);
      currentButton.node.textContent = active ? "Following player" : "Follow player";
      currentButton.node.setAttribute("aria-pressed",String(active));
    }
  }
  function toggle(p) {
    if (saved(p)) players=players.filter(row=>identity(row)!==identity(p));
    else if (players.length<40) players.unshift(p);
    else {document.getElementById("tracked-status").textContent="Your watchlist holds up to 40 players. Remove one to add another.";return}
    let persistent=true;
    try {localStorage.setItem(key,JSON.stringify(players));} catch {persistent=false}
    paint();
    document.getElementById("tracked-status").textContent=(saved(p)?p.name+" followed.":p.name+" unfollowed.")+(persistent?"":" Changes only last while this page is open.");
  }
  function followButton(raw) {
    const p = clean(raw);
    if (!p) return n("span");
    const button=n("button",saved(p)?"Following player":"Follow player","follow-player");
    button.type="button";
    button.setAttribute("aria-pressed",String(saved(p)));
    button.onclick=()=>toggle(p);
    currentButton={p,node:button};
    return button;
  }
  paint();
  return {followButton,openWith(fn){open=fn}};
})();
