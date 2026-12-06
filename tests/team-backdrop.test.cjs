const test=require('node:test'),assert=require('node:assert/strict');
const {describe}=require('../team-backdrop.js'),{teams}=require('../team-directory.js'),{contrast}=require('../team-colors.js');
const groups={
  'football/nfl':'football','football/college-football':'football','basketball/nba':'basketball',
  'basketball/wnba':'basketball','basketball/mens-college-basketball':'basketball',
  'basketball/womens-college-basketball':'basketball','hockey/nhl':'hockey',
  'baseball/mlb':'baseball','baseball/college-baseball':'baseball','baseball/college-softball':'softball'
};
test('every saved team has its own directory palette and art for its sport',()=>{
 let n=0;
 for(const [league,sport] of Object.entries(groups))for(const team of teams(league)){
   const theme=describe(team,league);
   assert.equal(theme.name,team.displayName);
   assert.equal(theme.sport,sport);
   assert.equal(theme.primary,'#'+team.color);
   assert.match(theme.panel,/^#[0-9a-f]{6}$/);
   assert.ok(contrast(theme.visibleAccent,theme.panel)>=2.6);
   n++;
 }
 assert.equal(n,2512);
});
test('Bears use navy, orange and a football; unsupported selections use no team theme',()=>{
 const p=describe(teams('football/nfl').find(t=>t.abbreviation==='CHI'),'football/nfl');
 assert.equal(p.primary,'#0b162a');assert.equal(p.accent,'#c83803');assert.equal(p.sport,'football');
 assert.equal(describe(null,'football/nfl'),null);
 assert.equal(describe({displayName:'Test'},'__proto__/test'),null);
});
