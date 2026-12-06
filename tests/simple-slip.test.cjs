const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const script=html.split("const reviewHeading=$('saved-picks-title');")[1].split("const mobileLeague=")[0];
function simulate(input=[]){
  const els=new Map(), calls=[];
  const make=(tag='div',text='',className='')=>({
    tag,textContent:text,className,children:[],attrs:{},
    replaceChildren(...items){this.children=items},
    append(...items){this.children.push(...items)},
    setAttribute(key,value){this.attrs[key]=value},
    querySelectorAll(){return this.children.flatMap(x=>x.children[1]?.children||[])},
    scrollIntoView(){calls.push(['jump',this.id])},
    focus(){calls.push(['focus',this.id])},
  });
  const $=id=>{
    if(!els.has(id))els.set(id,{...make(),id});
    return els.get(id);
  };
  const env={legs:[...input],$,node:make,window:{},BGSlip:{update(){}},activeGameLink(){},
    active:'slip',slipLineCheck:{note(){return make('div','Saved line check')},refresh(){}},
    localStorage:{setItem(key,value){calls.push([key,JSON.parse(value)])}}};
  vm.runInNewContext("const reviewHeading=$('saved-picks-title');"+script+"\ncalculate();",env);
  return {$,env,calls};
}
const pick={name:'Chicago Bears moneyline',p:-110,event:'100'};
const draft={name:'Sample Player · 50+ receiving yards',p:null,event:'100',propKey:'draft-1',draft:{}};
test('empty slip has an obvious path back to the picker and no handoff buttons',()=>{
  const {$,calls}=simulate();
  assert.equal($('slip-transfer').hidden,true);
  assert.equal($('slip-review-bar').hidden,true);
  $('legs').children[0].children[2].onclick();
  assert.deepEqual(calls.at(-1),['jump','matchup-builder']);
});
test('picks show their count, flag unverified draft lines and support remove/undo in order',()=>{
  const {$,env}=simulate([pick,draft]);
  assert.equal($('slip-review-label').textContent,'Review slip (2)');
  assert.equal($('legs').children[1].children[0].children[1].textContent,'Draft · Line not verified');
  $('legs').querySelectorAll()[0].onclick();
  assert.equal(env.legs.length,1);
  $('slip-undo').onclick();
  assert.deepEqual(env.legs,[pick,draft]);
  assert.equal($('slip-undo-area').hidden,true);
});
test('clearing hides transfers until undo, without duplicating a re-added selection',()=>{
  const {$,env,calls}=simulate([pick,draft]);
  $('clear').onclick();
  assert.equal($('slip-transfer').hidden,true);
  assert.equal($('slip-undo-label').textContent,'2 picks cleared.');
  env.legs.push({...draft});
  $('slip-undo').onclick();
  assert.equal($('slip-transfer').hidden,false);
  assert.deepEqual(calls.filter(x=>x[0]==='bg-slip-v1').at(-1)[1],[pick,draft]);
});
