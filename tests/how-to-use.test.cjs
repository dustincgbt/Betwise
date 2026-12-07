const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const page=fs.readFileSync(require.resolve('../index.html'),'utf8');
test('guide is a registered and deep-linkable view while Games remains the default',()=>{
  assert.ok(page.includes("['how-to-use','How to Use']"));
  assert.ok(page.includes("location.hash==='#how-to-use'?'how-to-use'"));
  assert.ok(page.includes("show(initialView||'odds')"));
  for(const m of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
});
test('guide covers the current research and Pikkit flow with a local practice button',()=>{
  const guide=page.match(/<section id="how-to-use"[\s\S]*?<\/section>/)?.[0];
  assert.ok(guide);
  assert.equal((guide.match(/class="guide-number"/g)||[]).length,5);
  for(const label of ['Player props','Game markets','Injured / out players','Copy checked picks','Open Pikkit QuickPickBot','data-start-slip-demo'])assert.ok(guide.includes(label),label);
  assert.doesNotMatch(guide,/DraftKings|href="https:\/\//);
});

test('gold guide comes before Games and the finals region follows both schedule regions',()=>{
  assert.ok(page.includes("[['how-to-use','How to Use'],['odds','Games']"));
  assert.ok(page.indexOf('id="games"')<page.indexOf('id="next-games"'));
  assert.ok(page.indexOf('id="next-games"')<page.indexOf('id="games-final-section"'));
  const css=fs.readFileSync(require.resolve('../how-to-use.css'),'utf8');
  assert.ok(css.includes('button[data-tab="how-to-use"]{background:#e1b914'));
});
