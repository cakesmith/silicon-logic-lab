'use strict';
const {cpu,computer,programs,hex,parseRom,disassemble}=require('./cpu');
const {resolve}=require('./project');
const $=id=>document.getElementById(id);
module.exports=function cpuView(project,pause,inspect){
  const dialog=$('cpu');
  let system,chip,timer=0,selected=0,custom,breakpoint=null,rate='',revision;
  const program=()=>selected===3?custom:programs[selected];
  const pc=()=>system.state.pc&32767;
  const done=()=>pc()>=system.rom.length;
  function note(text,warn=false){
    $('cpuNote').textContent=text;$('cpuNote').classList.toggle('warn',warn);
  }
  function draw(){
    const {rom,state:s,ram}=system, current=pc();
    const data=[['Cycles',s.cycles.toLocaleString()],['PC',current],['A',s.a],['D',s.d],['RAM[A]',ram[s.a&32767]]];
    $('cpuStats').innerHTML=data.map(([id,v])=>'<div><small>'+id+'</small><strong>'+v+'</strong></div>').join('');
    $('cpuNext').textContent=disassemble(rom[current]);
    $('cpuBinary').textContent=rom[current]==null?'':rom[current].toString(2).padStart(16,'0');
    $('cpuRate').textContent=rate;
    $('cpuRun').textContent=timer?'Pause':'Run';
    $('cpuRun').disabled=done()&&!timer;
    for(const id of ['cpuStep','cpuInspect','cpuCheck'])$(id).disabled=!!timer||done();
    const start=Math.max(0,Math.min(current-4,rom.length-10));
    const pcs=Array.from({length:Math.min(rom.length,10)},(_,i)=>start+i);
    $('rom').innerHTML=pcs.map(i=>'<button data-pc="'+i+'" class="'+(i===current?'nextPC':'')+'" aria-pressed="'+(breakpoint===i)+'" aria-label="Breakpoint at '+i+'"><i></i><span>'+i+'</span><span>'+hex(rom[i])+'</span><strong>'+disassemble(rom[i])+'</strong></button>').join('');
    $('cpuLast').textContent=s.last?'PC '+s.last.pc+' · '+disassemble(rom[s.last.pc])+(s.last.write?' · RAM['+s.last.address+'] = '+s.last.value:' · No write'):'No instruction executed';
    const base=Math.max(0,Math.min(32760,Math.floor(Number($('ramAddress').value)||0)));
    $('ram').innerHTML=Array.from({length:8},(_,i)=>{
      const address=i+base,value=ram[address];
      return '<div class="'+(s.last?.write&&s.last.address===address?'lastWrite':'')+'"><span>'+address+'</span><span>'+hex(value)+'</span><b>'+value+'</b></div>';
    }).join('');
    $('cpuCount').textContent=chip.count+' logic gates · 48 register bits · basic';
  }
  function halt(){if(timer)cancelAnimationFrame(timer);timer=0;}
  function reset(){
    halt();rate='';system=computer(chip,program().rom);note(program().hint);draw();
  }
  function step(mode){
    try{
      system.step(mode);
      note((mode==='check'?'Matched gate propagation on A, D, PC, outM and writeM. ':'')+
        (done()?'End of loaded ROM.':'Ready for the next instruction.'));
      draw();
    }catch(e){halt();note(e.message,true);}
  }
  function run(){
    if(timer){halt();note('Paused at PC '+pc());draw();return;}
    let n=0,time=0;
    function batch(){
      const start=performance.now();
      try{
        for(let i=0;i<4096;i++){
          if(n&&pc()===breakpoint||done())break;
          system.step();n++;
          if(!(i%32)&&performance.now()-start>9)break;
        }
        time+=performance.now()-start;
        rate=n>=500?Math.round(1000*n/Math.max(.001,time)).toLocaleString()+' instr/s · compute only':'';
        if(done()||pc()===breakpoint){
          halt();note(done()?'End of loaded ROM.':'Breakpoint at PC '+pc()+'. Paused before execution.');
        }else timer=requestAnimationFrame(batch);
        draw();
      }catch(e){halt();note(e.message,true);draw();}
    }
    note('Running the scheduled circuit.');batch();
  }
  $('cpuOpen').onclick=()=>{
    pause();
    try{
      const {owners}=resolve(project.entries,'HackCPU','basic');
      const signature=JSON.stringify([...owners.values()].map(n=>project.entries.get(n).src));
      if(signature!==revision){
        chip=cpu(project.entries);revision=signature;reset();
      }
      dialog.showModal();draw();
    }catch(e){$('status').textContent=e.message;$('status').classList.add('warn');}
  };
  $('program').onchange=e=>{selected=Number(e.target.value);breakpoint=null;reset();};
  $('rom').onclick=e=>{
    const button=e.target.closest('button');if(!button)return;
    const index=Number(button.dataset.pc);
    breakpoint=breakpoint===index?null:index;
    note(breakpoint===null?'Breakpoint removed.':'Run will pause before PC '+breakpoint+'.');draw();
  };
  $('cpuRun').onclick=run;
  $('cpuStep').onclick=()=>step('scheduled');
  $('cpuCheck').onclick=()=>step('check');
  $('cpuReset').onclick=reset;
  $('ramAddress').onchange=()=>{ $('ramAddress').value=Math.max(0,Math.min(32760,Math.floor(Number($('ramAddress').value)||0)));draw();};
  $('cpuInspect').onclick=()=>{
    try{
      const s=system.state;
      inspect(s,system.rom[pc()],system.ram[s.a&32767]);dialog.close();
    }catch(e){note(e.message,true);}
  };
  $('cpuClose').onclick=()=>dialog.close();
  dialog.addEventListener('close',halt);
  $('romFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    halt();
    try{
      if(file.size>2000000)throw Error('Choose a .hack file under 2 MB.');
      custom={name:file.name,rom:parseRom(await file.text()),hint:'Binary program · 32K flat RAM. Screen and keyboard I/O are not connected.'};
      const sel=$('program');
      if(!sel.options[3])sel.add(new Option('','3'));
      sel.options[3].textContent=file.name;sel.value='3';selected=3;breakpoint=null;reset();
    }catch(err){draw();note(err.message,true);}
  };
  $('chooseRom').onclick=()=>{halt();draw();$('romFile').click();};
};
