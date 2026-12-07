(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./games-market-expander.js'):root.BGGameMarkets);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.BGSlipLineCheck=api;
})(globalThis,function(markets){
  'use strict';
  const LEAGUES=new Set(['football/nfl','football/college-football','basketball/nba','basketball/wnba','basketball/mens-college-basketball','basketball/womens-college-basketball','hockey/nhl','baseball/mlb','baseball/college-baseball','baseball/college-softball']);
  const TYPES=['spread','total','moneyline'], SIDES=['away','home'];
  const TTL=2*60000, MIN_RECHECK=8000;
  const cleanText=(x,max)=>typeof x==='string'?x.trim().slice(0,max):'';
  const identity=x=>/^[0-9]{1,20}$/.test(String(x??''))?String(x):'';
  const time=x=>typeof x==='string'?Date.parse(x):NaN;
  const numeric=x=>typeof x==='number'&&Number.isFinite(x);
  const lineNumber=x=>typeof x==='string'&&/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(x.trim())?Number(x):NaN;
  const keyText=x=>cleanText(x,100).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const sideTeam=(competition,side)=>competition?.competitors?.find(t=>t?.homeAway===side);
  const teamId=t=>identity(t?.team?.id??t?.id);
  function clean(raw){
    if(!raw||!LEAGUES.has(raw.league))return null;
    const event=identity(raw.event),start=time(raw.startsAt),provider=cleanText(raw.provider,60);
    if(!event||!Number.isFinite(start)||!provider||!numeric(raw.original)||Math.abs(raw.original)>1000000)return null;
    const common={league:raw.league,event,startsAt:new Date(start).toISOString(),provider,original:raw.original};
    if(raw.kind==='prop'){
      const player=cleanText(raw.player,90),market=cleanText(raw.market,100);
      if(!player||!market||!['Over','Under'].includes(raw.side))return null;
      return {...common,kind:'prop',player,market,side:raw.side};
    }
    const competition=identity(raw.competition),away=identity(raw.away),home=identity(raw.home),providerId=cleanText(raw.providerId,60);
    if(!competition||!away||!home||away===home||!providerId||!TYPES.includes(raw.kind)||!SIDES.includes(raw.side))return null;
    if(raw.kind==='moneyline'&&(!Number.isInteger(raw.original)||Math.abs(raw.original)<100))return null;
    return {...common,kind:raw.kind,competition,away,home,providerId,side:raw.side};
  }
  function value(kind,market){
    if(kind==='moneyline')return market?.price;
    return lineNumber(kind==='total'?market?.line?.replace(/^[OU]\s+/i,''):market?.line);
  }
  function capture({event,competition,league,board,market}={}){
    if(!market)return null;
    const row=board?.rows?.findIndex(r=>r.markets?.includes(market));
    const side=SIDES[row],kind=TYPES[board?.rows?.[row]?.markets?.indexOf(market)];
    return clean({event:event?.id,competition:competition?.id,league,startsAt:event?.date,
      away:teamId(sideTeam(competition,'away')),home:teamId(sideTeam(competition,'home')),
      provider:board?.provider,providerId:board?.providerId,side,kind,original:value(kind,market)});
  }
  function captureProp({game,player,quote}={}){
    return clean({kind:'prop',league:game?.league,event:game?.id,startsAt:game?.startsAt,
      provider:quote?.book,player,market:quote?.market,side:quote?.side,original:quote?.line});
  }
  const sourceId=o=>String(o?.provider?.id||o?.provider?.name||o?.provider?.displayName||'').trim();
  const stateOf=(h,c)=>c?.status?.type?.state||h?.status?.type?.state;
  const startPassed=(ref,now)=>time(ref.startsAt)<=now;
  function evaluate(ref,payload,now=Date.now()){
    if(!ref||ref.kind==='prop')return {status:'unsupported'};
    const header=payload?.header;
    if(identity(header?.id)!==ref.event)return {status:startPassed(ref,now)?'started':'unavailable'};
    const contest=header?.competitions?.find?.(c=>identity(c?.id)===ref.competition);
    if(!contest||teamId(sideTeam(contest,'away'))!==ref.away||teamId(sideTeam(contest,'home'))!==ref.home)
      return {status:startPassed(ref,now)?'started':'unavailable'};
    const status=contest.status?.type||header.status?.type;
    if(/cancel|postpon|suspend/i.test(status?.name||status?.description||''))return {status:'unavailable'};
    const state=stateOf(header,contest), nowStart=time(contest.date||contest.startDate);
    if(state==='in'||state==='post')return {status:'started'};
    if(!Number.isFinite(nowStart)||nowStart!==time(ref.startsAt))return {status:'unavailable'};
    if(startPassed(ref,now))return {status:'started'};
    if(state!=='pre'||!Array.isArray(payload.pickcenter))return {status:'unavailable'};
    const matching=payload.pickcenter.filter(o=>sourceId(o)===ref.providerId);
    if(!matching.length)return {status:'unavailable'};
    const selections=markets.marketBoard({...contest,odds:[]},ref.league,matching);
    if(selections.providerId!==ref.providerId)return {status:'unavailable'};
    const target=selections.rows[SIDES.indexOf(ref.side)]?.markets[TYPES.indexOf(ref.kind)];
    const latest=value(ref.kind,target);
    if(!numeric(latest))return {status:'unavailable'};
    return {status:latest===ref.original?'same':'changed',latest};
  }
  function display(ref,x){
    if(ref.kind==='total'||ref.kind==='prop')return (ref.kind==='prop'?ref.side:ref.side==='home'?'Under':'Over')+' '+x;
    if(ref.kind==='spread'&&x===0)return 'Pick’em';
    return x>0?'+'+x:String(x);
  }
  // Props can have many legitimate alternate thresholds. Only verify the specific saved line,
  // never designate a different available threshold as the latest line.
  const propContest=({league,event,startsAt})=>JSON.stringify([league,event,time(startsAt)]);
  const propGroup=({provider,player,market,side})=>JSON.stringify([keyText(provider),keyText(player),keyText(market),side]);
  const seenProps=new Map(),listeners=new Set();
  function rememberProps(game,offers,{at=Date.now(),stale=false}={}){
    if(!Array.isArray(offers)||!Number.isFinite(at))return;
    const groups=new Map();let id='';
    for(const quote of offers){
      const ref=captureProp({game,player:quote?.player,quote});
      if(!ref)continue;
      id=propContest(ref);
      const key=propGroup(ref),maxAge=Number.isFinite(quote.until)?Math.max(0,Math.min(5*60000,quote.until-at)):TTL;
      if(!groups.has(key))groups.set(key,new Map());
      groups.get(key).set(ref.original,at+maxAge);
    }
    if(!groups.size)return;
    if(!seenProps.has(id))seenProps.set(id,new Map());
    const store=seenProps.get(id);
    for(const [key,lines] of groups){
      const prev=store.get(key);
      // Repeated requests cannot make an older/historical observation fresher.
      if(!prev||at>prev.at||at===prev.at&&prev.stale&&!stale)store.set(key,{at,stale,lines});
    }
    if(store.size>2500)store.delete(store.keys().next().value);
    if(seenProps.size>20)seenProps.delete(seenProps.keys().next().value);
    for(const notify of listeners)notify();
  }
  function evaluateProp(ref,now=Date.now()){
    if(startPassed(ref,now))return {status:'started'};
    const row=seenProps.get(propContest(ref))?.get(propGroup(ref));
    const until=row?.lines.get(ref.original);
    if(until===undefined||row.at>now||row.at<now-30*TTL)return {status:'unavailable'};
    return {status:row.stale||until<=now?'stale':'same',latest:ref.original};
  }
  function verifyPropQuote(ref,rows,storedPrice,now=Date.now()){
    if(!ref||ref.kind!=='prop')return {status:'unsupported'};
    if(startPassed(ref,now))return {status:'started'};
    if(!Array.isArray(rows))return {status:'unavailable'};
    const sameMarket=rows.filter(row=>row&&propGroup({
      provider:row.book,player:row.player,market:row.market,side:row.side
    })===propGroup(ref)&&numeric(row.line)&&Math.abs(row.line)<=1000000&&Number.isInteger(row.price)&&Math.abs(row.price)>=100);
    const exact=sameMarket.filter(row=>row.line===ref.original);
    const uniquePrices=new Set(exact.map(row=>row.price));
    const alternates=[];
    for(const row of sameMarket.filter(row=>row.line!==ref.original)
      .sort((a,b)=>Math.abs(a.line-ref.original)-Math.abs(b.line-ref.original)||a.line-b.line)){
      if(!alternates.some(a=>a.line===row.line)&&new Set(sameMarket.filter(x=>x.line===row.line).map(x=>x.price)).size===1)
        alternates.push({line:row.line,price:row.price});
      if(alternates.length===3)break;
    }
    const status=!exact.length?(sameMarket.length?'line-not-listed':'unavailable'):
      exact.some(row=>row.price===storedPrice)?'same':'price-changed';
    return {status,alternates,price:uniquePrices.size===1?exact[0].price:null};
  }
  function updateExactPropPrice(pick,result,now=Date.now()){
    const ref=clean(pick?.lineRef);
    if(!ref||ref.kind!=='prop'||result?.status!=='price-changed'||!Number.isInteger(result.price)||
      Math.abs(result.price)<100||!Number.isFinite(result.validUntil)||result.validUntil<=now||startPassed(ref,now))return null;
    return {...pick,p:result.price,dk:null};
  }
  function replacePropLine(pick,quote,result,now=Date.now()){
    const ref=clean(pick?.lineRef);
    if(!ref||ref.kind!=='prop'||!Number.isFinite(result?.validUntil)||result.validUntil<=now||startPassed(ref,now)||
      !result.alternates?.some(q=>q.line===quote?.line&&q.price===quote?.price))return null;
    const lineRef=clean({...ref,original:quote.line});
    if(!lineRef||quote.line===ref.original)return null;
    const propKey='listed-prop/'+ref.event+'/'+JSON.stringify([keyText(ref.player),ref.market.toLowerCase(),quote.line,ref.side,ref.provider]);
    return {...pick,name:ref.player+' · '+ref.side+' '+quote.line+' '+ref.market,
      propKey,p:quote.price,lineRef,dk:null};
  }
  function quickPickRow(pick,result,{refreshed=false,now=Date.now()}={}){
    const ref=clean(pick?.lineRef),r=result||{};
    const priceText=p=>Number.isInteger(p)&&Math.abs(p)>=100&&Math.abs(p)<=1000000?(p>0?'+'+p:String(p)):'';
    const original=ref?display(ref,ref.original):cleanText(pick?.name,300)||'Saved pick';
    const originalPrice=ref?.kind==='prop'?priceText(pick.p):'';
    const provider=ref?.provider||'';
    const out={original,originalPrice,latest:'Not verified',latestPrice:'',provider,
      status:'unverified',label:'Couldn’t verify',note:'',alternates:[]};
    if(r.status==='started'||(ref&&startPassed(ref,now))){
      return {...out,latest:'Pregame line closed',note:'Game started.'};
    }
    if(!ref||pick.draft){
      return {...out,note:pick.draft?'This is a research draft, not a listed quote.':'This saved pick has no verifiable source.'};
    }
    if(ref.kind==='prop'){
      if(!Number.isFinite(r.validUntil)||r.validUntil<=now)return out;
      if(Array.isArray(r.alternates))out.alternates=r.alternates;
      if(r.status==='line-not-listed')return {...out,latest:'Exact line not listed',note:'Other thresholds are separate choices.'};
      if(!['same','price-changed'].includes(r.status))return out;
      const latestPrice=priceText(r.price);
      if(r.status==='price-changed'&&!latestPrice)return {...out,latest:original,note:'The feed did not show one consistent set of odds.'};
      if(r.status==='price-changed'){
        return {...out,latest:original,latestPrice,status:'price-changed',label:'Odds changed',
          note:refreshed?'Odds refreshed. Threshold unchanged.':'Same threshold, different odds.'};
      }
      return {...out,latest:original,latestPrice,status:'same',label:'Matched in our feed',
        note:latestPrice?'':'The exact threshold is listed, but the feed showed multiple odds.'};
    }
    if((r.status==='same'||r.status==='changed')&&numeric(r.latest)){
      const moved=r.status==='changed'&&r.latest!==ref.original;
      return {...out,latest:display(ref,r.latest),status:moved?'changed':'same',label:moved?'Line moved':'Matched in our feed'};
    }
    if(r.status==='stale'&&numeric(r.latest))return {...out,latest:'Last seen '+display(ref,r.latest),note:'The current line is unverified.'};
    return out;
  }
  function quickPickStatus(results){
    const all=results.length>0&&results.every(r=>r.status==='same');
    if(all)return {clear:true,message:'Picks matched in our feed. QuickPick and your sportsbook may differ.'};
    const moved=results.filter(r=>r.status==='changed').length;
    const prices=results.filter(r=>r.status==='price-changed').length;
    const unverified=results.length-moved-prices-results.filter(r=>r.status==='same').length;
    const details=[moved?moved+(moved===1?' line moved':' lines moved'):'',
      prices?prices+(prices===1?' pick has different odds':' picks have different odds'):'',
      unverified?unverified+(unverified===1?' pick couldn’t be verified':' picks couldn’t be verified'):''].filter(Boolean);
    return {clear:false,message:(details.length?details.join(' · ')+'. ':'')+'No thresholds were substituted.'};
  }
  const matchKey=ref=>ref.league+'/'+ref.event;
  function mount({doc,getSummary,onSummary}){
    const entries=new Map(),received=new Map(),pending=new Map();let active=false;
    function element(tag,text,cls){const e=doc.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;}
    function snapshot(ref,now=Date.now()){
      if(ref.kind==='prop')return evaluateProp(ref,now);
      if(startPassed(ref,now))return {status:'started'};
      const cached=received.get(matchKey(ref));
      if(cached?.payload){
        const result=evaluate(ref,cached.payload,now);
        return cached.failed||cached.at+TTL<=now
          ? result.latest===undefined?{status:'unavailable'}:{status:'stale',latest:result.latest}
          : result;
      }
      if(cached?.failed)return {status:'unavailable'};
      return {status:active?'checking':'not-checked'};
    }
    function paint(el,ref,s){
      el.replaceChildren();el.dataset.lineStatus=s.status;
      if(!ref){el.append(element('span','Latest line unsupported for this saved pick.'));return;}
      const original=display(ref,ref.original), latest=s.latest===undefined?'':display(ref,s.latest);
      el.append(element('span','Saved '+original,'slip-line-saved'));
      if(s.status==='changed'){
        el.append(element('strong','Line changed','slip-line-alert'),element('span','Latest listed '+latest));
      }else if(s.status==='same')el.append(element('span','Latest listed '+latest+' · Same line'));
      else if(s.status==='stale')el.append(element('span','Last seen '+latest+' · Not current'));
      else if(s.status==='started')el.append(element('span','Game started · Pregame line closed'));
      else if(s.status==='checking')el.append(element('span','Checking latest listed line…'));
      else if(s.status==='not-checked')el.append(element('span','Open Bet Slip to check current lines.'));
      else el.append(element('span',ref.kind==='prop'?'Latest exact line unavailable · check the matchup’s prop board':'Latest line unavailable from this sportsbook'));
      el.append(element('span',ref.provider+(ref.kind==='prop'?'':' via ESPN'),'slip-line-source'));
      if(s.status==='changed')el.setAttribute('aria-live','polite');
    }
    function repaint(){
      const counts={changed:0,stale:0,unavailable:0,started:0,checking:0,same:0};
      for(const [el,ref] of entries){
        if(el.isConnected===false){entries.delete(el);continue;}
        const current=snapshot(ref);
        paint(el,ref,current);
        if(Object.hasOwn(counts,current.status))counts[current.status]++;
      }
      onSummary?.(counts);
      return counts;
    }
    listeners.add(repaint);
    function note(pick){
      const ref=clean(pick?.lineRef);
      const el=element('div',null,'slip-line-note');
      paint(el,ref,ref?snapshot(ref):{status:'unsupported'});
      if(ref)entries.set(el,ref);
      return el;
    }
    async function request(ref,force){
      const key=matchKey(ref),now=Date.now(),prior=received.get(key);
      if(pending.has(key))return pending.get(key);
      if(prior&&now-prior.at<(force?MIN_RECHECK:TTL))return;
      const promise=(async()=>{
        try{
          const payload=await Promise.resolve().then(()=>getSummary(ref.league,ref.event));
          if(identity(payload?.header?.id)!==ref.event)throw Error('Wrong event');
          received.set(key,{payload,at:Date.now(),failed:false});
        }catch{
          received.set(key,{payload:prior?.payload,at:Date.now(),failed:true});
        }finally{
          pending.delete(key);
          if(received.size>120)received.delete(received.keys().next().value);
        }
      })();
      pending.set(key,promise);
      return promise;
    }
    async function refresh({force=false}={}){
      const before=repaint();
      if(!active||doc.hidden||typeof getSummary!=='function')return before;
      const games=[...new Map([...entries.values()].filter(ref=>ref?.kind!=='prop'&&!startPassed(ref,Date.now())).map(ref=>[matchKey(ref),ref])).values()];
      let next=0;
      await Promise.all(Array.from({length:Math.min(games.length,4)},async()=>{
        while(active&&!doc.hidden&&next<games.length)await request(games[next++],force);
      }));
      return repaint();
    }
    function setActive(value){active=!!value;if(active)refresh();}
    return {note,refresh,setActive};
  }
  return {capture,clean,evaluate,display,captureProp,rememberProps,evaluateProp,verifyPropQuote,updateExactPropPrice,replacePropLine,quickPickRow,quickPickStatus,mount};
});
