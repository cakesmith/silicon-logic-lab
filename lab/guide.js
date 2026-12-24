'use strict';

const {Silicon}=require('../src/silicon');
const {settlePlan}=require('../src/schedule');

// Start each comparison at the same stable input. Keep the guide isolated
// from the user's library, clock, inputs, drafts and replay position.
function compareNor(high) {
  const chip=new Silicon('basic').instantiate('nor');
  const before={a:high?0:-1,b:0}, after={a:high?-1:0,b:0};
  chip.run(before,'propagate');
  const rounds=chip.run(after,'propagate');
  chip.run(before,'trace');
  const trace=chip.run(after,'trace');
  const one=settlePlan(chip).run(after);
  return {rounds,trace,one};
}

function guide($){
  const modal=$('guide'), body=modal.querySelector('.guideBody');
  const menu=modal.querySelectorAll('nav button');
  function show(page){
    for(const button of menu){
      const id=button.getAttribute('aria-controls'),active=id===page;
      button.setAttribute('aria-pressed',String(active));
      $(id).hidden=!active;
    }
    body.scrollTop=0;
  }
  for(const button of menu)button.onclick=()=>show(button.getAttribute('aria-controls'));
  for(const button of modal.querySelectorAll('[data-page]'))button.onclick=()=>{
    show(button.dataset.page);
    body.focus({preventScroll:true});
  };
  const bit=value=>value===-1?1:value;
  function display(high){
    const {rounds,trace,one}=compareNor(high);
    $('norInputs').textContent='a changed from '+Number(!high)+' to '+Number(high)+', b = 0';
    $('norToggle').textContent='Set a to '+Number(!high);
    $('norToggle').onclick=()=>display(!high);
    $('norRounds').replaceChildren(...rounds.frames.map(({values,ids},i)=>{
      const tr=document.createElement('tr');
      const th=document.createElement('th');
      th.scope='row';
      th.textContent=i?'Round '+i+(ids.length?'':' · stable'):'Before change';
      tr.append(th);
      for(const signal of ['x','out']){
        const td=document.createElement('td');
        td.textContent=bit(values[signal]);
        if(ids.includes(signal))td.className='norChanged';
        tr.append(td);
      }
      return tr;
    }));
    $('norResult').textContent='Trace gives '+bit(trace.result)+', Propagate gives '+bit(rounds.result)+' and Settle gives '+bit(one.result)+'.';
  }
  display(true);
  $('help').onclick=()=>modal.showModal();
}
module.exports={guide,compareNor};
