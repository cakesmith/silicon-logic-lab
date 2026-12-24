'use strict';

// Data-only Silicon literals. Never execute user-provided JavaScript.
function parse(text) {
  if (text.length>50000) throw Error('Source exceeds the 50,000 character lab limit.');
  let pos=0;
  const skip=()=>{pos+=text.slice(pos).match(/^(?:\s|\/\/[^\n]*)*/)[0].length;};
  function fail(why) { throw Error('Line '+text.slice(0,pos).split('\n').length+' · '+why); }
  const take=c=>{skip(); if (text[pos]!==c) return false; pos++; return true;};
  const token=()=>{
    skip();
    const m = /^(?:[a-zA-Z_$][\w$]*|'[^'\n]*'|"[^"\n]*")/.exec(text.slice(pos));
    if (!m) fail('Expected an identifier or a quoted name.');
    pos+=m[0].length;
    return /^['"]/.test(m[0])?m[0].slice(1,-1):m[0];
  };
  const locations=new WeakMap(), ranges=new WeakMap();
  function value(depth=0) {
    if (depth>64) fail('Too many nested expressions.');
    skip();
    const start=pos;
    const array=take('[');
    if (!array && !take('{')) {
      if (!/['"]/.test(text[pos])) fail('Quote signal names. Only Silicon objects and arrays are accepted.');
      return token();
    }
    const end=array?']':'}', obj=array?[]:Object.create(null);
    while (!take(end)) {
      if (array) obj.push(value(depth+1));
      else {
        const key=token();
        if (Object.hasOwn(obj,key)) fail('Duplicate name '+key);
        if (!take(':')) fail('Expected : after '+key);
        skip();
        const from=pos;
        obj[key]=value(depth+1);
        if(!ranges.has(obj))ranges.set(obj,new Map());
        ranges.get(obj).set(key,[from,pos]);
      }
      if (take(end)) break;
      if (!take(',')) fail('Expected a comma or '+end);
    }
    locations.set(obj,[start,pos]);
    return obj;
  }
  const result=value();
  take(';'); skip();
  if (pos!==text.length) fail('Unexpected text after the design.');
  const defs=Array.isArray(result)?result:[result];
  if (!defs.length || defs.some(x=>!x?.arch&&!x?.architectures)) fail('Provide one or more chips with arch or architectures.');
  function span(model,id) {
    let expr=defs.at(-1).arch??defs.at(-1).architectures[model.architecture];
    for (const key of model.internal[id].path) {
      if (key===0 && !Array.isArray(expr)) continue;
      if(typeof expr[key]==='string')return ranges.get(expr)?.get(key);
      expr=expr[key];
    }
    return locations.get(expr);
  }
  return {defs,span,sourceOf:def=>text.slice(...locations.get(def))};
}

const demos=[
  {title:'XOR from NAND',hint:'Toggle either input. Follow the shared gate n into two branches. Why is the output high only when the inputs differ?',input:[1,0],src:`{
  name: 'Xor',
  in: ['a', 'b'],
  out: 'out',
  arch: {
    n: {nand: ['a', 'b']},
    left: {nand: ['a', 'n']},
    right: {nand: ['n', 'b']},
    out: {
      nand: ['left', 'right']
    }
  }
}`},
  {title:'Inside an expression',hint:'Open Compile and step through the nested expressions. Each anonymous gate gets a signal name.',input:[0,1],src:`{
  name: 'InlineXor',
  in: ['a', 'b'],
  out: 'out',
  arch: {
    out: {or: [
      {and: ['a', {not: 'b'}]},
      {and: [{not: 'a'}, 'b']}
    ]}
  }
}`},
  {title:'Half adder',hint:'Set both inputs high. The sum falls to zero while the carry goes high. Expand Xor to inspect its four NAND gates.',input:[1,1],src:`{
  name: 'HalfAdder',
  in: ['a', 'b'],
  out: ['sum', 'carry'],
  arch: {
    sum: {Xor: ['a', 'b']},
    carry: {and: ['a', 'b']}
  }
}`},
  {title:'SR latch',hint:'Start with S high to set Q. Lower S to hold it, then raise R to clear it. Both high is the forbidden input.',input:[0,1],src:`{
  name: 'SRLatch',
  in: ['r', 's'],
  out: ['q', 'notQ'],
  arch: {
    q: {nor: ['r', 'notQ']},
    notQ: {nor: ['s', 'q']}
  }
}`},
  {title:'Nine-valued logic',pack:'std_logic_1164',input:[0,'Z'],hint:'With B floating (Z), a low A forces AND low. Set A high and see which outputs become unknown.',src:`{
  name: 'LogicProbe',
  in: ['a', 'b'],
  out: ['both', 'either'],
  arch: {
    both: {and: ['a', 'b']},
    either: {or: ['a', 'b']}
  }
}`},
  {title:'Shared bus',pack:'std_logic_1164',input:[1,'Z'],hint:'Z releases a driver. Drive opposite strong values to see X, then try weak H against strong 0.',src:`{
  name: 'SharedBus',
  in: ['a', 'b'],
  out: 'bus',
  arch: {
    bus: {resolved: ['a', 'b']}
  }
}`},
  {title:'Inverter loop',input:[],mode:'propagate',hint:'A binary inverter driving itself never settles. Compare the repeated states with the trace evaluator’s retry limit.',src:`{
  name: 'Loop',
  in: [],
  out: 'out',
  arch: {
    out: {not: 'out'}
  }
}`},
  {title:'D flip-flop',input:[1],hint:'Press Edge to capture D. Change D while the clock is high. Q holds until the next rising edge. Open the NAND gates to follow both latches.',src:`{
  name: 'Capture',
  in: 'd',
  out: 'q',
  arch: {
    q: {dff: 'd'}
  }
}`},
  {title:'Register swap',input:[],seed:{a:1,b:0},hint:'The demo initializes A to 1 and B to 0. Press Cycle. Both DFFs sample the old values together, so the bits trade places. Step back to inspect the sample.',src:`{
  name: 'Swap',
  in: [],
  out: ['a', 'b'],
  arch: {
    a: {dff: 'b'},
    b: {dff: 'a'}
  }
}`},
  {title:'Clock divider',input:[],seed:{q:0},hint:'Press Run clock. The inverter feeds the opposite bit back to D. Q completes one period for every two clock cycles.',src:`{
  name: 'DivideByTwo',
  in: [],
  out: 'q',
  arch: {
    next: {not: 'q'},
    q: {dff: 'next'}
  }
}`},
  {title:'Loadable bit',input:[1,1],mode:'propagate',hint:'Press Cycle to store D. Turn Load off, change D and cycle again. The multiplexer now feeds Q back into the flip-flop.',src:`{
  name: 'Bit',
  in: ['d', 'load'],
  out: 'q',
  arch: {
    next: {mux: ['q','d','load']},
    q: {dff: 'next'}
  }
}`},
];
demos.push(...require('./arithmetic').examples);
demos.push({title:'Full adder',input:[1,1,0],mode:'propagate',
 hint:'Open first or second to follow the live HalfAdder. Switch architectures to compare the same inputs with a five-gate design.',
 src:`{
  name: 'FullAdder',
  in: ['a','b','cin'],
  out: ['sum','carry'],
  architecture: 'structural',
  architectures: {
    structural: {
      first: {HalfAdder: ['a','b']},
      second: {HalfAdder: [
        'first.sum','cin'
      ]},
      sum: 'second.sum',
      carry: {or: [
        'first.carry',
        'second.carry'
      ]}
    },
    compact: {
      pair: {xor: ['a','b']},
      sum: {xor: ['pair','cin']},
      carry: {or: [
        {and: ['a','b']},
        {and: ['pair','cin']}
      ]}
    }
  }
}`});
demos.push({title:'Hack CPU',mode:'propagate',input:[7,0,0],hint:'Step the clock to load 7 into A. The PC increments on a rising edge. Open Run CPU to execute programs on this chip.',
src:`{
  name: 'HackCPU',
  in: ['instruction[16]', 'inM[16]', 'reset'],
  out: ['a[16]', 'd[16]', 'pc[16]', 'outM[16]', 'writeM'],
  arch: {
    isC: 'instruction[15]',
    y: {mux: ['a', 'inM', 'instruction[12]']},
    alu: {HackALU: [
      'd', 'y',
      'instruction[11]', 'instruction[10]',
      'instruction[9]', 'instruction[8]',
      'instruction[7]', 'instruction[6]'
    ]},
    outM: 'alu.out',
    writeM: {and: ['isC', 'instruction[3]']},

    loadA: {or: [{not:'isC'}, 'instruction[5]']},
    dataA: {mux: ['instruction','alu.out','isC']},
    a: {Register16: ['dataA', 'loadA']},
    loadD: {and: ['isC', 'instruction[4]']},
    d: {Register16: ['alu.out', 'loadD']},

    neg: {and: ['alu.ng', 'instruction[2]']},
    zero: {and: ['alu.zr', 'instruction[1]']},
    positive: {nor: ['alu.ng','alu.zr']},
    pos: {and: ['positive','instruction[0]']},
    jump: {and: ['isC',
      {or:['neg',{or:['zero','pos']}]}
    ]},
    next: {inc: 'pc'},
    target: {mux: ['next','a','jump']},
    pc: {dff: {clear:['target','reset']}}
  }
}`});
module.exports={parse,demos};
