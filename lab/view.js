'use strict';
const mono="Consolas, 'Liberation Mono', monospace";
const mint='#62ebc1', low='#8094b2', amber='#ffba77', purple='#c5a2ff';
const high=v=>[-1,1,'1','H'].includes(v);
const color=v=>high(v)?mint:[0,'0','L'].includes(v)?low:amber;
const bit=v=>v===-1?'1':String(v??'·');
const txt=(x,y,s,fill='#dedfed',size=15,align='middle')=>
  `<text x="${x}" y="${y}" text-anchor="${align}" font-family="${mono}" font-size="${size}" fill="${fill}">${s}</text>`;
function symbol(fn,stroke,fill) {
  if(fn==='dff')return '<g stroke="'+stroke+'" fill="'+fill+'" class="shape" stroke-width="2"><rect x="-30" y="-25" height="50" width="58" rx="3"/><path d="M-30 8 l9 6 -9 6 M28 0 H35" stroke-width="2.5" fill="none"/></g>';
  const invert=['nand','nor','not','xnor'].includes(fn);
  const body=fn==='not'?'M-30 -25 L20 0 L-30 25 Z':
    ['and','nand'].includes(fn)?'M-30 -23 H-2 A23 23 0 0 1 -2 23 H-30 Z':
    ['or','xor','nor','xnor'].includes(fn)?'M-33 -23 Q5 -23 21 0 Q5 23 -33 23 Q-17 0 -33 -23 Z':
    'M-30 -23 H25 V23 H-30 Z';
  return `<g stroke="${stroke}" fill="${fill}" stroke-width="2" class="shape">
    <path d="${body}"/>${invert?'<circle cx="26" cy="0" r="5"/>':''}
    ${fn==='xor'||fn==='xnor'?'<path d="M-39 -23 Q-23 0 -39 23" fill="none"/>':''}
    <path d="M${invert?31:21} 0 H35"/></g>`;
}

function schematic(g, cells, values, current, selected, compiling, view, show) {
  const cellMap=new Map(cells.map(c=>[c.id,c]));
  const levels=new Map(), visiting=new Set();
  function depth(id) {
    if (!cellMap.has(id) || visiting.has(id)) return 0;
    if (levels.has(id)) return levels.get(id);
    visiting.add(id);
    const level=1+Math.max(0,...cellMap.get(id).args.map(depth));
    visiting.delete(id); levels.set(id,level);
    return level;
  }
  cells.forEach(c=>depth(c.id));
  const last=Math.max(1,...levels.values())+1;
  const columns=Array.from({length:last+1},()=>[]);
  columns[0]=[...g.inputs];
  cells.forEach(c=>columns[levels.get(c.id)].push(c.id));
  columns[last]=g.outputs.map(k=>'@'+k);
  const height=Math.max(360,Math.max(...columns.map(c=>c.length))*124+95);
  const width=last*151+124;
  const pos=new Map();
  columns.forEach((list,i)=>list.forEach((id,j)=>{
    const spacing=(height-110)/list.length;
    pos.set(id,{x:62+i*151,y:55+spacing*(j+0.5)});
  }));
  const ink=id=>compiling?'#879cb6':color(values[id]);
  const shown=id=>compiling? '':bit(values[id]);
  let wires='',gates='';
  const routes=new Map(), rails=[new Map(),new Map()];
  function bypass(id,bottom) {
    const lanes=rails[+bottom];
    if(!lanes.has(id))lanes.set(id,46-12*lanes.size);
    return bottom?height-lanes.get(id):lanes.get(id);
  }
  function line(id,to,i,total,output=false) {
    const from=pos.get(id), dest=pos.get(to);
    if (!from || !dest) return;
    const x=from.x+(cellMap.has(id)?35:26), y=from.y;
    const end=dest.x-(output?26:30), target=dest.y+(i-(total-1)/2)*Math.min(23,36/Math.max(1,total-1));
    const dx=end-x;
    let d='M'+x+' '+y;
    const lane=columns[(from.x-62)/151].indexOf(id);
    const tap=x+19+(lane%3)*10;
    if (dx<0 || dx>150) {
      const rail=bypass(id,dx<0?dest.y>=y:y>=height/2);
      d+=' H'+tap+' V'+rail+' H'+(end-16-i*8)+' V'+target;
    } else {
      d+=' H'+(x+dx*(.43+(lane%3)*.13))+' V'+target;
    }
    d+=' H'+(end+(output?0:5));
    if(!routes.has(id))routes.set(id,[]);
    routes.get(id).push({d,x,y,bend:dx<0||dx>150?tap:x+dx*(.43+(lane%3)*.13)});
  }
  for(const c of cells) {
    if (!show.has(c.id)) continue;
    c.args.forEach((arg,i)=>{if(show.has(arg))line(arg,c.id,i,c.args.length);});
    const {x,y}=pos.get(c.id), focus=selected===c.id, hot=current.includes(c.id);
    const stroke=focus?purple:hot?mint:'#bdcce2';
    gates+=`<g transform="translate(${x} ${y})" data-id="${c.id}" tabindex="0" role="button" aria-label="Inspect ${c.id} ${c.fn}">
      <rect x="-55" y="-50" width="110" height="100" rx="10" fill="${focus?'#b891ff10':'transparent'}" stroke="${focus?'#ac8ae285':'none'}" stroke-dasharray="4 4"/>
      ${txt(0,-32,c.id,focus?purple:'#d4dded',Math.max(10,Math.min(16,158/c.id.length)))}
      ${symbol(c.fn,stroke,focus?'#322947':hot?'#183d39':'#1c2738')}
      ${txt(-5,5,shown(c.id),ink(c.id),16)}
      ${txt(0,42,c.clock?'DFF · CLK':c.fn.toUpperCase(),'#aebed3',14)}</g>`;
  }
  for(const id of [...g.inputs,...g.outputs.map(o=>'@'+o)]) {
    const out=id.startsWith('@'), key=out?id.slice(1):id;
    if (out && show.has(key)) line(key,id,0,1,true);
    const {x,y}=pos.get(id), tone=ink(key);
    gates+=`<g transform="translate(${x} ${y})" data-id="${key}" data-type="${out?'out':'in'}" role="button" tabindex="0" aria-label="${out?'Inspect':'Change'} ${key}">
      ${txt(0,-29,key,'#dde9f7',16)}
      <rect x="-26" y="-18" width="52" height="36" rx="${out?18:7}" fill="${tone}20" stroke="${tone}" stroke-width="2" class="shape"/>
      ${txt(0,6,shown(key)|| (out?'OUT':'IN'),tone,17)}</g>`;
  }
  for(const [id,paths] of routes) {
    const d=paths.map(p=>p.d).join(' ');
    const tone=ink(id);
    wires+='<path d="'+d+'" stroke="#0d121b" stroke-width="6" fill="none"/>'+
      '<path d="'+d+'" stroke="'+tone+'" stroke-width="'+(current.includes(id)?3:2.2)+'" fill="none" stroke-linejoin="round"/>';
    if(paths.length>1) {
      const tap=Math.min(...paths.map(p=>p.bend));
      wires+='<circle cx="'+tap+'" cy="'+paths[0].y+'" r="4" fill="'+tone+'"/>';
    }
  }
  const w=width/view.z,h=height/view.z;
  return {box:[(width-w)/2+view.x,(height-h)/2+view.y,w,h].join(' '), markup:wires+gates};
}

