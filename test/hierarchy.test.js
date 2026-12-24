'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {resolve,defaults,Project}=require('../lab/project');
const {level,readBus,compare}=require('../lab/hierarchy');
const {settlePlan}=require('../src/schedule');
const {Silicon}=require('../src/silicon');
for(const pack of ['basic','std_logic_1164']){
 const one=pack==='basic'?-1:1;
 test(pack+' FullAdder · two architectures, both modes and one-pass settlement',()=>{
   const report=compare(defaults,'FullAdder',pack,{});
   assert.equal(report.count,8);assert.equal(report.mismatch,undefined);
   for(const architecture of ['structural','compact']){
     const s=resolve(defaults,'FullAdder',pack,{FullAdder:architecture}).top.instantiate();
     const plan=settlePlan(s);
     for(const a of [0,one])for(const b of [0,one])for(const cin of [0,one]){
       const expected={sum:a^b^cin,carry:(a&b)|(cin&(a^b))};
       const input={a,b,cin};
       assert.deepEqual(s.run(input,'trace').result,expected);
       assert.deepEqual(s.run(input,'propagate').result,expected);
       assert.deepEqual(plan.run(input).result,expected);
     }
   }
 });
 test(pack+' single pass agrees on every ALU control combination',()=>{
   const s=resolve(defaults,'HackALU',pack).top.instantiate(),plan=settlePlan(s);
   for(let i=0;i<64;i++){
     const input={x:65535-i,y:1+i,...Object.fromEntries(['zx','nx','zy','ny','f','no'].map((k,j)=>[k,i&(1<<j)?one:0]))};
     const quick=plan.run(input);
     assert.equal(quick.frames.length,1);
     const prop=s.run(input,'propagate');
     assert.deepEqual(quick.result,prop.result);
     for(const node of s.graph.nodes)assert.equal(quick.frames[0].values[node.id],prop.frames.at(-1).values[node.id]);
   }
 });
}
test('two instance paths expose independent signals from one live frame',()=>{
 const s=resolve(defaults,'FullAdder').top.instantiate(),g=s.graph;
 const values=s.run({a:-1,b:-1,cin:0}).frames.at(-1).values;
 assert.deepEqual(level(g,'second').inputs,['first.sum','cin']);
 assert.equal(values['first.carry'],-1);assert.equal(values['second.carry'],0);
 assert.equal(level(g,'first.sum').cells.length,4);
 const inline=level(g,'',new Set(['first']));
 assert.deepEqual(inline.cells.map(c=>c.label),['first.sum','first.carry','second','sum','carry']);
});
test('missing outputs, ambiguous instances and broken alternatives are rejected',()=>{
 const p=new Project(),def=defaults.get('FullAdder');
 for(const [token,re] of [['first.missing',/Unknown output/],['first',/Select an output/]])
   assert.throws(()=>p.prepare(def.src.replace('first.sum',token),'basic',def.name),re);
 assert.throws(()=>p.prepare(def.src.replace('pair: {xor','pair: {noGate'),'basic',def.name),/noGate/);
});
test('mux and unknown state resolve through current package',()=>{
 const s=resolve(defaults,'SharedBus').top.instantiate();
 assert.equal(settlePlan(s).run({a:0,b:1}).result,'X');
 const b=resolve(defaults,'BusProbe','std_logic_1164').top.instantiate();
 assert.equal(settlePlan(b).run({x:'100000000000000Z'}).result.lsb,'Z');
});
test('feedback still detects oscillation and clocks hold state',()=>{
 const s=resolve(defaults,'Loop').top.instantiate();assert.match(settlePlan(s).run({}).error,/Oscillation/);
 const a=resolve(defaults,'Accumulator').top.instantiate(),plan=settlePlan(a);
 assert.equal(plan.edge({delta:4,load:1}).result,4);
 assert.equal(plan.run({delta:3,load:1}).result,4);
 assert.equal(a.cycles,1);
 assert.equal(a.edge({delta:3,load:1},'propagate').result,4);
 assert.equal(a.edge({delta:3,load:1},'propagate').result,7);
});
test('bus and scalar child outputs are bound by pin and width',()=>{
 const lib=new Silicon();
 lib.add({name:'Probe',in:'x[4]',out:['inv[4]','low'],arch:{inv:{not:'x'},low:'x[0]'}});
 const a=lib.add({name:'Pair',in:['a[4]','b[4]'],out:['u[4]','v','z'],arch:{p:{Probe:'a'},q:{Probe:'b'},u:'p.inv',v:'q.low',z:'p.inv[3]'}}).instantiate();
 const r=a.run({a:3,b:7});
 assert.deepEqual(r.result,{u:12,v:-1,z:-1});
 assert.equal(readBus(a.graph.words.children.q,r.frames.at(-1).values).inv,'1000');
});
test('round explanation follows consecutive changes to the final gate',()=>{
 const {rounds}=require('../src/schedule');
 const sim=resolve(defaults,'Add16').top.instantiate();
 const r=sim.run({x:255,y:1},'propagate');
 const report=rounds(sim.graph,r.frames);
 assert.equal(report.total,17);assert.equal(report.last,16);
 assert.equal(report.chain.at(-1).id,'sum[8]');
 assert.equal(report.chain.at(-1).value,-1);
});
