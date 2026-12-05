const test=require("node:test"),assert=require("node:assert/strict"),colors=require("../team-colors.js");
test("Bears and Packers show distinct navy/orange and green/gold palettes",()=>{
 const chi=colors.palette({id:3},"football/nfl"),gb=colors.palette({id:9},"football/nfl");
 assert.equal(chi.primary,"#0b162a");assert.equal(chi.accent,"#c83803");
 assert.equal(gb.primary,"#203731");assert.equal(gb.accent,"#ffb612");
 assert.notEqual(chi.panel,gb.panel);
});
test("uses supplied team palettes without letting feed text inject styles",()=>{
 const c=colors.palette({color:"00Ab22",alternateColor:"#f0b790"},"hockey/nhl");
 assert.equal(c.primary,"#00ab22");assert.equal(c.accent,"#f0b790");
 const bad=colors.palette({color:"url(https://example.com)",alternateColor:"red; color: red"},"hockey/nhl");
 for(const k of Object.keys(bad)) assert.match(bad[k],/^#[0-9a-f]{6}$/);
});
test("white text stays readable with very bright team colors or missing data",()=>{
 for(const sample of [{color:"ffffff",alternateColor:"ffffff"},{color:"ffff00",alternateColor:"00ffff"},{color:"000000"},{}]){
   const p=colors.palette(sample,"baseball/mlb");
   for(const k of ["panel","row","chip","hover"]) assert.ok(colors.contrast(p[k],p.ink)>=4.5,k);
   assert.ok(colors.contrast(p.chip,"#e1e9f3")>=4.5);
 }
});
