(() => {
  "use strict";
  const el = document.getElementById("connected-props");
  if (!el) return;
  const q = (id) => el.querySelector("#" + id);
  const league = q("feed-league"), load = q("feed-load"), search = q("feed-search"),
    status = q("feed-status"), list = q("feed-list"), more = q("feed-more");
  const api = "https://betwise-api.dustinabbitt03.workers.dev/api/site-props/";
  const cache = new Map();
  let result = null, limit = 30, generation = 0, controller;
  const node = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  function render() {
    list.replaceChildren();
    more.hidden = true;
    if (!result) return;
    const term = search.value.trim().toLowerCase();
    const rows = result.rows.filter((r) =>
      [r.player,r.matchup,r.book].some(s => typeof s === "string" && s.toLowerCase().includes(term)));
    const date = result.asOf && new Date(result.asOf);
    const when = date && !Number.isNaN(date.valueOf()) ? " · Feed updated " + date.toLocaleTimeString() : "";
    status.textContent = result.market + " · " + (rows.length ? rows.length + " listed lines" : "No matching lines") + when;
    for (const r of rows.slice(0,limit)) {
      let href;
      try { href = new URL(r.href); } catch { continue; }
      if (href.origin !== "https://www.gambly.com" || !href.pathname.startsWith("/deeplink/odds/") ||
          !href.searchParams.get("utm_campaign") || !Number.isFinite(r.line) || !Number.isInteger(r.price)) continue;
      const item = node("li",null,"player");
      item.append(node("strong",r.player),node("span",r.matchup));
      item.append(node("span",r.side + " " + r.line + " · " + (r.price > 0 ? "+" : "") + r.price));
      const link = node("a","View at " + (r.book === "Sportsbook" ? "sportsbook" : r.book));
      link.href = href.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label",link.textContent + ": " + r.player + ", " + result.market + ", " + r.side + " " + r.line);
      item.append(link);
      list.append(item);
    }
    more.hidden = rows.length <= limit;
  }
  function reset() {
    generation++;
    controller?.abort();
    result = null;
    limit = 30;
    load.disabled = false;
    list.replaceChildren();
    more.hidden = true;
    search.disabled = true;
    search.value = "";
    status.textContent = "Choose Load props to check current lines.";
  }
  league.addEventListener("change", reset);
  search.addEventListener("input", () => { limit = 30; render(); });
  more.addEventListener("click", () => { limit += 30; render(); });
  load.addEventListener("click", async () => {
    const sport = league.value;
    if (!["nba","nfl","nhl"].includes(sport)) return;
    const token = ++generation;
    const hit = cache.get(sport);
    load.disabled = true;
    status.textContent = "Loading player props…";
    const requestController = new AbortController();
    controller = requestController;
    const timeout = setTimeout(() => requestController.abort(), sport !== "nba" ? 35000 : 14000);
    try {
      let data = hit && Date.now() < hit.until && hit.data;
      if (!data) {
        const res = await fetch(api + sport,{signal:requestController.signal});
        if (!res.ok) throw Error("feed");
        data = await res.json();
        if (!data || data.league !== sport || !Array.isArray(data.rows) || typeof data.market !== "string") throw Error("schema");
        cache.set(sport,{data,until:Date.now()+90000});
      }
      if (token !== generation) return;
      result = data;
      limit = 30;
      search.disabled = false;
      render();
    } catch {
      if (token === generation) {
        result = null;
        list.replaceChildren();
        more.hidden = true;
        search.disabled = true;
        status.textContent = "The feed couldn’t load. Try again in a minute, or use manual entry below.";
      }
    } finally {
      clearTimeout(timeout);
      if (token === generation) load.disabled = false;
    }
  });
})();
