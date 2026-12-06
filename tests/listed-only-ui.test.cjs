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
 assert.match(html,/>Copy for QuickPickBot<\/button>/);
 assert.match(html,/BGSlipReview\.quickPickText\(legs\)/);
 assert.doesNotMatch(html,/id="stake"|Estimate payouts/);
});
