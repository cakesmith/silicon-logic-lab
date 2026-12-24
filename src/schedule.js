'use strict';
const {pack,unpack,numeric}=require('./words');

// Order each combinational cone once. A DFF output is a source, not an
// instruction to advance time. No sorting or convergence loop at run time.
function order(g){
  if(g.feedback.length)throw Error('Feedback needs iterative simulation.');
  const done=new Set(),path=new Set(),sorted=[];
  function visit(n){
    if(!n||n.clock||done.has(n))return;
    if(path.has(n))throw Error('Feedback at '+n.id);
    path.add(n);
    for(const arg of n.args)visit(g.byId[arg]);
    path.delete(n);done.add(n);sorted.push(n);
  }
  g.nodes.forEach(visit);
  return sorted;
}

// Build a packed slot plan for binary gates. The caller owns the state.
// Q is read at the beginning and D is sampled only after all gates run.
function schedule(g){
  if(g.pack!=='basic')throw Error('Binary gates required.');
  const slots=new Map(),gates=[];
  function allocate(id){
    if(slots.has(id))throw Error('Multiple drivers for '+id);
    const slot=slots.size;slots.set(id,slot);return slot;
  }
  const lookup=id=>{
    if(!slots.has(id))throw Error('Unbound wire '+id);
    return slots.get(id);
  };
  const lanes=name=>g.words?.lanes[name]||[name];
  const incoming=g.inputs.map(name=>lanes(name).map(allocate));
  for(const q of g.registers)allocate(q.id);
  for(const n of order(g)){
    if(![1,2].includes(n.args.length)||typeof n.sim!=='function')throw Error('Unsupported cell '+n.fn);
    const [a,b]=n.args.map(lookup);
    gates.push({fn:n.sim,a,b:b??a,out:allocate(n.id)});
  }
  const v=new Int32Array(slots.size);
  const pins=name=>lanes(name).map(lookup);
  const d=name=>lanes(name).map(id=>{
    const node=g.byId[id];
    if(!node?.clock)throw Error('Expected registered output '+id);
    return lookup(node.args[0]);
  });
  function write(ids,value){
    for(let i=0;i<ids.length;i++)v[ids[i]]=-((value>>>i)&1);
  }
  function read(ids){
    let result=0;
    for(let i=ids.length-1;i>=0;i--)result=result*2+(v[ids[i]]&1);
    return result;
  }
  function evaluate(){
    for(let i=0;i<gates.length;i++){
      const gate=gates[i];v[gate.out]=gate.fn(v[gate.a],v[gate.b]);
    }
  }
  return {incoming,pins,d,write,read,evaluate,count:gates.length};
}

// Use the simulator's own gate evaluator for the interactive one-pass
// view, including package conversion and multi-driver resolution.
function settlePlan(runtime){
  const g=runtime.graph;
  const ordered=g.feedback.length?null:order(g);
  function compact(r){
    const frames=r.frames, f=frames.at(-1);
    const label=r.error?'Unstable · '+r.error:'Settled · '+(ordered?'clocked':'feedback')+' · '+(frames.length-1)+' detailed step'+(frames.length===2?'':'s');
    const sample=frames.findIndex(f=>f.label.startsWith('Sample all'));
    return {...r,frames:[...(sample<0?[]:[frames[sample]]),{...f,label}]};
  }
  function run(inputs){
    if(!ordered||g.registers.length)return compact(runtime.run(inputs,'propagate'));
    const values={...inputs};
    const w=g.words;
    for(const key of g.inputs){
      if(!Object.hasOwn(inputs,key))throw Error('Input '+key+' needs a value.');
      if(w?.widths[key]>1){
        const bits=unpack(inputs[key],w.widths[key],g.pack!=='basic');
        w.lanes[key].forEach((id,i)=>values[id]=bits[i]);
      }else if(g.pack==='basic'&&values[key]===1)values[key]=-1;
    }
    for(const n of ordered)values[n.id]=runtime.evaluate(n,n.args.map(id=>values[id]));
    if(w)for(const [id,lanes] of Object.entries(w.lanes))if(lanes.length>1)values[id]=pack(lanes.map(k=>values[k]));
    const out=k=>w?.widths[k]>1?numeric(values[k])??values[k]:values[k];
    const result=g.outputs.length===1?out(g.outputs[0]):Object.fromEntries(g.outputs.map(k=>[k,out(k)]));
    return {frames:[{values,label:'Settled · 1 pass · '+ordered.length+' gates',ids:[]}],result};
  }
  return {run,edge:inputs=>compact(runtime.edge(inputs,'propagate'))};
}
module.exports={order,schedule,settlePlan};

// Explain the latest propagation segment from actual frame changes. This
// traces one chain of changed inputs, not a physical timing estimate.
function rounds(g,frames){
  const end=frames.length-1;
  if(!frames[end]?.label.endsWith('· stable'))return null;
  let start=end;
  while(start>0&&frames[start].label.startsWith('Round '))start--;
  const out=new Set(g.outputs.flatMap(k=>g.words?.lanes[k]??[k]));
  let last=0;
  for(let i=start+1;i<end;i++)if(frames[i].ids.some(id=>out.has(id)))last=i-start;
  const chain=[];
  let id=frames[end-1]?.ids[0];
  for(let i=end-1;i>start&&id;i--){
    chain.unshift({index:i,round:i-start,id,gate:g.byId[id]?.fn,value:frames[i].values[id]});
    id=g.byId[id]?.args.find(k=>frames[i-1].ids.includes(k));
  }
  return {total:end-start,last,chain,final:end};
}
module.exports.rounds=rounds;
