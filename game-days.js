(function (scope) {
  "use strict";
  const pad = n => String(n).padStart(2,"0");
  const dayKey = date => Number.isFinite(+date) ? date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate()) : "";
  function parse(key){
    if(typeof key!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(key))return null;
    const [y,m,d]=key.split("-").map(Number);
    if(y<1900)return null;
    const local=new Date(y,m-1,d,12);
    return dayKey(local)===key?local:null;
  }
  function shift(key, delta){
    const date=parse(key);if(!date)return "";
    date.setDate(date.getDate()+delta);
    return dayKey(date);
  }
  const state = e => e?.status?.type?.state || e?.competitions?.[0]?.status?.type?.state;
  function nearby(key) { return [-1,0,1].map(x=>shift(key,x)).filter(Boolean); }
  function collect(boards, day, view){
    const list=new Map();
    for(const board of boards) for(const e of (board?.events||[])){
      if(!e?.id || !e?.competitions?.[0] || !e.date || !Number.isFinite(Date.parse(e.date)))continue;
      const prior=list.get(String(e.id));
      if(!prior||rank(state(e))>rank(state(prior)))list.set(String(e.id),e);
    }
    function rank(s){return ({pre:0,in:1,post:2})[s]??-1;}
    const category=e=>state(e)==="in"?0:state(e)==="pre"?1:2;
    return [...list.values()].filter(e=>{
      const when=dayKey(new Date(e.date));
      return view==="past" ? when===day&&state(e)==="post" : state(e)==="in"||when===day;
    }).sort((a,b)=>view==="past" ? Date.parse(b.date)-Date.parse(a.date) : category(a)-category(b)||Date.parse(a.date)-Date.parse(b.date));
  }
  const api={dayKey,parse,shift,state,nearby,collect};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else scope.BGGameDays=api;
})(globalThis);
