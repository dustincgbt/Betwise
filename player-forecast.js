(function(root){
  "use strict";
  const MIN=3, FIT=5, LIMIT=18;
  const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
  const recent=xs=>xs.slice(-8);
  const round=v=>Math.round((v+Number.EPSILON)*10)/10;
  const methods=[
    {label:"Recent average",run:xs=>mean(recent(xs))},
    {label:"Recency-weighted average",run:xs=>{
      const v=recent(xs),w=v.map((_,i)=>Math.pow(.82,v.length-1-i));
      return v.reduce((sum,x,i)=>sum+x*w[i],0)/w.reduce((a,b)=>a+b,0);
    }},
    {label:"Damped recent trend",run:xs=>{
      const v=recent(xs), midpoint=(v.length-1)/2, level=mean(v);
      let cross=0,squares=0;
      for(let i=0;i<v.length;i++){const x=i-midpoint;cross+=x*(v[i]-level);squares+=x*x;}
      const slope=cross/(squares+10), shift=slope*(v.length-midpoint)*.72;
      const margin=(Math.max(...v)-Math.min(...v))*.25;
      return Math.max(Math.min(...v)-margin,Math.min(Math.max(...v)+margin,level+shift));
    }}
  ];
  function estimate(method,xs){
    const result=method.run(xs);
    return xs.every(v=>v>=0)?Math.max(0,result):result;
  }
  function choose(xs){
    if(xs.length<FIT+3)return methods[0];
    const start=Math.max(FIT,xs.length-7);
    const errors=methods.map(m=>mean(xs.slice(start).map((out,i)=>Math.abs(out-estimate(m,xs.slice(0,start+i))))));
    const best=errors.indexOf(Math.min(...errors));
    return errors[0]-errors[best]>Math.max(.12,errors[0]*.06)?methods[best]:methods[0];
  }
  function forecast(raw){
    const xs=raw.filter(x=>Number.isFinite(x)&&Math.abs(x)<=100000).slice(-LIMIT);
    if(xs.length<MIN)return null;
    const method=choose(xs), start=Math.max(FIT,xs.length-8);
    const errors=xs.slice(start).map((out,i)=>{
      const prior=xs.slice(0,start+i);
      return Math.abs(out-estimate(choose(prior),prior));
    });
    const tail=xs.slice(-5);
    return {prediction:round(estimate(method,xs)),method:method.label,games:xs.length,
      low:Math.min(...tail),high:Math.max(...tail),error:errors.length>=3?round(mean(errors)):null,
      tested:errors.length>=3?errors.length:0};
  }
  function games(data,now=Date.now()){
    const eligible=(data?.seasonTypes||[]).flatMap(season=>{
      const mark=[season.displayName,season.name,season.abbreviation].join(" ");
      if(/preseason|pre-season|spring training|all.star|exhibition/i.test(mark))return [];
      return (season.categories||[]).flatMap(category=>{
        if(/preseason|pre-season|spring training|all.star|exhibition/i.test(category.displayName||""))return [];
        return category.events||[];
      });
    });
    const entries=new Map();
    for(const row of eligible){
      if(!row?.eventId||!Array.isArray(row.stats))continue;
      const date=Date.parse(data.events?.[row.eventId]?.gameDate);
      if(!Number.isFinite(date)||date>=now)continue;
      const key=String(row.eventId);
      if(!entries.has(key))entries.set(key,{date,stats:row.stats});
    }
    return [...entries.values()].sort((a,b)=>a.date-b.date).slice(-LIMIT);
  }
  function stat(rows,column){
    return forecast(rows.map(row=>{
      const raw=row.stats[column];
      if(typeof raw==="number")return raw;
      if(typeof raw==="string"&&/^-?\d+(?:\.\d+)?$/.test(raw.trim()))return Number(raw);
      return NaN;
    }));
  }
  function compare(model,rawLine){
    if(!model||!Number.isFinite(model.prediction)||!rawLine.trim())return null;
    const line=Number(rawLine);
    if(!Number.isFinite(line)||line<0)return null;
    const difference=round(model.prediction-line);
    return {difference,withinError:model.error===null?null:Math.abs(difference)<=model.error};
  }
  const api={forecast,games,stat,compare};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.BGPlayerForecast=api;
})(globalThis);
