(function(root) {
  "use strict";
  const cleanText=(value,max)=>typeof value==="string"?value.replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,max):"";
  function milestones(stat,prediction){
    if(typeof stat!=="string"||!Number.isFinite(prediction)||Math.abs(prediction)>100000)return [];
    const step=/passing yards/i.test(stat)?25:/yards/i.test(stat)?10:1;
    const center=Math.max(2*step,Math.round(prediction/step)*step);
    return [center-step,center,center+step];
  }
  function cleanDraft(draft){
    if(!draft||!Number.isSafeInteger(draft.threshold)||draft.threshold<1||draft.threshold>100050)return null;
    const player=cleanText(draft.player,120),stat=cleanText(draft.stat,95);
    if(!player||!stat)return null;
    return {player,stat,threshold:draft.threshold};
  }
  function draftPick(player,stat,threshold,game){
    const data=cleanDraft({player,stat,threshold});
    if(!data||!/^\d{1,20}$/.test(String(game?.id)))return null;
    const match=cleanText(game.matchup,160);
    const name=data.player+" · "+data.threshold+"+ "+data.stat;
    return {name,p:null,event:String(game.id),matchup:match||null,
      propKey:"draft/"+game.id+"/"+JSON.stringify([data.player,data.stat,data.threshold]),draft:data};
  }
  function moneylineMatchup(competitors,startsAt){
    if(!Array.isArray(competitors))return null;
    const names=["away","home"].map(side=>cleanText(competitors.find(t=>t?.homeAway===side)?.team?.displayName,56));
    if(!names.every(Boolean))return null;
    const date=typeof startsAt==="string"?new Date(startsAt):null;
    const when=date&&Number.isFinite(date.valueOf())?new Intl.DateTimeFormat("en-US",{
      timeZone:"America/Chicago",year:"numeric",month:"short",day:"numeric"
    }).format(date):"";
    return names.join(" @ ")+(when?", "+when:"");
  }
  function quickPickText(legs){
    return legs.map(l=>{
      const draft=cleanDraft(l.draft), matchup=cleanText(l.matchup,160);
      const name=draft?draft.player+" "+draft.threshold+"+ "+draft.stat:
        cleanText(l.name,300).replace(/\s*\((?:DraftKings|FanDuel|BetMGM|Caesars|Fanatics|TheScore US)\)$/i,"").replace(/ · /g," ");
      return name.replace(/\s+money\s*line$/i," Moneyline")+(matchup?" ("+matchup+")":"");
    }).filter(Boolean).join("\n");
  }
  function estimate(legs, mode, stake) {
    if(legs.some(l=>l.draft))return {message:"Draft selections have no sportsbook odds."};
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
  if (typeof module === "object" && module.exports) module.exports = { estimate, milestones, cleanDraft, draftPick, moneylineMatchup, quickPickText };
  else root.BGSlipReview = { estimate, milestones, cleanDraft, draftPick, moneylineMatchup, quickPickText };
})(typeof window === "undefined" ? globalThis : window);
