'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Silicon}=require('../src/silicon');
const {parse,demos}=require('../lab/source');
const {defaults,resolve}=require('../lab/project');
const {schematic}=require('../lab/view');
function setup(i,pack=demos[i].pack) {
  const src=parse(demos[i].src);
  const before=JSON.stringify(src.defs);
  const {lib,top:model}=resolve(defaults,src.defs.at(-1).name,pack);
  assert.equal(JSON.stringify(src.defs),before);
  return {lib,model,src,runtime:model.instantiate()};
}
test('all demos expose source locations and render finite primitives',()=>{
  for(let i=0;i<demos.length;i++) {
    const {src,model,runtime}=setup(i),g=runtime.graph;
    for(const id of Object.keys(model.internal)) {
      const [a,b]=src.span(model,id);
      assert.equal(demos[i].src.slice(a,b)[0],model.internal[id].alias?"'":'{');
    }
    const {markup}=schematic(g,g.nodes,{},[],null,false,{x:0,y:0,z:1},new Set([...g.inputs,...g.nodes.map(n=>n.id)]));
    assert.doesNotMatch(markup,/NaN|undefined/);
  }
});
for (const mode of ['trace','propagate']) {
  test(mode+' checks NAND XOR, inline XOR and half adder',()=>{
    const chips=[0,1,2].map(i=>setup(i).runtime);
    for(const a of [0,-1])for(const b of [0,-1]){
      const results=chips.map(c=>c.run({a,b},mode));
      for(const r of results)assert.ifError(r.error);
      assert.deepEqual(results.map(r=>r.result),[a^b,a^b,{sum:a^b,carry:a&b}]);
    }
  });
  test(mode+' covers 81 IEEE input combinations against primitive XOR',()=>{
    const {runtime,lib}=setup(1,'std_logic_1164'), xor=lib.simulate('xor');
    for(const a of 'UX01ZWLH-')for(const b of 'UX01ZWLH-') {
      const result=runtime.run({a,b},mode);
      assert.ifError(result.error);
      assert.equal(result.result,xor(a,b));
    }
  });
  test(mode+' isolates latch instances, holds and resets',()=>{
    const {model}=setup(3);
    const a=model.instantiate(), b=model.instantiate();
    a.run({r:0,s:-1},mode);b.run({r:-1,s:0},mode);
    assert.deepEqual(a.run({r:0,s:0},mode).result,{q:-1,notQ:0});
    assert.deepEqual(b.run({r:0,s:0},mode).result,{q:0,notQ:-1});
    const ieee=setup(3,'std_logic_1164').runtime;
    assert.deepEqual(ieee.run({r:0,s:0},mode).result,{q:'U',notQ:'U'});
    assert.deepEqual(ieee.run({r:0,s:1},mode).result,{q:1,notQ:0});
  });
}
test('one round reads the same prior state at every gate',()=>{
  const {runtime}=setup(0);
  const {frames}=runtime.run({a:-1,b:0},'propagate');
  assert.deepEqual(frames[1].values,{a:-1,b:0,n:-1,left:-1,right:-1,out:-1});
  assert.equal(frames[2].values.out,0);
  assert.equal(frames[3].values.out,-1);
  assert.deepEqual(frames.at(-1).ids,[]);
});
test('resolution handles arrays, variadic calls and connected drivers',()=>{
  const {lib,runtime}=setup(5);
  assert.equal(lib.simulate('resolved')(['Z','1']),1);
  assert.equal(lib.simulate('resolved')('L','H'),'W');
  assert.equal(runtime.run({a:0,b:1}).result,'X');
  assert.equal(runtime.run({a:0,b:'Z'}).result,0);
});
test('invalid definitions and executable expressions rejected',()=>{
  assert.throws(()=>parse('{name:execute()}'));
  assert.throws(()=>parse("{a:'x',a:'y'}"));
  const {lib}=setup(0);
  assert.throws(()=>lib.add({name:'Bad',in:'a',out:'x',arch:{x:{not:'b'}}}),/unknown signal/);
  assert.throws(()=>lib.add({name:'Bad',in:'a',out:'x',arch:{x:{and:'a'}}}).instantiate(),/expects/);
});
test('oscillation has distinct diagnostics in the two modes',()=>{
  const {runtime}=setup(6);
  assert.match(runtime.run({},'trace').error,/2 iterations/);
  assert.match(runtime.run({},'propagate').error,/every 2 rounds/);
});

