const test=require('node:test'),assert=require('node:assert/strict');
const {column,grade}=require('../player-prop-research.js');
const board=require('../matchup-prop-board.js');
test('matches exact stat families, not similar names or fantasy points',()=>{
 const data={labels:['YDS','YDS','FPTS','FTM'],names:['rushingYards','receivingYards','fantasyPoints','freeThrowsMade'],displayNames:['Rushing Yards','Receiving Yards','Fantasy Points','Free Throws Made']};
 assert.equal(column(data,{position:'RB'},'Rushing Yards',board),0);
 assert.equal(column(data,{position:'WR'},'Receiving Yards',board),1);
 assert.equal(column(data,{position:'G'},'Free Throws Made',board),3);
 assert.equal(column(data,{position:'G'},'Points',board),-1);
 assert.equal(column({labels:['YDS','YDS'],names:['rushingYards','rushingYards']},{position:'RB'},'Rushing Yards',board),-1);
});
test('counts exact hits and pushes without treating missing values as zero',()=>{
 const rows=[9,10,11,null].map(value=>({value}));
 assert.deepEqual(grade(rows,10,'Over'),{hit:1,miss:1,push:1});
 assert.deepEqual(grade(rows,10.5,'Under'),{hit:2,miss:1,push:0});
 assert.equal(grade(rows,10,'Yes'),null);
});
test('uses explicit attempts and targets as workload, not an inferred role',()=>{
 const {workloadColumn}=require('../player-prop-research.js');
 const d={names:['receivingYards','receivingTargets']};
 assert.deepEqual(workloadColumn(d,'WR','football/nfl'),{index:1,label:'targets'});
 assert.equal(workloadColumn(d,'QB','football/nfl'),null);
});
