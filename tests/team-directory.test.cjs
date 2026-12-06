const test=require('node:test'),assert=require('node:assert/strict');
const dir=require('../team-directory.js'),{palette}=require('../team-colors.js');
const leagues={
 'football/nfl':32,'basketball/nba':30,'baseball/mlb':30,'hockey/nhl':32,'basketball/wnba':14,
 'football/college-football':763,'basketball/mens-college-basketball':365,
 'basketball/womens-college-basketball':363,'baseball/college-baseball':437,'baseball/college-softball':446
};
test('every listed league has a complete saved directory with usable badge colors',()=>{
 for(const [league,count] of Object.entries(leagues)){
  const rows=dir.teams(league);
  assert.equal(rows.length,count,league);
  assert.equal(new Set(rows.map(t=>t.id)).size,count,league);
  for(const row of rows){
   assert.match(row.id,/^\d+$/);
   assert.ok(row.displayName);
   assert.match(row.color,/^[0-9a-f]{6}$/);
   assert.notEqual(palette(row,league,{badge:true}).primary,'#526478');
   if(row.customPalette)assert.match(row.alternateColor,/^[0-9a-f]{6}$/);
  }
 }
});
test('same college keeps distinct, sport-specific ESPN IDs for roster requests',()=>{
 const find=l=>dir.teams(l).find(t=>t.displayName==='Alabama Crimson Tide').id;
 assert.equal(find('football/college-football'),'333');
 assert.equal(find('baseball/college-baseball'),'148');
 assert.equal(find('baseball/college-softball'),'560');
});
test('changing a returned row does not alter the saved directory',()=>{
 const first=dir.teams('hockey/nhl')[0];
 const saved=first.color;
 first.color='wrong';
 assert.equal(dir.teams('hockey/nhl')[0].color,saved);
 assert.deepEqual(dir.teams('__proto__'),[]);
});
