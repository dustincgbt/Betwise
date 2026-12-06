const test=require('node:test'),assert=require('node:assert/strict');
const {monthDays,shiftMonth,games,teamSeason,leagueMonth}=require('../team-schedule.js');
function event(id,date,away='2',home='3',state='pre',timeValid=true){
  const side=(id,homeAway)=>({team:{id,displayName:'Team '+id},homeAway,score:{displayValue:'14'}});
  return {id,date,competitions:[{timeValid,status:{type:{state}},competitors:[side(home,'home'),side(away,'away')]}]};
}
test('navigates month boundaries and handles leap days',()=>{
  assert.equal(shiftMonth('2026-12',1),'2027-01');
  assert.equal(shiftMonth('2026-01',-1),'2025-12');
  assert.equal(monthDays('2028-02').at(-1),'2028-02-29');
  assert.deepEqual(monthDays('2026-13'),[]);
});
test('filters by exact team and deduplicates while keeping updated game state',()=>{
  const e=event('1','2026-12-06T18:00Z');
  const found=games([{events:[e,event('2','2026-12-07T18:00Z','9','8')]},{events:[event('1',e.date,'2','3','post')]}],{month:'2026-12',teamId:'3'});
  assert.deepEqual(found.map(x=>[x.id,x.state,x.homeScore]),[['1','post','14']]);
  const tbd=event('3','2026-12-01T00:00Z','2','3','pre',false);
  assert.equal(games([{events:[tbd]}])[0].date,'2026-12-01');
});
test('team season combines actual published phases and rejects mismatched seasons',async()=>{
  const read=async path=>{
    const type=+(path.match(/seasontype=(\d)/)?.[1]||2);
    return {team:{id:'3'},requestedSeason:{year:2026,type,displayName:'2026'},events:[event(String(type),'2026-12-06T18:00Z')]};
  };
  const out=await teamSeason(read,'football/nfl','3','');
  assert.equal(out.rows.length,3);assert.equal(out.label,'2026');
  await assert.rejects(()=>teamSeason(read,'football/nfl','3','2024'),/Wrong season/);
});
test('a capped month queries individual dates, preserves upcoming games, and notes gaps',async()=>{
  const calls=[];
  const read=async path=>{
    calls.push(path);
    if(path.includes('dates=20261206'))return {events:[event('new','2026-12-06T18:00Z')]};
    if(path.includes('dates=20261208'))throw Error('upstream error');
    if(path.endsWith('dates=202612'))return {events:Array.from({length:1000},()=>event('old','2026-12-02T18:00Z'))};
    return {events:[]};
  };
  const out=await leagueMonth(read,'basketball/nba','2026-12');
  assert.deepEqual(out.rows.map(x=>x.id),['old','new']);
  assert.equal(out.partial,true);assert.equal(calls.length,34);
});
