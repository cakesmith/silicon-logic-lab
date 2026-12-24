'use strict';
const words=require('./word-view');
const {bits,format}=require('../src/words');
const {controls}=require('./arithmetic');
const inside=require('./dff-view');
const {gates}=require('../src/dff');
const {Project,starter,defaults,resolve}=require('./project');
const {library,links,go}=require('./library');
let storage;
try{storage=window.localStorage;}catch{}
const project=new Project(storage),drafts=new Map();
let active,loaded,openLibrary;
const saved=()=>project.entries.get(active);
const draft=()=>active&&$('src').value!==saved().src;
const {parse,demos}=require('./source');
const {schematic,wave,bit,color,high}=require('./view');
const $=id=>document.getElementById(id);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const states=['0','1','U','X','Z','W','L','H','-'];
const wide=()=>$('pack').value==='std_logic_1164';
const encode=v=>v==='0'||v===0?0:v==='1'||v===1||v===-1?(wide()?1:-1):wide()?v:0;
let model, runtime, graph, chosen, timer, snapshot, source, dirty, lastMode='trace';
let demo, inputs={}, frames=[], cursor=0, mode='trace', expanded=false;
let lane=0,sliceId=null,focusGate=null,busList=false,overviewView;
let isHack=false;
const alu=()=>isHack;
const block=id=>graph.words.blocks.find(n=>n.id===id);
const laneWidth=()=>graph.words?.lanes[sliceId||chosen]?.length||1;
const viewLane=()=>Math.min(lane,laneWidth()-1);
const inputWord=(v,w)=>w>1?bits(v,w,wide()):encode(v);
let drilling=null, subgate='q', clockTimer, seed;
const clocked=()=>graph?.registers.length>0;
const home=()=>{view={x:0,y:0,z:1};};
const hierarchy=require('./hierarchy');
const {settlePlan,rounds}=require('../src/schedule');
let planRuntime,path=[],inline=new Set(),watches=new Set(),breakChanges=false,previewArchitecture=null;
function clearLevel(){path=[];inline.clear();home();}
function busScope(){return path.reduce((scope,key)=>scope?.children[key],graph.words);}
function scalarScope(){
  if(graph.words||expanded&&mode!=='compile')return null;
  const scope=hierarchy.level(graph,path.at(-1)||'',inline);
  return scope&&(path.length||inline.size||scope.cells.some(c=>c.child))?scope:null;
}
function currentItem(){
  if(drilling||sliceId||mode==='compile')return null;
  if(graph.words){
    const meta=busScope();
    const n=meta.blocks.find(c=>c.id===chosen);
    if(!n)return null;
    return {key:n.id,fn:n.fn,child:meta.children[n.origin]?n.origin:null,args:n.args,outputs:[n.id],lanes:meta.lanes[n.id]};
  }
  return scalarScope()?.cells.find(c=>c.key===chosen)||null;
}
function upTo(length){
  stop();const previous=path[length];
  path=path.slice(0,length);inline.clear();home();
  chosen=graph.words?busScope().blocks.find(b=>b.origin===previous)?.id:previous;
  render();
}
function enterItem(){
  const c=currentItem();
  if(!c?.child)return;
  stop();path.push(c.child);inline.clear();home();
  chosen=graph.words?busScope().blocks[0]?.id:scalarScope().cells[0]?.key;
  render();
}
function renderLevel(){
  const c=currentItem(), scope=scalarScope(), meta=graph.words?busScope():null;
  const available=!drilling&&!sliceId&&mode!=='compile'&&(scope||meta&&Object.keys(meta.children).length||path.length);
  const crumbs=$('crumbs');
  crumbs.hidden=!available;
  if(available){
    crumbs.innerHTML=[graph.name,...path.map(k=>k.split('.').at(-1))].map((k,i)=>
      i===path.length?'<strong>'+k+'</strong>':'<button data-up="'+i+'">'+k+'</button><span>/</span>').join('')+
      '<span class="spacer"></span>'+(inline.size?'<button id="fold">Collapse</button>':path.length?'<button data-up="'+(path.length-1)+'">Back</button>':'<small>Double-click a chip to enter</small>');
  }
  const tools=$('instanceTools');
  tools.hidden=!c?.child;
  tools.innerHTML=c?.child?'<button id="enterItem">Enter '+c.fn+'</button>'+(!graph.words?'<button id="inlineItem">Expand</button>':''):'';
  if(path.length&&!drilling){
    $('chip').textContent=graph.words?meta.name:scope.name;
    $('count').textContent='Live instance';
  }
  if(path.length||inline.size)$('expand').hidden=true;
  if(graph.words&&path.length){
    for(const id of ['inspectBit','lane','bitsView'])$(id).hidden=true;
    $('inside').disabled=true;
  }else $('inside').disabled=false;
  if(scope&&!drilling&&mode!=='compile'){
    const values=frame().values;
    const info=c?'<h3>'+ (c.child?'Live instance':'Gate')+'</h3><strong>'+c.label+' · '+c.fn+'</strong>'+
      '<p>'+c.args.map(k=>k+' = '+bit(values[k])).join('<br>')+'</p>':'<h3>Signal</h3>';
    $('inspect').innerHTML=info+(c?.outputs||[chosen]).filter(Boolean).map(k=>
      '<div class="probe"><code>'+k+' = '+bit(values[k])+'</code><button data-watch="'+k+'">'+(watches.has(k)?'Unwatch':'Watch')+'</button></div>').join('');
  }
  if(graph.words&&path.length){
    const v=hierarchy.readBus(meta,frame().values);
    $('inspect').innerHTML='<h3>Live instance</h3><strong>'+meta.name+'</strong><p>'+chosen+' = '+bit(v[chosen])+'</p>'+
      (c?'<p>'+c.fn+'('+c.args.join(', ')+')</p>':'');
  }
  if(graph.words&&c&&c.lanes?.length){
    const key=c.lanes[Math.min(c.lanes.length-1,lane)];
    $('inspect').innerHTML+='<div class="probe"><button data-watch="'+key+'">'+(watches.has(key)?'Unwatch ':'Watch ')+key+'</button></div>';
  }
  $('watches').hidden=!watches.size||mode==='compile';
  $('watches').innerHTML='<h3>Watches</h3>'+[...watches].map(k=>'<div class="probe"><code>'+k+' = '+bit(frame().values?.[k])+'</code><button data-watch="'+k+'" aria-label="Remove '+k+'">×</button></div>').join('')+
    '<label><input type="checkbox" id="breakChange" '+(breakChanges?'checked':'')+'>Break on change</label>';
  if(!drilling&&!sliceId&&mode!=='compile'&&(scope||path.length))$('goDefinition').innerHTML=c?go(c.fn,project.entries,graph.pack):'';
}
function changed(a,b){
  return breakChanges&&a?.values&&b?.values&&[...watches].some(k=>a.values[k]!==b.values[k]);
}
$('crumbs').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.id==='fold'){inline.clear();home();render();}else upTo(Number(b.dataset.up));
};
$('instanceTools').onclick=e=>{
  if(e.target.id==='enterItem')enterItem();
  if(e.target.id==='inlineItem'){
    const n=currentItem();if(!n?.child)return;
    stop();inline.add(n.child);home();chosen=scalarScope().cells.find(c=>c.label.startsWith(n.label+'.'))?.key;
    render();
  }
};
for(const id of ['inspect','watches'])$(id).onclick=e=>{
  const k=e.target.closest('[data-watch]')?.dataset.watch;if(!k)return;
  if(watches.has(k))watches.delete(k);else watches.add(k);
  render();
};
$('watches').onchange=e=>{breakChanges=e.target.checked;};
$('architecture').onchange=e=>{
  if(draft()){e.target.value=model.architecture;return status('Compile your draft first.',true);}
  const before=previewArchitecture;
  previewArchitecture=e.target.value;
  if(!build(false)){previewArchitecture=before;e.target.value=model.architecture;dirty=false;}
};
$('compareArch').onclick=()=>{
  stop();const box=$('archResult');
  box.hidden=false;
  try{
    const {trials,count,mismatch}=hierarchy.compare(project.entries,active,graph.pack,inputs);
    box.innerHTML='<b>'+(mismatch?'Mismatch':'Match')+' · '+count+' input '+(count===1?'case':'cases')+'</b>'+
      trials.map(t=>'<div>'+t.architecture+' · '+t.gates+' gates · '+t.rounds+' rounds</div>').join('')+
      (mismatch?'<p>'+esc(JSON.stringify(mismatch))+'</p>':'<small>Maximum rounds to settle from reset</small>');
  }catch(e){box.textContent=e.message;}
};

