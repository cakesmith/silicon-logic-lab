'use strict';

const {lowerWords}=require('./words');
const list = value => Array.isArray(value) ? [...value] : [value];
const record = x => x != null && typeof x === 'object' && !Array.isArray(x);
function identifier(s) {
  if (typeof s !== 'string' || !/^[a-zA-Z_$][\w$]*$/.test(s) || s in Object.prototype) {
    throw Error('Invalid or reserved identifier ' + JSON.stringify(s));
  }
  return s;
}

function parseSignal(s,reference=false){
  if(typeof s!=='string')throw Error('Expected a signal name.');
  const match=/^(.+)\[(0|[1-9]\d*)\]$/.exec(s);
  const parts=(match?match[1]:s).split('.');
  if(parts.length>(reference?2:1))throw Error('Expected a signal or instance.port, got '+s);
  parts.forEach(identifier);
  return {name:parts[0],pin:parts[1],number:match?Number(match[2]):undefined};
}

// Normalize expressions without writing into the user's definition.
function normalize(source) {
  if (!record(source)) throw Error('Expected a chip object.');
  const name = identifier(source.name);
  if(source.architectures!==undefined){
    const choices=source.architectures;
    if(!record(choices)||!Object.keys(choices).length||source.arch!==undefined)
      throw Error(name+' needs either arch or a nonempty architectures object.');
    Object.keys(choices).forEach(identifier);
    const architecture=source.architecture??Object.keys(choices)[0];
    if(!Object.hasOwn(choices,identifier(architecture)))throw Error('Unknown architecture '+architecture+' for '+name);
    source={...source,architecture,arch:choices[architecture]};
  }else if(source.architecture!==undefined)throw Error('Declare architectures for '+name);
  const widths={};
  let bus=false;
  function port(s){
    const p=parseSignal(s), w=p.number??1;
    if(w<1||w>32)throw Error('Width of '+p.name+' must be 1 to 32 bits.');
    widths[p.name]=w;
    if(p.number!==undefined)bus=true;
    return p.name;
  }
  const inputs = list(source.in).map(port), outputs = list(source.out).map(port);
  const ports = [...inputs, ...outputs];
  if (!outputs.length || new Set(ports).size !== ports.length) throw Error(name + ' needs distinct ports and at least one output.');
  const model = {...source, in: inputs, out: outputs};
  if (typeof source.sim === 'function' || (name==='dff' && source.edge==='rising' && !source.arch)) return model;
  if (!record(source.arch)) throw Error('Missing arch in ' + name);
  const arch = {}, internal = {}, taken = new Set([...ports, ...Object.keys(source.arch)]);
  let index = 0;
  function lower(signal, expression, path, depth) {
    if (depth > 64) throw Error('Expression nesting exceeds 64 levels.');
    identifier(signal);
    if (inputs.includes(signal)) throw Error('Cannot drive input ' + signal);
    const alias=typeof expression==='string';
    if(alias)expression={buf:expression};
    if (!record(expression) || Object.keys(expression).length !== 1) throw Error('Expected one chip at ' + signal);
    const func = identifier(Object.keys(expression)[0]);
    const args = [];
    arch[signal] = {[func]: args};
    internal[signal] = {func, args, path,alias};
    list(expression[func]).forEach((arg, i) => {
      if (!record(arg)) {
        if(parseSignal(arg,true).number!==undefined)bus=true;
        return args.push(arg);
      }
      let key;
      do { key = '_signal' + index++; } while (taken.has(key));
      args.push(key);
      lower(key, arg, path.concat(func, i), depth + 1);
    });
  }
  for (const [key, expr] of Object.entries(source.arch)) lower(key, expr, [key], 0);
  for (const key of outputs) if (!Object.hasOwn(arch,key)) throw Error('Missing driver for output ' + key);
  for (const [key, def] of Object.entries(internal)) {
    for (const arg of def.args) {
      const base=parseSignal(arg,true).name;
      if (!inputs.includes(base) && !Object.hasOwn(arch,base)) throw Error(key + ' uses unknown signal ' + arg);
    }
    Object.freeze(def.args);
    Object.freeze(def.path);
    Object.freeze(def);
    Object.freeze(arch[key]);
  }
  return {...model, widths:bus?Object.freeze(widths):null, arch:Object.freeze(arch), internal:Object.freeze(internal)};
}

