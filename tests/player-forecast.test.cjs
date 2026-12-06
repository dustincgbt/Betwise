const test=require('node:test'),assert=require('node:assert/strict');
const {forecast,games,stat,compare}=require('../player-forecast.js');
test('short history is only a basic estimate, never a displayed reliability score',()=>{
 assert.equal(forecast([1,2]),null);
 assert.deepEqual(forecast([0,5,10]),{prediction:5,method:'Recent average',games:3,low:0,high:10,error:null,tested:0});
});
test('rolling past forecasts score only against later outcomes',()=>{
 const stable=forecast([20,20,20,20,20,20,20,20,20]);
 assert.equal(stable.prediction,20);assert.equal(stable.error,0);assert.equal(stable.tested,4);
 const shifted=forecast([20,20,20,20,20,20,20,100]);
 assert.equal(shifted.tested,3);assert.equal(shifted.error,26.7);
});
test('a consistent trend can beat the simple baseline without explosive extrapolation',()=>{
 const p=forecast(Array.from({length:18},(_,i)=>50+i*5));
 assert.equal(p.method,'Damped recent trend');
 assert.ok(p.prediction>117.5&&p.prediction<146);
 assert.ok(p.tested>=3);
});
test('recorded games are ordered and deduplicated; future and preseason rows are excluded',()=>{
 const rec=(eventId,...stats)=>({eventId,stats});
 const data={events:{a:{gameDate:'2026-09-01'},b:{gameDate:'2026-09-08'},c:{gameDate:'2026-09-15'},
                      extra:{gameDate:'2026-08-01'},future:{gameDate:'2027-12-30'}},
  seasonTypes:[{displayName:'Preseason',categories:[{events:[rec('extra','99')]}]},
    {displayName:'Regular Season',categories:[{events:[rec('c','0'),rec('b','4'),rec('a','2'),rec('a','5'),rec('future','77')]}]}]};
 const rows=games(data,Date.parse('2026-12-01'));
 assert.deepEqual(rows.map(e=>e.stats[0]),['2','4','0']);
 assert.equal(stat(rows,0).prediction,2);
 assert.equal(stat(rows,1),null);
});
test('line comparisons report gaps and past error, not a recommended side',()=>{
 const m={prediction:55.4,error:4.2};
 assert.deepEqual(compare(m,'52.5'),{difference:2.9,withinError:true});
 assert.deepEqual(compare(m,'62.5'),{difference:-7.1,withinError:false});
 assert.deepEqual(compare({prediction:55.4,error:null},'55.4'),{difference:0,withinError:null});
 for(const x of ['',' ','-1','no'])assert.equal(compare(m,x),null);
});
