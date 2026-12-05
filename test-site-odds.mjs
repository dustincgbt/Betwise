import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
class El {
  constructor(){this.children=[];this.events={};this.value='';this.hidden=false;this.textContent='';this.disabled=false}
  setAttribute(k,v){this[k]=v}
  querySelector(id){return elems[id.slice(1)]}
  addEventListener(k,f){this.events[k]=f}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(){this.children=[]}
  click(){return this.events.click()}
}
const ids=['connected-props','feed-league','feed-load','feed-search','feed-status','feed-list','feed-more'];
const elems=Object.fromEntries(ids.map(id=>[id,new El()]));
elems['feed-league'].value='nfl';
const good={player:'Test <b>Name</b>',matchup:'Home at Away',side:'Over',line:42.5,price:-110,
  book:'Fixture sportsbook',href:'https://www.gambly.com/deeplink/odds/1/2/42.500?utm_campaign=fixture'};
let requests=0;
const context={URL,AbortController,setTimeout,clearTimeout,document:{getElementById:(id)=>elems[id],createElement:()=>new El()},
 fetch:async(url)=>{
   requests++;
   const l=url.split('/').at(-1);
   if(l==='nba') return {ok:false};
   return {ok:true,json:async()=>({league:l,market:'Passing yards',rows:[good,{...good,href:'javascript:alert(1)'}]})};
 }};
vm.runInNewContext(await readFile(new URL('./site-odds.js',import.meta.url),'utf8'),context);
assert.equal(requests,0);
await elems['feed-load'].click();
assert.equal(requests,1);
const first=elems['feed-list'].children[0];
assert.equal(first.children[0].textContent,good.player);
assert.equal(first.children[3].href,good.href);
assert.equal(elems['feed-list'].children.length,1);
await elems['feed-load'].click();
assert.equal(requests,1);
elems['feed-search'].value='missing';
elems['feed-search'].events.input();
assert.equal(elems['feed-list'].children.length,0);
elems['feed-league'].value='nba';
elems['feed-league'].events.change();
await elems['feed-load'].click();
assert.match(elems['feed-status'].textContent,/manual entry/);
console.log('PASS: no auto fetch; tracked links only; safe text rendering; caching; search; manual fallback.');