function wave(ids,frames,cursor,width=640) {
  const h=30+ids.length*26, pad=101;
  const bus=ids.some(id=>typeof frames[0]?.values[id]==='string'&&frames[0].values[id].length>1);
  const step=Math.max(bus?78:38,(width-pad)/frames.length), w=pad+frames.length*step;
  let plot='',labels='';
  ids.forEach((id,i)=>{
    const y=31+i*26;
    labels+=txt(12,y+13,id==='@clk'?'CLK':id,'#becde2',Math.min(14,132/id.length),'start');
    let prev;
    frames.forEach((frame,j)=>{
      const x=pad+j*step,v=frame.values[id], level=y+(high(v)?2:color(v)===low?17:10);
      if(typeof v==='string'&&v.length>1) {
        const hex=require('../src/words').format(v).hex;
        plot+='<path d="M'+x+' '+(y+10)+' l5 -9 h'+(step-10)+' l5 9 -5 9 h-'+(step-10)+' Z" fill="#172c31" stroke="#47877b"/>'+txt(x+step/2,y+15,hex,mint,hex.length>6?12:14);
        return;
      }
      plot+=`<path d="M${x} ${prev??level} V${level} h${step}" fill="none" stroke="${color(v)}" stroke-width="1.8"/>`;
      if (color(v)===amber || typeof v==='string') plot+=txt(x+step/2,y+14,bit(v),color(v),13);
      prev=level;
    });
  });
  frames.forEach((frame,j)=>{
    const x=pad+j*step;
    plot+=`<g data-frame="${j}" tabindex="0" role="button" aria-label="Step ${j}">
      <path d="M${x} 0 V${h}" stroke="#35404e" stroke-dasharray="3 3"/>
      ${txt(x+step/2,18,j,j===cursor?mint:'#9aaac1',13)}
      <rect x="${x}" width="${step}" height="${h}" fill="${j===cursor?'#62ebc118':'transparent'}"/>
      ${j===cursor?'<path d="M'+x+' 0 V'+h+'" stroke="'+mint+'" stroke-width="2"/>':''}</g>`;
  });
  return `<div style="width:${w}px;height:${h}px;position:relative"><svg width="${w}" height="${h}" style="position:absolute;inset:0">${plot}</svg><svg aria-hidden="true" width="${pad}" height="${h}" style="position:sticky;left:0;background:#101620;pointer-events:none">${labels}</svg></div>`;
}
module.exports={schematic,wave,bit,color,high,symbol,txt};
