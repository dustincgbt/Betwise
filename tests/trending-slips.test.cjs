const {test}=require('node:test');
const assert=require('node:assert/strict');
const {matchFeature,isUpcoming,cleanCatalog}=require('../trending-slips-markets.js');
const catalog=require('../trending-slips-leagues-data.json');
const {features}=cleanCatalog(catalog);
const feature=features[0], start=Date.parse(feature.starts);
const listing=()=>({events:[{id:feature.id,date:feature.starts,status:{type:{state:'pre'}},competitions:[{
  competitors:[{homeAway:'away',team:{abbreviation:'DAL'}},{homeAway:'home',team:{abbreviation:'SEA'}}]
}]}]});
const board=(line='O 51.5')=>({providerId:'provider',rows:[
  {markets:[null,{name:'Over 51.5',line,price:-110},null]},
  {markets:[null,null,{name:'Seattle Seahawks moneyline',line:'',price:-180}]}
]});
test('requires both exact selections from the same board for a verified upcoming game',()=>{
  const result=matchFeature(feature,listing(),()=>board(),start-1);
  assert.deepEqual(result.markets.map(m=>m.name),['Seattle Seahawks moneyline','Over 51.5']);
  assert.equal(matchFeature(feature,listing(),()=>board('O 52'),start-1),null);
  assert.equal(matchFeature(feature,listing(),()=>({rows:board().rows}),start-1),null);
  assert.equal(matchFeature(feature,null,()=>board(),start-1),null);
});
test('expired, started, postponed and different events cannot be added',()=>{
  assert.equal(isUpcoming(feature,start),false);
  assert.equal(matchFeature(feature,listing(),()=>board(),start),null);
  for(const mutate of [
    event=>event.status.type.state='in',
    event=>event.status.type.completed=true,
    event=>event.date='2026-12-10T01:15Z',
    event=>event.id='123',
    event=>event.competitions[0].competitors[0].team.abbreviation='LAR'
  ]){
    const list=listing();mutate(list.events[0]);assert.equal(matchFeature(feature,list,()=>board(),start-1),null);
  }
});

test('rejects unsafe source URLs and repeated market kinds',()=>{
  assert.equal(features.length,catalog.features.length);
  const data=structuredClone(catalog); data.features[0].source[1]='javascript:alert(1)';
  data.features[1].selections.push(data.features[1].selections[0]);
  assert.equal(cleanCatalog(data).features.length,features.length-2);
  assert.throws(()=>cleanCatalog(null));
});

test('all site leagues share the exact verification path without a hard-coded NFL board',()=>{
  const page=require('node:fs').readFileSync(require.resolve('../index.html'),'utf8');
  const options=[...page.match(/<select id="league">([\s\S]*?)<\/select>/)[1].matchAll(/value="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(options.length,10);
  for(const league of options){
    const candidate={...feature,league};
    assert.equal(cleanCatalog({...catalog,features:[candidate]}).features.length,1,league);
    const match=matchFeature(candidate,listing(),(_,actual)=>{assert.equal(actual,league);return board();},start-1);
    assert.equal(match.league,league);
    assert.equal(matchFeature(candidate,listing(),()=>board('O 52'),start-1),null);
  }
  assert.equal(matchFeature({...feature,league:'football/unknown'},listing(),()=>board(),start-1),null);
});

test('each upcoming matchup shows only listed options, even when its preset is unavailable',()=>{
  const {matchBoard,listedOptions,recheckOption}=require('../trending-slips-markets.js');
  const moved=matchBoard(feature,listing(),()=>board('O 52'),start-1);
  const options=listedOptions(moved);
  assert.deepEqual(options.map(({row,kind})=>[row,kind]),[[1,2],[0,1]]);
  assert.equal(matchFeature(feature,listing(),()=>board('O 52'),start-1),null);
  assert.equal(recheckOption(moved,options[1]).markets[0].line,'O 52');
  assert.equal(recheckOption(matchBoard(feature,listing(),()=>board(),start-1),options[1]),null);
  assert.equal(recheckOption({...moved,board:{...moved.board,providerId:'other'}},options[1]),null);
  assert.equal(matchBoard(feature,listing(),()=>board(),start),null);
  assert.deepEqual(listedOptions(null),[]);
});

test('the site loads the expanded catalog view and supports adding individual lines in place',()=>{
  const page=require('node:fs').readFileSync(require.resolve('../index.html'),'utf8');
  assert.match(page,/<script src="trending-slips-markets\.js">/);
  assert.match(page,/if\(single\)return picks\.length/);
});