const {gates,latchPair}=require('../src/dff');
function clockDemo(name,pack) {
  return setup(demos.findIndex(x=>x.title===name),pack);
}
for(const driver of ['primitive','gates'])for(const mode of ['trace','propagate']) {
  test(driver+' '+mode+' captures once per rising edge, then holds',()=>{
    const {runtime:r}=clockDemo('D flip-flop');
    r.implementation(driver);
    assert.equal(r.run({d:-1},mode).result,0);
    const rising=r.edge({d:-1},mode);
    assert.deepEqual(rising.frames.map(f=>[f.high,f.values.q]),[[false,0],[true,-1]]);
    assert.equal(r.run({d:0},mode).result,-1);
    assert.equal(r.edge({d:0},mode).result,-1);
    assert.equal(r.edge({d:0},mode).result,0);
    assert.equal(r.cycles,2);
    r.reset();
    assert.equal(r.cycles,0);
    assert.equal(r.high,false);
  });
  test(driver+' '+mode+' exchanges registers atomically regardless of definition order',()=>{
    for(const reversed of [true,false]){
      const lib=new Silicon();
      const arch={a:{dff:'b'},b:{dff:'a'}};
      const r=lib.add({name:'Pair',in:[],out:['a','b'],arch:reversed?{b:arch.b,a:arch.a}:arch}).instantiate();
      assert.deepEqual(r.graph.feedback,[]);
      r.reset({a:-1,b:0});r.implementation(driver);
      for(let i=0;i<12;i++){
        const expect=i%2?{a:-1,b:0}:{a:0,b:-1};
        assert.deepEqual(r.edge({},mode).result,expect);
        assert.deepEqual(r.edge({},mode).result,expect);
      }
    }
  });
  test(driver+' '+mode+' divider settles before the next edge',()=>{
    const {runtime:r}=clockDemo('Clock divider');
    r.implementation(driver);
    for(let i=0;i<16;i++){
      const rising=r.edge({},mode);
      assert.ifError(rising.error);
      assert.equal(rising.result,i%2?0:-1);
      assert.equal(rising.frames.at(-1).values.next,~rising.result);
      assert.equal(r.edge({},mode).result,rising.result);
    }
  });
}
test('both implementations agree on all nine-state transitions and all ten NAND equations',()=>{
  const expected={'0':0,'1':1,U:'U',X:'X',Z:'X',W:'X',L:0,H:1,'-':'X'};
  const {lib,runtime:r}=clockDemo('D flip-flop','std_logic_1164');
  const {nand}=latchPair(lib.pack.std_logic_1164);
  for(const [d,want] of Object.entries(expected))for(const changed of Object.keys(expected)) {
    r.reset();
    assert.equal(r.run({d}).result,'U');
    const a=r.edge({d}), b=r.run({d:changed}), c=r.edge({d:changed}), e=r.edge({d:changed});
    assert.deepEqual([a.result,b.result,c.result,e.result],[want,want,want,expected[changed]]);
    for(const step of [a,b,c,e])for(const f of step.frames){
      const v=f.details.q;
      assert.equal(v.q,v.primitive);
      for(const [k,[x,y]] of Object.entries(gates))assert.equal(v[k],nand(v[x],v[y]));
    }
  }
});
test('hierarchical DFFs share clock but keep distinct stored values',()=>{
  const lib=new Silicon();
  lib.add({name:'Bit',in:'data',out:'y',arch:{y:{dff:'data'}}});
  const r=lib.add({name:'Pipeline',in:'x',out:['a','b'],arch:{a:{Bit:'x'},b:{Bit:'a'}}}).instantiate();
  assert.deepEqual(r.graph.registers.map(n=>n.clock),['default','default']);
  assert.deepEqual(r.edge({x:-1}).result,{a:-1,b:0});
  r.edge({x:0});
  assert.deepEqual(r.edge({x:0}).result,{a:0,b:-1});
});
test('unstable downstream logic rolls back a failed edge',()=>{
  const r=new Silicon().add({name:'Fail',in:'d',out:['q','x'],arch:{q:{dff:'d'},x:{nand:['x','q']}}}).instantiate();
  assert.match(r.edge({d:-1},'propagate').error,/Oscillation/);
  assert.equal(r.high,false);
  assert.equal(r.cycles,0);
  assert.equal(r.run({d:0},'propagate').result.q,0);
});

test('Guide shows the original basic NOR connections in all three modes',()=>{
  const {compareNor}=require('../lab/guide');
  for(const high of [false,true]){
    const {rounds,trace,one}=compareNor(high);
    const a=high?-1:0, out=~a;
    assert.deepEqual(rounds.frames.map(f=>[f.values.x,f.values.out]),
      [[out,a],[a,a],[a,out],[a,out]]);
    assert.deepEqual(rounds.frames.slice(1).map(f=>f.ids),[['x'],['out'],[]]);
    assert.deepEqual(trace.frames.slice(1).map(f=>f.ids),[['x'],['out']]);
    assert.equal(one.frames.length,1);
    for(const r of [rounds,trace,one]){
      assert.ifError(r.error);
      assert.equal(r.result,out);
    }
  }
});
