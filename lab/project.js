'use strict';
const {Silicon}=require('../src/silicon');
const packs=require('../src/packs');
const {gates,capture}=require('../src/dff');
const {parse,demos}=require('./source');

const starter=new Map(demos.map(d=>[parse(d.src).defs.at(-1).name,d]));
const key='silicon.workspace.v1';
const operators={
  inc:{args:'x',uses:['not','xor','and'],text:'Add one and discard the final carry.',code:'sum[0] = NOT x[0]\ncarry[0] = x[0]\nsum[i] = x[i] XOR carry[i−1]'},
  add:{args:'x, y',uses:['xor','and','or'],text:'A half adder computes the low bit. Each higher bit adds the carry from its neighbor. The last carry is discarded.',code:'pair = x XOR y\nsum = pair XOR carryIn\ncarryOut = (x AND y) OR (pair AND carryIn)'},
  clear:{args:'x, zero',uses:['and','not'],text:'A high control clears all bits.',code:'out[i] = x[i] AND (NOT zero)'},
  flip:{args:'x, invert',uses:['xor'],text:'A high control inverts every bit.',code:'out[i] = x[i] XOR invert'},
  isZero:{args:'x',uses:['or','not'],text:'A tree of OR gates reduces a word to one bit. An inverter produces the zero flag.',code:'out = NOT (x[0] OR … OR x[n−1])'}
};
const reserved=name=>Object.values(packs).some(p=>Object.hasOwn(p.chips,name))||Object.hasOwn(operators,name);
function entry(src,pack='basic'){
  if(!Object.hasOwn(packs,pack))throw Error('Choose a valid logic package.');
  const parsed=parse(src), names=new Set(), check=new Silicon(pack);
  for(const def of parsed.defs){
    const {name}=check.add(def);
    if(reserved(name)||names.has(name))throw Error(name+' is already defined. Chip names are case sensitive.');
    names.add(name);
  }
  return {name:parsed.defs.at(-1).name,src,pack,parsed};
}
const defaults=new Map([...starter].map(([name,d])=>[name,entry(d.src,d.pack)]));

