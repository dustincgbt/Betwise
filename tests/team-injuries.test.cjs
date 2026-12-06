const test=require('node:test'), assert=require('node:assert/strict');
const {normalize,teamRows,rosterRows,mount}=require('../team-injuries.js');
const now=Date.parse('2026-12-06T20:00:00Z');
const entry=(name,status,date='2026-12-06T10:00Z',returnDate,type='Shoulder')=>({athlete:{displayName:name},status,date,details:{returnDate,type}});
test('returns published future estimates, not missing, past, invalid or non-injury dates',()=>{
  const rows=normalize([
    entry('A','Out',undefined,'2026-12-13'),
    entry('B','Questionable'),
    entry('C','Injured Reserve',undefined,'2026-12-05'),
    entry('D','Out',undefined,'2027-02-30'),
    entry('E','Inactive',undefined,'2026-12-13',"Coach's Decision"),
  ],now);
  assert.deepEqual(rows.map(x=>x.estimate),['2026-12-13','','','','']);
});
test('filters stale notes and lets a later active update clear an earlier injury',()=>{
  assert.deepEqual(normalize([
    entry('A','Active','2026-12-06T11:00Z'),entry('A','Out'),
    entry('B','Out','2020-11-06T00:00Z'),
    entry('C','Active'),entry('D','Out','2026-12-10T00:00Z'),
  ],now),[]);
});
test('requires exact selected-team identity and supports actual roster injury notes',()=>{
  const data={team:{id:'3'},injuries:[entry('A','Out')]};
  assert.equal(teamRows(data,'4',now),null);
  assert.equal(teamRows(data,3,now)[0].name,'A');
  assert.equal(rosterRows([{name:'B',injuries:[entry('A','Out')]}],now)[0].name,'B');
});
test('opens lazily and will not paint a delayed report onto a different team',async()=>{
  const el=()=>({children:[],replaceChildren(){this.children=[]},append(...rows){this.children.push(...rows)},addEventListener(){}});
  const panel=el(); panel.ownerDocument={createElement:el}; panel.open=false;
  const list=el(), status=el(), note=el(); let id='3';
  const callbacks=[];
  const view=mount({panel,list,status,note,endpoint:'https://example.test/',get:url=>new Promise(resolve=>callbacks.push({resolve,url})),context:()=>({id,league:'football/nfl',players:[],loading:false})});
  await view.render();assert.equal(callbacks.length,0);
  panel.open=true;const old=view.render();id='4';const current=view.render();
  assert.match(callbacks[1].url,/injuries\?team=4$/);
  callbacks[1].resolve({team:{id:'4'},injuries:[]});await current;
  assert.match(status.textContent,/No current/);
  callbacks[0].resolve({team:{id:'3'},injuries:[]});await old;
  assert.match(status.textContent,/No current/);
});
