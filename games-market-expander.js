(function(scope) {
  "use strict";
  const node=(doc,tag,text,cls)=>{
    const el=doc.createElement(tag);
    if(text!=null)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  };
  const teamId=t=>String(t?.team?.id??t?.id??"");
  const eventsState=(e,c)=>e?.status?.type?.state||c?.status?.type?.state;
  function numeric(input){
    if(typeof input==="number")return Number.isFinite(input)?input:null;
    if(typeof input!=="string")return null;
    const n=input.trim().replace(/^\u2212/,"-");
    return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(n)&&Number.isFinite(Number(n))?Number(n):null;
  }
  function price(input){
    const value=numeric(input);
    return Number.isInteger(value)&&Math.abs(value)>=100&&Math.abs(value)<=1000000?value:null;
  }
  const signed=n=>n>0?"+"+n:String(n);
  const types=["Spread","Total","Moneyline"];
  const validState=(e,c)=>["pre","in"].includes(eventsState(e,c));
  function providerId(o){return String(o?.provider?.id||o?.provider?.name||o?.provider?.displayName||"").trim();}
  function exactDraftKingsLink(quote,competition,league,rel,side,detail){
    // Use only the link attached to this priced quote, with matching event and side.
    const link=quote?.link,tags=link?.tracking?.tags, [sport,lg]=league.split("/");
    if(!competition?.id||String(tags?.gameId)!==String(competition.id)||
       tags?.sport!==sport||tags?.league!==lg||tags?.betType!=="straight"||
       tags?.betSide!==side||!Array.isArray(link?.rel)||!link.rel.includes(rel))return null;
    if(detail && String(tags.betDetails||"").replace(/\s/g,"").toLowerCase()!==detail.toLowerCase())return null;
    if(!detail && tags.betDetails)return null;
    try{
      const u=new URL(link.href);
      if(u.origin!=="https://sportsbook.draftkings.com"||u.username||u.password||u.hash||u.pathname!=="/gateway")return null;
      const allowed=new Set(["s","wpcid","wpsrc","wpcn","wpscn","wpcrn","wpscid","wpcrid","wpcsid","preurl"]);
      const keys=[...u.searchParams.keys()];
      if(new Set(keys).size!==keys.length||keys.some(key=>!allowed.has(key)))return null;
      const d=new URL(u.searchParams.get("preurl"));
      if(d.origin!==u.origin||d.username||d.password||d.hash||!/^\/event\/\d+$/.test(d.pathname)||
         [...d.searchParams.keys()].join()!=="outcomes"||!/^[a-z0-9_]+$/i.test(d.searchParams.get("outcomes")||""))return null;
      return u.href;
    }catch{return null;}
  }
  function listed(odds,competition,league){
    const rows=["away","home"].map((side,i)=>{
      const t=competition?.competitors?.find(x=>x.homeAway===side);
      const name=t?.team?.displayName||t?.team?.name||(i?"Home":"Away");
      const sideText=i?"under":"over", sideLabel=i?"Under":"Over";
      const teamOdds=odds?.[side+"TeamOdds"];
      const spread=odds?.pointSpread?.[side]?.close, total=odds?.total?.[sideText]?.close;
      const ml=odds?.moneyline?.[side]?.close;
      const spreadRaw=spread?.line??teamOdds?.spread;
      const spreadLine=/^pk$/i.test(String(spreadRaw??"").trim())?0:numeric(spreadRaw);
      const totalRaw=total?.line??odds?.overUnder;
      const totalClean=typeof totalRaw==="string"?totalRaw.trim().replace(/^[ou]\s*(?=[0-9])/i,""):totalRaw;
      const totalNumber=numeric(totalClean);
      const totalLine=totalNumber!==null&&totalNumber>=0?totalNumber:null;
      const spreadPrice=price(spread?.odds??teamOdds?.spreadOdds);
      const totalPrice=price(total?.odds??odds?.[sideText+"Odds"]);
      const money=price(ml?.odds??teamOdds?.moneyLine);
      const match=competition?.competitors?.map(x=>x?.team?.abbreviation||x?.team?.displayName).filter(Boolean).join(" / ");
      const spreadName=league.startsWith("baseball/")?"run line":league==="hockey/nhl"?"puck line":"spread";
      const row={team:t?.team?.abbreviation||name,fullTeam:name,markets:[
        spreadLine!==null&&spreadPrice!==null?{name:name+" "+spreadName+" "+signed(spreadLine),line:signed(spreadLine),price:spreadPrice}:null,
        totalLine!==null&&totalPrice!==null?{name:(match?match+" · ":"")+sideLabel+" "+totalLine,line:(i?"U ":"O ")+totalLine,price:totalPrice}:null,
        money!==null?{name:name+" moneyline",line:"",price:money}:null
      ]};
      if((odds?.provider?.name||odds?.provider?.displayName)==="DraftKings"){
        const links=[
          t?.team?.abbreviation&&exactDraftKingsLink(spread,competition,league,side+"Spread","none","Spread:"+t.team.abbreviation+signed(spreadLine)),
          exactDraftKingsLink(total,competition,league,sideText,sideText,sideLabel+":"+totalNumber),
          exactDraftKingsLink(ml,competition,league,side,side)
        ];
        row.markets.forEach((m,j)=>{if(m&&links[j])m.directDraftKings=links[j]});
      }
      return row;
    });
    return {provider:odds?.provider?.name||odds?.provider?.displayName||"Listed provider",providerId:providerId(odds),rows,
      categories:types.filter((_,index)=>rows.some(r=>r.markets[index])),count:rows.reduce((a,b)=>a+b.markets.filter(Boolean).length,0)};
  }
  function rank(a,b){return b.categories.length-a.categories.length||b.count-a.count;}
  function marketBoard(competition,league="",otherOdds=[]){
    const main=Array.isArray(competition?.odds)?competition.odds:[];
    const alt=Array.isArray(otherOdds)?otherOdds:[];
    const boards=[...main,...alt].map(o=>listed(o,competition,league));
    // Fill gaps only when both price objects name the same provider. Never add
    // opposing lines from different sources and present them as one board.
    const groups=new Map();
    for(const board of boards){
      if(!board.providerId)continue;
      if(!groups.has(board.providerId)){groups.set(board.providerId,board);continue;}
      const current=groups.get(board.providerId);
      const rows=current.rows.map((r,i)=>({...r,markets:r.markets.map((v,j)=>v||board.rows[i].markets[j])}));
      groups.set(board.providerId,{...current,rows,categories:types.filter((_,i)=>rows.some(r=>r.markets[i])),
        count:rows.reduce((a,b)=>a+b.markets.filter(Boolean).length,0)});
    }
    return [...groups.values(),...boards].sort(rank)[0]||listed(null,competition,league);
  }
  // Compare both sides of the same provider's two-way moneyline.
  // Do not infer win probabilities from a spread, total, or one-sided quote.
  function moneylineOutlook(rows){
    if(!Array.isArray(rows)||rows.length!==2)return null;
    const prices=rows.map(row=>price(row?.markets?.[2]?.price));
    if(prices.some(p=>p===null))return null;
    const implied=prices.map(p=>p<0 ? -p/(-p+100) : 100/(p+100));
    const shares=implied.map(p=>p/(implied[0]+implied[1]));
    return {shares,favorite:prices[0]===prices[1]||Math.abs(shares[0]-shares[1])<1e-9 ? null : shares[0]>shares[1]?0:1};
  }
  function summaryOdds(event,competition,payload){
    if(!Array.isArray(payload?.pickcenter))return [];
    const requested=String(event?.id??"");
    const returned=String(payload?.header?.id??"");
    if(!requested||returned!==requested)return [];
    const expected=(competition?.competitors||[]).map(teamId).filter(Boolean).sort();
    const actual=(payload.header?.competitions?.[0]?.competitors||[]).map(teamId).filter(Boolean).sort();
    if(expected.length!==2||actual.length!==2||actual.some((id,i)=>id!==expected[i]))return [];
    if(eventsState(payload.header,payload.header?.competitions?.[0])!=="pre")return [];
    return payload.pickcenter;
  }
  function inlineGame(event,competition,league,now=Date.now()){
    const id=String(event?.id??""),startsAt=event?.date;
    if(typeof league!=="string"||!league||!/^\d{1,20}$/.test(id)||
       eventsState(event,competition)!=="pre"||competition?.timeValid===false||
       !Number.isFinite(Date.parse(startsAt))||Date.parse(startsAt)<=now)return null;
    const rivals=competition?.competitors;
    if(!Array.isArray(rivals)||rivals.length!==2)return null;
    const teams=["away","home"].map(side=>{
      const t=rivals.find(x=>x?.homeAway===side);
      return t?.team&&teamId(t)?{...t.team,id:teamId(t),homeAway:side}:null;
    });
    if(teams.some(t=>!t)||teams[0].id===teams[1].id)return null;
    return {id,league,startsAt,state:"pre",teams};
  }
  function inlinePicker(board,doc=document){
    let active=null;
    function reset(){
      if(active){
        active.button.setAttribute("aria-expanded","false");
        active.button.textContent="Player props";
        active.host.hidden=true;
        active=null;
      }
      board.hideInline();
    }
    function attach(card,event,competition,league,{inspectPlayer}={}){
      const game=inlineGame(event,competition,league);
      const key=league+"|"+String(event?.id??"");
      if(!game){
        // A game can move to another group, but only close it once we
        // actually see that it has started or otherwise lost eligibility.
        if(board.inlineGameKey()===key&&active)reset();
        return false;
      }
      const button=node(doc,"button","Player props","game-props-button");
      const anchor=node(doc,"div",null,"game-props-anchor");
      button.type="button";
      button.setAttribute("aria-expanded","false");
      anchor.id="game-inline-props-"+game.id;
      button.setAttribute("aria-controls",anchor.id);
      card.append(button,anchor);
      function move(host,focused){
        anchor.append(host);
        host.hidden=false;
        button.setAttribute("aria-expanded","true");
        button.textContent="Hide player props";
        active={button,host,key};
        board.showInline(game,host,{inspectPlayer});
        if(focused?.isConnected)focused.focus({preventScroll:true});
      }
      if(active?.key===key&&board.inlineGameKey()===key){
        const restored=active;
        const focused=restored.host.contains(doc.activeElement)?doc.activeElement:null;
        // Cards are built before their containing scoreboard is replaced.
        queueMicrotask(()=>{
          if(!anchor.isConnected||active!==restored||board.inlineGameKey()!==key)return;
          move(restored.host,focused);
        });
      }
      button.onclick=()=>{
        if(active?.key===key&&board.inlineGameKey()===key){reset();return;}
        if(active)reset();
        if(!inlineGame(event,competition,league)){
          button.disabled=true;
          button.textContent="Pregame props closed";
          return;
        }
        const host=node(doc,"div",null,"game-inline-props");
        move(host);
      };
      return true;
    }
    return {attach,reset};
  }
  function expand(card,event,competition,league,config={}){
    if(config.researchOnly||!validState(event,competition))return false;
    const doc=card.ownerDocument, id=String(event?.id??""), state=eventsState(event,competition);
    if(!/^\d{1,20}$/.test(id))return false;
    const details=node(doc,"details",null,"game-market-expander");
    const summary=node(doc,"summary",config.inlineProps?"Game markets":"Game markets & player props");
    const body=node(doc,"div",null,"game-market-expander-body");
    const message=node(doc,"p",null,"line-status");
    message.setAttribute("role","status");
    body.append(message);
    let board=marketBoard(competition,league), queried=false;
    function paint(){
      message.textContent=state==="in" ? "Game in progress. This view doesn’t list live odds."
        : board.count ? "Choose from the available spread, over/under, and moneyline selections above."
        : "No pregame lines are listed for this matchup.";
    }
    if(typeof config.onMatchup==="function"){
      const btn=node(doc,"button","Open this matchup in Bet Slip","game-market-more");
      btn.type="button";
      btn.onclick=()=>config.onMatchup(event,competition,league);
      body.append(btn,node(doc,"p","See player projections and any supported sportsbook props for this game.","game-market-expander-note"));
    }
    details.append(summary,body);card.append(details);
    paint();
    details.addEventListener("toggle",async()=>{
      if(!details.open||queried||state!=="pre"||board.count===6||typeof config.getSummary!=="function")return;
      queried=true;
      if(!board.count)message.textContent="Checking for listed game lines…";
      try{
        const extra=summaryOdds(event,competition,await config.getSummary(id));
        const next=marketBoard(competition,league,extra);
        if(next.count>board.count){board=next;config.onBoard?.(board);}
        paint();
      }catch{
        if(!board.count)message.textContent="Couldn’t check game lines right now. Player research is still available in Bet Slip.";
        queried=false;
      }
    });
    return true;
  }
  function details(card,loadSummary){
    const doc=card.ownerDocument;
    const panel=node(doc,"details",null,"game-market-expander");
    const summary=node(doc,"summary","Game details & props");
    const body=node(doc,"div",null,"game-market-expander-body");
    panel.append(summary,body);
    card.append(panel);
    let loaded=false,pending=false;
    panel.addEventListener("toggle",async()=>{
      if(!panel.open||loaded||pending)return;
      pending=true;
      const status=node(doc,"p","Loading game details…","line-meta");
      status.setAttribute("role","status");
      body.replaceChildren(status);
      try{
        const data=await loadSummary();
        const content=[];
        for(const t of data.boxscore?.teams||[]){
          content.push(node(doc,"h4",t.team?.displayName||"Team"));
          for(const s of t.statistics||[])content.push(node(doc,"p",(s.label||s.name)+": "+s.displayValue));
        }
        if(!content.length)content.push(node(doc,"p","No box score is listed for this game."));
        content.push(node(doc,"p","Player prop prices are not reliably supplied by this free feed."));
        body.replaceChildren(...content);
        loaded=true;
      }catch{
        body.replaceChildren(node(doc,"p","Game data unavailable. Close and reopen to try again."));
      }finally{pending=false;}
    });
    return panel;
  }
  const api={marketBoard,moneylineOutlook,summaryOdds,inlineGame,inlinePicker,expand,details};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else scope.BGGameMarkets=api;
})(globalThis);
