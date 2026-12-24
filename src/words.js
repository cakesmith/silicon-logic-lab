'use strict';

// The string form is MSB first. Lane arrays use lane 0 for the low bit.
function bits(value,width,ieee=false){
  const count=2**width;
  if(typeof value==='string'){
    const raw=value.trim().replaceAll('_','');
    // Lowercase 0x always introduces hex. Preserve an uppercase X in
    // an exact-width logic vector, including a vector beginning with 0X.
    const t=raw.toUpperCase();
    if(!/^0x[0-9a-fA-F]+$/.test(raw) && t.length===width && (ieee?/^[01UXZWLH-]+$/:/^[01]+$/).test(t))return t;
    if(!/^(?:-?\d+|0X[0-9A-F]+|0B[01]+)$/.test(t))throw Error('Use decimal, 0x hex, 0b binary or '+width+' logic digits.');
    value=Number(t);
  }
  if(!Number.isInteger(value)||value<-(count/2)||value>=count)
    throw Error('Enter a '+width+'-bit value from '+(-count/2)+' to '+(count-1)+'.');
  return ((value+count)%count).toString(2).padStart(width,'0');
}
function unpack(value,width,ieee){
  return [...bits(value,width,ieee)].reverse().map(v=>v==='0'?0:v==='1'?(ieee?1:-1):v);
}
function pack(lanes) {
  return [...lanes].reverse().map(v=>v===-1?'1':String(v)).join('');
}
function numeric(word) {
  const binary=word.replaceAll('L','0').replaceAll('H','1');
  return /^[01]+$/.test(binary)?parseInt(binary,2):null;
}
function format(word) {
  const u=numeric(word);
  if(u===null)return {hex:word.padStart(Math.ceil(word.length/4)*4,'0').match(/.{1,4}/g).map(x=>numeric(x)===null?'?':numeric(x).toString(16).toUpperCase()).join(''),label:'Unknown bits'};
  const s=u>=2**(word.length-1)?u-2**word.length:u;
  return {hex:u.toString(16).toUpperCase().padStart(Math.ceil(word.length/4),'0'),label:s===u?String(s):s+' signed · '+u+' unsigned'};
}
module.exports={bits,unpack,pack,numeric,format};