function initialState(def) {
  if(!def||$('src').value!==demo.src)return undefined;
  return Object.fromEntries(Object.entries(def).map(([k,v])=>[k,encode(v)]));
}
function activeRegister(){
  if(graph.words && !drilling){
    const list=graph.registers.filter(n=>n.origin===(sliceId||chosen));
    const group=list.length?list:graph.registers;
    return group[Math.min(lane,group.length-1)];
  }
  return graph.byId[drilling]||graph.registers.find(n=>n.id===chosen || n.origin===chosen)||graph.registers[0];
}
let view={x:0,y:0,z:1};
const topCells=()=>graph.words?.blocks||graph.cells.filter(c=>!c.id.includes('.')&&model.internal?.[c.id]?.func===c.fn);
const visible=()=>expanded&&mode!=='compile'?graph.nodes:topCells();
const frame=()=>frames[cursor];
const status=(s,bad=false)=>{$('status').textContent=s;$('status').classList.toggle('warn',bad);};
function markSource(){
  const value=$('src').value;
  const id=(path[0]??graph?.byId[drilling||chosen]?.origin??(sliceId||chosen))?.split('.')[0];
  const range=!dirty && model?.internal[id]?source.span(model,id):null;
  let offset=0;
  $('highlight').innerHTML=value.split('\n').map(line=>{
    const active=range && offset+line.length>range[0] && offset<range[1];
    offset+=line.length+1;
    const html=esc(line).replace(/\/\/.*|'[^']*'|"[^"]*"|[\w$]+(?=\s*:)/g,t=>{
      const cls=t.startsWith('/')?'comment':/^['"]/.test(t)?'string':['name','in','out','arch'].includes(t)?'key':'op';
      return '<span class="'+cls+'">'+t+'</span>';
    });
    return '<div class="'+(active?'focus':'')+'">'+(html||' ')+'</div>';
  }).join('');
  syncSource();
}
function syncSource(){
  $('highlight').scrollTop=$('src').scrollTop;
  $('highlight').scrollLeft=$('src').scrollLeft;
}
function select(id){
  chosen=id;
  render();
  const row=$('highlight').querySelector('.focus');
  if(row) $('src').scrollTop=Math.max(0,row.offsetTop-$('src').clientHeight/2);
}
function stopClock(){
  clearInterval(clockTimer);clockTimer=null;$('runclock').textContent='Run clock';
}
function stop(){
  stopClock();clearInterval(timer);timer=null;
  $('play').textContent=clocked()&&mode!=='compile'?'▶ Replay':'▶ Play';
}
function append(r) {
  const history=[...snapshot.frames,...r.frames].slice(-96);
  snapshot={...r,frames:history};
  frames=history;
}
function advance(count){
  if(!clocked()||mode==='compile'||dirty)return stop();
  try {
    for(let i=0;i<count;i++){
      const prior=frames.at(-1);
      const r=lastMode==='settle'?planRuntime.edge(inputs):runtime.edge(inputs,lastMode);
      append(r);
      if(clockTimer&&changed(prior,frames.at(-1))){stopClock();break;}
      if(r.error){stopClock();break;}
    }
    jump(frames.length-1);
  } catch(e) {stop();status(e.message,true);}
}
function runClock(){
  if(clockTimer)return stop();
  stop();
  clockTimer=setInterval(()=>advance(1),650/parseFloat($('speed').value));
  $('runclock').textContent='Stop clock';
}

