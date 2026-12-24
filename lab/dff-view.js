'use strict';
const {gates}=require('../src/dff');
const {bit,color,symbol,txt}=require('./view');

function inside(data,selected,view) {
  const positions={nd:[132,258],nc:[132,335],ms:[260,120],mr:[260,246],
    m:[404,120],mb:[404,246],ss:[578,120],sr:[578,246],q:[722,120],qb:[722,246]};
  const names={ms:'Set₁',mr:'Reset₁',ss:'Set₂',sr:'Reset₂',m:'M',mb:'M̅',nd:'D̅',nc:'CLK̅',q:'Q',qb:'Q̅'};
  let markup='';
  function path(id,d,dots=[]) {
    const tone=color(data[id]);
    markup+='<path d="'+d+'" stroke="#0d121b" stroke-width="6" fill="none"/>'+
      '<path d="'+d+'" stroke="'+tone+'" stroke-width="2.2" fill="none" stroke-linejoin="round"/>';
    for(const [x,y] of dots)markup+='<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+tone+'"/>';
  }
  for(const [x,label,open] of [[184,'First latch',!data.clk],[502,'Second latch',!!data.clk]]) {
    markup+='<rect x="'+x+'" y="46" width="303" height="259" rx="14" stroke="'+(open?'#3b8575':'#394457')+'" fill="'+(open?'#12292a':'#141d2a')+'"/>'+
      txt(x+152,30,label+' · '+(open?'open':'holding'),open?'#62ebc1':'#b3c0d8',18);
  }
  path('d','M62 108 H230 M80 108 V270 H102 M80 246 H102',[[80,108],[80,246]]);
  path('clk','M62 335 H79 V323 H102 M79 335 V380 H518 V132 H548 M79 347 H102 M518 234 H548',[[79,335],[79,347],[518,234]]);
  path('nd','M167 258 H230');
  path('nc','M167 335 H200 V132 H230 M200 234 H230',[[200,234]]);
  for(const [offset,s,r,q,qb] of [[0,'ms','mr','m','mb'],[318,'ss','sr','q','qb']]){
    markup+='<g transform="translate('+offset+' 0)">';
    path(s,'M295 120 H314 V108 H374');
    path(r,'M295 246 H314 V258 H374');
    path(q,'M439 120 H460 V170 H355 V234 H374 M460 120 H478',[[460,120]]);
    path(qb,'M439 246 H475 V197 H334 V132 H374',offset?[]:[[475,246]]);
    markup+='</g>';
  }
  path('m','M478 120 H494 V108 H548');
  path('mb','M475 246 H494 V258 H548');
  path('q','M796 120 H807');
  for(const [key,x,y] of [['d',36,108],['clk',36,335],['q',833,120]]) {
    markup+='<rect x="'+(x-25)+'" y="'+(y-18)+'" width="50" height="36" rx="7" stroke="'+color(data[key])+'" fill="#121b27"/>'+
      txt(x,y-30,key.toUpperCase(),'#d5e0ef',17)+txt(x,y+6,bit(data[key]),color(data[key]),19);
  }
  for(const [id,[x,y]] of Object.entries(positions)){
    const focus=selected===id;
    markup+='<g transform="translate('+x+' '+y+')" role="button" tabindex="0" data-id="'+id+'" aria-label="Inspect NAND '+id+'">'+
      '<title>NAND('+gates[id].join(', ')+')</title>'+
      symbol('nand',focus?'#c3a6ff':'#b5c7de',focus?'#392956':'#1b2a3b')+
      txt(-5,6,bit(data[id]),color(data[id]),18)+txt(0,-33,names[id],focus?'#c3a6ff':'#e1e8f4',17)+'</g>';
  }
  const w=870/view.z,h=408/view.z;
  return {box:[(870-w)/2+view.x,(408-h)/2+view.y,w,h].join(' '),markup};
}
module.exports=inside;
