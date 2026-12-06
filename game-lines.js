(() => {
  "use strict";
  const n = (tag, value, cls) => {
    const el = document.createElement(tag);
    if (value != null) el.textContent = value;
    if (cls) el.className = cls;
    return el;
  };
  const signed = (p) => p > 0 ? "+" + p : String(p);
  function allowedHandoff(raw) {
    try {
      const u = new URL(raw);
      if (u.username || u.password || u.origin !== "https://www.gambly.com" ||
          !/^\/deeplink\/odds\/[0-9]+\/[0-9]+\/(?:_|[+-]?[0-9]+(?:\.[0-9]+)?)$/.test(u.pathname) ||
          u.searchParams.get("utm_campaign") !== "betwise") return null;
      return u.href;
    } catch { return null; }
  }
  function marketTable(rows, options = {}) {
    const { onLocal, demo = false } = options;
    const table = n("table", null, "game-market-grid");
    table.setAttribute("aria-label", "Spread, over/under and moneyline");
    const head = table.createTHead().insertRow();
    for (const label of ["Team", "Spread", "Over / Under", "Moneyline"]) {
      const h = n("th", label);
      h.scope = "col";
      head.append(h);
    }
    const body = table.createTBody();
    const favorite = demo ? null : window.BGGameMarkets?.moneylineOutlook(rows)?.favorite;
    for (const [rowIndex, row] of rows.entries()) {
      const tr = body.insertRow();
      const team = n("th", row.team);
      team.scope = "row";
      if (row.fullTeam) team.title = row.fullTeam;
      tr.append(team);
      for (const [marketIndex, m] of row.markets.entries()) {
        const td = tr.insertCell();
        if (!m) {
          const blank = n("span", "—", "game-price-empty");
          blank.setAttribute("aria-label", "Not listed");
          td.append(blank);
          continue;
        }
        const href = !demo && allowedHandoff(m.href);
        const control = n(href ? "a" : "button", null, "game-price");
        if (href) {
          control.href = href;
          control.target = "_blank";
          control.rel = "noopener noreferrer";
        } else {
          control.type = "button";
          control.addEventListener("click", () => onLocal?.(m, control));
        }
        control.append(n("strong", m.line || "Win"));
        if (favorite === rowIndex && marketIndex === 2) control.classList.add("game-moneyline-favorite");
        const role = marketIndex === 2 && favorite != null ? (rowIndex === favorite ? "Favorite" : "Underdog") : "";
        if (role) control.append(n("small", role, "moneyline-side"));
        control.setAttribute("aria-label", m.name + (role ? ", " + role.toLowerCase() : "") +
          (demo ? ". Try preview selection" : href ? ". Open in " + m.book + " (new tab)" : ". Add to research slip"));
        td.append(control);
      }
    }
    return table;
  }
  const sample = [
    {team:"WAKE", fullTeam:"Wake Forest", markets:[
      {name:"Wake Forest spread +3",line:"+3",price:-108},
      {name:"Over 58.5",line:"O 58.5",price:-112},
      {name:"Wake Forest moneyline",price:130}]},
    {team:"MIA", fullTeam:"Miami", markets:[
      {name:"Miami spread -3",line:"-3",price:-112},
      {name:"Under 58.5",line:"U 58.5",price:-108},
      {name:"Miami moneyline",price:-155}]}
  ];
  const demoCard = document.getElementById("game-lines-example");
  if (demoCard) {
    const output = document.getElementById("game-lines-demo-status");
    const grid = marketTable(sample, {demo:true, onLocal(m, button) {
      grid.querySelectorAll("[aria-pressed]").forEach(el => el.setAttribute("aria-pressed", "false"));
      button.setAttribute("aria-pressed","true");
      output.textContent = m.name + " selected. With a matching live sportsbook link, this tap would open that selection in DraftKings. This sample stays here.";
    }});
    grid.querySelectorAll("button").forEach(el => el.setAttribute("aria-pressed", "false"));
    demoCard.querySelector("[data-sample-grid]").replaceWith(grid);
  }
  window.BetterGamblersGameLines = {marketTable, allowedHandoff};
})();