function jump(n){
  const previous=frame();
  cursor=Math.max(0,Math.min(frames.length-1,n));
  if(timer&&changed(previous,frame()))stop();
  const id=frame().ids.at(-1);
  if (mode==='compile'&&graph.words&&model.internal[id])chosen=id;
  if (!path.length&&!inline.size&&!drilling && !sliceId && (!graph.words||mode==='compile') && graph.byId[id]) chosen=expanded&&mode!=='compile'?id:graph.byId[id].origin;
  if(cursor===frames.length-1&&timer)stop();
  render();
}
function evaluate(reset=false){
  stop();
  if(reset)runtime.reset(seed);
  const result=lastMode==='settle'?planRuntime.run(inputs):runtime.run(inputs,lastMode);
  if(clocked()&&!reset)append(result);
  else snapshot=result;
  frames=snapshot.frames;
  jump(frames.length-1);
}
function compileSteps(){
  stop();
  const ids=[...graph.inputs];
  frames=[{label:'Validate ports and signal references',ids:[],show:[...ids]}];
  const used=new Set();
  function walk(id){
    if(used.has(id)||!model.internal[id])return;
    used.add(id);
    const e=model.internal[id];
    e.args.forEach(arg=>walk(arg.split(/[.\[]/)[0]));
    ids.push(id);
    frames.push({label:(e.path.length>1?'Extract ':'Connect ')+id+' = '+e.func+'('+e.args.join(', ')+')',ids:[id],show:[...ids]});
  }
  graph.outputs.forEach(walk);
  Object.keys(model.internal).forEach(walk);
  frames.push({label:graph.feedback.length?'Feedback through '+graph.feedback.join(', '):'All dependencies resolved',ids:[],show:[...ids]});
  jump(0);
}
function changeMode(next) {
  if(dirty&&draft()&&next!=='compile')return status('Compile your draft before changing simulation mode.',true);
  if(dirty && !build(false))return;
  if(!graph)return;
  drilling=null;sliceId=null;clearLevel();mode=next;
  if(mode==='compile')return compileSteps();
  const reset=lastMode!==mode;
  lastMode=mode;
  if(!reset&&snapshot){stop();frames=snapshot.frames;jump(frames.length-1);}
  else {
    if(clocked()||graph.feedback.length){
      stop();snapshot=lastMode==='settle'?planRuntime.run(inputs):runtime.run(inputs,lastMode);
      frames=snapshot.frames;jump(frames.length-1);
    }else evaluate(true);
  }
}
function build(show=true,resetPins=false,plan=null) {
  stop();
  try {
    const pack=$('pack').value;
    let target=active;
    if(!plan&&draft()){
      const src=$('src').value;
      target=parse(src).defs.at(-1).name;
      plan=project.prepare(src,pack,target===active?active:null);
    }
    const entries=plan?.next||project.entries;
    const choice=plan||resetPins?null:previewArchitecture;
    const context=resolve(entries,target,pack,choice?{[target]:choice}:{});
    const {parsed,top}=context;
    const inst=top.instantiate(), g=inst.graph;
    const sameInterface=JSON.stringify(parsed.defs.at(-1).in)===JSON.stringify(defaults.get(target)?.parsed.defs.at(-1).in);
    const pinValues=Object.fromEntries(g.inputs.map((k,i)=>{
      const width=g.words?.widths[k]??1;
      const old=inputs[k];
      const compatible=width===(graph?.words?.widths[k]??1);
      let value=resetPins?(sameInterface?demo.input[i]:0):compatible?old:0;
      if(width>1&&!wide()&&typeof value==='string'&&/[^01]/.test(value))value=0;
      return [k,inputWord(value??0,width)];
    }));
    const init=initialState(demo.seed);
    inst.reset(init);
    inst.implementation($('driver').value);
    const prepared=settlePlan(inst);
    const trial=lastMode==='settle'?prepared.run(pinValues):inst.run(pinValues,lastMode);
    if(plan){
      project.commit(entries);
      drafts.delete(active);
      if(active!==target){active=target;demo=demoFor(active);}
      refresh();
    }
    loaded=context;planRuntime=prepared;
    previewArchitecture=choice;
    clearLevel();watches.clear();breakChanges=false;
    $('archResult').hidden=true;
    $('architectures').hidden=!top.architectures;
    $('architecture').innerHTML=Object.keys(top.architectures||{}).map(key=>'<option>'+key+'</option>').join('');
    $('architecture').value=top.architecture||'';
    $('direct').innerHTML=links(top,entries,pack)||'<p>No dependencies</p>';
    seed=init;drilling=null;sliceId=null;lane=0;focusGate=null;busList=false;
    source=parsed;model=top;runtime=inst;graph=g;inputs=pinValues;
    snapshot=trial;dirty=false;expanded=false;chosen=g.outputs[0];view={x:0,y:0,z:1};
    const edited=[...context.owners.values()].some(n=>entries.get(n).src!==defaults.get(n)?.src);
    $('hint').textContent=!edited?demo.hint:'Select a gate to inspect its driver. Click Play to replay the evaluation, then compare the two simulation modes.';
    const ref=demos.find(d=>d.title==='Hack ALU');
    isHack=!!g.words && JSON.stringify(parsed.defs)===JSON.stringify(parse(ref.src).defs);
    if(isHack)chosen='sum';
    mode=show?'compile':lastMode;
    if(show)compileSteps();else {
      frames=trial.frames;jump(frames.length-1);
      if(graph.scopes['']?.cells.some(c=>c.child)){
        chosen=graph.scopes[''].cells.find(c=>c.child).child;render();
      }
    }
    return true;
  } catch(e) {
    dirty=true;markSource();
    status(e.message+(graph?' · Showing last valid circuit.':''),true);
    return false;
  }
}
function demoFor(name){
  return starter.get(name)||{src:project.entries.get(name).src,input:[],hint:'Select a gate to inspect its definition. Change inputs and step through the circuit.'};
}
function refresh(){
  const order=[16,2,17,14,11,10,12,13,15,7,8,9,0,1,3,4,5,6];
  const names=[...starter.keys()];
  const option=(name,label)=>'<option value="'+name+'">'+label+(drafts.has(name)?' *':'')+'</option>';
  const custom=[...project.entries.keys()].filter(name=>!starter.has(name));
  $('demo').innerHTML=(custom.length?'<optgroup label="My chips">'+custom.map(n=>option(n,n)).join('')+'</optgroup>':'')+
    '<optgroup label="Demo circuits">'+order.map(i=>option(names[i],demos[i].title)).join('')+'</optgroup>';
  $('demo').value=active;
}
function loadDemo(name,pack=project.entries.get(name).pack){
  if(active&&draft())drafts.set(active,$('src').value);
  const old={active,demo,pack:$('pack').value,src:$('src').value,lastMode};
  active=name;demo=demoFor(name);
  $('src').value=saved().src;
  $('src').scrollTop=0;$('src').scrollLeft=0;
  $('pack').value=pack;lastMode=demo.mode||'trace';
  if(!build(false,true)){
    const reason=$('status').textContent;
    if(old.active){
      active=old.active;demo=old.demo;lastMode=old.lastMode;
      $('pack').value=old.pack;$('src').value=old.src;
      dirty=draft();refresh();render();status(reason,true);
    }
    return false;
  }
  if(drafts.has(name)){
    $('src').value=drafts.get(name);$('src').oninput();
  }
  refresh();
  return true;
}
function restore(){
  const original=defaults.get(active)||saved();
  if(original.src!==saved().src&&!confirm('Restore '+active+' for every circuit in this project?'))return;
  try{
    const plan=original.src!==saved().src||original.pack!==saved().pack?
      project.prepare(original.src,original.pack,active):null;
    if(plan)project.commit(plan.next);
    drafts.delete(active);$('src').value=original.src;
    loadDemo(active);
  }catch(e){status(e.message,true);}
}
function publishChip(plan){
  const changed=plan.item.name;
  if(loaded.owners.has(changed)){
    if(draft())throw Error('Compile or restore the active source draft before changing one of its dependencies.');
    const old=$('src').value,pack=$('pack').value;
    if(active===changed){$('src').value=plan.item.src;$('pack').value=plan.item.pack;}
    if(!build(false,false,plan)){
      const reason=$('status').textContent;
      $('src').value=old;$('pack').value=pack;dirty=false;render();
      throw Error(reason);
    }
  }else{
    project.commit(plan.next);refresh();
  }
}
function flipLane(id,index){
  if(mode==='compile')mode=lastMode;
  const chars=[...inputs[id]], pos=chars.length-1-index;
  chars[pos]=chars[pos]==='1'?'0':'1';
  inputs[id]=chars.join('');
  evaluate();
}
function setPin(id,value) {
  if(!graph.inputs.includes(id))return;
  if(graph.words?.widths[id]>1){
    if(value===undefined){$('inputs').querySelector('[data-word="'+id+'"]')?.focus();return;}
    try { inputs[id]=bits(value,graph.words.widths[id],wide()); }
    catch(e){$('inputs').querySelector('[data-word="'+id+'"]')?.setAttribute('aria-invalid','true');status(e.message,true);return;}
    if(mode==='compile')mode=lastMode;
    evaluate();return;
  }
  if(mode==='compile')mode=lastMode;
  inputs[id]=wide()?(value!==undefined?encode(value):encode(states[(states.indexOf(bit(inputs[id]))+1)%states.length])):(inputs[id]?0:-1);
  evaluate();
}
function draw(){
  const compiling=mode==='compile', cells=visible();
  const show=new Set(compiling?frame().show:[...graph.inputs,...cells.map(c=>c.id)]);
  const active=frame().ids.map(id=>expanded&&!compiling?id:graph.byId[id]?.origin??id);
  const v=frame().values||{};
  let s;
  if(drilling)s=inside(frame().details[drilling],subgate,view);
  else if(sliceId)s=words.sliceView(graph,sliceId,viewLane(),v,frame().ids,focusGate,view);
  else if(graph.words&&path.length){
    const meta=busScope(), values=hierarchy.readBus(meta,v);
    s=words.busView({...meta,words:meta},values,[],chosen,view,lane,new Set([...meta.inputs,...meta.blocks.map(c=>c.id)]));
    s.markup=s.markup.replaceAll('data-type="in"','data-type="internal"');
  }else if(graph.words) {
    const drawWords=alu()&&!busList?words.aluView:words.busView;
    s=drawWords(graph,v,active,chosen,view,lane,show);
  } else if(scalarScope())s=hierarchy.diagram(scalarScope(),v,frame().ids,chosen,view,compiling,show);
  else s=schematic(graph,cells,v,active,chosen,compiling,view,show);
  const list=!!graph.words&&!drilling&&!sliceId&&(!alu()||busList);
  const viewport=$('viewport'), diagram=$('diagram');
  viewport.classList.toggle('list',list);
  const [,,w,h]=s.box.split(' ').map(Number);
  diagram.style.minWidth=list?Math.min(w,630)+'px':'';
  diagram.style.minHeight=list?Math.round(h*Math.min(1,Math.max(630,viewport.clientWidth)/w))+'px':'';
  if(!list){viewport.scrollTop=0;viewport.scrollLeft=0;}
  diagram.setAttribute('viewBox',s.box);
  $('diagram').innerHTML=s.markup;
}
function inspect(){
  const values=mode==='compile'?{}:frame().values;
  if(drilling){
    const wires=frame().details[drilling],pins=gates[subgate];
    $('inspect').innerHTML='<h3>Selected NAND</h3><strong>'+subgate+' = NAND('+pins.join(', ')+')</strong><p>NAND('+pins.map(k=>bit(wires[k])).join(', ')+') = '+bit(wires[subgate])+'</p><p>'+(frame().high?'The first latch holds its sample. The second passes it to Q.':'The first latch tracks D. The second holds Q.')+'</p>';
    return;
  }
  if(path.length||scalarScope()&&mode!=='compile')return;
  if(graph.words){
    const key=sliceId||chosen;
    const info=block(key), val=values[key];
    let text='<h3>'+ (sliceId?'Gate detail':'Selected signal')+'</h3><strong>'+key+' · '+graph.words.widths[key]+' bit'+(graph.words.widths[key]===1?'':'s')+'</strong>';
    if(info)text+='<p>'+info.fn+'('+info.args.join(', ')+')</p>';
    if(words.isWord(val))text+='<p>0x'+format(val).hex+' · '+format(val).label+'</p>';
    else if(val!==undefined)text+='<p>Value '+bit(val)+'</p>';
    if(sliceId){
      const part=words.slice(graph,sliceId,viewLane());
      const node=part.nodes.find(n=>part.short(n.id)===focusGate)??part.nodes.find(n=>n.id===graph.words.lanes[sliceId][viewLane()]);
      if(part.inputs.includes(focusGate)){
        text+='<p>Input <b>'+focusGate+'</b> = '+bit(values[focusGate])+'</p>';
      }else if(node){
        text+='<p><b>'+node.id+'</b> = '+node.fn.toUpperCase()+'('+node.args.join(', ')+')</p><p>Inputs '+node.args.map(k=>bit(values[k])).join(', ')+' · Output '+bit(values[node.id])+'</p>';
      }
      if(info.fn==='add')text+='<p>Carry in '+(viewLane()?bit(values[key+'['+(viewLane()-1)+'].carry']):'0')+' · '+(viewLane()+1===laneWidth()?'Final overflow discarded':'Carry out '+bit(values[key+'['+viewLane()+'].carry']))+'</p>';
    } else if(info) {
      const help={add:'Every bit receives carry from the bit to its right. Overflow past the highest bit is discarded.',clear:'A high control forces every bit to zero.',flip:'A high control inverts every bit.',mux:'Control 0 selects the first input. Control 1 selects the second.',dff:'The shared rising edge updates every bit together.',isZero:'An OR tree followed by NOT tests whether all bits are zero.',buf:'This wire passes its source bit unchanged.'};
      text+='<p>'+(help[info.fn]||'Select Inspect bit to see the gates for one position.')+'</p>';
    }
    $('inspect').innerHTML=text;
    return;
  }
  const cell=visible().find(n=>n.id===chosen);
  let html='<h3>Selected gate</h3>';
  if (!cell) html+='<p>Select a gate to inspect its connections.</p>';
  else {
    html+='<strong>'+cell.fn+' · '+cell.id+'</strong>'+
      '<p>'+cell.args.join(', ')+' → '+cell.id+'</p>';
    if(mode==='compile')html+='<p>'+ (cell.composite?'Composite chip. Expand it in Trace or Propagate.':'Primitive in '+graph.pack+'.')+'</p>';
    else {
      const args=cell.args.map(k=>values[k]);
      html+='<p>Inputs '+args.map(bit).join(', ')+' · Output '+bit(values[cell.id])+'</p>';
      if(cell.clock)html+='<p>Shared clock · rising edge</p><p>'+(frame().high?'Q holds through the falling edge.':'The next rising edge captures D.')+'</p>';
      else if(cell.composite)html+='<p>Expand chips to see the primitive gates inside '+cell.fn+'.</p>';
      else {
        const gate=graph.byId[cell.id],calc=args=>runtime.evaluate(gate,args);
        if (cell.args.length<=2) {
          const opts=graph.pack==='basic'?[0,-1]:states.map(x=>x==='0'?0:x==='1'?1:x);
          if (opts.length===9&&args.length===2){
            html+='<p>Holding '+cell.args[0]+' at '+bit(args[0])+'</p>';
          }
          const rows=args.length===1?opts.map(a=>[a]):opts.length===9?opts.map(b=>[args[0],b]):opts.flatMap(a=>opts.map(b=>[a,b]));
          html+='<table><thead><tr>'+[...(args.length===1?['A']:['A','B']),'Out'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+
            rows.map(r=>'<tr class="'+(r.every((v,i)=>v===args[i])?'now':'')+'">'+[...r,calc(r)].map(v=>'<td>'+bit(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
        }
        if (calc(args)!==values[cell.id])html+='<p class="warn">This gate has a pending change.</p>';
      }
    }
  }
  $('inspect').innerHTML=html;
}
function clockPanel(f,enabled) {
  document.body.classList.toggle('clocking',enabled);
  $('clockbar').hidden=$('dff').hidden=!enabled;
  $('leave').hidden=!drilling;
  $('play').textContent=timer?'Ⅱ Pause':enabled?'▶ Replay':'▶ Play';
  if(!enabled){$('phase').textContent='';return;}
  $('phase').textContent=(cursor===frames.length-1?'':'Past · ')+'CLK '+(f.high?'1':'0')+' · Cycle '+f.cycles;
  $('edge').title='Next edge · '+(runtime.high?'falling':'rising');
  for(const id of ['edge','cycle','runclock'])$(id).disabled=!!dirty||!!snapshot.error;
  const n=activeRegister(), detail=f.details[n.id];
  $('compare').innerHTML='<div><span>'+n.id+' · Primitive</span><b>'+bit(detail.primitive)+'</b></div><div><span>'+n.id+' · NAND gates</span><b>'+bit(detail.q)+'</b></div>';
  $('inside').textContent=drilling?(sliceId?'Back to bit':'Back to circuit'):'Inspect NAND gates';
  $('inside').setAttribute('aria-expanded',String(!!drilling));
}
function render(){
  const compiling=mode==='compile', f=frame();
  for(const name of ['compile','trace','propagate','settle']){
    $(name).classList.toggle('active',mode===name);
    $(name).setAttribute('aria-pressed',mode===name);
  }
  clockPanel(f,!compiling&&clocked());
  $('count').textContent=drilling?'10 NAND gates':graph.nodes.length+' primitive'+(graph.nodes.length===1?'':'s');
  $('chip').textContent=drilling?graph.name+' / '+drilling:graph.name;
  const bus=!!graph.words;
  document.body.classList.toggle('words',bus);
  $('operations').innerHTML=alu()?words.controlsHTML(inputs):'';
  $('backWord').hidden=!sliceId||!!drilling;
  $('bitsView').hidden=!alu()||!!drilling||!!sliceId;
  $('bitsView').textContent=busList?'Schematic':'Bus values';
  $('inspectBit').hidden=!bus||!!sliceId||!!drilling||compiling||!block(chosen)||!!graph.words?.children[block(chosen)?.origin]&&block(chosen)?.origin!==chosen;
  $('lane').hidden=!bus||!!drilling||compiling||laneWidth()===1||!block(sliceId||chosen);
  if(bus){
    $('lane').innerHTML=Array.from({length:laneWidth()},(_,i)=>'<option '+(i===viewLane()?'selected':'')+' value="'+i+'">Bit '+i+'</option>').join('');
    if(sliceId&&!drilling){
      $('chip').textContent=graph.name+' / '+sliceId+'['+viewLane()+']';
      $('count').textContent=words.slice(graph,sliceId,viewLane()).nodes.length+' gates';
    }
  }
  $('expand').hidden=bus||!!drilling||compiling||!topCells().some(n=>n.composite);
  $('expand').textContent=expanded?'Collapse chips':'Expand chips';
  $('inputs').innerHTML=graph.inputs.filter(k=>!alu()||!controls.includes(k)).map(k=>{
    const val=inputs[k];
    if(bus&&graph.words.widths[k]>1)return words.wordPort(k,graph.words.widths[k],val,true);
    const control=graph.pack==='basic'?
      '<button class="switch '+(high(val)?'high':'')+'" data-pin="'+k+'" aria-label="Toggle '+k+'" aria-pressed="'+high(val)+'"><i></i>'+bit(val)+'</button>':
      '<select aria-label="Change '+k+'" data-pin="'+k+'">'+states.map(v=>'<option '+(bit(val)===v?'selected':'')+'>'+v+'</option>').join('')+'</select>';
    return '<div class="row"><code>'+k+'</code>'+control+'</div>';
  }).join('')||'<p>No external inputs</p>';
  $('outputs').innerHTML=graph.outputs.map(k=>bus&&graph.words.widths[k]>1?words.wordPort(k,graph.words.widths[k],compiling?null:f.values[k],false):'<div class="row"><code>'+k+'</code><span class="value" style="color:'+(compiling?'#9eadc1':color(f.values[k]))+'">'+(compiling?'·':bit(f.values[k]))+'</span></div>').join('');
  if (!dirty) {
    const problem=!compiling&&snapshot.error;
    const note=project.warning||(!project.storage?'Session only · Export in Chip library':null);
    status(problem||note||('✓ Compiled · '+(project.previous?'Saved in this browser':bus?'Words shown in hex':graph.feedback.length?'Feedback detected':graph.pack==='basic'?'1 represents −1':'Nine logic states')),!!problem||!!note);
  }
  const report=mode==='propagate'&&rounds(graph,frames);
  $('why').hidden=!report||report.total<2;
  if(report)$('why').textContent='Why '+report.total+' rounds?';
  $('step').textContent=cursor+' / '+(frames.length-1);
  $('label').textContent=graph.pack==='basic'?f.label.replace(/-1\b/g,'1'):f.label;
  $('historyTitle').textContent=compiling?'Compilation':clocked()?'Clock history':'Signal history';
  const waves=drilling?frames.map(item=>{
    const v=item.details[drilling];
    return {...item,values:{'@clk':v.clk,D:v.d,M:v.m,Q:v.q}};
  }):frames;
  const signals=drilling?['@clk','D','M','Q']:[...(clocked()?['@clk']:[]),...graph.inputs,...visible().map(c=>c.id)];
  if(bus&&!drilling){
    const pins=sliceId?words.slice(graph,sliceId,viewLane()).nodes.map(n=>n.id):
      [...graph.inputs.filter(k=>!alu()||!controls.includes(k)),...graph.outputs,...visible().map(c=>c.id)];
    signals.splice(0,signals.length,...new Set([...(clocked()?['@clk']:[]),...pins]));
  }
  if(!drilling&&scalarScope()&&!compiling){
    const s=scalarScope();
    signals.splice(0,signals.length,...new Set([...s.inputs,...s.cells.flatMap(c=>c.outputs),...watches]));
  }else if(!drilling){
    if(path.length&&bus){
      const meta=busScope();
      signals.splice(0,signals.length,...meta.outputs.flatMap(id=>meta.lanes[id]));
    }
    for(const k of watches)if(!signals.includes(k))signals.push(k);
  }
  $('play').disabled=frames.length<2;
  $('prev').disabled=!cursor;
  $('next').disabled=$('end').disabled=cursor===frames.length-1;
  $('wave').innerHTML=compiling?frames.map((s,i)=>'<button data-frame="'+i+'" class="'+(i===cursor?'primary':'')+'" style="margin:6px">'+(i+1)+' · '+esc(s.label)+'</button>').join(''):
    wave(signals,waves,cursor,$('wave').clientWidth);
  const history=$('wave');
  const current=history.querySelector('[data-frame="'+cursor+'"]');
  if(current) {
    const r=current.getBoundingClientRect(), f=history.getBoundingClientRect();
    if(r.right>f.right)history.scrollLeft+=r.right-f.right;
    const start=f.left+(compiling?0:101);
    if(r.left<start)history.scrollLeft+=r.left-start;
    if(compiling && (r.top<f.top||r.bottom>f.bottom))history.scrollTop+=r.top-f.top;
  }
  markSource();draw();inspect();
  let fn=visible().find(cell=>cell.id===chosen)?.fn;
  if(sliceId&&!drilling){
    const part=words.slice(graph,sliceId,viewLane());
    fn=part.nodes.find(n=>part.short(n.id)===focusGate)?.fn||block(sliceId)?.fn;
  }
  if(drilling)fn='nand';
  $('goDefinition').innerHTML=fn?go(fn,project.entries,graph.pack):'';
  renderLevel();
}
openLibrary=library(project,{
  active:()=>active,pack:()=>graph.pack,stop,save:publishChip,refresh,
  hasDraft:name=>name===active?draft():drafts.has(name),
  imported:()=>{drafts.clear();active=null;loadDemo('HackALU');},
  open:(name,pack)=>name===active&&pack===graph.pack||loadDemo(name,pack)
});
$('showLibrary').onclick=()=>openLibrary();
for(const id of ['direct','goDefinition'])$(id).onclick=e=>{
  const btn=e.target.closest('[data-def]');
  if(btn)openLibrary(btn.dataset.def);
};
$('driver').onchange=()=>runtime.implementation($('driver').value);
function closeSlice(){
  if(!sliceId)return;
  stop();chosen=sliceId;sliceId=null;view=overviewView;render();
}
$('backWord').onclick=closeSlice;
$('bitsView').onclick=()=>{busList=!busList;home();render();};
$('lane').onchange=e=>{lane=Number(e.target.value);focusGate=null;render();};
$('inspectBit').onclick=()=>{
  stop();sliceId=chosen;overviewView=view;focusGate=null;home();render();
};
$('operations').onchange=e=>{
  if(e.target.id!=='operation')return;
  controls.forEach((key,i)=>inputs[key]=encode(e.target.value[i]));
  if(mode==='compile')mode=lastMode;
  evaluate();
};
$('operations').onclick=e=>{
  const button=e.target.closest('[data-pin]');
  if(button)setPin(button.dataset.pin);
};
let circuitView;
function leaveGates() {
  if(!drilling)return;
  stop();
  const register=graph.byId[drilling];
  chosen=sliceId||(expanded?register.id:register.origin);
  drilling=null;
  view=circuitView;
  render();
  $('inside').focus({preventScroll:true});
}
$('inside').onclick=()=>{
  if(drilling)return leaveGates();
  stop();
  const register=activeRegister();
  chosen=expanded?register.id:register.origin;
  circuitView=view;
  drilling=register.id;
  subgate='q';
  home();
  render();
};
$('leave').onclick=leaveGates;
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||(!drilling&&!sliceId&&!path.length&&!inline.size)||$('rounds').open||$('cpu').open||$('guide').open||$('library').open||e.defaultPrevented||e.isComposing)return;
  e.preventDefault();
  if(drilling)leaveGates();else if(sliceId)closeSlice();else if(inline.size){inline.clear();home();render();}else upTo(path.length-1);
});
$('edge').onclick=()=>{stop();advance(1);};
$('cycle').onclick=()=>{stop();advance(2);};
$('runclock').onclick=runClock;
$('demo').onchange=()=>loadDemo($('demo').value);
$('restore').onclick=restore;
$('pack').onchange=()=>{
  if(draft()){
    $('pack').value=graph.pack;
    return status('Compile or restore the draft before switching packages.',true);
  }
  if(!build(false)){
    $('pack').value=graph.pack;
    dirty=false;markSource();
  }
};
$('why').onclick=()=>{
  stop();
  const report=rounds(graph,frames);
  if(!report)return;
  $('explanation').innerHTML='<p>'+(report.last?'The last output change was in round <b>'+report.last+'</b>.':'The outputs held their values throughout these rounds.')+
    ' The simulator also checks internal gates, including branches that do not drive the selected output. Round '+report.total+' confirmed no changes.</p>'+
    '<p>One chain of changes leading to the last gate is shown below. Select a row to inspect that round.</p>'+
    report.chain.map(c=>'<button data-jump="'+c.index+'"><span>Round '+c.round+'</span><code>'+c.id+'</code><span>'+c.gate+' · '+bit(c.value)+'</span></button>').join('')+
    '<button data-jump="'+report.final+'">Final result · round '+report.total+'</button>';
  $('rounds').showModal();
};
$('explanation').onclick=e=>{
  const b=e.target.closest('[data-jump]');if(!b)return;
  $('rounds').close();jump(+b.dataset.jump);
};
require('./guide').guide($);
$('src').onscroll=syncSource;
$('src').onclick=e=>{
  if(dirty||!model)return;
  const offset=$('src').selectionStart;
  const hit=Object.keys(model.internal).map(id=>[id,source.span(model,id)])
    .filter(([,r])=>r&&r[0]<=offset&&offset<=r[1]).sort((a,b)=>b[1][0]-a[1][0])[0];
  if(hit){stop();if(drilling)view=circuitView;if(sliceId)view=overviewView;drilling=null;sliceId=null;clearLevel();expanded=false;chosen=hit[0];render();if(e.ctrlKey||e.metaKey)openLibrary(model.internal[chosen].func);}
};
$('src').oninput=()=>{stop();dirty=true;
  if(!draft()){
    drafts.delete(active);dirty=false;render();return;
  }
  for(const id of ['edge','cycle','runclock'])$(id).disabled=true;
  markSource();status('Draft · Compile to save and update dependents',true);
};
$('src').onkeydown=e=>{
  if (e.key==='Tab') { e.preventDefault();e.target.setRangeText('  ',e.target.selectionStart,e.target.selectionEnd,'end');e.target.oninput(); }
  if (e.key==='Enter'&&(e.ctrlKey||e.metaKey))build();
};
$('build').onclick=()=>build();
for(const name of ['compile','trace','propagate','settle'])$(name).onclick=()=>changeMode(name);
$('reset').onclick=()=>{if(mode==='compile')compileSteps();else evaluate(true);};
$('play').onclick=()=>{
  if(timer)return stop();
  if(frames.length<2)return;
  if(cursor===frames.length-1)jump(0);
  $('play').textContent='Ⅱ Pause';
  timer=setInterval(()=>jump(cursor+1),800/parseFloat($('speed').value));
};
$('speed').onchange=()=>{if(timer){stop();$('play').click();}else if(clockTimer){stop();runClock();}};
for(const [id,move] of Object.entries({prev:-1,next:1,end:Infinity}))$(id).onclick=()=>{stop();jump(cursor+move);};
$('inputs').onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return;
  if(btn.dataset.bus)flipLane(btn.dataset.bus,+btn.dataset.bit);else setPin(btn.dataset.pin);
};
$('inputs').onkeydown=e=>{
  if(e.key==='Enter'&&e.target.dataset.word)e.target.blur();
  if(e.key==='Escape'&&e.target.dataset.word){e.stopPropagation();render();}
};
$('inputs').onchange=e=>setPin(e.target.dataset.word||e.target.dataset.pin,e.target.value);
$('wave').onclick=e=>{const el=e.target.closest('[data-frame]');if(el){stop();jump(+el.dataset.frame);}};
let previousClick;
$('diagram').onclick=e=>{
  const el=e.target.closest('[data-id]');if(!el)return;
  stop();
  if(drilling){subgate=el.dataset.id;render();return;}
  if(sliceId){
    focusGate=el.dataset.id;render();return;
  }
  if(previousClick&&previousClick.path===path.join('/')&&previousClick.key===el.dataset.id&&performance.now()-previousClick.time<450&&currentItem()?.child){
    previousClick=null;enterItem();return;
  }
  previousClick={path:path.join('/'),key:el.dataset.id,time:performance.now()};
  if(graph.words&&el.dataset.lane!==undefined){
    lane=+el.dataset.lane;
    if(el.dataset.type==='in')return flipLane(el.dataset.id,lane);
  }
  if(el.dataset.type==='in')setPin(el.dataset.id);else select(el.dataset.id);
};
for(const key of ['diagram','wave'])$(key).onkeydown=e=>{
  if(e.target.tagName!=='BUTTON'&&['Enter',' '].includes(e.key)){
    e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  }
};
$('expand').onclick=()=>{expanded=!expanded;chosen=graph.byId[chosen]?.origin??chosen;view={x:0,y:0,z:1};render();};
$('fit').onclick=()=>{view={x:0,y:0,z:1};draw();};
$('minus').onclick=()=>{view.z=Math.max(0.4,view.z/1.2);draw();};
$('plus').onclick=()=>{view.z=Math.min(6,view.z*1.2);draw();};
let drag;
$('diagram').onpointerdown=e=>{
  if($('viewport').classList.contains('list')||e.target.closest('[data-id]'))return;
  e.currentTarget.setPointerCapture(e.pointerId);
  drag={x:e.clientX,y:e.clientY,scale:e.currentTarget.getScreenCTM().a};
};
$('diagram').onpointermove=e=>{
  if(!drag)return;
  view.x-=(e.clientX-drag.x)/drag.scale;view.y-=(e.clientY-drag.y)/drag.scale;
  drag.x=e.clientX;drag.y=e.clientY;draw();
};
$('diagram').onlostpointercapture=()=>{drag=null;};
if(!loadDemo('FullAdder'))loadDemo('HalfAdder');
require('./cpu-view')(project,stop,(state,instruction,inM)=>{
  if(active==='HackCPU'&&draft()||drafts.has('HackCPU'))throw Error('Compile or restore the HackCPU draft before inspecting.');
  if(!loadDemo('HackCPU','basic'))throw Error('Could not open HackCPU.');
  inputs={instruction:bits(instruction,16),inM:bits(inM,16),reset:0};
  seed={a:state.a,d:state.d,pc:state.pc};lastMode=mode='propagate';
  evaluate(true);chosen='alu.out';render();
});
window.addEventListener('beforeunload',e=>{
  if(draft()||drafts.size||$('chipSource')&&$('library').open){e.preventDefault();e.returnValue=true;}
});
new ResizeObserver(()=>{if(graph)render();}).observe($('history'));
