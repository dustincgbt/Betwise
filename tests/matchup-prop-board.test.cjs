const test=require("node:test"),assert=require("node:assert/strict");
const board=require("../matchup-prop-board.js");
const team={id:"34",abbreviation:"HOU"};
const rows=board.roster({athletes:[{items:[
 {id:"1",displayName:"C.J. Stroud",position:{abbreviation:"QB"}},
 {id:"2",fullName:"Example Runner",position:{abbreviation:"HB"}},
 {id:"2",fullName:"Example Runner",position:{abbreviation:"HB"}},
 {id:"3",displayName:"José Smith",position:{abbreviation:"WR"}}
]}]},team);
test("unpacks both flat and grouped rosters and keeps legitimate positions",()=>{
 assert.deepEqual(rows.map(p=>[p.name,p.position]),[["C.J. Stroud","QB"],["Example Runner","RB"],["José Smith","WR"]]);
 assert.equal(board.roster({team:{athletes:[{id:4,fullName:"Player"}]}},team)[0].position,"Other");
 assert.equal(rows[0].teamId,"34");
});
test("exact and unique abbreviated player names match; ambiguity stays ungrouped",()=>{
 assert.equal(board.identify("Jose Smith",rows).id,"3");
 assert.equal(board.identify("J. Smith",rows).id,"3");
 assert.equal(board.identify("C. Stroud",rows)?.id,undefined); // doesn't guess an initial after a dot-separated suffix
 const ambiguous=[...rows,{id:"25",name:"John Smith",position:"RB"}];
 assert.equal(board.identify("J Smith",ambiguous),null);
 assert.equal(board.identify("John Smith",ambiguous).id,"25");
});
test("price chips group over and under without merging different odds lines",()=>{
 const o={player:"C.J. Stroud",market:"Passing yards",line:218.5,side:"Over",price:-112};
 const offers=[o,{...o,side:"Under"},{...o,line:221.5},{...o,player:"Unknown Name"}];
 assert.deepEqual(board.tabs(rows,offers,"football/nfl"),["QB","RB","WR","Other"]);
 const cards=board.cards(offers,rows,"QB");
 assert.equal(cards.length,2);assert.deepEqual(cards[0].offers.map(x=>x.side),["Over","Under"]);
 assert.equal(board.cards(offers,rows,"RB").length,0);
 assert.equal(board.cards(offers,rows,"Other")[0].name,"Unknown Name");
});
test("listed prices preserve each sportsbook rather than combining opposing choices across books",()=>{
 const o={player:"C.J. Stroud",market:"Passing yards",line:218.5,side:"Over",price:-112,book:"FanDuel"};
 const quote=board.cards([o,{...o,side:"Under",book:"DraftKings"}],rows,"QB");
 assert.equal(quote.length,2);
 assert.equal(quote.find(x=>x.book==="FanDuel").offers[0].side,"Over");
 assert.equal(quote.find(x=>x.book==="DraftKings").offers[0].side,"Under");
});
test("team then position shows only that roster, with known starters first and no invented prices",()=>{
 const away=[{id:"4",name:"Away Starter",teamId:"9",position:"QB"},{id:"5",name:"Away Receiver",teamId:"9",position:"WR"}];
 const home=board.applyDepth([...rows,{id:"6",name:"A. Backup",teamId:"34",position:"QB"}],{team:{id:"34"},depthchart:[{name:"Offense",positions:{qb:{athletes:[{id:"1"},{id:"6"}]}}}]},"34","football/nfl");
 const pick={player:"C.J. Stroud",market:"Passing yards",line:218.5,side:"Over",price:-112,book:"FanDuel"};
 const playerOffers=[pick,{...pick,player:"Away Starter"},{...pick,player:"Unknown Player"}];
 const first=board.teamView(playerOffers,[...away,...home],"34","QB","football/nfl");
 assert.deepEqual(first.rows.map(p=>[p.name,p.markets.length]),[["C.J. Stroud",1],["A. Backup",0]]);
 assert.deepEqual(first.positions.map(p=>[p.key,p.priced]),[["QB",1],["RB",0],["WR",0]]);
 assert.equal(first.unassigned,1);
 const second=board.teamView(playerOffers,[...away,...home],"9","QB","football/nfl");
 assert.deepEqual(second.rows.map(p=>p.name),["Away Starter"]);
 assert.equal(second.rows[0].markets[0].offers[0].price,-112);
 assert.deepEqual(board.teamView(playerOffers,[...away,...home],"9","","football/nfl").rows,[]);
});
test("ambiguous names are checked across both teams, not guessed after choosing one",()=>{
 const duplicate=[...rows,{id:"77",teamId:"9",position:"QB",name:"C.J. Stroud"}];
 const pick={player:"C.J. Stroud",market:"Passing yards",line:218.5,side:"Over",price:-112};
 for(const team of ["34","9"]){
   const view=board.teamView([pick],duplicate,team,"QB","football/nfl");
   assert.equal(view.rows[0].markets.length,0);
   assert.equal(view.unassigned,1);
 }
});
test("matches an omitted roster suffix without guessing between namesakes",()=>{
 const wr={id:"8",name:"Brian Thomas Jr.",position:"WR"};
 assert.equal(board.identify("Brian Thomas",[...rows,wr]),wr);
 assert.equal(board.identify("Brian Thomas",[wr,{...wr,id:"9",name:"Brian Thomas III"}]),null);
});
test("NFL prop routes are restricted to five common positions and normalize placekicker",()=>{
 assert.deepEqual(["QB","RB","WR","TE","K","P","DL","constructor"].map(board.nflRoute),
  ["nfl-quarterbacks","nfl-skill","nfl-skill","nfl-skill","nfl-kickers","","",""]);
 assert.equal(board.roster({athletes:[{id:"1",displayName:"A Kicker",position:{abbreviation:"PK"}}]},team)[0].position,"K");
});
test("recent odds snapshots survive a reload but become read-only, then disappear",()=>{
 let raw=null, now=1000000;
 const storage={getItem:()=>raw,setItem:(key,value)=>{raw=value;}};
 let cache=board.snapshotStore(storage,()=>now);
 cache.set("nfl|game1|start|qb",now,[{price:-110,until:now+board.freshMs}]);
 cache=board.snapshotStore(storage,()=>now);
 assert.equal(cache.get("nfl|game1|start|qb").fresh,true);
 assert.equal(cache.get("nfl|game2|start|qb"),null);
 now+=board.freshMs;
 assert.equal(cache.get("nfl|game1|start|qb").fresh,false);
 now+=board.displayMs;assert.equal(cache.get("nfl|game1|start|qb"),null);
});
test("only mapped NFL stats are compared within the chosen position",()=>{
 assert.equal(board.forecastMarket("QB","YDS","passingYards"),"Passing yards");
 assert.equal(board.forecastMarket("RB","YDS","rushingYards"),"Rushing yards");
 assert.equal(board.forecastMarket("WR","Total yards"),null);
 assert.equal(board.forecastMarket("PK","fieldGoalsMade"),"Field goals made");
 assert.equal(board.forecastMarket("QB","Interceptions thrown"),"Interceptions thrown");
 assert.equal(board.forecastMarket("WR","passingYards"),null);
});
test("closest listed lines preserve book and price, exclude expired data, and admit both sides",()=>{
 const a={market:"Passing yards",line:240.5,book:"DraftKings",offers:[{price:-115,side:"Under",until:1200},{price:-105,side:"Over",until:1200}]};
 const result=board.closestMarkets([
  {...a,line:244.5,book:"FanDuel"},a,{...a,line:239.5},{...a,line:240.5,book:"Caesars",offers:[{price:-108,until:700}]},
  {...a,market:"Rushing yards",line:240.5},{...a,line:241.5},{...a,line:248.5}
 ],{market:"Passing yards",target:240.5,now:1000,maxLines:3});
 assert.deepEqual(result.map(r=>r.line),[240.5,239.5,241.5]);
 assert.equal(result[0].delta,0);
 assert.deepEqual(result[0].offers.map(o=>[o.side,o.price]),[["Under",-115],["Over",-105]]);
});
test("groups only the selected position's listed markets and preserves each line",()=>{
 const pass={market:"Passing yards",line:222.5,book:"FanDuel",offers:[]};
 const rows=[
  {name:"First QB",id:"1",markets:[{...pass,market:"Passing touchdowns",line:1.5},pass,{...pass,line:225.5}]},
  {name:"Backup",id:"2",markets:[]},
  {name:"Other QB",id:"3",markets:[pass]}
 ];
 const groups=board.marketGroups(rows,"QB");
 assert.deepEqual(groups.map(g=>[g.title,g.players.length]),[["Passing yards",2],["Passing touchdowns",1]]);
 assert.deepEqual(groups[0].players[0].markets.map(m=>m.line),[222.5,225.5]);
 assert.deepEqual(groups[0].players.map(p=>p.name),["First QB","Other QB"]);
});
test("selection chips merge only identical market and threshold across books, preferring a fresh signed quote",()=>{
 const a={market:"Passing yards",line:199.5,book:"FanDuel",offers:[{side:"Over",until:1500}]};
 const b={...a,book:"DraftKings",offers:[{side:"Over",offer:{until:1500}},{side:"Under",until:1500}]};
 const distinct=board.distinctSelections([a,b,{...a,line:204.5},{...a,market:"Rushing yards"}],1000);
 assert.equal(distinct.length,3);
 assert.deepEqual(distinct[0].offers.map(x=>x.side),["Over","Under"]);
 assert.equal(distinct[0].offers[0].offer.until,1500);
});
test("warmup joins a clicked profile, honors start spacing, and prioritizes the clicked position",async()=>{
 let clock=0;
 const scheduled=[],start=[],releases=[];
 const feed=board.earlyFeed(profile=>new Promise(resolve=>{
   start.push([profile,clock]);releases.push(()=>resolve({r:{ok:true},data:{rows:[profile]}}));
 }),{now:()=>clock,gap:6,ttl:20,schedule:(fn,delay)=>scheduled.push({fn,delay})});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const qb=feed.get("qb"),skill=feed.get("skill"),k=feed.get("k");
 assert.equal(k,feed.get("k",{priority:true,force:true}));
 await tick();
 assert.deepEqual(start,[["qb",0]]);
 releases.shift()();await qb;await tick();
 assert.equal(scheduled[0].delay,6);
 clock=6;scheduled.shift().fn();await tick();
 assert.deepEqual(start,[["qb",0],["k",6]]);
 releases.shift()();await k;await tick();
 clock=12;scheduled.shift().fn();await tick();
 assert.deepEqual(start,[["qb",0],["k",6],["skill",12]]);
 releases.shift()();await skill;await tick();
 assert.deepEqual((await feed.get("k")).data.rows,["k"]);
});
test("saved lines can remain visible without becoming selectable again",()=>{
 const now=1e6,cache=board.snapshotStore(null,()=>now);
 cache.set("same-match",now-5,[{until:now-1,price:-110}]);
 const last=cache.get("same-match");
 assert.equal(last.fresh,false);
 assert.equal(last.rows.length,1);
});
test('verified starters outrank backups even if only a backup has odds; unmapped players stay unlabeled',()=>{
  const d={team:{id:'34'},depthchart:[{name:'3WR 1TE',positions:{wr2:{athletes:[{id:'7'},{id:'8'},{id:'9'}]}}},
    {name:'Special Teams',positions:{pr:{athletes:[{id:'6'}]}}}]};
  const a=[{id:'8',position:'WR',name:'B',teamId:'34'},{id:'6',position:'WR',name:'A',teamId:'34'},
    {id:'9',position:'WR',name:'C',teamId:'34'},{id:'7',position:'WR',name:'Z',teamId:'34'}];
  const ranked=board.applyDepth(a,d,'34','football/nfl');
  assert.deepEqual(board.teamView([{player:'B',market:'Receptions',line:3.5,book:'DraftKings',side:'Over'}],ranked,'34','WR','football/nfl').rows.map(p=>[p.id,p.depthLabel]),
    [['7','Starter'],['8','1st backup'],['9','2nd backup'],['6',undefined]]);
  assert.equal(board.applyDepth(a,d,'35','football/nfl').some(p=>p.depthRank),false);
});