// Each named signal maps to an ordered group of ordinary scalar wires.
// Scalar cells still execute through the existing package and simulator.
function lowerWords(model,library,expand,parents=[],bind=x=>x) {
  if(parents.includes(model.name)||parents.length>40)throw Error('Recursive or overly deep bus chip '+model.name);
  const widths={...model.widths}, cells=[],lanes={}, sources={}, children={};
  const defs=Object.entries(model.internal);
  const width=(chip,pin)=>chip.widths?.[pin]??1;
  const structural=child=>child?.widths||child?.out.length>1;
  const targets=(id,child)=>child?.out.length>1?child.out.map(pin=>id+'.'+pin):[id];
  function read(arg){
    const [name,idx]=arg.split('[');
    if(idx===undefined)return widths[name];
    if(widths[name] && parseInt(idx,10)>=widths[name])throw Error(arg+' is outside '+name+' ('+widths[name]+' bits).');
    return 1;
  }
  const arities={inc:1,add:2,clear:2,flip:2,isZero:1,buf:1,mux:3};
  function assign(name,n){
    if(!n)return;
    const old=read(name);
    if(old && old!==n)throw Error(name+' is '+old+' bit(s), expected '+n+'.');
    if(!old)widths[name]=n;
  }
  for(const [id,{func,args}] of defs) {
    const expected=arities[func]??library[func]?.in.length;
    if(expected===undefined)throw Error('Unknown chip '+func+' at '+id);
    if(func!=='resolved' && args.length!==expected)throw Error(func+' expects '+expected+' input(s) at '+id);
    const child=library[func];
    if(structural(child)){
      targets(id,child).forEach((wire,i)=>assign(wire,width(child,child.out[i])));
      child.in.forEach((pin,i)=>assign(args[i],width(child,pin)));
    }
    if(func==='isZero')assign(id,1);
  }
  // Propagate widths in both directions so register feedback can be typed.
  for(let round=0;round<=defs.length;round++){
    const count=Object.keys(widths).length;
    for(const [id,{func,args}] of defs){
      if(func==='isZero'||structural(library[func]))continue;
      const controlled=['mux','clear','flip'].includes(func);
      const data=controlled?args.slice(0,-1):args;
      if(controlled)assign(args.at(-1),1);
      const width=read(id)||data.map(read).find(Boolean);
      assign(id,width);
      data.forEach(arg=>assign(arg,width));
    }
    if(Object.keys(widths).length===count)break;
  }
  for(const key of [...model.in,...defs.flatMap(([id,e])=>targets(id,library[e.func]))]){
    const w=widths[key];
    if(!w)throw Error('Could not infer width of '+key+'. Connect it to a declared port.');
    lanes[key]=Object.freeze(Array.from({length:w},(_,i)=>w===1?key:key+'['+i+']'));
  }
  const group=arg=>{
    const [name,idx]=arg.split('[');read(arg);
    return idx===undefined?lanes[name]:[lanes[name][parseInt(idx,10)]];
  };
  for(const [id,{func,args}] of defs) {
    const child=library[func], names=targets(id,child);
    const buses=args.map(group), dest=lanes[names[0]];
    for(const key of names)cells.push(Object.freeze({id:key,fn:func,args,origin:id,width:lanes[key].length,clock:func==='dff'?'default':null,composite:true}));
    const emit=(fn,pins,out,lane)=>{
      expand(fn,pins,out,[model.name],id);
      sources[out]={origin:id,lane};
      return out;
    };
    if(structural(child)){
      // Bind child ports to the parent wires. Prefix internal names with
      // the output lane so repeated instances never share storage.
      const bindings=Object.fromEntries(child.in.map((pin,i)=>[pin,buses[i]]));
      child.out.forEach((pin,i)=>bindings[pin]=lanes[names[i]]);
      if(!child.widths){
        expand(func,buses.map(x=>x[0]),id,[model.name],id);
        continue;
      }
      function wire(name){
        const match=/^([\w$]+)(?:\[(\d+)\])?(.*)$/.exec(name);
        const [,base,index,tail]=match, i=Number(index||0);
        if(bindings[base])return bindings[base][i]+tail;
        const lane=dest[i]??dest[0];
        return lane+'.'+base+(i>=dest.length?'_'+i:'')+tail;
      }
      const nested=lowerWords(bind(child),library,(fn,pins,out)=>{
        const local=wire(out);
        const origin=names.find(n=>local===n||local.startsWith(n+'['))||names[0];
        expand(fn,pins.map(wire),local,[...parents,model.name,child.name],origin);
      },parents.concat(model.name),bind);
      function translate(meta){
        return {...meta,lanes:Object.fromEntries(Object.entries(meta.lanes).map(([key,ids])=>[key,ids.map(wire)])),
          children:Object.fromEntries(Object.entries(meta.children).map(([key,c])=>[key,translate(c)]))};
      }
      children[id]=translate(nested);
      continue;
    }
    if(func==='isZero'){
      let layer=buses[0],index=0;
      while(layer.length>1){
        const next=[];
        for(let j=0;j<layer.length;j+=2)next.push(j+1<layer.length?emit('or',layer.slice(j,j+2),id+'.or'+index++,0):layer[j]);
        layer=next;
      }
      emit('not',layer,id,0);
      continue;
    }
    let carry;
    for(let i=0;i<dest.length;i++){
      const out=dest[i], pins=buses.map(bus=>bus.length===1?bus[0]:bus[i]);
      const [x,y]=pins;
      const gate=(fn,inputs,suffix='')=>emit(fn,inputs,out+suffix,i);
      if(func==='inc'){
        if(!i){gate('not',[x]);carry=x;}
        else {
          gate('xor',[x,carry]);
          if(i+1<dest.length)carry=gate('and',[x,carry],'.carry');
        }
      }else if(func==='add'){
        // Half adder at lane 0. Later lanes consume the preceding carry.
        const pair=gate('xor',[x,y],i?'.pair':'');
        if(i)gate('xor',[pair,carry]);
        if(i+1<dest.length){
          const gen=gate('and',[x,y],i?'.gen':'.carry');
          carry=i?gate('or',[gen,gate('and',[pair,carry],'.pass')],'.carry'):gen;
        }
      }else if(func==='clear')gate('and',[x,gate('not',[y],'.keep')]);
      else if(func==='flip')gate('xor',[x,y]);
      else gate(func,pins);
    }
  }
  return Object.freeze({name:model.name,inputs:model.in,outputs:model.out,children,widths:Object.freeze(widths),lanes:Object.freeze(lanes),sources:Object.freeze(sources),blocks:Object.freeze(cells)});
}
module.exports.lowerWords=lowerWords;

// Keep the execution graph scalar. Aggregate values only at the public
// boundary so clock sampling, feedback and propagation keep one semantics.
function wordInstance(graph,packDef,create) {
  const {lanes,widths}=graph.words;
  const ieee=graph.pack==='std_logic_1164';
  const flatten=names=>names.flatMap(id=>lanes[id]);
  const sim=create({...graph,words:null,inputs:flatten(graph.inputs),outputs:flatten(graph.outputs)},packDef);
  function split(input) {
    const raw={};
    for(const id of graph.inputs){
      if(!Object.hasOwn(input,id))throw Error('Input '+id+' needs a value.');
      const v=input[id];
      if(widths[id]===1)raw[id]=!ieee&&(v===1||v==='1')?-1:v;
      else unpack(v,widths[id],ieee).forEach((b,i)=>raw[lanes[id][i]]=b);
    }
    return raw;
  }
  const buses=Object.keys(widths).filter(k=>widths[k]>1);
  function project(r){
    for(const f of r.frames){
      for(const id of buses)f.values[id]=pack(lanes[id].map(w=>f.values[w]));
    }
    const values=r.frames.at(-1).values;
    const result=id=>widths[id]===1?values[id]:numeric(values[id])??values[id];
    r.result=graph.outputs.length===1?result(graph.outputs[0]):Object.fromEntries(graph.outputs.map(k=>[k,result(k)]));
    return r;
  }
  return {graph,run:(input,...args)=>project(sim.run(split(input),...args)),
    edge:(input,...args)=>project(sim.edge(split(input),...args)),
    implementation:sim.implementation,evaluate:sim.evaluate,
    reset(seed){
      if(!seed||typeof seed!=='object')return sim.reset(seed);
      const raw={...seed};
      for(const key of buses)if(Object.hasOwn(seed,key)){
        unpack(seed[key],widths[key],ieee).forEach((v,i)=>raw[lanes[key][i]]=v);
      }
      sim.reset(raw);
    },
    get high(){return sim.high;}, get cycles(){return sim.cycles;}};
}
module.exports.wordInstance=wordInstance;
