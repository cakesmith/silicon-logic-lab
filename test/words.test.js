'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Silicon}=require('../src/silicon');
const {parse,demos}=require('../lab/source');
const {defaults,resolve}=require('../lab/project');
function example(title,pack='basic') {
  const source=demos.find(x=>x.title===title).src;
  const {top:chip}=resolve(defaults,parse(source).defs.at(-1).name,pack);
  return chip.instantiate();
}
for(const mode of ['trace','propagate'])for(const pack of ['basic','std_logic_1164']){
  test('one-bit register captures and holds in '+mode+' / '+pack,()=>{
    const r=example('Loadable bit',pack), one=pack==='basic'?-1:1;
    for(const [d,load,expect] of [[one,one,one],[0,0,one],[0,one,0],[one,0,0]]){
      const change=r.edge({d,load},mode);
      assert.ifError(change.error);
      assert.equal(change.result,expect);
      assert.equal(r.edge({d:0,load:one},mode).result,expect);
    }
  });
}
const {bits,pack,unpack,format}=require('../src/words');
const {controls,operations}=require('../lab/arithmetic');

test('every 16-bit word roundtrips in lane order',()=>{
  for(let n=0;n<65536;n++){
    const raw=unpack(n,16,false);
    assert.equal(raw[0],n&1?-1:0);
    assert.equal(pack(raw),bits(n,16));
  }
});
test('out-of-bounds access, mismatched widths and malformed inputs fail',()=>{
  const lib=new Silicon();
  for(const [arg,error] of [['x[8]',/outside/],['x',/expected/]]) {
    assert.throws(()=>lib.add({name:'Bad',in:'x[8]',out:'y',arch:{y:{buf:arg}}}).instantiate(),error);
  }
  assert.throws(()=>bits('0x10000',16));
  assert.throws(()=>bits(-32769,16));
  assert.throws(()=>bits('123xyz',16));
  assert.throws(()=>bits('XXXX',4));
  assert.equal(bits('10XZ',4,true),'10XZ');
});
test('hex input and unknown bits stay distinct for narrow buses',()=>{
  assert.equal(bits('0x01',4,true),'0001');
  assert.equal(bits('0X01',4,true),'0X01');
  assert.equal(pack(unpack('0X01',4,true)),'0X01');
  assert.equal(format('X0001').hex,'?1');
});
test('bus taps and unknowns in std_logic_1164',()=>{
  const r=example('16-bit bus','std_logic_1164');
  assert.deepEqual(r.run({x:'100000000000000Z'}).result,{inv:'011111111111111X',msb:1,lsb:'Z'});
  assert.deepEqual(r.run({x:1}).result,{inv:65534,msb:0,lsb:1});
});
test('carry ripples across all lanes and wraps modulo 65536',()=>{
  const r=example('Ripple-carry adder');
  const result=r.run({x:65535,y:1},'propagate');
  assert.equal(result.result,0);
  assert.ok(result.frames.length>16);
  assert.equal(result.frames.at(-1).values['sum[14].carry'],-1);
});

function control(bits){return Object.fromEntries(controls.map((c,i)=>[c,Number(bits[i])]));}
function reference(x,y,code) {
  const a=(code&32?0:x)^(code&16?65535:0);
  const b=(code&8?0:y)^(code&4?65535:0);
  const r=(code&2?a+b:a&b)&65535;
  return code&1?65535-r:r;
}
for(const packName of ['basic','std_logic_1164']){
  test('16 independent DFFs, both drivers and load enable in '+packName,()=>{
    for(const impl of ['primitive','gates']){
      const r=example('16-bit register',packName);
      assert.equal(r.graph.registers.length,16);
      r.implementation(impl);
      for(const [data,load,expect] of [[0xa55a,1,0xa55a],[0,0,0xa55a],[0x5aa5,1,0x5aa5],[65535,0,0x5aa5]]){
        assert.equal(r.edge({data,load},'propagate').result,expect);
        assert.equal(r.edge({data:3,load:1},'propagate').result,expect);
      }
    }
  });
  test('ALU checks all 64 controls, boundaries and flags in '+packName,()=>{
    const r=example('Hack ALU',packName),one=packName==='basic'?-1:1;
    for(const [x,y] of [[0,0],[7,12],[32767,1],[65535,1],[32768,65535]]){
      for(let code=0;code<64;code++){
        const word=reference(x,y,code);
        const actual=r.run({x,y,...control(bits(code,6))},'propagate');
        assert.ifError(actual.error);
        assert.deepEqual(actual.result,{out:word,zr:word===0?one:0,ng:word>=32768?one:0});
      }
    }
    assert.deepEqual(r.run({x:7,y:12,...control('010011')},'trace').result,{out:65531,zr:0,ng:one});
  });
}
test('the 18 control presets agree with their named operations',()=>{
  const x=17,y=24;
  const expected=[x+y,x-y,y-x,x&y,x|y,x+1,y+1,x-1,y-1,x,y,~x,~y,-x,-y,0,1,-1];
  assert.equal(operations.length,18);
  operations.forEach(([code,name],i)=>assert.equal(reference(x,y,parseInt(code,2)),expected[i]&65535,name));
});
test('a reusable register accumulates, holds, subtracts and wraps',()=>{
  for(const mode of ['trace','propagate']){
    const r=example('Accumulator');
    assert.equal(r.graph.registers.length,16);
    assert.deepEqual(r.graph.feedback,[]);
    for(const [delta,load,want] of [[3,1,3],[3,1,6],[3,1,9],[5,0,9],[-10,1,65535],[1,1,0]]){
      const s=r.edge({delta,load},mode);
      assert.ifError(s.error);
      assert.equal(s.result,want);
      assert.equal(r.edge({delta,load},mode).result,want);
    }
  }
});
test('widths bind across instances with independent register state',()=>{
  const lib=new Silicon();
  lib.add({name:'R',in:'d[4]',out:'q[4]',arch:{q:{dff:'d'}}});
  const model=lib.add({name:'Pair',in:['x[4]','y[4]'],out:['a[4]','b[4]'],arch:{a:{R:'x'},b:{R:'y'}}});
  assert.deepEqual(model.instantiate().edge({x:5,y:11}).result,{a:5,b:11});
  assert.throws(()=>lib.add({name:'Bad',in:'d[3]',out:'a[4]',arch:{a:{R:'d'}}}).instantiate(),/expected/);
});
