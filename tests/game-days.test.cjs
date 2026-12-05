const test=require("node:test"), assert=require("node:assert/strict");
process.env.TZ="America/Chicago";
const days=require("../game-days.js");
const e=(id,date,state)=>({id,date,status:{type:{state}},competitions:[{}]});
test("today uses local dates and includes live carryovers, but no past finals or tomorrow’s games",()=>{
  const events=[
    e("early","2026-12-05T05:59:00Z","post"),
    e("ongoing","2026-12-05T05:50:00Z","in"),
    e("finished","2026-12-05T06:00:00Z","post"),
    e("today","2026-12-06T05:59:59Z","pre"),
    e("tomorrow","2026-12-06T06:00:00Z","pre"),
  ];
  assert.deepEqual(days.collect([{events}],"2026-12-05","today").map(x=>x.id),["ongoing","today","finished"]);
});
test("past date shows finals only, including after midnight UTC when still that local date",()=>{
  const events=[e("a","2026-12-06T03:30:00Z","post"),e("b","2026-12-06T05:00:00Z","in"),e("c","2026-12-06T07:00:00Z","post")];
  assert.deepEqual(days.collect([{events}],"2026-12-05","past").map(x=>x.id),["a"]);
});
test("neighboring dates are deduplicated and the final state wins",()=>{
  const date="2026-12-05T17:00:00Z";
  const result=days.collect([{events:[e("game",date,"pre")]},{events:[e("game",date,"post")]}],"2026-12-05","today");
  assert.equal(result.length,1);assert.equal(days.state(result[0]),"post");
});
test("previous and next days work over month and daylight saving boundaries",()=>{
  assert.equal(days.shift("2026-11-01",1),"2026-11-02");
  assert.deepEqual(days.nearby("2027-01-01"),["2026-12-31","2027-01-01","2027-01-02"]);
  assert.equal(days.parse("2026-02-29"),null);
});
test("future groups skip off days and list both games when they share a date",()=>{
  const events=[e("today","2026-12-06T04:00Z","pre"),e("afterGap","2026-12-13T18:00Z","pre"),e("sameDate","2026-12-13T23:00Z","pre"),e("afterNext","2026-12-21T01:00Z","pre"),e("third","2026-12-25T18:00Z","pre")];
  assert.deepEqual(days.upcoming([{events}], "2026-12-05").map(([d,items])=>[d,items.map(x=>x.id)]), [["2026-12-13",["afterGap","sameDate"]],["2026-12-20",["afterNext"]]]);
});
test("canceled and already-live events are not presented as upcoming",()=>{
  const canceled=e("cancel","2026-12-07T18:00Z","pre");canceled.status.type.name="STATUS_CANCELED";
  assert.deepEqual(days.upcoming([{events:[canceled,e("live","2026-12-07T20:00Z","in")]}],"2026-12-05"),[]);
});
test("calendar candidates can reach across a break without probing every intervening off day",()=>{
  const calendar=Array.from({length:40},(_,i)=>days.shift("2027-01-12",i)+"T08:00Z");
  const dates=days.candidateDays([{leagues:[{calendar}]}],"2026-12-05","hockey/nhl");
  assert.equal(dates[0],"2026-12-06");
  assert.equal(dates[1],"2027-01-12");
});
