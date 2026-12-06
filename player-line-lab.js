(function(root){
  "use strict";
  const numeric=raw=>{
    const n=typeof raw==="number"?raw:typeof raw==="string"&&/^-?\d+(?:\.\d+)?$/.test(raw.trim())?Number(raw):NaN;
    return Number.isFinite(n)&&Math.abs(n)<=100000?n:null;
  };
  const completed=event=>event?.status?.type?.completed===true||/^[WLT]$/i.test(event?.gameResult||"");
  function samples(rows,column){
    const played=rows.filter(r=>completed(r.event));
    return played.flatMap(({date,stats,event},index)=>{
      const value=numeric(stats[column]);
      if(value===null)return [];
      const venue=event.neutralSite===true?"neutral":event.atVs==="@"?"away":event.atVs==="vs"?"home":"";
      const opponent=event.opponent;
      return [{date,value,venue,playedBack:played.length-index,opponentId:String(opponent?.id??""),opponent:opponent?.displayName||opponent?.abbreviation||"Unknown opponent"}];
    });
  }
  function stats(rows,{window=10,venue="",opponent="",target=null}={}){
    // Filter the selected recent window; do not quietly extend it when a split is sparse.
    const recent=(rows.length&&rows.every(r=>Number.isInteger(r.playedBack))?rows.filter(r=>r.playedBack<=window):rows.slice(-window)).filter(r=>(!venue||r.venue===venue)&&(!opponent||r.opponentId===opponent));
    const sorted=recent.map(r=>r.value).sort((a,b)=>a-b),count=sorted.length;
    if(!count)return {rows:[],count,average:null,median:null,above:0,equal:0,below:0};
    const average=sorted.reduce((sum,v)=>sum+v,0)/count;
    const median=(sorted[(count-1)>>1]+sorted[count>>1])/2;
    let above=0,equal=0,below=0;
    if(target!==null)for(const v of sorted){if(v>target)above++;else if(v<target)below++;else equal++;}
    return {rows:recent.slice().reverse(),count,average,median,above,equal,below};
  }
  const priority=["passingyards","rushingyards","receivingyards","points","passingTouchdowns","receptions","rebounds","assists","hits","shots","saves","fieldgoalsmade"].map(x=>x.toLowerCase());
  function choices(data,rows){
    return (data.labels||[]).flatMap((code,i)=>{
      const label=String(data.displayNames?.[i]||data.names?.[i]||code);
      if(/%|PCT|AVG|RATE|RATING|^RTG$|^QBR$/i.test(code)||/percentage|percent|rating|\bper (?:game|pass|rush|attempt|minute|inning)/i.test(label))return [];
      const series=samples(rows,i);
      if(!series.length)return [];
      const index=priority.indexOf(String(data.names?.[i]||label).toLowerCase().replace(/[^a-z0-9]/g,""));
      return [{id:String(i),label,series,rank:index<0?99:index}];
    }).sort((a,b)=>a.rank-b.rank||a.label.localeCompare(b.label));
  }
  const el=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  };
  const format=new Intl.NumberFormat("en-US",{maximumFractionDigits:1});
  const day=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",timeZone:"America/Chicago"});
  function mount(host,data,rows,player){
    const old=host.querySelector(".bg-line-lab");
    if(old?.contains(document.activeElement))return;
    const available=choices(data,rows);
    const box=el("section",null,"bg-line-lab");
    box.setAttribute("aria-label","Stat History & Line Check");
    box.append(el("span","PLAYER RESEARCH","eyebrow"),el("h4","Stat History & Line Check"));
    if(!available.length){
      box.append(el("p","No completed games with usable stats are available for this player."));
      if(old)old.replaceWith(box);else host.append(box);
      return;
    }
    box.append(el("p","Compare a research benchmark with actual results. Nothing here adds a pick or shows historical sportsbook odds."));
    const filters=el("div",null,"bg-line-controls");
    function control(text,input){
      const label=el("label",text);label.append(input);filters.append(label);return input;
    }
    const stat=control("Statistic",el("select",null,"bg-line-stat"));
    for(const entry of available)stat.add(new Option(entry.label,entry.id));
    const period=control("Game sample",el("select",null,"bg-line-period"));
    for(const [label,value] of [["Last 5 games",5],["Last 10 games",10],["Up to 18 games",18]])period.add(new Option(label,value));
    period.value="10";
    const venue=control("Location",el("select",null,"bg-line-venue"));
    for(const [label,value] of [["Any location",""],["Home","home"],["Away","away"]])venue.add(new Option(label,value));
    const opponent=control("Opponent",el("select",null,"bg-line-opponent"));
    const opponents=new Map();
    for(const r of available.flatMap(x=>x.series))if(r.opponentId)opponents.set(r.opponentId,r.opponent);
    if(player?.nextOpponent?.id)opponents.set(String(player.nextOpponent.id),player.nextOpponent.displayName||player.nextOpponent.name||"Selected matchup");
    opponent.add(new Option("All opponents",""));
    for(const [id,name] of [...opponents].sort((a,b)=>a[1].localeCompare(b[1])))opponent.add(new Option(name,id));
    const target=control("Benchmark (research only)",el("input",null,"bg-line-target"));
    target.type="number";target.step="any";target.inputMode="decimal";target.min="-100000";target.max="100000";
    const summary=el("p",null,"bg-line-summary");summary.setAttribute("role","status");
    const history=el("details",null,"bg-line-history"),head=el("summary","Game-by-game results");
    const list=el("ul",null,"bg-line-game-list");
    history.append(head,list);
    box.append(filters,summary,history,el("p","ESPN game logs. Missing stats are excluded, not counted as zero. This is a record of past results, not a prediction.","bg-line-note"));
    function display(){
      const series=available.find(m=>m.id===stat.value)?.series||[];
      const limit=Number(period.value), at=numeric(target.value);
      const result=stats(series,{window:limit,venue:venue.value,opponent:opponent.value,target:at});
      list.replaceChildren();
      history.hidden=!result.count;
      if(!result.count){summary.textContent="No recorded results with these filters. Try a larger sample or clear a filter.";return;}
      summary.textContent=(at===null?"Enter a benchmark to check results.":result.above+" above · "+result.equal+" exactly · "+result.below+" below")+
        " | "+result.count+" "+(result.count===1?"game":"games")+" · Average "+format.format(result.average)+" · Median "+format.format(result.median);
      const max=Math.max(1,...result.rows.map(x=>Math.abs(x.value)));
      for(const r of result.rows){
        const row=el("li"),match=el("span",day.format(r.date)+" · "+(r.venue==="away"?"at ":r.venue==="home"?"vs ":"")+r.opponent);
        const bar=el("span",null,"bg-line-bar");bar.setAttribute("aria-hidden","true");
        const fill=el("span");fill.style.width=Math.abs(r.value)/max*100+"%";bar.append(fill);
        const note=at===null?"":r.value>at?"Above":r.value<at?"Below":"Exactly";
        const value=el("span",format.format(r.value)+(note?" · "+note:""));
        row.append(match,bar,value);list.append(row);
      }
    }
    function defaultTarget(){
      const m=available.find(m=>m.id===stat.value);
      const median=stats(m?.series||[],{window:5}).median;
      target.value=median===null?"":String(median);
    }
    defaultTarget();
    if(old){
      for(const control of [stat,period,venue,opponent,target]){
        const previous=old.querySelector("."+control.className);
        if(previous&&(control===target||[...control.options].some(o=>o.value===previous.value)))control.value=previous.value;
      }
      history.open=Boolean(old.querySelector("details")?.open);
      old.replaceWith(box);
    }else host.append(box);
    stat.addEventListener("change",()=>{defaultTarget();display();});
    for(const input of [period,venue,opponent])input.addEventListener("change",display);
    target.addEventListener("input",display);
    display();
  }
  const api={numeric,samples,stats,choices,mount};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.BGLineLab=api;
})(globalThis);
