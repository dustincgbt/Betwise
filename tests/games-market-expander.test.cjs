const test=require("node:test"),assert=require("node:assert/strict");
const {marketBoard,summaryOdds}=require("../games-market-expander.js");
const lineup={competitors:[
  {homeAway:"away",team:{id:"3",abbreviation:"CHI",displayName:"Chicago Bears"}},
  {homeAway:"home",team:{id:"9",abbreviation:"GB",displayName:"Green Bay Packers"}}
]};
const mobileOnly={provider:{id:"different",name:"Other"},moneyline:{home:{close:{odds:"+130"}}}};
const first={provider:{id:"100",name:"Listed Sportsbook"},moneyline:{away:{close:{odds:"−112",link:{href:"https://unsolicited.invalid"}}}}};
const extra={provider:{id:"100",name:"Listed Sportsbook"},
  pointSpread:{away:{close:{line:"+3.5",odds:-111}},home:{close:{line:"-3.5",odds:"+101"}}},
  total:{over:{close:{line:"o 44.5",odds:-115}},under:{close:{line:"u44.5",odds:-105}}}};
test("keeps priced spread, total, and moneyline when the matching summary fills gaps",()=>{
 const board=marketBoard({...lineup,odds:[mobileOnly,first]},"football/nfl",[extra]);
 assert.equal(board.provider,"Listed Sportsbook");
 assert.deepEqual(board.categories,["Spread","Total","Moneyline"]);
 assert.equal(board.count,5);
 assert.deepEqual(board.rows[0].markets[0],{name:"Chicago Bears spread +3.5",line:"+3.5",price:-111});
 assert.deepEqual(board.rows[1].markets[1],{name:"CHI / GB · Under 44.5",line:"U 44.5",price:-105});
 assert.deepEqual(board.rows[0].markets[2],{name:"Chicago Bears moneyline",line:"",price:-112});
 assert.equal(board.rows[1].markets[2],null);
});
test("never mixes providers or uses opening-only or unpriced lines",()=>{
 const unpriced={provider:{id:"different",name:"Other"},spread:5,overUnder:42};
 const boot={provider:{id:"100"},pointSpread:{away:{open:{line:"-3",odds:-110}}},awayTeamOdds:{spreadOdds:-110}};
 const board=marketBoard({...lineup,odds:[first,unpriced,boot]},"football/nfl");
 assert.deepEqual(board.categories,["Moneyline"]);
 assert.equal(board.rows[0].markets[0],null);
 assert.equal(board.rows[1].markets[1],null);
});
test("uses legacy side-specific lines only with real associated prices",()=>{
 const board=marketBoard({...lineup,odds:[{homeTeamOdds:{spread:"PK",spreadOdds:-110},overUnder:48.5,overOdds:-104}]},
   "baseball/mlb");
 assert.equal(board.rows[1].markets[0].name,"Green Bay Packers run line 0");
 assert.equal(board.rows[0].markets[1].line,"O 48.5");
 assert.equal(board.rows[1].markets[1],null);
});
test("only supplements an exact and still-pregame summary",()=>{
 const ready={header:{id:"1234",status:{type:{state:"pre"}},competitions:[lineup]},pickcenter:[extra]};
 assert.deepEqual(summaryOdds({id:1234},lineup,ready),[extra]);
 assert.deepEqual(summaryOdds({id:1235},lineup,ready),[]);
 assert.deepEqual(summaryOdds({id:1234},{...lineup,competitors:[lineup.competitors[0],{team:{id:"20"}}]},ready),[]);
 assert.deepEqual(summaryOdds({id:1234},lineup,{...ready,header:{...ready.header,status:{type:{state:"in"}}}}),[]);
});