// Each design has one exported chip. Earlier definitions in a source
// array are private to that design. Only import the reachable designs.
function resolve(entries,root,pack=entries.get(root)?.pack,choices={}){
  const lib=new Silicon(pack), owners=new Map(), loaded=new Set();
  function visit(name){
    if(loaded.has(name))return;
    const item=entries.get(name);
    if(!item)throw Error('Unknown chip '+name+'.');
    loaded.add(name);
    for(const def of item.parsed.defs){
      if(owners.has(def.name)||entries.has(def.name)&&def.name!==name)
        throw Error(def.name+' conflicts with another definition in '+name+'.');
      owners.set(def.name,name);
      lib.add(Object.hasOwn(choices,def.name)?{...def,architecture:choices[def.name]}:def);
    }
    for(const def of item.parsed.defs){
      for(const {func} of Object.values(lib.library[def.name].internal)){
        if(entries.has(func))visit(func);
        else if(!reserved(func)&&owners.get(func)!==name)throw Error('Unknown chip '+func+' in '+name+'.');
      }
    }
  }
  visit(root);
  return {lib,owners,top:lib.library[root],parsed:entries.get(root).parsed};
}
function validate(entries){
  for(const [name,item] of entries){
    try{
      const {lib}=resolve(entries,name);
      for(const def of item.parsed.defs){
        lib.compile(def.name);
        for(const architecture of Object.keys(def.architectures||{})){
          if(lib.library[def.name].architecture===architecture)continue;
          resolve(entries,name,item.pack,{[def.name]:architecture}).lib.compile(def.name);
        }
      }
    }catch(e){throw Error(name+' · '+e.message);}
  }
}
function dependencies(model){
  return Object.entries(model?.internal||{}).map(([id,e])=>({id,name:e.func}));
}
function consumers(entries,target){
  const found=[];
  for(const [name,item] of entries){
    const {lib}=resolve(entries,name);
    if(item.parsed.defs.some(def=>{
      if(dependencies(lib.library[def.name]).some(d=>d.name===target))return true;
      return Object.keys(def.architectures||{}).some(architecture=>
        dependencies(resolve(entries,name,item.pack,{[def.name]:architecture}).lib.library[def.name]).some(d=>d.name===target));
    }))found.push(name);
  }
  return found;
}
function snapshot(entries){
  return JSON.stringify({version:1,chips:[...entries.values()].map(({src,pack})=>({src,pack}))},null,2);
}
function decode(raw){
  const data=JSON.parse(raw);
  if(data?.version!==1||!Array.isArray(data.chips))throw Error('Expected a Silicon project file.');
  const entries=new Map(defaults),seen=new Set();
  for(const c of data.chips){
    const item=entry(c.src,c.pack);
    if(seen.has(item.name))throw Error('Duplicate chip '+item.name);
    seen.add(item.name);entries.set(item.name,item);
  }
  validate(entries);
  return entries;
}
class Project {
  constructor(storage){
    this.entries=new Map(defaults);
    this.storage=storage;
    this.previous=null;
    try{
      if(storage){
        this.previous=storage.getItem(key);
        if(this.previous!==null)this.entries=decode(this.previous);
      }
    }catch(e){
      this.storage=null;
      this.warning='Could not read the stored project. Export your changes to keep them.';
    }
  }
  prepare(src,pack,name){
    const item=entry(src,pack);
    if(name&&name!==item.name)throw Error('Keep the name '+name+' or use New chip for another definition.');
    if(!name&&this.entries.has(item.name))throw Error(item.name+' already exists. Edit it in the library.');
    const next=new Map(this.entries);
    next.set(item.name,item);
    validate(next);
    return {next,item};
  }
  commit(next){
    const raw=snapshot(next);
    if(new TextEncoder().encode(raw).length>2000000)throw Error('Project exceeds the 2 MB limit.');
    if(this.storage){
      if(this.storage.getItem(key)!==this.previous)throw Error('This project changed in another tab. Reload before saving.');
      this.storage.setItem(key,raw);
      this.previous=raw;
    }
    this.entries=next;
  }
  remove(name){
    if(starter.has(name))throw Error('Use Restore for a starter chip.');
    const next=new Map(this.entries);
    next.delete(name);validate(next);this.commit(next);
  }
}

// Evaluate real package implementations. A two-input matrix also covers
// resolved's pairwise reduction and each fixed selector value of a mux.
function truth(pack,name,selector=0){
  const lib=new Silicon(pack),model=lib.library[name];
  const states=pack==='basic'?[0,-1]:['U','X',0,1,'Z','W','L','H','-'];
  if(model.edge)return {states,rows:states.map(x=>[x,capture(x,packs[pack])])};
  const fn=lib.simulate(name);
  if(model.in.length===1&&name!=='resolved')return {states,rows:states.map(x=>[x,fn(x)])};
  return {states,rows:states.map(x=>[x,...states.map(y=>name==='mux'?fn(x,y,selector):fn(x,y))])};
}
function projectTruth(lib,name){
  const g=lib.compile(name);
  if(g.words||g.feedback.length||g.registers.length||!g.inputs.length||g.inputs.length>3||g.nodes.length>64)return null;
  const rows=[],one=lib.using==='basic'?-1:1;
  for(let i=0;i<2**g.inputs.length;i++){
    const values=g.inputs.map((_,j)=>i>>(g.inputs.length-1-j)&1?one:0);
    const input=Object.fromEntries(g.inputs.map((key,j)=>[key,values[j]]));
    const r=lib.instantiate(name).run(input,'propagate');
    if(r.error)return null;
    rows.push([...values,...g.outputs.map(key=>r.frames.at(-1).values[key])]);
  }
  return {pins:[...g.inputs,...g.outputs],rows};
}
function packageSource(pack,name){
  const def=packs[pack].chips[name];
  if(def.edge)return capture.toString()+'\n\n'+Object.entries(gates).map(([k,v])=>k+' = nand('+v.join(', ')+')').join('\n');
  if(def.sim)return def.sim.toString();
  return JSON.stringify(def,null,2).replace(/"([\w$]+)":/g,'$1:').replaceAll('"',"'");
}
module.exports={projectTruth,Project,starter,defaults,entry,resolve,dependencies,consumers,snapshot,decode,operators,truth,packageSource};
