const test=require('node:test'),assert=require('node:assert/strict');
const line=require('../slip-line-check.js'),markets=require('../games-market-expander.js');
const now=Date.parse('2026-12-06T21:00Z'),date='2026-12-08T01:15Z',league='football/nfl';
const book={id:'100',name:'DraftKings'};
function contest(){
  return {id:'1111',date,status:{type:{state:'pre'}},
    competitors:[
      {homeAway:'home',team:{id:'26',displayName:'Seattle Seahawks'}},
      {homeAway:'away',team:{id:'6',displayName:'Dallas Cowboys'}}
    ]};
}
const odds=(p=book,spread=-7,total=51.5,ml=-329)=>({provider:p,
  pointSpread:{home:{close:{line:spread,odds:-110}},away:{close:{line:-spread,odds:-110}}},
  total:{over:{close:{line:'o'+total,odds:-110}},under:{close:{line:'u'+total,odds:-110}}},
  moneyline:{home:{close:{odds:ml}},away:{close:{odds:265}}}
});
const event={id:'1111',date};
function capture(original=[odds(book,-6.5)],row=1,index=0){
  const competition={...contest(),odds:original};
  const board=markets.marketBoard(competition,league);
  return line.capture({event,competition,league,board,market:board.rows[row].markets[index]});
}
const payload=(pickcenter,comp=contest())=>({header:{id:'1111',competitions:[comp]},pickcenter});
test('detects -6.5 to -7 using the same game, bookmaker, market and side, without updating the saved selection',()=>{
  const ref=capture(), latest=line.evaluate(ref,payload([odds({id:'200',name:'Other'},-4.5),odds()]),now);
  assert.deepEqual(latest,{status:'changed',latest:-7});
  assert.equal(ref.original,-6.5);
  assert.equal(line.display(ref,latest.latest),'-7');
  assert.deepEqual(line.clean(JSON.parse(JSON.stringify(ref))),ref);
  assert.equal(line.evaluate(ref,payload([odds({id:'200',name:'Other'},-4.5)]),now).status,'unavailable');
});
test('compares exact side of totals and exact price for moneyline',()=>{
  const total=capture([odds(book,-7,51.5)],0,1);
  const ml=capture([odds(book,-7,51.5,-301)],1,2);
  assert.equal(line.display(total,line.evaluate(total,payload([odds(book,-7,50.5)]),now).latest),'Over 50.5');
  assert.equal(line.evaluate(ml,payload([odds()]),now).latest,-329);
  assert.equal(line.evaluate(capture([odds()]),payload([odds()]),now).status,'same');
});
test('never turns bad event, swapped teams, rescheduled game, malformed input or absent quote into a move',()=>{
  const ref=capture(),c=contest();
  assert.equal(line.evaluate(ref,{...payload([odds()]),header:{id:'2222',competitions:[c]}},now).status,'unavailable');
  const swap={...c,competitors:c.competitors.map(t=>({...t,homeAway:t.homeAway==='home'?'away':'home'}))};
  assert.equal(line.evaluate(ref,payload([odds()],swap),now).status,'unavailable');
  assert.equal(line.evaluate(ref,payload([odds()],{...c,date:'2026-12-09T01:15Z'}),now).status,'unavailable');
  assert.equal(line.evaluate(ref,payload([{provider:book}]),now).status,'unavailable');
  assert.equal(line.evaluate(ref,payload([odds()],{...c,status:{type:{state:'in'}}}),now).status,'started');
  assert.equal(line.evaluate(ref,payload([odds()]),Date.parse(date)).status,'started');
  assert.equal(line.clean({...ref,league:'https://not-an-allowed-league'}),null);
});
test('props must match the exact saved threshold and side; other thresholds never become changed lines',()=>{
  const game={id:'9898',league,startsAt:date};
  const quote={player:'Example Player',market:'Receiving Yards',side:'Over',book:'DraftKings',line:50.5,until:now+40000};
  const ref=line.captureProp({game,player:quote.player,quote});
  line.rememberProps(game,[quote],{at:now});
  assert.deepEqual(line.evaluateProp(ref,now+1),{status:'same',latest:50.5});
  assert.deepEqual(line.evaluateProp(ref,now+40001),{status:'stale',latest:50.5});
  line.rememberProps(game,[{...quote,line:55.5}],{at:now+30000});
  assert.deepEqual(line.evaluateProp(ref,now+30001),{status:'unavailable'});
  line.rememberProps(game,[quote],{at:now+36000,stale:true});
  assert.deepEqual(line.evaluateProp(ref,now+36001),{status:'stale',latest:50.5});
  assert.deepEqual(line.evaluateProp(ref,Date.parse(date)),{status:'started'});
});
test('slip renders change and reports counts without leaking away-side data into the saved pick',async()=>{
  const now=Date.now(),liveDate=new Date(now+2*3600000).toISOString();
  const c={...contest(),date:liveDate};
  const old={...c,odds:[odds(book,-6.5)]};
  const board=markets.marketBoard(old,league);
  const ref=line.capture({event:{...event,date:liveDate},competition:old,league,board,market:board.rows[1].markets[0]});
  const fake=()=>({children:[],dataset:{},setAttribute(){},append(...child){this.children.push(...child)},replaceChildren(){this.children=[]}});
  const updates=[];
  const check=line.mount({doc:{hidden:false,createElement:fake},getSummary:async()=>payload([odds()],c),onSummary:s=>updates.push(s)});
  const leg={lineRef:ref},note=check.note(leg);
  check.setActive(true);
  const result=await check.refresh();
  assert.equal(result.changed,1);
  assert.equal(updates.at(-1).changed,1);
  assert.equal(note.dataset.lineStatus,'changed');
  assert.deepEqual(note.children.map(s=>s.textContent),['Saved -6.5','Line changed','Latest listed -7','DraftKings via ESPN']);
  assert.equal(leg.lineRef.original,-6.5);
  note.isConnected=false;
  assert.equal((await check.refresh()).changed,0);
});
test('QuickPick verification uses the exact provider, player, market, side and threshold',()=>{
  const game={id:'9898',league,startsAt:date};
  const q={player:'Example Player',market:'Receiving Yards',side:'Over',book:'DraftKings',line:50.5,price:-110};
  const ref=line.captureProp({game,player:q.player,quote:q});
  assert.equal(line.verifyPropQuote(ref,[q],-110,now).status,'same');
  assert.equal(line.verifyPropQuote(ref,[{...q,price:-125}, {...q,side:'Under'}],-110,now).status,'price-changed');
  assert.equal(line.verifyPropQuote(ref,[{...q,line:55.5},{...q,book:'FanDuel'}],-110,now).status,'line-not-listed');
  assert.equal(line.verifyPropQuote(ref,[{...q,player:'Different Player'}],-110,now).status,'unavailable');
  assert.equal(line.verifyPropQuote(ref,[q],-110,Date.parse(date)).status,'started');
  assert.equal(ref.original,50.5);
});
test('QuickPick warnings cannot be labeled verified if any saved pick changed or could not be checked',()=>{
  assert.equal(line.quickPickStatus([{status:'same'}]).clear,true);
  const report=line.quickPickStatus([{status:'same'},{status:'price-changed'},{status:'unsupported'}]);
  assert.equal(report.clear,false);
  assert.match(report.message,/1 pick has different odds.*1 pick couldn’t be verified.*No thresholds were substituted/);
});
test('offers closest available lines from the same provider; updates only an explicitly selected threshold',()=>{
  const game={id:'9898',league,startsAt:date};
  const q={player:'Example Player',market:'Receiving Yards',side:'Over',book:'DraftKings',line:50.5,price:-110};
  const ref=line.captureProp({game,player:q.player,quote:q});
  const original={name:'Example Player · Over 50.5 Receiving Yards',p:-110,lineRef:ref,dk:{offer:{id:'3'}}};
  const rows=[{...q,line:52.5},{...q,line:48.5},{...q,line:55.5},{...q,line:51.5,book:'FanDuel'},{...q,line:50.5,side:'Under'}];
  const result={...line.verifyPropQuote(ref,rows,-110,now),validUntil:now+5000};
  assert.equal(result.status,'line-not-listed');
  assert.deepEqual(result.alternates.map(q=>q.line),[48.5,52.5,55.5]);
  const next=line.replacePropLine(original,result.alternates[1],result,now);
  assert.equal(next.lineRef.original,52.5);
  assert.equal(next.lineRef.event,original.lineRef.event);
  assert.equal(next.dk,null);
  assert.equal(original.lineRef.original,50.5);
  assert.equal(line.replacePropLine(original,{line:51.5,price:-110},result,now),null);
  assert.equal(line.replacePropLine(original,result.alternates[1],result,now+5000),null);
  const price={...line.verifyPropQuote(ref,[{...q,price:-125}],-110,now),validUntil:now+5000};
  assert.deepEqual(line.updateExactPropPrice(original,price,now),{...original,p:-125,dk:null});
  assert.equal(line.updateExactPropPrice(original,{...price,price:null},now),null);
});
