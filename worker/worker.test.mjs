import {test} from "node:test";
import assert from "node:assert/strict";
import {bgDraftKings} from "./draftkings-worker.mjs";
const now = () => Date.parse("2026-12-05T23:00:00Z");
const env={UNABATED_API_KEY:"test-not-credential"};
const origin="https://better-gamblers-redesign-preview.gardennylon16.chatgpt.site";
const make=(path,init={})=>new Request("https://worker.invalid"+path,{...init,headers:{Origin:origin,...init.headers}});
const row=(id, match, book="DraftKings",line=19.5)=>({player:"Test player",matchup:match,book,line,price:-110,side:"Over",startsAt:"2026-12-06T17:00:00Z",href:"https://www.gambly.com/deeplink/odds/1/"+id+"/"+line+"?utm_campaign=betwise"});
const fixture=async()=>Response.json({market:"Shots",rows:[row("123","TEAM A AT TEAM B"),row("124","TEAM C AT TEAM D"),row("125","TEAM A AT TEAM B"),row("126","Other book","FanDuel"),{...row("127","Wrong points"),line:23.5}, {...row("128","Expired"),startsAt:"2026-12-05T20:00:00Z"}]});
const post=picks=>make("/api/draftkings-slip",{method:"POST",headers:{"Content-Type":"text/plain"},body:JSON.stringify({picks})});
const invoke=(req,fetcher,changedNow=now)=>bgDraftKings(req,env,{},fixture,fetcher,changedNow);
const read=async()=>(await(await invoke(make("/api/draftkings-props/nhl"))).json()).rows.map(x=>x.offer);
test("only active DraftKings offers for exact points are signed",async()=>{
  const res=await invoke(make("/api/draftkings-props/nfl"));
  assert.equal(res.headers.get("Access-Control-Allow-Origin"),origin);
  const output=await res.json();assert.deepEqual(output.rows.map(x=>x.offer.id),["123","124","125"]);assert.equal(output.rows[0].offer.signature.length,64);
});
test("full support is attributed; points and IDs reach upstream unchanged",async()=>{
  const [a,b]=await read();
  const r=await invoke(post([a,b]),async val=>{
    const u=new URL(val);
    assert.equal(u.origin+u.pathname,"https://data.unabated.com/deeplink");
    assert.equal(u.searchParams.get("ids"),"123,124");
    assert.equal(u.searchParams.get("points"),"19.5,19.5");
    return Response.json({data:{status:0,statusString:"full_support",url:"https://www.gambly.com/deeplink/odds/sample"}});
  });
  assert.deepEqual(await r.json(),{status:"ready",href:"https://www.gambly.com/deeplink/odds/sample?utm_campaign=betwise"});
});
test("altered, expired, duplicate, same-game, and unrecognized origins fail closed",async()=>{
  const [a,b,c]=await read();const noFetch=()=>assert.fail("unexpected upstream call");
  for(const [request,expected,n] of [
    [post([{...a,points:"20.5"},b]),409],
    [post([a,b]),409,()=>now()+400001],
    [post([a,a]),422],
    [post([a,c]),422],
    [new Request("https://worker.invalid/api/draftkings-props/nfl"),403]
  ]) assert.equal((await invoke(request,noFetch,n)).status,expected);
});
test("a partial result or unapproved destination never becomes a handoff",async()=>{
  const [a,b]=await read();
  for(const data of [{status:3,statusString:"partial_support",url:"https://www.gambly.com/deeplink/odds/sample"},{status:0,statusString:"full_support",url:"https://example.com/deeplink/odds/sample"}]) {
    const r=await invoke(post([a,b]),async()=>Response.json({data}));
    assert.equal(r.status,422);
    assert.equal((await r.json()).status,"not_supported");
  }
});
test("Cloudflare Pages and both existing origins can load offers; lookalike hosts cannot",async()=>{
 for(const host of ["https://better-gamblers.pages.dev","https://dustincgbt.github.io",origin]){
  const r=await invoke(make("/api/draftkings-props/nba",{headers:{Origin:host}}));
  assert.equal(r.status,200);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"),host);
 }
 for(const host of ["https://preview.better-gamblers.pages.dev","https://better-gamblers.pages.dev.example.com"]){
  const r=await invoke(make("/api/draftkings-props/nba",{headers:{Origin:host}}));
  assert.equal(r.status,403);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"),null);
 }
});
