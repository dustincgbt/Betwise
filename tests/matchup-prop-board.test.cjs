const test=require("node:test"),assert=require("node:assert/strict");
const board=require("../matchup-prop-board.js");
const team={id:"34",abbreviation:"HOU"};
const rows=board.roster({athletes:[{items:[
 {id:"1",displayName:"C.J. Stroud",position:{abbreviation:"QB"}},
 {id:"2",fullName:"Example Runner",position:{abbreviation:"HB"}},
 {id:"2",fullName:"Example Runner",position:{abbreviation:"HB"}},
 {id:"3",displayName:"José Smith",position:{abbreviation:"WR"}}
]}]},team);
test("unpacks both flat and grouped rosters and keeps legitimate positions",()=>{
 assert.deepEqual(rows.map(p=>[p.name,p.position]),[["C.J. Stroud","QB"],["Example Runner","RB"],["José Smith","WR"]]);
 assert.equal(board.roster({team:{athletes:[{id:4,fullName:"Player"}]}},team)[0].position,"Other");
 assert.equal(rows[0].teamId,"34");
});
test("exact and unique abbreviated player names match; ambiguity stays ungrouped",()=>{
 assert.equal(board.identify("Jose Smith",rows).id,"3");
 assert.equal(board.identify("J. Smith",rows).id,"3");
 assert.equal(board.identify("C. Stroud",rows)?.id,undefined); // doesn't guess an initial after a dot-separated suffix
 const ambiguous=[...rows,{id:"25",name:"John Smith",position:"RB"}];
 assert.equal(board.identify("J Smith",ambiguous),null);
 assert.equal(board.identify("John Smith",ambiguous).id,"25");
});
test("price chips group over and under without merging different odds lines",()=>{
 const o={player:"C.J. Stroud",market:"Passing yards",line:218.5,side:"Over",price:-112};
 const offers=[o,{...o,side:"Under"},{...o,line:221.5},{...o,player:"Unknown Name"}];
 assert.deepEqual(board.tabs(rows,offers,"football/nfl"),["QB","RB","WR","Other"]);
 const cards=board.cards(offers,rows,"QB");
 assert.equal(cards.length,2);assert.deepEqual(cards[0].offers.map(x=>x.side),["Over","Under"]);
 assert.equal(board.cards(offers,rows,"RB").length,0);
 assert.equal(board.cards(offers,rows,"Other")[0].name,"Unknown Name");
});
test("listed prices preserve each sportsbook rather than combining opposing choices across books",()=>{
 const o={player:"C.J. Stroud",market:"Passing yards",line:218.5,side:"Over",price:-112,book:"FanDuel"};
 const quote=board.cards([o,{...o,side:"Under",book:"DraftKings"}],rows,"QB");
 assert.equal(quote.length,2);
 assert.equal(quote.find(x=>x.book==="FanDuel").offers[0].side,"Over");
 assert.equal(quote.find(x=>x.book==="DraftKings").offers[0].side,"Under");
});
