'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Project,defaults,resolve,dependencies,consumers,snapshot,decode,truth,packageSource}=require('../lab/project');
const packs=require('../src/packs');
function memory(){
  let raw=null;
  return {getItem:()=>raw,setItem:(_,text)=>raw=text};
}
const either="{name:'Xor', in:['a','b'], out:'out', arch:{out:{or:['a','b']}}}";
const parity="{name:'Parity3',in:['a','b','c'],out:'odd',arch:{odd:{Xor:[{Xor:['a','b']},'c']}}}";
const output=(p,name,inputs)=>resolve(p.entries,name).top.instantiate().run(inputs).result;

test('HalfAdder resolves the shared Xor and its exact package gates',()=>{
  const {lib,owners,top}=resolve(defaults,'HalfAdder');
  assert.deepEqual([...owners.keys()],['HalfAdder','Xor']);
  assert.deepEqual(dependencies(top),[{id:'sum',name:'Xor'},{id:'carry',name:'and'}]);
  assert.equal(dependencies(lib.library.Xor).filter(d=>d.name==='nand').length,4);
  assert.equal(typeof lib.library.xor.sim,'function');
  assert.equal(lib.library.Xor.sim,undefined);
  assert.deepEqual(consumers(defaults,'Xor'),['HalfAdder']);
  assert.deepEqual(consumers(defaults,'Register16'),['Accumulator','HackCPU']);
  assert.equal(defaults.get('Accumulator').parsed.defs.length,1);
  assert.equal(defaults.get('HalfAdder').parsed.defs.length,1);
});
test('reusable edits survive reload and update every consumer while leaving xor unchanged',()=>{
  const storage=memory(),p=new Project(storage);
  p.commit(p.prepare(parity).next);
  const args={a:-1,b:-1};
  assert.equal(output(p,'HalfAdder',args).sum,0);
  assert.equal(output(p,'Parity3',{...args,c:0}),0);
  p.commit(p.prepare(either,'basic','Xor').next);
  const next=new Project(storage);
  assert.equal(output(next,'HalfAdder',args).sum,-1);
  assert.equal(output(next,'Parity3',{...args,c:0}),-1);
  assert.equal(resolve(next.entries,'Xor').lib.simulate('xor')(-1,-1),0);
  assert.equal(output(new Project(),'HalfAdder',args).sum,0);
});
test('invalid edits fail before changing stored or live definitions',()=>{
  const store=memory(),p=new Project(store);
  p.commit(p.prepare(parity).next);
  const saved=store.getItem();
  assert.throws(()=>p.prepare("{name:'Xor',in:'x',out:'z',arch:{z:{not:'x'}}}",'basic','Xor'),/HalfAdder.*expects/);
  assert.throws(()=>p.prepare(either.replace('or:[','Xor:['),'basic','Xor'),/Recursive/);
  assert.throws(()=>p.prepare(parity),/already exists/);
  assert.throws(()=>p.prepare(either.replace('Xor','xor')),/already defined/);
  assert.throws(()=>p.prepare(either.replace('Xor','add')),/already defined/);
  assert.throws(()=>p.prepare(either.replace('or:[','Missing:['),'basic','Xor'),/Unknown chip/);
  assert.throws(()=>p.prepare(either.replace('or:[','xnor:['),'std_logic_1164','Xor'),/HalfAdder.*xnor/);
  assert.equal(saved,store.getItem());
  assert.equal(output(p,'HalfAdder',{a:-1,b:-1}).sum,0);
});
test('custom chip cannot be removed while referenced',()=>{
  const p=new Project();
  p.commit(p.prepare(parity).next);
  const nested="{name:'Even',in:['a','b','c'],out:'z',arch:{z:{not:{Parity3:['a','b','c']}}}}";
  p.commit(p.prepare(nested).next);
  assert.throws(()=>p.remove('Parity3'),/Even.*Parity3/);
  assert.equal(output(p,'Even',{a:-1,b:0,c:-1}),-1);
  p.remove('Even');p.remove('Parity3');
  assert.equal(p.entries.size,defaults.size);
});
test('source arrays retain local helper definitions',()=>{
  const p=new Project();
  const src='['+either.replace('Xor','Helper')+','+parity.replaceAll('Xor','Helper')+']';
  p.commit(p.prepare(src).next);
  const {owners,parsed}=resolve(p.entries,'Parity3');
  assert.equal(owners.get('Helper'),'Parity3');
  assert.match(parsed.sourceOf(parsed.defs[0]),/name:'Helper'/);
  assert.throws(()=>p.prepare(either.replace('Xor','Other').replace('or:[','Helper:[')),/Unknown chip/);
});
test('project files roundtrip and reject invalid imports',()=>{
  const p=new Project();
  p.commit(p.prepare(parity).next);
  const raw=snapshot(p.entries);
  assert.equal(snapshot(decode(raw)),raw);
  assert.throws(()=>decode(raw.replace('Parity3','Xor')),/Duplicate/);
  assert.throws(()=>decode(raw.replace('basic','undefined')),/logic package/);
  assert.throws(()=>decode(raw.replace('Parity3','<script>')),/Invalid/);
});
test('separate tabs cannot silently overwrite each other',()=>{
  const storage=memory(),p=new Project(storage),other=new Project(storage);
  p.commit(p.prepare(parity).next);
  assert.throws(()=>other.commit(other.prepare(either,'basic','Xor').next),/another tab/);
  assert.ok(new Project(storage).entries.has('Parity3'));
});
test('truth tables and sources cover all package entries',()=>{
  for(const pack of Object.keys(packs)){
    for(const name of Object.keys(packs[pack].chips)){
      assert.ok(packageSource(pack,name).length);
      const {rows,states}=truth(pack,name);
      assert.equal(rows.length,pack==='basic'?2:9);
      assert.ok(rows.flat().every(value=>states.includes(value)));
    }
  }
  assert.deepEqual(truth('basic','xor').rows,[[0,0,-1],[-1,-1,0]]);
  assert.deepEqual(truth('basic','mux',-1).rows,[[0,0,-1],[-1,0,-1]]);
  assert.equal(truth('std_logic_1164','resolved').rows[4][4],1);
  assert.equal(truth('std_logic_1164','dff').rows[4][1],'X');
});
test('project truth tables show both outputs and exclude stored state or loops',()=>{
  const {projectTruth}=require('../lab/project');
  const {lib}=resolve(defaults,'HalfAdder');
  assert.deepEqual(projectTruth(lib,'HalfAdder'),{
    pins:['a','b','sum','carry'],rows:[[0,0,0,0],[0,-1,-1,0],[-1,0,-1,0],[-1,-1,0,-1]]
  });
  for(const n of ['Capture','SRLatch','Register16','HackALU'])assert.equal(projectTruth(resolve(defaults,n).lib,n),null);
});
