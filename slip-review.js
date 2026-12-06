(function(root) {
  "use strict";
  function estimate(legs, mode, stake) {
    if (!legs.length) return { message: "Add a pick to see an estimate." };
    if (mode === "parlay") {
      if (legs.length < 2) return { message: "Add another pick to compare a parlay." };
      // The odds feed and scoreboard use different event IDs. Don't infer that
      // mixed sources, shared picks, or manually entered picks are independent.
      const groups = legs.map(p => p.dk ? ["dk", p.dk.offer?.event] : ["scoreboard", p.event]);
      if (groups.some(([feed, id]) => !id || feed !== groups[0][0])) {
        return { message: "Can't verify these are separate games. Use Singles for an estimate." };
      }
      if (new Set(groups.map(([,id]) => id)).size !== groups.length) {
        return { message: "Same-game odds are set by the sportsbook. Use Singles for an estimate." };
      }
    }
    const odds = legs.map(({p}) => p > 0 ? 1 + p / 100 : 1 + 100 / Math.abs(p));
    const total = mode === "parlay" ? stake : stake * odds.length;
    const returned = mode === "parlay" ? stake * odds.reduce((a,b)=>a*b,1) : stake * odds.reduce((a,b)=>a+b,0);
    if (!Number.isFinite(total) || !Number.isFinite(returned) || stake < 0 || odds.some(n => !Number.isFinite(n) || n <= 1)) {
      return { message: "Enter a valid amount and odds." };
    }
    return { total, returned, profit: returned - total };
  }
  if (typeof module === "object" && module.exports) module.exports = { estimate };
  else root.BGSlipReview = { estimate };
})(typeof window === "undefined" ? globalThis : window);
