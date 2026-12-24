'use strict';
const {bit,high,color,txt,schematic}=require('./view');
const {format}=require('../src/words');
const {controls,operations}=require('./arithmetic');
const mint='#65ebc2',violet='#c3a6ff',light='#cdd9ec',muted='#9dadc5';
const isWord=v=>typeof v==='string'&&v.length>1;
const display=v=>isWord(v)?format(v).hex:bit(v);
function wordPort(key,width,value,input) {
  const s=value??'·'.repeat(width);
  const info=value?format(s):{hex:'—',label:'Compiling'};
  const field=input?'<input autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Value of '+key+'" data-word="'+key+'" value="'+(info.hex.includes('?')?s:'0x'+info.hex)+'" title="Decimal, 0x hex or 0b binary. Press Enter to apply.">':
    '<b class="wordHex">'+(value?'0x':'')+info.hex+'</b>';
  const digits=[...s].map((b,i)=>{
    const idx=width-1-i;
    const tag=input?'button':'span';
    return '<'+tag+' style="color:'+color(b)+'" data-bit="'+idx+'" data-bus="'+key+'" title="'+key+'['+idx+']" aria-label="'+key+' bit '+idx+' is '+b+'">'+b+'</'+tag+'>';
  }).join('');
  return '<div class="port"><div class="row"><code>'+key+'<small> ['+width+']</small></code>'+field+'</div><div class="digits" style="--cols:'+Math.min(16,width)+'">'+digits+'</div><div class="wordInfo">'+info.label+'</div></div>';
}
function controlsHTML(inputs){
  const code=controls.map(k=>bit(inputs[k])).join('');
  return '<label class="preset">Operation<select id="operation" aria-label="ALU operation">'+
    (operations.some(o=>o[0]===code)?'':'<option disabled selected>Custom</option>')+
    operations.map(([bits,name])=>'<option value="'+bits+'" '+(bits===code?'selected':'')+'>'+name+'</option>').join('')+
    '</select></label><div class="ctrls">'+controls.map((k,i)=>'<button aria-label="Toggle '+k+'" aria-pressed="'+high(inputs[k])+'" title="'+
    ['Zero x','Invert x','Zero y','Invert y','Select ADD or AND','Invert output'][i]+'" data-pin="'+k+'">'+k+'<b>'+bit(inputs[k])+'</b></button>').join('')+'</div>';
}
function viewport(w,h,view,markup){
  const x=w/view.z,y=h/view.z;
  return {box:[(w-x)/2+view.x,(h-y)/2+view.y,x,y].join(' '),markup};
}
const button=(id,body,extra='')=>'<g tabindex="0" role="button" aria-label="Inspect '+id+'" data-id="'+id+'" '+extra+'>'+body+'</g>';
function box(x,y,w,h,fill,stroke,r=7){
  return '<rect class="shape" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="1.5"/>';
}
function bitsRow(id,value,x,y,step,lane,input=false){
  if(!isWord(value))return '';
  return [...value].map((v,i)=>{
    const k=value.length-1-i, px=x+step*i;
    return button(id,box(px,y,step-4,32,k===lane?'#392c53':high(v)?'#123936':'#192535',k===lane?violet:high(v)?'#336f66':'#354359',4)+
      txt(px+(step-4)/2,y+22,v,color(v),16),'data-lane="'+k+'" '+(input?'data-type="in"':''));
  }).join('');
}
function aluView(g,v,active,selected,view,lane,show) {
  let wires='',parts='';
  function wire(id,d,to) {
    if(!show.has(id)||!show.has(to))return;
    wires+='<path d="'+d+'" fill="none" stroke="#0d121b" stroke-width="8"/><path d="'+d+'" fill="none" stroke="'+(active.includes(id)?mint:selected===id?violet:'#627991')+'" stroke-width="3" stroke-linejoin="round"/>';
  }
  function block(id,x,y,label,control) {
    if(!show.has(id))return;
    const chosen=selected===id,tone=chosen?violet:active.includes(id)?mint:'#4c617d';
    const body=box(x-44,y-34,88,68,chosen?'#29233f':'#162130',tone,8)+
      txt(x,y-10,label,chosen?violet:light,15)+txt(x,y+17,display(v[id]),mint,19);
    parts+=button(id,body);
    if(control)parts+=button(control,'<path d="M'+x+' '+(y-34)+' v-11" stroke="'+color(v[control])+'" stroke-width="2"/>'+
      box(x-29,y-69,58,24,'#121d28',high(v[control])?mint:'#495870',5)+txt(x,y-52,control+' '+bit(v[control]),high(v[control])?mint:light,14),'data-type="in"');
  }
  for(const [row,k,out,z,n] of [[105,'x','a','zx','nx'],[268,'y','b','zy','ny']]) {
    const zero=k+'0';
    block(k,54,row,k+' [16]');block(zero,177,row,'CLEAR',z);block(out,300,row,'FLIP',n);
    wire(k,'M98 '+row+' H133',zero);wire(zero,'M221 '+row+' H256',out);
  }
  wire('a','M344 105 H366 V128 H405','sum');
  wire('a','M344 105 H366 V221 H405','both');
  wire('b','M344 268 H385 V245 H405','both');
  wire('b','M344 268 H385 V152 H405','sum');
  block('sum',449,140,'ADD');block('both',449,233,'AND');
  wire('sum','M493 140 H512 V174 H536','raw');
  wire('both','M493 233 H512 V199 H536','raw');
  block('raw',580,186,'MUX','f');wire('raw','M624 186 H671','out');
  block('out',715,186,'OUT','no');
  for(const [k,x] of [['zr',613],['ng',716]]){
    wire('out','M715 220 V250 H'+x+' V271',k);
    if(show.has(k))parts+=button(k,box(x-43,271,86,34,'#162130',selected===k?violet:'#4c617d')+txt(x,294,k+' '+bit(v[k]),high(v[k])?mint:light,17));
  }
  const id=isWord(v[selected])?selected:'out';
  if(isWord(v[id])) {
    parts+=txt(18,352,id+' [15:0]',light,16,'start')+txt(760,352,format(v[id]).label,muted,16,'end');
    parts+=bitsRow(id,v[id],18,366,47,lane);
    for(let i=0;i<16;i++)parts+=txt(39+i*47,417,15-i,muted,13);
  }
  return viewport(779,434,view,wires+parts);
}
function busView(g,v,active,selected,view,lane,show){
  const w=g.words.widths,n=Math.max(...Object.values(w)),step=Math.min(44,485/n);
  const cells=g.words.blocks;
  let y=62,s='';
  const entries=[...g.inputs.map(id=>({id,fn:'input',args:[]})),...cells];
  for(let i=0;i<n;i++)s+=txt(162+(i+.5)*step-2,39,n-i-1,muted,14);
  function row(id,label,digits,kind,sub=''){
    const chosen=selected===id;
    if(chosen||active.includes(id))s+=box(7,y-11,748,sub?77:54,chosen?'#241f38':'#122729',chosen?'#664f94':'#28564e',8);
    s+=button(id,txt(24,y+12,id,chosen?violet:light,18,'start')+txt(24,y+33,label,muted,14,'start')+
      (sub?txt(163,y+55,sub,muted,15,'start'):''));
    if(isWord(digits)){
      s+=bitsRow(id,digits,162+(n-digits.length)*step,y,step,lane,kind==='input');
      s+=txt(739,y+22,display(digits),mint,17,'end');
    }else{
      s+=button(id,box(163,y,47,32,'#162738','#4c617d')+txt(187,y+22,bit(digits),color(digits),17),kind==='input'?'data-type="in"':'');
    }
    y+=sub?89:compact?57:65;
  }
  const compact=entries.length>8;
  for(const {id,fn,args} of entries){
    if(!show.has(id))continue;
    if(fn==='add'&&v[id]){
      const carry=Array.from({length:w[id]},(_,i)=>i?bit(v[id+'['+(i-1)+'].carry']):'0').reverse().join('');
      row(id,'CARRY IN',carry,'carry');
    }
    const sub=fn==='input'||compact?'':fn.toUpperCase()+'('+args.join(', ')+')';
    row(id,fn==='input'?'INPUT':fn==='dff'?'> DFF · CLK':compact?fn.toUpperCase():g.outputs.includes(id)?'OUTPUT':'INTERNAL',v[id],fn,sub);
  }
  return viewport(765,Math.max(y+8,250),view,s);
}

