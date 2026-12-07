"use strict";
const {test}=require("node:test"), assert=require("node:assert/strict");
const {inlineGame,inlinePicker}=require("../games-market-expander.js");
const league="football/nfl";
const next=(id="123",state="pre")=>({
  id,date:"2099-09-09T01:00:00Z",status:{type:{state}},
  competitions:[{competitors:[
    {homeAway:"home",team:{id:2,displayName:"Home"}},
    {homeAway:"away",team:{id:7,displayName:"Away"}}
  ]}]
});
test("inline props normalizes the exact future matchup without using a team default",()=>{
  const e=next();
  assert.deepEqual(inlineGame(e,e.competitions[0],league),{
    id:"123",state:"pre",startsAt:e.date,league,
    teams:[{id:"7",displayName:"Away",homeAway:"away"},{id:"2",displayName:"Home",homeAway:"home"}]
  });
  for(const state of ["in","post"]){
    const other=next("123",state);
    assert.equal(inlineGame(other,other.competitions[0],league),null);
  }
  assert.equal(inlineGame(e,e.competitions[0],league,Date.parse(e.date)),null);
  assert.equal(inlineGame(e,{...e.competitions[0],timeValid:false},league),null);
  assert.equal(inlineGame(e,{competitors:[e.competitions[0].competitors[0]]},league),null);
});
function setup(){
  const doc={createElement:tag=>element(tag),activeElement:null};
  const element=tag=>({
    tag,children:[],attributes:{},isConnected:true,
    setAttribute(k,v){this.attributes[k]=v},
    append(...nodes){nodes.forEach(node=>{
      if(node.parent)node.parent.children=node.parent.children.filter(x=>x!==node);
      node.parent=this;this.children.push(node);
    })},
    contains(node){return this===node||this.children.some(x=>x.contains(node))}
  });
  const calls=[];
  let key="";
  const picker=inlinePicker({
    inlineGameKey:()=>key,
    showInline(game,host,options){key=game.league+"|"+game.id;calls.push({game,host,options})},
    hideInline(){key="";calls.push("closed")}
  },doc);
  const draw=(id,state)=>{
    const event=next(id,state), card=element("article"), inspectPlayer=()=>{};
    picker.attach(card,event,event.competitions[0],league,{inspectPlayer});
    return {card,inspectPlayer};
  }
  return {draw,calls};
}
test("inline board node and filters survive a normal scoreboard redraw",async()=>{
  const {draw,calls}=setup(), first=draw("123");
  const [button,anchor]=first.card.children;
  assert.equal(button.attributes["aria-controls"],anchor.id);
  button.onclick();
  const host=calls[0].host;
  assert.equal(button.attributes["aria-expanded"],"true");
  assert.equal(calls[0].options.inspectPlayer,first.inspectPlayer);
  const replacement=draw("123");
  await Promise.resolve();
  assert.equal(replacement.card.children[1].children[0],host);
  assert.equal(replacement.card.children[0].attributes["aria-expanded"],"true");
  assert.equal(calls[1].host,host);
  assert.equal(calls.filter(x=>x==="closed").length,0);
  replacement.card.children[0].onclick();
  assert.equal(host.hidden,true);
});
test("choosing another game closes the old view; live and finals are read-only",()=>{
  const {draw,calls}=setup();
  const a=draw("123").card,b=draw("456").card;
  a.children[0].onclick();b.children[0].onclick();
  assert.equal(a.children[0].attributes["aria-expanded"],"false");
  assert.equal(b.children[0].attributes["aria-expanded"],"true");
  assert.equal(calls[2].game.id,"456");
  assert.equal(draw("123","post").card.children.length,0);
  assert.equal(draw("456","in").card.children.length,0);
  assert.equal(b.children[0].attributes["aria-expanded"],"false");
});
