'use strict';

// Each invocation captures a reversible trace. Only stable results are committed.
// Snapshots are discrete evaluations, never measurements of physical timing.
function instance(graph, pack) {
  if(graph.words)return require('./words').wordInstance(graph,pack,instance);
  const {nodes,byId,inputs,outputs,registers} = graph;
  const {capture,latchPair}=require('./dff');
  const structural=latchPair(pack);
  const logic=nodes.filter(n=>!n.clock);
  let high,cycles,gates,primitive,driver='primitive';
  const initial = graph.pack === 'std_logic_1164' ? 'U' : 0;
  const normalize = args => pack.before ? pack.before(...args) : args;
  const convert = value => pack.after ? pack.after(value) : value;
  function evaluate(node, args) {
    const values = normalize(args);
    return convert(node.fn === 'resolved' ? node.sim(values) : node.sim(...values));
  }
  let state;
  function reset(seed = initial) {
    const at=n=>typeof seed==='object' ? seed[n.id]??initial : seed;
    state=Object.fromEntries(nodes.map(n=>[n.id,n.clock?capture(convert(normalize([at(n)])[0]),pack):at(n)]));
    high=false; cycles=0;
    gates=Object.fromEntries(registers.map(n=>[n.id,structural.seed(state[n.id])]));
    primitive=Object.fromEntries(registers.map(n=>[n.id,state[n.id]]));
  }
  reset();
  function settle(input, mode='trace', limit=Math.max(64,nodes.length+2)) {
    if (mode !== 'trace' && mode !== 'propagate') throw Error('Unknown evaluation mode');
    const values = {...state};
    for (const key of inputs) {
      if (!Object.hasOwn(input,key)) throw Error('Input ' + key + ' needs a value.');
      values[key] = convert(normalize([input[key]])[0]);
    }
    const frames = [];
    function emit(label, ids) {
      if (frames.length >= 2048) throw Error('Trace exceeds 2048 frames.');
      frames.push({label, ids, values:{...values}});
    }
    emit('Apply inputs', [...inputs]);
    let error;

    if (mode === 'trace') {
      // The active stack distinguishes a feedback edge from ordinary fan-out.
      const stack = new Set(), done = new Set(), checks = new Set();
      function trace(id) {
        const node = byId[id];
        if (!node || node.clock || done.has(id)) return values[id];
        if (stack.has(id)) {
          checks.add(id);
          emit('Read stored ' + id, [id]);
          return values[id];
        }
        stack.add(id);
        const args = node.args.map(trace);
        stack.delete(id);
        const before = values[id];
        values[id] = evaluate(node,args);
        emit(id + ' = ' + node.fn.toUpperCase() + '(' + args.join(', ') + ') → ' + values[id], [id]);
        if (checks.has(id) && values[id] !== before) changed.add(id);
        done.add(id);
        return values[id];
      }
      const changed = new Set();
      for (let attempt=0;attempt<2;attempt++) {
        changed.clear(); done.clear(); checks.clear();
        outputs.forEach(trace);
        logic.forEach(n=>trace(n.id));
        if (!changed.size) break;
        if (attempt === 1) {
          const id = [...changed][0];
          error = 'Chip "' + graph.name + '" did not stabilize in 2 iterations due to a circular dependency: ' + id + ' -> ' + byId[id].fn + ' -> ' + id;
        }
      }
    } else {
      const key = () => JSON.stringify(logic.map(n=>values[n.id]));
      const seen = new Map([[key(),0]]);
      for (let round=1;round<=limit;round++) {
        // Read every operand from the same snapshot before committing any write.
        const next = logic.map(n=>evaluate(n,n.args.map(id=>values[id])));
        const ids = [];
        logic.forEach((n,i)=>{
          if (values[n.id] !== next[i]) ids.push(n.id);
          values[n.id] = next[i];
        });
        emit('Round ' + round + (ids.length ? ' · ' + ids.length + ' changed' : ' · stable'),ids);
        if (!ids.length) break;
        if (seen.has(key())) {
          error = 'Oscillation detected. State repeats every ' + (round-seen.get(key())) + ' rounds.';
          break;
        }
        seen.set(key(),round);
        if (round === limit) error = 'Did not settle within ' + limit + ' rounds.';
      }
    }
    if (!error) for (const n of nodes) state[n.id]=values[n.id];
    const result = outputs.length===1 ? values[outputs[0]] : Object.fromEntries(outputs.map(k=>[k, values[k]]));
    return {frames,error,result};
  }
  function implementation(next) {
    if(!['primitive','gates'].includes(next))throw Error('Choose primitive or gates.');
    driver=next;
  }
  function annotate(frame,network=gates) {
    const details={};
    for(const n of registers) {
      const data=frame.values[n.args[0]];
      details[n.id]={...structural.settle(network[n.id],data,high),primitive:primitive[n.id]};
    }
    return {...frame,high,cycles,details,values:{...frame.values,'@clk':high?(pack.before?1:-1):0}};
  }
  function run(input,mode,limit) {
    const r=settle(input,mode,limit);
    if(!registers.length)return r;
    r.frames=r.frames.map(f=>annotate(f));
    if(!r.error)gates=r.frames.at(-1).details;
    return r;
  }
  // An edge is a transaction. Even a failed post-edge evaluation must leave
  // all registers, clock phase, counters and gate networks unchanged.
  function edge(input,mode) {
    if(!registers.length)throw Error('No clocked cells.');
    const old={state:{...state},high,cycles,gates,primitive};
    function rollback(){
      state=old.state;high=old.high;cycles=old.cycles;gates=old.gates;primitive=old.primitive;
    }
    try {
      const before=run(input,mode);
      if(before.error)return before;
      const sample=before.frames.at(-1);
      const ids=registers.map(n=>n.id);
      const frames=[];
      if(!high)frames.push({...sample,ids,label:'Sample all D inputs · Q still holds'});
      high=!high;
      if(high)cycles++;
      const nextGates={}, nextPrimitive={};
      for(const n of registers) {
        const d=sample.values[n.args[0]];
        nextPrimitive[n.id]=high?capture(d,pack):primitive[n.id];
        nextGates[n.id]=structural.settle(gates[n.id],d,high);
        if(nextPrimitive[n.id]!==nextGates[n.id].q)throw Error('DFF implementations disagree at '+n.id);
      }
      gates=nextGates;primitive=nextPrimitive;
      for(const id of ids)state[id]=driver==='gates'?gates[id].q:primitive[id];
      const after=run(input,mode);
      const [commit,...propagation]=after.frames;
      frames.push({...commit,ids,label:high?'Rising edge · commit all Q outputs':'Falling edge · hold Q, open first latch'});
      if(logic.length)frames.push(...propagation);
      if(after.error)rollback();
      return {...after,frames};
    } catch(e){rollback();throw e;}
  }
  return {graph,run,reset,evaluate,edge,implementation,get high(){return high;},get cycles(){return cycles;}};
}
module.exports = instance;
