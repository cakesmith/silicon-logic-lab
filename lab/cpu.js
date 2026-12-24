'use strict';
const {schedule}=require('../src/schedule');
const {Silicon}=require('../src/silicon');
const {resolve}=require('./project');
const {numeric}=require('../src/words');
const hex=x=>'0x'+x.toString(16).toUpperCase().padStart(4,'0');
const comp={42:'0',63:'1',58:'-1',12:'D',48:'A',13:'!D',49:'!A',15:'-D',51:'-A',
  31:'D+1',55:'A+1',14:'D-1',50:'A-1',2:'D+A',19:'D-A',7:'A-D',0:'D&A',21:'D|A'};
function disassemble(x){
  if(x==null)return 'End of ROM';
  if(x<32768)return '@'+x;
  const dest=(x&32?'A':'')+(x&16?'D':'')+(x&8?'M':'');
  const jump=['','JGT','JEQ','JGE','JLT','JNE','JLE','JMP'][x&7];
  const op=comp[(x>>6)&63];
  return op?(dest?dest+'=':'')+(x&4096?op.replace('A','M'):op)+(jump?';'+jump:''):hex(x);
}
const programs=[
  {name:'Add 2 + 3',rom:[2,0xec10,3,0xe090,0,0xe308],hint:'Six instructions. The final write stores 5 in RAM[0].'},
  {name:'Sum 1 through 100',rom:[100,0xec10,1,0xe308,0,0xea88,1,0xfc10,0,0xf088,1,0xfc98,6,0xe301],
    hint:'Each pass adds RAM[1] to RAM[0] and decrements the counter. The result is 5,050.'},
  {name:'Counter loop',rom:[0,0xfdc8,0,0xea87],hint:'An infinite loop. RAM[0] increments once every four instructions and wraps at 65,536.'}
];
function parseRom(text){
  const rom=[];
  text.split(/\r?\n/).forEach((line,i)=>{
    const s=line.split('//')[0].trim();
    if(!s)return;
    if(!/^[01]{16}$/.test(s))throw Error('Line '+(i+1)+' needs exactly 16 binary digits.');
    rom.push(parseInt(s,2));
  });
  if(!rom.length||rom.length>32768)throw Error('Load 1 to 32,768 instructions.');
  return rom;
}
function cpu(entries){
  const {top}=resolve(entries,'HackCPU','basic');
  const graph=top.instantiate().graph;
  const sizes={instruction:16,inM:16,reset:1,a:16,d:16,pc:16,outM:16,writeM:1};
  if(graph.inputs.join()!=='instruction,inM,reset'||graph.outputs.join()!=='a,d,pc,outM,writeM'||
      graph.registers.length!==48||Object.keys(sizes).some(name=>graph.words?.widths[name]!==sizes[name]))
    throw Error('The runner needs the HackCPU interface and 48 register bits.');
  const {incoming,pins,d,write,read,evaluate,count}=schedule(graph);
  const [ins,mem,rst]=incoming,[a,data,pc,out,enable]=graph.outputs.map(pins);
  const [nextA,nextD,nextPC]=['a','d','pc'].map(d);
  // No hand-written interpreter. Compile the project's own gates into a
  // trusted pure primitive for one tick of the external ROM/RAM harness.
  const run=new Silicon().add({name:'Cycle',in:['a','d','pc','ins','mem','rst'],out:'sample',
    sim:(av,dv,pv,instruction,inM,reset)=>{
      write(a,av);write(data,dv);write(pc,pv);
      write(ins,instruction);write(mem,inM);write(rst,reset);
      evaluate();
      return {a:read(nextA),d:read(nextD),pc:read(nextPC),outM:read(out),writeM:read(enable)};
    }}).simulate();
  function detailed(state,instruction,inM,reset=0){
    const inst=top.instantiate();inst.reset(state);
    const edge=inst.edge({instruction,inM,reset},'propagate');
    if(edge.error)throw Error(edge.error);
    const before=edge.frames[0].values;
    return {a:edge.result.a,d:edge.result.d,pc:edge.result.pc,outM:numeric(before.outM),writeM:before.writeM&1};
  }
  function checked(state,ins,mem,reset=0){
    const result=run(state.a,state.d,state.pc,ins,mem,reset);
    const ref=detailed(state,ins,mem,reset);
    for(const k of Object.keys(ref))if(result[k]!==ref[k])throw Error('Mismatch on '+k+' at PC '+state.pc);
    return result;
  }
  return {graph,count,run,detailed,checked};
}
function computer(chip,rom){
  const ram=new Uint16Array(32768);
  const state={a:0,d:0,pc:0,cycles:0,last:null};
  function step(mode='scheduled'){
    const address=state.a&32767, instruction=rom[state.pc&32767], inM=ram[address];
    if(instruction===undefined)return false;
    const result=mode==='scheduled'?chip.run(state.a,state.d,state.pc,instruction,inM,0):
      mode==='check'?chip.checked(state,instruction,inM):chip.detailed(state,instruction,inM);
    if(result.writeM)ram[address]=result.outM;
    state.last={pc:state.pc&32767,address,value:result.outM,write:result.writeM};
    state.a=result.a;state.d=result.d;state.pc=result.pc;state.cycles++;
    return true;
  }
  return {ram,state,step,rom};
}
module.exports={cpu,computer,parseRom,programs,disassemble,hex};
