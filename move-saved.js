(function(root){
  "use strict";
  const watchKey="better-gamblers-player-watchlist-v1",slipKey="bg-slip-v1",noticeKey="bg-move-result";
  const groups=[{key:watchKey,field:"players",max:40,clean:player,identity:x=>x.league+"/"+x.id},
                {key:slipKey,field:"picks",max:100,clean:pick,identity:x=>JSON.stringify([x.name,x.p])}];
  const kind="better-gamblers-saved-items",maxBytes=180000;
  const allowed=new Set(["football/nfl","football/college-football","basketball/nba","basketball/wnba",
    "basketball/mens-college-basketball","basketball/womens-college-basketball","hockey/nhl",
    "baseball/mlb","baseball/college-baseball","baseball/college-softball"]);
  const str=(x,n)=>typeof x==="string"?x.trim().slice(0,n):"";
  const id=x=>typeof x==="string"||typeof x==="number"?(/^\d{1,16}$/.test(String(x))?String(x):""):"";
  function player(v){
    if(!v||!id(v.id)||!allowed.has(v.league)||!str(v.name,120))return null;
    return {id:id(v.id),league:v.league,name:str(v.name,120),team:str(v.team,120),teamId:id(v.teamId),
      pos:str(v.pos,24),jersey:str(v.jersey,12)};
  }
  function pick(v){
    if(!v||!str(v.name,300))return null;
    const helpers=root.BGSlipReview||(typeof module==="object"&&module.exports?require("./slip-review.js"):null);
    const draft=v.p===null?helpers?.cleanDraft(v.draft):null;
    if(!draft&&(!Number.isFinite(v.p)||Math.abs(v.p)<100||Math.abs(v.p)>10000000))return null;
    const lineRef=root.BGSlipLineCheck?.clean(v.lineRef);
    return draft?{name:str(v.name,300),p:null,draft,matchup:str(v.matchup,160)||null,propKey:str(v.propKey,300)||null}:
      {name:str(v.name,300),p:v.p,propKey:str(v.propKey,300)||null,...(lineRef?{lineRef}:{}),...(str(v.matchup,160)?{matchup:str(v.matchup,160)}:{})};
  }
  function list(raw){
    try{const a=JSON.parse(raw||"[]");return Array.isArray(a)?a:[];}catch{return [];}
  }
  function snapshot(storage){
    const data={kind,version:1};
    for(const g of groups)data[g.field]=list(storage.getItem(g.key)).slice(0,g.max).map(g.clean).filter(Boolean);
    return data;
  }
  function parse(raw){
    if(typeof raw!=="string"||new TextEncoder().encode(raw).byteLength>maxBytes)throw Error("Choose a Better Gamblers backup file under 180 KB.");
    let data;
    try{data=JSON.parse(raw);}catch{throw Error("This isn’t a readable Better Gamblers backup file.");}
    if(!data||data.kind!==kind||data.version!==1||groups.some(g=>!Array.isArray(data[g.field])||data[g.field].length>g.max))
      throw Error("This isn’t a supported Better Gamblers backup file.");
    return data;
  }
  function importSaved(raw,storage){
    const data=parse(raw), writes=[];
    const result={players:0,picks:0,duplicates:0,skipped:0};
    for(const g of groups){
      const previous=storage.getItem(g.key), current=list(previous);
      const known=new Set(current.map(g.clean).filter(Boolean).map(g.identity));
      for(const raw of data[g.field]){
        const entry=g.clean(raw);
        if(!entry){result.skipped++;continue;}
        const identifier=g.identity(entry);
        if(known.has(identifier)){result.duplicates++;continue;}
        if(current.length>=g.max){result.skipped++;continue;}
        current.push(entry);known.add(identifier);result[g.field]++;
      }
      if(result[g.field])writes.push({key:g.key,previous,next:JSON.stringify(current)});
    }
    const applied=[];
    try{for(const w of writes){storage.setItem(w.key,w.next);applied.push(w);}}
    catch{
      for(const w of applied.reverse())try{
        if(w.previous===null)storage.removeItem(w.key);else storage.setItem(w.key,w.previous);
      }catch{}
      throw Error("Your browser couldn’t save the import. Try again in a regular tab with browser storage enabled.");
    }
    return result;
  }
  if(typeof module==="object"&&module.exports){module.exports={snapshot,importSaved,watchKey,slipKey};return;}
  const $=id=>root.document.getElementById(id);
  const panel=$("move-saved"), message=$("move-saved-status"), archive=$("move-saved-file");
  if(!panel||!message||!archive)return;
  const old=root.location.origin==="https://dustincgbt.github.io";
  $("move-saved-old-help").hidden=!old;
  panel.open=root.location.hash==="#move-saved";
  root.addEventListener("hashchange",()=>{if(root.location.hash==="#move-saved")panel.open=true;});
  try{
    const prior=root.sessionStorage.getItem(noticeKey);
    if(prior){message.textContent=prior;panel.open=true;root.sessionStorage.removeItem(noticeKey);}
  }catch{}
  $("move-saved-download").onclick=()=>{
    try{
      const data=snapshot(root.localStorage);
      if(!data.players.length&&!data.picks.length){message.textContent="There are no saved players or picks in this browser at this address.";return;}
      const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
      const a=root.document.createElement("a");
      a.href=url;a.download="better-gamblers-saved-items.json";root.document.body.append(a);a.click();a.remove();
      root.setTimeout(()=>URL.revokeObjectURL(url),15000);
      message.textContent="Backup downloaded. Open the new site and choose the file under Import saved items.";
    }catch{message.textContent="Couldn’t download a backup from this browser.";}
  };
  archive.onchange=async()=>{
    const file=archive.files?.[0];if(!file)return;
    archive.disabled=true;
    try{
      if(file.size>maxBytes)throw Error("Choose a Better Gamblers backup file under 180 KB.");
      const report=importSaved(await file.text(),root.localStorage);
      const count=(n,one,many)=>n+" "+(n===1?one:many);
      let text="Added "+count(report.players,"watchlist player","watchlist players")+" and "+count(report.picks,"research pick","research picks")+".";
      if(report.duplicates)text+=" "+count(report.duplicates,"duplicate","duplicates")+" skipped.";
      if(report.skipped)text+=" "+count(report.skipped,"item was","items were")+" invalid or over the saved-list limits.";
      if(report.players||report.picks){
        try{root.sessionStorage.setItem(noticeKey,text);}catch{}
        root.location.reload();
        return;
      }
      message.textContent=text;
    }catch(e){message.textContent=e.message||"Couldn’t import this file.";}
    archive.value="";archive.disabled=false;
  };
})(globalThis);
