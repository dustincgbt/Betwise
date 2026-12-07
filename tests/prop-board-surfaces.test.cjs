const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('Games owns its inline board until switching to the slip; same matchup redraw reuses the board',()=>{
 const before=(a,b)=>{if(b.parentNode)b.parentNode.children=b.parentNode.children.filter(x=>x!==b);a.children.push(b);b.parentNode=a;};
 const make=()=>({isConnected:true,children:[],dataset:{},open:false,hidden:false,classList:{toggle(){}},
   append(...x){x.forEach(b=>before(this,b))},insertBefore(x){before(this,x)},
   replaceChildren(...x){this.children=[];this.append(...x)},addEventListener(){},
   setAttribute(){},removeAttribute(){},contains(){return false},querySelector(){return null},querySelectorAll(){return []}});
 const nodes=new Map();const doc={hidden:false,createElement:make,getElementById(id){if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);},addEventListener(){}};
 const context={document:doc,window:{},BGMatchupPropBoard:require('../matchup-prop-board.js'),setInterval,clearInterval,clearTimeout,setTimeout};
 vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../slip-handoff.js'),'utf8'),context);
 const api=context.window.BGSlip,shelf=doc.getElementById('dk-board'),builder=make(),first=make(),replaced=make();
 const game={id:'10',league:'baseball/mlb',startsAt:'2099-12-06T21:00:00Z',state:'pre',teams:[{id:1},{id:2}]};
 api.forMatchup({...game,id:'12'},{open:true,host:builder});
 assert.equal(shelf.parentNode,builder);
 api.showSurface('games');api.showInline(game,first);
 assert.equal(api.inlineGameKey(),'baseball/mlb|10');assert.equal(shelf.parentNode,first);
 api.forMatchup({...game,id:'13'},{open:true,host:builder});
 assert.equal(shelf.parentNode,first);
 api.showInline(game,replaced);
 assert.equal(first.children.length,0);assert.equal(shelf.parentNode,replaced);assert.equal(shelf.open,true);
 api.showSurface('slip');assert.equal(shelf.parentNode,builder);
 api.showSurface('games');assert.equal(shelf.parentNode,replaced);
 api.hideInline();assert.equal(shelf.parentNode,doc.getElementById('dk-board-home'));assert.equal(api.inlineGameKey(),'');
});
