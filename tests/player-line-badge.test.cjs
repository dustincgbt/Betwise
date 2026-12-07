const test=require('node:test');
const assert=require('node:assert/strict');
const {playerLineBadge}=require('../matchup-prop-board.js');
const now=10000;
const opts={now,supported:true,confirmed:true};
const market=(market,offers)=>({market,offers});
test('counts distinct fresh named markets, not books, sides, thresholds or expired offers',()=>{
  assert.deepEqual(playerLineBadge([
    market('Passing yards',[{until:now+1},{until:now-1}]),
    market('passing YARDS',[{until:now+1}]),
    market('Passing touchdowns',[{offer:{until:now+2},until:now-4}]),
    market('Rushing yards',[{until:now}]),
  ],opts),{kind:'listed',label:'2 markets'});
});
test('an exact-expiry line is read-only, not a currently listed market',()=>{
  assert.deepEqual(playerLineBadge([market('Passing yards',[{until:now}])],opts),
    {kind:'last-seen',label:'Last seen · read-only'});
});
test('only a confirmed supported finished feed says no line posted',()=>{
  assert.equal(playerLineBadge([],opts).label,'No line posted');
  assert.equal(playerLineBadge([],{...opts,checking:true}).label,'Checking…');
  assert.equal(playerLineBadge([],{...opts,confirmed:false}).label,'Lines unavailable');
  assert.equal(playerLineBadge([],{...opts,supported:false}).label,'Lines not covered');
  assert.equal(playerLineBadge([market('Passing yards',[{until:now+1}])],{...opts,pregame:false}).kind,'closed');
});
