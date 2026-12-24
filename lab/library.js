'use strict';
const packs=require('../src/packs');
const {Silicon}=require('../src/silicon');
const {projectTruth,starter,defaults,resolve,dependencies,consumers,operators,truth,packageSource,snapshot,decode}=require('./project');
const $=id=>document.getElementById(id);
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const display=x=>x===-1?'1':x;
const tag=(name,origin)=>'<code>'+name+'</code><small>'+origin+'</small>';
const origin=(name,entries,pack)=>entries.has(name)?'Project':Object.hasOwn(operators,name)?'Compiler':Object.hasOwn(packs[pack].chips,name)?pack:'Local';
const link=(name,entries,pack,extra='')=>'<button class="definition" data-def="'+name+'">'+tag(name,origin(name,entries,pack))+extra+'</button>';
function links(model,entries,pack){
  const names=[...new Set(dependencies(model).map(d=>d.name))];
  return names.map(n=>link(n,entries,pack)).join('');
}
function go(name,entries,pack){
  return '<button class="goDef" data-def="'+name+'"><span>Go to definition</span>'+tag(name,origin(name,entries,pack))+'</button>';
}
function table(pack,name,selector=0){
  const {states,rows}=truth(pack,name,selector);
  const pair=rows[0].length>2;
  const headers=pair?['A ∖ B',...states]:name==='dff'?['D','Q after rising edge']:['Input','Output'];
  return '<table><thead><tr>'+headers.map(v=>'<th>'+display(v)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td class="logic'+display(v)+'">'+display(v)+'</td>':'<th>'+display(v)+'</th>').join('')+'</tr>').join('')+'</tbody></table>';
}
const titleFor=key=>({'project':'Project chips','package':'Logic packages','operator':'Bus operations'})[key];
const kind=(entries,name)=>entries.has(name)?'project':Object.hasOwn(operators,name)?'operator':'package';
function library(project,actions){
  const dialog=$('library'), detail=$('definition'), search=$('findChip');
  let current, history, editing, pack, group, owner, context;
  const entries=()=>project.entries;
  function message(text,bad=false){
    $('libraryNote').textContent=text;
    $('libraryNote').classList.toggle('warn',bad);
  }
  const saved=()=>project.storage?'Saved in this browser':'Session only · Export to keep changes';
  function menu(){
    const filter=search.value.toLowerCase().trim();
    const pkg=new Silicon(pack).library;
    const sets={project:[...entries().keys()],package:Object.keys(pkg),operator:Object.keys(operators)};
    $('shelf').value=group;
    $('browsePack').hidden=group!=='package'&&!filter;
    $('browsePack').value=pack;
    let html='';
    for(const k of Object.keys(sets)){
      if(!filter&&k!==group)continue;
      const names=sets[k].filter(n=>n.toLowerCase().includes(filter)||starter.get(n)?.title.toLowerCase().includes(filter)).sort((a,b)=>a.localeCompare(b));
      if(!names.length)continue;
      html+='<h3>'+titleFor(k)+' · '+names.length+'</h3>';
      html+=names.map(n=>{
        const note=k==='project'?(n===actions.active()?'In circuit':starter.has(n)?entries().get(n).src!==defaults.get(n).src?'Edited':'':'Custom'):
          k==='operator'?'Bus':pkg[n].edge?'Clocked':pkg[n].internal?'Composite':'Primitive';
        return '<button data-def="'+n+'" aria-pressed="'+(current===n)+'">'+tag(n,note)+'</button>';
      }).join('');
    }
    $('catalog').innerHTML=html||'<p>No matching chips</p>';
    $('catalog').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  }
  function tree(name,lib){
    let remaining=160;
    function walk(n,depth){
      if(remaining<=0||depth>40)return '';
      const deps=Object.hasOwn(operators,n)?operators[n].uses.map(name=>({name,id:'gate'})):
        n==='dff'?[{name:'nand',id:'10 gates'}]:dependencies(lib.library[n]);
      if(!deps.length)return '';
      const items=[];
      for(const dep of deps){
        if(--remaining<0){items.push('<li>Open a chip to see more.</li>');break;}
        const children=walk(dep.name,depth+1);
        const row=link(dep.name,entries(),pack,'<span>'+dep.id+'</span>');
        items.push('<li>'+(children?'<details '+(depth===0&&deps.length<=4?'open':'')+'><summary>'+row+'</summary>'+children+'</details>':row)+'</li>');
      }
      return '<ul>'+items.join('')+'</ul>';
    }
    return walk(name,0);
  }
  function select(name,nextPack=pack,push=true,localRoot=owner){
    if(push&&current)history.push({current,pack,owner});
    current=name;pack=nextPack;editing=false;
    const item=entries().get(name);
    if(item){
      owner=name;
      context=resolve(entries(),name,pack);
      try{context.lib.compile(name);}catch{
        pack=item.pack;context=resolve(entries(),name,pack);
      }
    }else{
      owner=localRoot;
      context=resolve(entries(),owner,pack);
    }
    const lib=context.lib, model=lib.library[name], local=context.owners.get(name);
    const op=Object.hasOwn(operators,name)?operators[name]:null;
    group=local?'project':kind(entries(),name);
    const definition=local?entries().get(local).parsed:null;
    const src=op?op.code:item?item.src:local?definition.sourceOf(definition.defs.find(d=>d.name===name)):packageSource(pack,name);
    const label=op?'Compiler · Bus operation':local?(item?'Project chip':'Local to '+local)+' · '+pack:
      pack+' · '+(model.edge?'Clocked primitive':model.internal?'Composite':'Primitive');
    const used=local&&!item?[local]:consumers(entries(),name);
    if(!local&&!op){
      for(const gate of Object.keys(packs[pack].chips)){
        if(dependencies(lib.library[gate]).some(d=>d.name===name))used.push(gate);
      }
      for(const [key,operator] of Object.entries(operators))if(operator.uses.includes(name))used.push(key);
    }
    const pins=op?op.args:model.in.map(k=>k+(model.widths?.[k]>1?'['+model.widths[k]+']':'')).join(', ');
    const outputs=op?'out':model.out.map(k=>k+(model.widths?.[k]>1?'['+model.widths[k]+']':'')).join(', ');
    const deps=tree(name,lib);
    const canRemove=item&&!starter.has(name)&&name!==actions.active()&&!actions.hasDraft(name)&&!used.length;
    const buttons=item?'<button id="editChip">Edit source</button><button class="primary" id="simulateChip">Open circuit</button>':'';
    const usage=used.length?'<h3>Used by</h3><div class="users">'+used.map(n=>'<button data-def="'+n+'">'+n+'</button>').join('')+'</div>':'';
    let truthHTML='';
    if(local){
      const t=projectTruth(lib,name);
      if(t)truthHTML='<h3>Binary truth table</h3><div id="matrix"><table><thead><tr>'+
        t.pins.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+
        t.rows.map(row=>'<tr>'+row.map(v=>'<td class="logic'+display(v)+'">'+display(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
    }else if(!op){
      const note=name==='dff'?'Q holds between rising edges. The source includes the alternate NAND implementation.':
        name==='resolved'?'Rows and columns represent two simultaneous drivers.':model.in.length>=2?'Rows give the first input and columns give the second.':'';
      const selector=name==='mux'?'<label>sel <select id="truthSel">'+(pack==='basic'?[0,-1]:[0,1,'U','X','Z','W','L','H','-']).map(x=>'<option value="'+x+'">'+display(x)+'</option>').join('')+'</select></label>':'';
      truthHTML='<h3>Truth table</h3><p>'+note+'</p>'+selector+'<div id="matrix">'+table(pack,name)+'</div>';
    }
    detail.innerHTML='<div class="defHead"><div><div class="origin">'+label+'</div><h2>'+name+'</h2></div>'+buttons+'</div>'+
      '<p class="pins">In &nbsp;'+(pins||'none')+' &nbsp;·&nbsp; Out &nbsp;'+outputs+'</p>'+
      (op?'<p>'+op.text+'</p>':'')+
      (deps?'<h3>Dependencies</h3><div class="tree">'+deps+'</div>':'')+
      '<h3>'+(op?'Gate equations':!local&&model.sim?'Simulation function':model?.edge?'Rising edge and NAND network':'Definition')+'</h3><pre>'+esc(src)+'</pre>'+
      truthHTML+usage+(canRemove?'<button id="removeChip">Delete chip</button>':'');
    $('libBack').disabled=!history.length;
    $('newChip').disabled=false;
    detail.scrollTop=0;
    menu();
    message(saved(),!project.storage);
    if($('simulateChip'))$('simulateChip').onclick=()=>{
      if(!actions.open(name,pack))return;
      dialog.close();
    };
    if($('editChip'))$('editChip').onclick=()=>edit(name);
    if($('removeChip'))$('removeChip').onclick=()=>{
      if(!confirm('Delete '+name+' from this project?'))return;
      try{project.remove(name);actions.refresh();history=[];select(actions.active(),actions.pack(),false);}
      catch(e){message(e.message,true);}
    };
    if($('truthSel'))$('truthSel').onchange=e=>{
      const v=e.target.value;
      $('matrix').innerHTML=table(pack,name,isNaN(Number(v))?v:Number(v));
    };
  }
  function edit(name){
    const item=entries().get(name);
    if(item&&actions.hasDraft(name))return message('Compile or restore your draft in Source before editing this chip here.',true);
    const initial=item?.src||"{\n  name: 'MyChip',\n  in: ['a', 'b'],\n  out: 'out',\n  arch: {\n    out: {Xor: ['a', 'b']}\n  }\n}";
    const used=name?consumers(entries(),name):[];
    detail.innerHTML='<h2>'+(name?'Edit '+name:'New chip')+'</h2><p>'+(used.length?'Shared with '+used.join(', ')+'. ':'')+'Saving validates all project circuits and resets any affected simulation.</p>'+
      '<label>Logic package <select id="editPack"><option>basic</option><option>std_logic_1164</option></select></label>'+
      '<textarea id="chipSource" aria-label="Chip source" spellcheck="false"></textarea>'+
      '<div class="editButtons"><button id="cancelEdit">Cancel</button><button id="saveChip" class="primary">Save chip</button></div>';
    $('chipSource').value=initial;$('editPack').value=item?.pack||pack;
    editing={initial,pack:$('editPack').value};
    $('chipSource').focus();
    if(!name)$('chipSource').setSelectionRange(initial.indexOf('MyChip'),initial.indexOf('MyChip')+6);
    $('newChip').disabled=true;$('libBack').disabled=true;
    message('Use exact chip names. Xor is a project chip and xor belongs to the logic package.');
    $('cancelEdit').onclick=()=>select(current,pack,false);
    $('saveChip').onclick=()=>{
      try{
        const plan=project.prepare($('chipSource').value,$('editPack').value,name);
        actions.save(plan);
        select(plan.item.name,plan.item.pack,!name);
        message(plan.item.name+' · '+saved(),!project.storage);
      }catch(e){message(e.message,true);}
    };
  }
  function leave(){
    return !editing||($('chipSource').value===editing.initial&&$('editPack').value===editing.pack)||confirm('Discard the changes in the chip editor?');
  }
  dialog.addEventListener('cancel',e=>{if(!leave())e.preventDefault();});
  $('closeLibrary').onclick=()=>{if(leave())dialog.close();};
  $('newChip').onclick=()=>edit(null);
  $('libBack').onclick=()=>{
    const page=history.pop();
    if(page){search.value='';select(page.current,page.pack,false,page.owner);}
  };
  $('shelf').onchange=e=>{group=e.target.value;search.value='';menu();};
  $('browsePack').onchange=e=>{
    if(!leave()){e.target.value=pack;return;}
    const next=e.target.value, pk=new Silicon(next);
    select(pk.library[current]?current:'xor',next);
  };
  search.oninput=menu;
  dialog.addEventListener('click',e=>{
    const b=e.target.closest('[data-def]');
    if(!b)return;
    e.preventDefault();
    if(leave()){search.value='';select(b.dataset.def);}
  });
  $('exportProject').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([snapshot(entries())],{type:'application/json'}));
    a.download='silicon-project.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  $('importProject').onclick=()=>{if(leave())$('projectFile').click();};
  $('projectFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    try{
      if(file.size>2000000)throw Error('Choose a project under 2 MB.');
      const next=decode(await file.text());
      if(!confirm('Replace this browser’s project and drafts with '+next.size+' chips? Export first to keep a copy.'))return;
      project.commit(next);actions.imported();history=[];search.value='';
      select(actions.active(),actions.pack(),false);message('Project imported · '+saved());
    }catch(err){message(err.message,true);}
  };
  return (name=actions.active())=>{
    actions.stop();history=[];search.value='';owner=actions.active();
    dialog.showModal();
    select(actions.active(),actions.pack(),false);
    if(name!==actions.active())select(name);
    $('closeLibrary').focus();
  };
}
module.exports={library,links,go};
