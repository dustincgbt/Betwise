const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const html=fs.readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
test("site removes manual pick and odds entry without removing the published odds or projection views",()=>{
 for(const id of ["legname","legprice","addleg","propdialog","propline","propprice","propadd"])assert.doesNotMatch(html,new RegExp('id="'+id+'"'));
 assert.match(html,/id="dk-board"/);
 assert.match(html,/id="ai-predictions"/);
 assert.match(html,/id="saved-picks"/);
});
test("the matchup prop panel asks for team and position before listing players",()=>{
 assert.match(html,/id="dk-board"[\s\S]*?id="dk-team-tabs"[\s\S]*?id="dk-position-tabs"[^>]*hidden[\s\S]*?id="dk-board-lines"/);
});
test("the slip uses line-only text handoff and does not offer amounts or payout controls",()=>{
 assert.match(html,/>Check &amp; copy for QuickPick<\/button>/);
 assert.match(html,/BGSlipReview\.quickPickText\(snapshot\)/);
 assert.doesNotMatch(html,/id="stake"|Estimate payouts/);
});
test("pregame cards keep one visible selections table and stop accepting picks at game time",()=>{
 const css=fs.readFileSync(require("node:path").join(__dirname,"../games-market-expander.css"),"utf8");
 assert.match(html,/if\(state==='pre'\)paintGameLines\(board\)/);
 assert.match(html,/onBoard:paintGameLines/);
 assert.match(html,/if\(Date\.parse\(e\.date\)<=Date\.now\(\)\)/);
 assert.doesNotMatch(css,/game-market-at-glance/);
});