// Resolve output names at the instance boundary. A single output
// can also be addressed directly by the instance name.
function bindPorts(model,library){
  const internal={};
  for(const [id,expr] of Object.entries(model.internal)){
    const child=library[expr.func];
    if(child?.out.length>1&&model.out.includes(id))throw Error('Select an output of '+id+' with '+id+'.'+child.out[0]);
    const args=expr.args.map(arg=>{
      const {name,pin,number}=parseSignal(arg,true);
      const source=library[model.internal[name]?.func];
      if(pin&&(!source||!source.out.includes(pin)))throw Error('Unknown output '+arg+' in '+model.name);
      if(source?.out.length>1&&!pin)throw Error('Select an output of '+name+' with '+name+'.'+source.out[0]);
      return pin&&source.out.length===1?name+(number===undefined?'':'['+number+']'):arg;
    });
    internal[id]={...expr,args};
  }
  return {...model,internal};
}

// An instance path identifies a wire, even when the same chip is used twice.
// Keep the source-level cells for the compiler view and lower to primitives for execution.
function compile(library, name, pack) {
  const top = library[name];
  if (!top) throw Error('Chip [' + name + '] is not defined using pack [' + pack + '].');
  const nodes = [], cells = [], byId = Object.create(null), scopes=Object.create(null);
  const bound=new Map();
  const bind=m=>{if(!bound.has(m))bound.set(m,bindPorts(m,library));return bound.get(m);};
  function scope(path,model,wire){
    const local=Object.entries(bind(model).internal).map(([id,e])=>{
      const fn=library[e.func], pins=fn?.out||['out'];
      const outputs=pins.map(pin=>wire(pins.length>1?id+'.'+pin:id));
      return {id,fn:e.func,alias:e.alias,args:e.args.map(wire),pins,outputs,child:fn?.internal?wire(id):null};
    });
    scopes[path]={path,name:model.name,architecture:model.architecture,
      inputs:model.in.map(wire),outputs:model.out.map(wire),in:model.in,out:model.out,cells:local};
  }
  function expand(fn, args, id, trail, origin) {
    const chip = library[fn];
    if (!chip) throw Error('Unknown chip ' + fn + ' at ' + id + ' in ' + pack);
    if(chip.widths)throw Error('Bus chip '+fn+' requires a bus declaration on its parent.');
    if (trail.includes(fn)) throw Error('Recursive chip instantiation at ' + id);
    if (trail.length > 40 || cells.length >= 2048) throw Error('Design exceeds the interactive limit of 2048 cells or 40 levels.');
    if (chip.out.length !== 1&&!chip.internal) throw Error('Multi-output primitives require a structural adapter.');
    if (fn === 'resolved' ? !args.length : args.length !== chip.in.length) {
      throw Error(fn + ' at ' + id + ' expects ' + chip.in.length + ' input(s), got ' + args.length);
    }
    const clock = chip.edge === 'rising' && fn==='dff' ? 'default' : null;
    const cell = Object.freeze({id, fn, clock, args:Object.freeze(args), origin, composite:!!chip.internal});
    cells.push(cell);
    if (chip.internal) {
      const bindings = Object.fromEntries(chip.in.map((pin,i)=>[pin,args[i]]));
      const wire = pin => bindings[pin] ?? (chip.out.length===1&&pin===chip.out[0] ? id : id + '.' + pin);
      scope(id,chip,wire);
      for (const [pin, expr] of Object.entries(bind(chip).internal)) {
        expand(expr.func, expr.args.map(wire), wire(pin), trail.concat(fn), origin);
      }
    } else {
      const node = Object.freeze({...cell, sim:chip.sim});
      byId[id] = node;
      nodes.push(node);
    }
  }
  let words;
  if(top.widths)words=lowerWords(bind(top),library,expand,[],bind);
  else if (top.internal) {
    scope('',top,k=>k);
    for (const [id, e] of Object.entries(bind(top).internal)) expand(e.func, [...e.args], id, [name], id);
  } else expand(name, [...top.in], top.out[0], [], top.out[0]);

  const active = new Set(), done = new Set(), feedback = new Set();
  function visit(id) {
    const node = byId[id];
    if (!node || node.clock || done.has(id)) return;
    if (active.has(id)) { feedback.add(id); return; }
    active.add(id);
    node.args.forEach(visit);
    active.delete(id);
    done.add(id);
  }
  nodes.forEach(n => visit(n.id));
  const registers=Object.freeze(nodes.filter(n=>n.clock));
  return Object.freeze({name,pack,words,registers,scopes:Object.freeze(scopes),inputs:top.in,outputs:top.out,nodes:Object.freeze(nodes),
    byId:Object.freeze(byId),cells:Object.freeze(cells), feedback:Object.freeze([...feedback])});
}
module.exports = {normalize, compile};
