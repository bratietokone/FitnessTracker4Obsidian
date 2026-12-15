'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const source=esbuild.buildSync({entryPoints:['src/domain/exercise-library.ts'],bundle:true,write:false,format:'cjs',platform:'node',target:'node22',external:['obsidian']}).outputFiles[0].text;
const loaded=new Module('exercise-library-test',module);loaded.paths=Module._nodeModulePaths(process.cwd());
const original=Module._load;
Module._load=function(request,parent,isMain){if(request==='obsidian')return {};return original.call(this,request,parent,isMain);};
try{loaded._compile(source,'exercise-library-test');}finally{Module._load=original;}
const {exercisePrograms,filterLibrary,libraryOptions}=loaded.exports;
test('usage is distinct by program and stable ID, filters are free-form and search is limited to titles and aliases',()=>{
  const program={id:'p',days:[{blocks:[{exercises:[{id:'one',exerciseId:'SHARED'},{id:'two',exerciseId:'shared'}]}]}]};
  const usage=exercisePrograms([program]);
  assert.deepEqual(usage.get('shared'),[program]);
  const card={id:'shared',title:'Zebra',aliases:['Редкое имя'],category:'Custom',primaryMuscles:['Chest'],secondaryMuscles:['Arms'],equipment:['Band'],body:'Unique technique'};
  const a={exercise:card,created:1,modified:3,programs:[program]};
  const b={exercise:{...card,id:'other',title:'Alpha',aliases:[],category:'Other',primaryMuscles:[],secondaryMuscles:[],equipment:[],body:''},created:2,modified:1,programs:[]};
  const items=[a,b],filters={query:'',category:'',muscle:'',equipment:'',sort:'title'};
  assert.deepEqual(libraryOptions(items,'en'),{category:['Custom','Other'],muscle:['Arms','Chest'],equipment:['Band']});
  assert.deepEqual(filterLibrary(items,filters,'en'),[b,a]);
  for(const sort of ['modified','usage'])assert.deepEqual(filterLibrary(items,{...filters,sort},'en'),[a,b]);
  assert.deepEqual(filterLibrary(items,{...filters,sort:'added'},'en'),[b,a]);
  assert.deepEqual(filterLibrary(items,{...filters,query:'РЕДКОЕ имя',muscle:'Arms',equipment:'Band'},'en'),[a]);
  assert.deepEqual(filterLibrary(items,{...filters,category:'Other',muscle:'Arms'},'en'),[]);
  assert.deepEqual(filterLibrary(items,{...filters,query:'zEbRa'},'en'),[a]);
  for(const query of ['Unique technique','Custom','Chest','Arms','Band','РЕДКОЕ technique'])assert.deepEqual(filterLibrary(items,{...filters,query},'en'),[],query);
  assert.deepEqual(filterLibrary(items,{...filters,category:'Custom',muscle:'Arms',equipment:'Band'},'en'),[a]);
});
