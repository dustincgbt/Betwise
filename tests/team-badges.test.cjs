const test=require("node:test"), assert=require("node:assert/strict");
const badges=require("../team-badges.js");
test("short team labels work even if the ESPN directory is offline",()=>{
 assert.equal(badges.abbreviation({id:3,displayName:"Chicago Bears"},"football/nfl"),"CHI");
 assert.equal(badges.abbreviation({id:9,displayName:"Green Bay Packers"},"football/nfl"),"GB");
 assert.equal(badges.abbreviation({id:12,abbreviation:"NYJ"},"football/nfl"),"NYJ");
});
test("full names and abbreviations match without case or accent sensitivity",()=>{
 const t={id:9,displayName:"Green Bay Packers"};
 for(const q of ["green bay","Packers","GB","bay Packers"]) assert.equal(badges.match(t,"football/nfl",q),true);
 assert.equal(badges.match(t,"football/nfl","bears"),false);
});
test("original background shape is stable and varies across teams",()=>{
 const types=[{displayName:"Chicago Bears"},{displayName:"Green Bay Packers"},{displayName:"Buffalo Bills"}];
 assert.ok(new Set(types.map(t=>badges.motif(t,"football/nfl"))).size>1);
 assert.equal(badges.motif(types[0],"football/nfl"),badges.motif(types[0],"football/nfl"));
});
