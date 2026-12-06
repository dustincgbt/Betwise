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
      return {team:t?.team?.abbreviation||name,fullTeam:name,markets:[
        spreadLine!==null&&spreadPrice!==null?{name:name+" "+spreadName+" "+signed(spreadLine),line:signed(spreadLine),price:spreadPrice}:null,
        totalLine!==null&&totalPrice!==null?{name:(match?match+" · ":"")+sideLabel+" "+totalLine,line:(i?"U ":"O ")+totalLine,price:totalPrice}:null,
        money!==null?{name:name+" moneyline",line:"",price:money}:null
      ]};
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
  function expand(card,event,competition,league,config={}){
    if(config.researchOnly||!validState(event,competition))return false;
    const doc=card.ownerDocument, id=String(event?.id??""), state=eventsState(event,competition);
    if(!/^\d{1,20}$/.test(id))return false;
    const details=node(doc,"details",null,"game-market-expander");
    const summary=node(doc,"summary","Game markets & player props");
    const body=node(doc,"div",null,"game-market-expander-body");
    const markets=node(doc,"div",null,"game-market-expander-table");
    const message=node(doc,"p",null,"line-status");
    message.setAttribute("role","status");
    body.append(markets,message);
    let board=marketBoard(competition,league), queried=false, supplemented=false;
    function paint(){
      markets.replaceChildren();
      if(state==="pre"&&board.count&&(!config.hasVisibleTable||supplemented)&&typeof config.marketTable==="function"){
        markets.append(node(doc,"p",board.provider+" via ESPN · Listed prices, not confirmed offers","line-meta"),
          config.marketTable(board.rows,{onLocal(m,control){
            if(typeof config.onLocal==="function")config.onLocal(m,control,message);
          }}));
        for(const row of markets.querySelectorAll("tbody tr")){
          const side=row.sectionRowIndex===0?"away":"home";
          const t=competition.competitors?.find(x=>x.homeAway===side)?.team;
          const palette=scope.BGTeamColors?.palette(t,league);
          if(palette)for(const key of ["primary","panel","accent","row","chip","hover"])row.style.setProperty("--team-"+key,palette[key]);
        }
        message.textContent="Choose a line to save a research pick, not to place a wager.";
      }else if(state==="pre"&&board.count){
        message.textContent="Use the listed spread, total, and moneyline above to save research picks when available.";
      }else if(state==="in"){
        message.textContent="Game in progress. This view doesn’t list live odds.";
      }else{
        message.textContent="No priced game lines are listed yet for this matchup.";
      }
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
        if(next.count!==board.count||next.categories.length!==board.categories.length||!board.count){
          supplemented=Boolean(next.count);board=next;paint();
        }
      }catch{
        if(!board.count)message.textContent="Couldn’t check game lines right now. Player research is still available in Bet Slip.";
        queried=false;
      }
    });
    return true;
  }
  const api={marketBoard,moneylineOutlook,summaryOdds,expand};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else scope.BGGameMarkets=api;
})(globalThis);