test("a scoreboard shortcut keeps the exact event instead of the team's first listed game",async()=>{
 const fs=require("node:fs"),vm=require("node:vm");
 const elements=new Map(),tags=()=>({children:[],options:[],hidden:false,value:"",disabled:false,
   replaceChildren(...a){this.children=[...a];this.options=[...a];this.value="";},
   append(...a){this.children.push(...a);this.options.push(...a);},
   add(o){this.children.push(o);this.options.push(o);},insertBefore(){}});
 const getElementById=id=>{if(!elements.has(id))elements.set(id,tags());return elements.get(id);};
 const requested={id:"1234",date:"2030-12-06T18:00:00Z",name:"Selected matchup",
   competitions:[{...lineup,odds:[first]}],status:{type:{state:"pre"}}};
 const other={...requested,id:"1222",name:"Different matchup",date:"2030-12-06T15:00:00Z"};
 const config={base:"https://scores.invalid/",core:"https://scores.invalid/",
   backup:()=>lineup.competitors.map(x=>x.team),
   get:async url=>url.includes("/roster")?{athletes:[]}:{events:[other,requested]},
   gameCard:tags,draftKings:()=>{},forecast:()=>{}};
 const sandbox={window:{},BGGameMarkets:{marketBoard,summaryOdds},document:{getElementById,createElement:tags},Option:function(label,value){this.textContent=label;this.value=String(value);},URL};
 vm.runInNewContext(fs.readFileSync(require("node:path").join(__dirname,"../matchup-builder.js"),"utf8"),sandbox);
 const builder=sandbox.window.BGMatchups;
 builder.connect(config);
 assert.equal(builder.selectScoreboardGame(requested,"football/nfl"),true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(getElementById("match-team").value,"9");
 assert.equal(getElementById("match-event").value,"1234");
 assert.ok(getElementById("match-event").options.some(x=>x.value==="1222"));
 assert.equal(builder.selectScoreboardGame({...requested,status:{type:{state:"post"}}},"football/nfl"),false);
});

test("two-way moneyline outlook removes the margin and picks the favorite",()=>{
 const {moneylineOutlook}=require("../games-market-expander.js");
 const rows=(a,b)=>[a,b].map(price=>({markets:[null,null,price==null?null:{price}]}));
 const x=moneylineOutlook(rows(+130,-155));
 assert.equal(x.favorite,1);
 assert.ok(Math.abs(x.shares[0]+x.shares[1]-1)<1e-10);
 assert.equal(Math.round(x.shares[1]*100),58);
 assert.equal(moneylineOutlook(rows(-105,-120)).favorite,1);
 assert.equal(moneylineOutlook(rows(+100,-100)).favorite,null);
 assert.equal(moneylineOutlook(rows(-110,-110)).favorite,null);
 assert.equal(moneylineOutlook(rows(-120,null)),null);
 assert.equal(moneylineOutlook(rows(0,-120)),null);
});

test("direct DraftKings handoff only uses the exact trusted game selection link",()=>{
 const destination='https://sportsbook.draftkings.com/event/123?outcomes=0ML888_3';
 const link={rel:['away','desktop','bets','draftkings'],href:'https://sportsbook.draftkings.com/gateway?wpcrid=xx&preurl='+encodeURIComponent(destination),
   tracking:{tags:{gameId:1234,league:'nfl',sport:'football',betSide:'away',betType:'straight'}}};
 const oddsFor=(input, provider='DraftKings')=>({provider:{name:provider},moneyline:{away:{close:{odds:-110,link:input}}}});
 const get=(input,provider)=>marketBoard({...lineup,id:'1234',odds:[oddsFor(input,provider)]},'football/nfl').rows[0].markets[2].directDraftKings;
 assert.equal(get(link),link.href);
 assert.equal(get(link,'Another provider'),undefined);
 assert.equal(get({...link,rel:['home']}),undefined);
 assert.equal(get({...link,tracking:{tags:{...link.tracking.tags,gameId:9999}}}),undefined);
 assert.equal(get({...link,href:link.href.replace(encodeURIComponent(destination),encodeURIComponent('https://other.example/event/123?outcomes=0ML888_3'))}),undefined);
 assert.equal(get({...link,href:link.href+'&preurl='+encodeURIComponent(destination)}),undefined);
 assert.equal(get({...link,href:link.href+'&redirect=https://other.example'}),undefined);
});

test("completed game details alternate open and closed without duplicating panels or in-flight requests",async()=>{
 const {details}=require("../games-market-expander.js");
 const element=tag=>({tag,children:[],handlers:{},open:false,
   append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},
   setAttribute(){},addEventListener(type,fn){this.handlers[type]=fn}});
 const card=element("article");card.ownerDocument={createElement:element};
 let resolve,fetched=0;
 const panel=details(card,()=>{fetched++;return new Promise(r=>{resolve=r})});
 const toggle=()=>{panel.open=!panel.open;return panel.handlers.toggle()};
 const result=toggle();await toggle();await toggle();await toggle();
 assert.equal(card.children.length,1);assert.equal(panel.children.length,2);
 assert.equal(fetched,1);assert.equal(panel.open,false);
 resolve({boxscore:{teams:[{team:{displayName:"Home"},statistics:[{label:"Yards",displayValue:"203"}]}]}});
 await result;
 assert.equal(panel.open,false);
 assert.deepEqual(panel.children[1].children.map(n=>n.textContent),["Home","Yards: 203","Player prop prices are not reliably supplied by this free feed."]);
 await toggle();await toggle();await toggle();
 assert.equal(panel.open,true);assert.equal(fetched,1);assert.equal(card.children.length,1);
});
