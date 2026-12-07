const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const worker = import('data:text/javascript;base64,'+fs.readFileSync(require.resolve('../_worker.js')).toString('base64'));
const site = 'https://bettergamblers.com';
const path = '/api/metrics/slip-built';

test('accepts a bodyless same-site build and returns no count', async () => {
  const headers = {'Origin':site,'Sec-Fetch-Site':'same-origin','X-BG-Metric':'slip-built'};
  const { default: app } = await worker;
  let writes = 0;
  const db = {prepare(sql){
    assert.match(sql,/ON CONFLICT\(utc_day\) DO UPDATE SET total=total\+1/);
    return {run:async()=>{writes++;}};
  }};
  const env = {SLIP_METRICS:db};
  const send = (url,init,bindings=env)=>app.fetch(new Request(url,init),bindings,{});
  const res = await send(site+path, {method:'POST',headers});
  assert.equal(res.status,204);
  assert.equal(await res.text(),'');
  assert.equal(res.headers.get('Cache-Control'),'no-store');
  assert.equal((await send(site+path)).status,405);
  assert.equal((await send(site+path,{method:'POST',headers:{...headers,Origin:'https://example.org'}})).status,403);
  assert.equal((await send(site+path,{method:'POST',headers:{...headers,'Content-Length':'8'},body:'anything'})).status,403);
  assert.equal((await send(site+path+'?x=1',{method:'POST',headers})).status,403);
  assert.equal((await send('https://better-gamblers.pages.dev'+path,{method:'POST',headers})).status,404);
  assert.equal((await send(site+path,{method:'POST',headers},{})).status,503);
  assert.equal((await send(site+path,{method:'POST',headers:{...headers,'Content-Length':'0'},body:''})).status,204);
  assert.equal(writes,2);
});

test('client only calls the cookieless counter when starting a slip', () => {
  const html = fs.readFileSync(require.resolve('../index.html'),'utf8');
  const func = html.match(/function recordSlipBuild\(wasEmpty\)\{[\s\S]+?\n\}/)[0];
  const metric = html.match(/function recordSlipMetric\(event\)\{[\s\S]+?\n\}/)[0];
  const calls = [];
  const run = (origin,privacy,empty)=>new Function('location','navigator','fetch','wasEmpty',func+metric+';recordSlipBuild(wasEmpty)')(
    {origin},privacy,(...args)=>{calls.push(args);return Promise.resolve();},empty);
  run(site,{},false);run(site,{globalPrivacyControl:true},true);run(site,{doNotTrack:'1'},true);
  run('https://better-gamblers.pages.dev',{},true);run(site,{},true);
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],path);
  assert.equal(calls[0][1].credentials,'omit');
  assert.equal(calls[0][1].referrerPolicy,'no-referrer');
  assert.equal(calls[0][1].body,undefined);
  assert.equal((html.match(/recordSlipBuild\(wasEmpty\)/g)||[]).length,4);
  assert.ok(require('../_routes.json').include.includes(path));
});

test('stores only the supported outbound label, not a URL or a pick', async () => {
  const { default: app } = await worker;
  const seen = [];
  const env = {SLIP_METRICS:{prepare(sql) {
    assert.match(sql,/ON CONFLICT\(utc_day,destination\)/);
    return {bind:destination=>({run:async()=>seen.push(destination)})};
  }}};
  const send = (destination,marker=destination) => app.fetch(new Request(site+'/api/metrics/'+destination,{
    method:'POST',headers:{'Origin':site,'Sec-Fetch-Site':'same-origin','X-BG-Metric':marker},
  }),env,{});
  assert.equal((await send('draftkings')).status,404);
  assert.equal((await send('pikkit')).status,204);
  assert.equal((await send('fanduel')).status,404);
  assert.equal((await send('pikkit','draftkings')).status,403);
  assert.deepEqual(seen,['pikkit']);
});


test('the slip only offers Pikkit handoff and the practice flow never leaves the site',()=>{
  const read=name=>fs.readFileSync(require.resolve('../'+name),'utf8');
  assert.match(read('index.html'),/id="open-quickpick" href="https:\/\/quickpick\.pikkit\.com\//);
  assert.doesNotMatch(read('index.html'),/id="(?:open-dk|dk-check-transfer)/);
  assert.doesNotMatch(read('slip-handoff.js'),/draftkings-slip|draftkings-props|window\.location\.assign/);
  assert.doesNotMatch(read('slip-demo.js'),/DraftKings|window\.open|location\.assign/);
  assert.ok(!require('../_routes.json').include.includes('/api/metrics/draftkings'));
});
