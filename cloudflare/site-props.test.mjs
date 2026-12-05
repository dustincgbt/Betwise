import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {siteProps} from './site-props.mjs';
const [nbaPath,nflPath] = process.argv.slice(2);
if (!nbaPath || !nflPath) throw Error('Pass NBA and NFL response snapshots.');
const nba = JSON.parse(await readFile(nbaPath,'utf8')).data;
const nfl = JSON.parse(await readFile(nflPath,'utf8')).data;
const data = {nba,nfl};
const cache = new Map();
globalThis.caches = {default:{ async match(k){return cache.get(k.url)?.clone()}, async put(k,v){cache.set(k.url,v.clone())}}};
const calls=[];
globalThis.fetch=async(raw,{headers})=>{
  assert.equal(headers['X-Api-Key'],'fixture-only');
  const url=new URL(raw);
  const [, ,league,,kind] = url.pathname.split('/');
  calls.push(url.pathname+url.search);
  const b=data[league];
  if (kind==='odds') {
    const id=league==='nba'?646:14;
    assert.equal(url.searchParams.get('betTypeId'),String(id));
    const pg=b.odds[league].periodTypes.game.pregame;
    return Response.json({success:true,data:{odds:{[league]:{periodTypes:{game:{
      pregame:Object.fromEntries(Object.entries(pg).filter(([,g])=>g.betTypeId===id))
    }}}},lastUpdated:b.lastUpdated}});
  }
  if (kind==='sources') return Response.json({success:true,data:[{id:1,name:'Fixture book'}]});
  const people = {};
  for (const g of Object.values(b.odds[league].periodTypes.game.pregame))
    for (const s of Object.values(g.sides ?? {}))
      if (s.personId) people[s.personId]={id:s.personId,firstName:'Test',lastName:'Player '+s.personId};
  return Response.json({success:true,data:people});
};
const call=async(league,env={UNABATED_API_KEY:'fixture-only',UNABATED_PARTNER_CODE:'fixture-partner'})=>{
  const pending=[];
  const res=await siteProps(new Request('https://test.invalid/api/site-props/'+league),env,{waitUntil:p=>pending.push(p)});
  await Promise.all(pending);
  return res;
};
assert.equal((await call('nba',{})).status,503);
assert.equal((await call('mlb')).status,404);
const [a,b]=await Promise.all([call('nba'),call('nba')]);
assert.equal(a.status,200);assert.equal(b.status,200);
const nbaData=await a.json();
assert(nbaData.rows.length>0);
assert.equal(calls.filter(x=>x.includes('/odds?')).length,1);
assert.equal((await call('nfl')).status,503);
const systemNow=Date.now;
Date.now=()=>systemNow()+6000;
const nflData=await (await call('nfl')).json();
Date.now=systemNow;
assert(nflData.rows.length>0);
for(const [league,result] of Object.entries({nba:nbaData,nfl:nflData})){
  assert.equal(result.league,league);
  assert(result.rows.every(r=>r.player.startsWith('Test Player') && r.href.includes('?utm_campaign=fixture-partner')));
  assert(result.rows.length<=600);
  assert(!JSON.stringify(result).includes('fixture-only'));
  console.log(league,result.rows.length,'validated rows;',Buffer.byteLength(JSON.stringify(result)),'bytes');
}
