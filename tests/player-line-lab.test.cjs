const test=require("node:test"),assert=require("node:assert/strict");
const {games}=require("../player-forecast.js");
const {samples,stats,choices,numeric}=require("../player-line-lab.js");
const row=(value,venue,id)=>({value,venue,opponentId:id});
test("benchmark counts exact results separately and zero counts as a recorded stat",()=>{
 const result=stats([row(0),row(2),row(4),row(6)],{target:2});
 assert.equal(result.count,4); assert.equal(result.average,3); assert.equal(result.median,3);
 assert.deepEqual([result.above,result.equal,result.below],[2,1,1]);
 assert.equal(numeric(""),null);assert.equal(numeric("-"),null);assert.equal(numeric("2-5"),null);
});
test("location and opponent narrow the window without reaching further back",()=>{
 const rows=[row(99,"away","x"),row(1,"home","x"),row(5,"away","y"),row(8,"away","x")];
 assert.deepEqual(stats(rows,{window:3,venue:"away",opponent:"x",target:5}).rows,[row(8,"away","x")]);
 assert.equal(stats(rows,{window:2,venue:"home",opponent:"x"}).median,null);
});
test("only completed, non-preseason numeric stats enter the study",()=>{
 const event=(id,site,result)=>({gameDate:"2026-10-0"+id,atVs:site,gameResult:result,opponent:{id:"11",displayName:"Test Team"}});
 const data={labels:["YDS","YDS","PCT"],names:["passingYards","rushingYards","completionPct"],displayNames:["Passing Yards","Rushing Yards","Completion Percentage"],events:{1:event(1,"@","L"),2:event(2,"vs","W"),3:event(3,"vs",""),4:event(4,"vs","W")},seasonTypes:[
  {displayName:"Preseason",categories:[{events:[{eventId:"4",stats:["100","100","100"]}]}]},
  {displayName:"Regular Season",categories:[{events:[{eventId:"1",stats:["0","--","50"]},{eventId:"2",stats:["225","37","75"]},{eventId:"3",stats:["99","99","99"]}]}]}]};
 const rows=games(data,Date.parse("2026-12-06"));
 assert.deepEqual(samples(rows,0).map(x=>[x.value,x.venue,x.opponent]),[[0,"away","Test Team"],[225,"home","Test Team"]]);
 assert.deepEqual(choices(data,rows).map(x=>x.label),["Passing Yards","Rushing Yards"]);
});
test("missing stats do not pull older games into a smaller window",()=>{
 const rows=samples([{date:1,stats:[55],event:{gameResult:"W"}},{date:2,stats:["—"],event:{gameResult:"L"}}],0);
 assert.equal(stats(rows,{window:1}).count,0);
 assert.equal(stats(rows,{window:2}).average,55);
});