// Select a slice of the real flattened graph. Wires entering the slice
// (including the preceding carry) are the boundary ports of this view.
function slice(g,id,index){
  const root=g.words.lanes[id]?.[index]??id;
  const nodes=g.nodes.filter(n=>n.origin===id&&(n.id===root||n.id.startsWith(root+'.')));
  const names=new Set(nodes.map(n=>n.id));
  const external=[...new Set(nodes.flatMap(n=>n.args).filter(arg=>!names.has(arg)))];
  const outputs=[root];
  if(names.has(root+'.carry'))outputs.push(root+'.carry');
  const short=k=>k.startsWith(root+'.')&&!external.includes(k.slice(root.length+1))?k.slice(root.length+1):k;
  const cells=nodes.map(n=>({...n,id:short(n.id),args:n.args.map(short)}));
  return {cells,inputs:external,outputs:outputs.map(short),nodes,short};
}
function sliceView(g,id,index,v,active,focused,view) {
  const part=slice(g,id,index);
  const values={...v};
  for(const n of part.nodes)values[part.short(n.id)]=v[n.id];
  const show=new Set([...part.inputs,...part.cells.map(c=>c.id)]);
  const result=schematic(part,part.cells,values,active.map(part.short),focused,false,view,show);
  result.markup=result.markup.replaceAll('aria-label="Change ','aria-label="Inspect input ');
  return result;
}
module.exports={wordPort,controlsHTML,display,aluView,busView,sliceView,slice,isWord};
