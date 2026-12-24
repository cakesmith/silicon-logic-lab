const fs=require('node:fs');
const read=path=>fs.readFileSync(path,'utf8');
const modules=['src/words','src/dff','src/packs','src/compiler','src/simulator','src/silicon','lab/arithmetic','lab/source','lab/view','lab/word-view','lab/dff-view','lab/project','lab/library','src/schedule','lab/cpu','lab/cpu-view','lab/hierarchy','lab/guide','lab/app'];
const code=modules.map(id=>{
  const body=read(id+'.js').replace(/require\('([^']+)'\)/g,(_,p)=>"require('"+require('path').posix.join(id.split('/')[0],p)+"')");
  return "'"+id+"':function(module,require){\n"+body+"\n}";
});
fs.mkdirSync('dist',{recursive:true});
for(const file of ['index.html','lab.css'])fs.copyFileSync('lab/'+file,'dist/'+file);
fs.writeFileSync('dist/bundle.js',"(function(modules){const cache={};function require(id){if(!cache[id]){const module=cache[id]={exports:{}};modules[id](module,require);}return cache[id].exports;}require('lab/app');})({\n"+code.join(',\n')+"\n});");
