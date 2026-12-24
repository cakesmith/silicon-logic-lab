'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {cpu,computer,parseRom,programs}=require('../lab/cpu');
const {defaults,Project}=require('../lab/project');
const chip=cpu(defaults);
test('scheduled results agree with the gate model before and after the edge',()=>{
 const m=computer(chip,programs[0].rom);
 while(m.step('check')){}
 assert.equal(m.ram[0],5);assert.equal(m.state.cycles,6);
 for(const ins of [0xe307,0xf088,0xfc98,0x1234,0xeeee])chip.checked({a:9,d:0xffff,pc:45},ins,7);
});
test('loop, RAM, jump and wrapping increment',()=>{
 const m=computer(chip,programs[1].rom);
 while(m.state.cycles<810&&m.step()){}
 assert.equal(m.state.cycles,806);assert.equal(m.ram[0],5050);assert.equal(m.ram[1],0);
 const n=computer(chip,programs[2].rom);n.ram[0]=65535;
 for(let i=0;i<4;i++)n.step();
 assert.equal(n.ram[0],0);assert.equal(n.state.pc,0);
});
test('all control, destination and jump fields match an independent binary model',()=>{
 for(let code=0;code<8192;code++){
   const a=0x007b,d=(code*65513)&65535,pc=0xffff,m=0x8123;
   let x=d,y=code&4096?m:a;
   if(code&2048)x=0;if(code&1024)x=~x;
   if(code&512)y=0;if(code&256)y=~y;
   let out=code&128?x+y:x&y;
   if(code&64)out=~out;
   out&=65535;
   const jump=code&(out===0?2:out>=32768?4:1);
   const actual=chip.run(a,d,pc,code|0xe000,m,0);
   assert.deepEqual(actual,{a:code&32?out:a,d:code&16?out:d,pc:jump?a:0,outM:out,writeM:(code>>3)&1});
 }
 assert.equal(chip.run(123,1,20,0xe307,0,1).pc,0);
});
test('simultaneous A and M destination writes memory using old A',()=>{
 const m=computer(chip,[23,0xefe8]);m.step();m.step();
 assert.equal(m.state.a,1);assert.equal(m.ram[23],1);assert.equal(m.ram[1],0);
});
test('RAM and ROM address high bits are masked and program input is validated',()=>{
 assert.deepEqual(parseRom('0000000000000010\n1110110000010000 // test'),[2,0xec10]);
 assert.throws(()=>parseRom('1111'),/16 binary/);
 const m=computer(chip,[0xe308]);Object.assign(m.state,{a:32773,pc:32768,d:17});
 m.step();assert.equal(m.ram[5],17);
});
test('scheduled model is rebuilt from editable project logic',()=>{
 const p=new Project(),alu=defaults.get('HackALU');
 p.commit(p.prepare(alu.src.replace("out: {flip: ['raw', 'no']}","out: {not: 'raw'}"),'basic','HackALU').next);
 const m=computer(cpu(p.entries),programs[0].rom);
 while(m.step()){}
 assert.notEqual(m.ram[0],5);
});
