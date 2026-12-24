'use strict';
const assert=require('node:assert/strict');
const {defaults,resolve}=require('../lab/project');
const {cpu,computer,programs}=require('../lab/cpu');
const {numeric}=require('../src/words');
const {settlePlan}=require('../src/schedule');
function median(run,n){
  const samples=[];
  for(let rep=0;rep<5;rep++){
    const start=performance.now();
    for(let i=0;i<n;i++)run(i);
    samples.push(n*1000/(performance.now()-start));
  }
  console.log(n,'per trial',samples.map(x=>x.toFixed(1)));
  return samples.sort((a,b)=>a-b)[2];
}
const add=resolve(defaults,'Add16').top.instantiate(),plan=settlePlan(add);
const vector=i=>({x:i%2?255:0,y:1});
console.log('255+1 propagation steps:',add.run(vector(1),'propagate').frames.length-1);
console.log('Add16 evaluations/s',median(i=>add.run(vector(i),'propagate'),100),median(i=>plan.run(vector(i)),10000));
const chip=cpu(defaults),rom=programs[2].rom,machine=computer(chip,rom);
const detail=resolve(defaults,'HackCPU').top.instantiate();
let pc=0,a=0,memory=0;
function gateCycle(){
  const input={instruction:rom[pc],inM:memory,reset:0};
  const rising=detail.edge(input,'propagate');
  if(rising.error)throw Error(rising.error);
  const pins=rising.frames[0].values;
  const falling=detail.edge(input,'propagate');
  if(falling.error)throw Error(falling.error);
  if(pins.writeM)memory=numeric(pins.outM);
  pc=falling.result.pc;a=falling.result.a;
}
for(let i=0;i<4;i++)gateCycle();
const reference=median(gateCycle,12);
assert.deepEqual([memory,pc,a],[16,0,0]);
for(let i=0;i<5000;i++)machine.step();
const scheduled=median(()=>machine.step(),50000);
assert.equal(machine.ram[0],(machine.state.cycles/4)&65535);
console.log({node:process.version,primitives:chip.graph.nodes.length,registers:chip.graph.registers.length,reference,scheduled});
