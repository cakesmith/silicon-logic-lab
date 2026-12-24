'use strict';
const {txt,color,bit}=require('./view');
const {pack}=require('../src/words');
const {resolve}=require('./project');
function level(graph,path='',expanded=new Set()){
  const scope=graph.scopes[path];
  if(!scope)return null;
  const cells=[];
  function collect(context,prefix){
    for(const n of context.cells){
      const child=n.child&&graph.scopes[n.child];
      if(child&&expanded.has(n.child))collect(child,prefix+n.id+'.');
      else cells.push({...n,key:n.child||n.outputs[0],label:prefix+n.id,ports:child?.in,
        clock:n.fn==='dff'||!!child&&graph.registers.some(q=>q.id===n.child||q.id.startsWith(n.child+'.'))});
    }
  }
  collect(scope,'');
  return {...scope,cells};
}
// Project the existing simulation frame through instance port bindings.
function diagram(scope,values,current,selected,view,compiling,show){
  const producers=new Map(),depths=new Map(),stack=new Set();
  for(const c of scope.cells)for(const id of c.outputs)producers.set(id,c);
  function depth(c){
    if(!c||stack.has(c))return 0;
    if(depths.has(c))return depths.get(c);
    stack.add(c);
    const i=1+Math.max(0,...c.args.map(k=>depth(producers.get(k))));
    stack.delete(c);depths.set(c,i);return i;
  }
  const last=Math.max(...scope.cells.map(depth),1)+1;
  const columns=Array.from({length:last+1},()=>[]);
  for(const cell of scope.cells)columns[depth(cell)].push(cell);
  const boxHeight=c=>Math.max(86,44+27*Math.max(c.args.length,c.pins.length));
  const height=Math.max(324,Math.max(scope.inputs.length,scope.outputs.length)*79+52,
    ...columns.map(col=>col.reduce((h,n)=>h+boxHeight(n)+38,48)));
  const width=last*181+60,ports=new Map(),boxes=new Map();
  const yOf=(i,list)=>42+(height-84)*(i+.5)/list.length;
  const ink=k=>compiling?'#6f849d':color(values[k]);
  const digit=k=>compiling?'':bit(values[k]);
  let shapes='',wires='';
  const rect=(x,y,w,h,fill,stroke,r=9)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="1.6"/>';
  const button=(key,name,body,type='')=>'<g tabindex="0" role="button" aria-label="'+name+'" data-id="'+key+'" data-type="'+type+'">'+body+'</g>';
  for(const [i,id] of scope.inputs.entries()){
    const y=yOf(i,scope.inputs);
    ports.set(id,[64,y]);
    shapes+=button(id,(scope.path?'Inspect input ':'Change ')+scope.in[i],
      txt(40,y-28,scope.in[i],'#c4d2e4',14)+rect(16,y-17,48,34,'#152233',ink(id))+txt(40,y+6,digit(id)||'IN',ink(id),17),scope.path?'internal':'in');
  }
  const visible=n=>!compiling||show.has(n.id);
  columns.forEach((col,d)=>{
    let y=(height-col.reduce((total,n)=>total+boxHeight(n)+38,0))/2+19;
    for(const c of col){
      const h=boxHeight(c),x=30+d*181-61;
      boxes.set(c,{x,y,h});
      if(visible(c))c.outputs.forEach((k,i)=>ports.set(k,[x+122,y+32+(h-35)*(i+.5)/c.pins.length]));
      y+=h+38;
    }
  });
  const rails=new Map();
  function route(id,x,y,j){
    if(!ports.has(id))return;
    const [sx,sy]=ports.get(id),dist=x-sx;
    const bend=sx+16+9*(j%3);
    let path='M'+sx+' '+sy;
    if(dist>100||dist<0){
      if(!rails.has(id))rails.set(id,rails.size);
      const rail=rails.get(id),ry=sy>height/2?height-10-(rail%5)*6:10+(rail%5)*6;
      path+=' H'+bend+' V'+ry+' H'+(x-14-8*(j%3))+' V'+y;
    }else path+=' H'+bend+' V'+y;
    wires+='<path d="'+path+' H'+x+'" fill="none" stroke="'+ink(id)+'" stroke-width="'+(current.includes(id)?3:1.8)+'" stroke-linejoin="round"/>';
  }
  for(const c of scope.cells){
    if(!visible(c))continue;
    const {x,y,h}=boxes.get(c),focus=c.key===selected,hot=c.outputs.some(k=>current.includes(k));
    const stroke=focus?'#c4a4ff':hot?'#62ebc1':'#668099';
    let body=txt(x+61,y-9,c.label,focus?'#d9baff':'#d3def0',Math.min(14,174/c.label.length))+
      rect(x,y,122,h,focus?'#2a2342':c.child?'#172a3e':'#192332',stroke)+
      txt(x+61,y+21,(c.clock?'> ':'')+(c.alias?'wire':c.fn),c.child?'#92eed8':'#e0e7f5',Math.min(15,159/c.fn.length))+
      '<path d="M'+x+' '+(y+31)+'h122" stroke="'+stroke+'" opacity=".5"/>';
    c.args.forEach((k,i)=>{
      const py=y+32+(h-35)*(i+.5)/c.args.length;
      route(k,x,py,i);
      body+=txt(x+8,py+4,digit(k),ink(k),14,'start')+txt(x+21,py+4,c.ports?.[i]||'','#a4b5cb',12,'start');
    });
    c.outputs.forEach((k,i)=>{
      const py=ports.get(k)[1];
      body+=txt(x+101,py+4,c.child?c.pins[i]:'','#b5c8dc',12,'end')+txt(x+115,py+4,digit(k),ink(k),14,'end');
    });
    shapes+=button(c.key,'Inspect '+c.label+' '+c.fn,body);
  }
  for(const [i,key] of scope.outputs.entries()){
    const y=yOf(i,scope.outputs),x=width-64;
    route(key,x,y,i);
    shapes+=button(producers.get(key)?.key||key,'Inspect output '+scope.out[i],
      txt(x+24,y-28,scope.out[i],'#c4d2e4',14)+rect(x,y-17,48,34,'#152233',ink(key),17)+txt(x+24,y+6,digit(key)||'OUT',ink(key),17),'out');
  }
  const w=width/view.z,h=height/view.z;
  return {box:[(width-w)/2+view.x,(height-h)/2+view.y,w,h].join(' '),markup:wires+shapes};
}
function readBus(context,values){
  const row={};
  for(const [id,lanes] of Object.entries(context.lanes)){
    row[id]=lanes.length===1?values[lanes[0]]:pack(lanes.map(k=>values[k]));
  }
  return row;
}
function compare(entries,name,packName,inputs){
  const def=entries.get(name).parsed.defs.at(-1);
  const trials=Object.keys(def.architectures).map(architecture=>{
    const inst=resolve(entries,name,packName,{[name]:architecture}).top.instantiate();
    const g=inst.graph;
    if(g.registers.length||g.feedback.length)throw Error('Comparison requires a combinational design without feedback.');
    return {architecture,inst,gates:g.nodes.length,rounds:0};
  });
  const g=trials[0].inst.graph;
  const vectors=g.words||g.inputs.length>6?[inputs]:Array.from({length:2**g.inputs.length},(_,i)=>
    Object.fromEntries(g.inputs.map((k,j)=>[k,(i>>j)&1?packName==='basic'?-1:1:0])));
  let mismatch;
  for(const vector of vectors){
    const results=trials.map(t=>{
      t.inst.reset();
      const r=t.inst.run(vector,'propagate');
      if(r.error)throw Error(r.error);
      t.rounds=Math.max(t.rounds,r.frames.length-1);
      return r.result;
    });
    if(results.some(v=>JSON.stringify(v)!==JSON.stringify(results[0])))mismatch??={vector,results};
  }
  return {trials:trials.map(({architecture,gates,rounds})=>({architecture,gates,rounds})),count:vectors.length,mismatch};
}
module.exports={level,diagram,compare,readBus};
