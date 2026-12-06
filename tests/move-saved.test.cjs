const test=require("node:test"),assert=require("node:assert/strict");
const {snapshot,importSaved,watchKey,slipKey}=require("../move-saved.js");
const player={id:"410001",name:"Sample player",league:"football/nfl",team:"Chicago Bears",teamId:3,injuries:[{status:"old"}]};
const sample={name:"Example over 42.5",p:-110,event:"trial",dk:{href:"not copied"}};
const store=(initial={})=>{const m=new Map(Object.entries(initial));return {
 getItem:(k)=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:(k)=>m.delete(k)
};};
test("a backup carries watchlist identities and picks but not sportsbook links or stale player data",()=>{
 const old=store({[watchKey]:JSON.stringify([player]),[slipKey]:JSON.stringify([sample])});
 const copy=snapshot(old);
 assert.equal(copy.players[0].teamId,"3");
 assert.equal(copy.players[0].injuries,undefined);
 assert.equal(copy.picks[0].dk,undefined);
 assert.equal(copy.picks[0].event,undefined);
 const next=store();
 assert.deepEqual(importSaved(JSON.stringify(copy),next),{players:1,picks:1,duplicates:0,skipped:0});
 assert.deepEqual(snapshot(next),copy);
});
test("import adds to existing items, skips duplicates, and preserves current sportsbook picks",()=>{
 const old=store({[watchKey]:JSON.stringify([player]),[slipKey]:JSON.stringify([sample,{name:"New pick",p:130}])});
 const next=store({[watchKey]:JSON.stringify([player,{...player,id:"410002"}]),[slipKey]:JSON.stringify([sample])});
 assert.deepEqual(importSaved(JSON.stringify(snapshot(old)),next),{players:0,picks:1,duplicates:2,skipped:0});
 assert.deepEqual(JSON.parse(next.getItem(slipKey))[0].dk,sample.dk);
 assert.equal(snapshot(next).players.length,2);
});
test("bad or oversized files are rejected without changing storage",()=>{
 const next=store();
 for(const raw of ["{invalid","{}", "x".repeat(180001)])assert.throws(()=>importSaved(raw,next));
 assert.equal(next.getItem(watchKey),null);
});
test("saving one list is rolled back when the other write fails",()=>{
 const next=store(),set=next.setItem;
 next.setItem=(k,v)=>{if(k===slipKey)throw Error("storage quota");set(k,v);};
 const old=store({[watchKey]:JSON.stringify([player]),[slipKey]:JSON.stringify([sample])});
 assert.throws(()=>importSaved(JSON.stringify(snapshot(old)),next),/couldn’t save/);
 assert.equal(next.getItem(watchKey),null);
});
