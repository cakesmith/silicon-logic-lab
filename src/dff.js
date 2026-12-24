'use strict';

// A positive-edge DFF, realized as two cross-coupled NAND latches.
// The simulator closes the first latch before opening the second. No wire
// delays are inferred. Both the diagram and evaluator consume these nets.
const gates = Object.freeze({
  nd:['d','d'], nc:['clk','clk'],
  ms:['d','nc'], mr:['nd','nc'],
  m:['ms','mb'], mb:['mr','m'],
  ss:['m','clk'], sr:['mb','clk'],
  q:['ss','qb'], qb:['sr','q']
});
for(const pins of Object.values(gates))Object.freeze(pins);
function latchPair(pack) {
  const one=pack.before?1:-1;
  function nand(a,b) {
    if(!pack.before)return pack.chips.nand.sim(a,b);
    const and=pack.chips.and.sim(...pack.before(a,b));
    return pack.after(pack.chips.not.sim(and));
  }
  function seed(value) {
    const inverse=nand(value,value);
    return {m:value,mb:inverse,q:value,qb:inverse};
  }
  function settle(last,d,high) {
    const v={...last,d,clk:high?one:0};
    function calc(key){return nand(...gates[key].map(id=>v[id]));}
    function drive(...keys){for(const key of keys)v[key]=calc(key);}
    function latch(q,b) {
      // Simultaneous updates. A driven latch leaves an unknown state in
      // at most two rounds for binary inputs. Indeterminate data can taint
      // both sides. The transparent stage must not retain stale unknowns.
      const [s]=gates[q], [r]=gates[b];
      if (v[s]!==one || v[r]!==one) {
        v[q]=v[b]=pack.before?'X':0;
      }
      for(let i=0;i<5;i++) {
        const next=calc(q), inv=calc(b);
        if(next===v[q] && inv===v[b])return;
        v[q]=next;v[b]=inv;
      }
      throw Error('NAND latch did not settle.');
    }
    drive('nd','nc','ms','mr');
    latch('m','mb');
    drive('ss','sr');
    latch('q','qb');
    return v;
  }
  return {seed,settle,nand};
}

// The behavioral implementation samples independently of the gate network.
function capture(data,pack) {
  if (!pack.before)return data|0;
  if (data==='U')return 'U';
  if (data===1||data==='H')return 1;
  if (data===0||data==='L')return 0;
  return 'X';
}
module.exports={gates,latchPair,capture};
