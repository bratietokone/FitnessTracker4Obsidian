'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const code=esbuild.buildSync({entryPoints:['src/ai-exchange/review.ts'],bundle:true,write:false,platform:'node',format:'cjs',target:'node22',external:['obsidian']}).outputFiles[0].text;
const m=new Module('review',module);m.paths=Module._nodeModulePaths(process.cwd());
const YAML=require('yaml');
const original=Module._load;
Module._load=function(request,parent,isMain){
  if(request==='obsidian')return {parseYaml:YAML.parse,stringifyYaml:YAML.stringify};
  return original.call(this,request,parent,isMain);
};
try{m._compile(code,'review.cjs');}finally{Module._load=original;}
const {reviewResponse,planImport}=m.exports;
const card=(id,title,other={})=>({id,title,aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],body:'',...other});
const old=card('PUSH','Отжимания',{aliases:['Push-up'],category:'Strength',image:'old.webp',body:'Personal notes'});
const newCard=card('squat','Приседания',{body:'Technique'});
const program=(refs,id='home')=>({format:'fitness-plan',schemaVersion:1,id,version:5,title:'Home',days:[{id:'day',title:'Day',blocks:[{id:'main',title:'Main',required:true,exercises:refs.map(([exerciseId,name],i)=>({id:'item-'+i,exerciseId,name,sets:3,reps:'8'}))}]}]});
const response=(p,exercises,task='create')=>({schema:2,task,program:p,exercises});
const create=card=>({operation:'create',card});
const select=(key,choice)=>({exercises:new Map([[key,choice]])});
test('new cards and stable ID reuse produce independent prescriptions without changing inputs',()=>{
  const data=response(program([['push','Other title'],['squat','Squat']]),[create(newCard),create(card('push','AI title',{body:'Do not overwrite'}))]);
  const frozen=JSON.stringify(data),original=JSON.stringify(old);
  const review=reviewResponse(data,[old],[]);
  const plan=planImport(review);
  assert.deepEqual(plan.creates,[newCard]);assert.deepEqual(plan.reused,[old]);assert.deepEqual(plan.updates,[]);
  assert.equal(plan.program.value.version,1);
  assert.deepEqual(plan.program.value.days[0].blocks[0].exercises.map(e=>[e.id,e.exerciseId,e.name,e.sets]),[['item-0','PUSH','Отжимания',3],['item-1','squat','Приседания',3]]);
  assert.equal(JSON.stringify(data),frozen);assert.equal(JSON.stringify(old),original);
});
test('possible name or alias duplicates require explicit reuse or create, never automatic merge',()=>{
  const data=response(program([['new-push','Push-up']]),[create(card('new-push',' Push-up '))]);
  const review=reviewResponse(data,[old],[]);
  assert.equal(review.exercises[0].issue,'possible-duplicate');
  assert.throws(()=>planImport(review),/decision required/);
  const reused=planImport(review,select('new-push',{action:'reuse',id:'PUSH'}));
  assert.equal(reused.program.value.days[0].blocks[0].exercises[0].exerciseId,'PUSH');
  assert.equal(reused.creates.length,0);
  assert.equal(planImport(review,select('new-push',{action:'create'})).creates.length,1);
  assert.throws(()=>planImport(review,select('new-push',{action:'reuse',id:'unknown'})),/decision required/);
  const incoming=reviewResponse(response(undefined,[create(card('a','Same')),create(card('b','same'))],'library'),[],[]);
  assert.ok(incoming.exercises.every(e=>e.issue==='possible-duplicate'));
  assert.throws(()=>planImport(incoming),/decision required/);
});
test('existing updates are opt-in and preserve unspecified properties and identity',()=>{
  const data=response(program([['push','Push']]),[{operation:'update',id:'push',changes:{title:'New title',category:undefined}}]);
  const review=reviewResponse(data,[old],[]);
  assert.equal(planImport(review).updates.length,0);
  const plan=planImport(review,select('push',{action:'update'}));
  assert.equal(plan.updates[0].before.body,'Personal notes');
  assert.deepEqual(plan.updates[0].after,{...old,title:'New title',category:undefined});
  assert.equal(plan.program.value.days[0].blocks[0].exercises[0].name,'New title');
});
test('unresolved references and missing update targets cannot silently create cards',()=>{
  const review=reviewResponse(response(program([['unknown','Unknown']]),[]),[],[]);
  assert.equal(review.exercises[0].issue,'missing-card');
  assert.throws(()=>planImport(review),/decision required/);
  const update=reviewResponse(response(undefined,[{operation:'update',id:'absent',changes:{body:'New'}}],'library'),[],[]);
  assert.throws(()=>planImport(update),/decision required/);
  assert.equal(planImport(update,select('absent',{action:'skip'})).creates.length,0);
});
test('program conflict requires explicit replace or new copy, versions controlled locally',()=>{
  const previous=program([], 'home');
  const review=reviewResponse(response(program([['push','Push']]),[],'update'),[old],[previous]);
  assert.throws(()=>planImport(review),/Program decision required/);
  const replaced=planImport(review,{program:{action:'replace'}});
  assert.equal(replaced.program.value.version,6);
  assert.deepEqual(replaced.program.before,previous);
  const copied=planImport(review,{program:{action:'copy',id:'home-copy'}});
  assert.equal(copied.program.value.version,1);assert.equal(copied.program.before,undefined);
  assert.throws(()=>planImport(review,{program:{action:'copy',id:'HOME'}}),/already exists/);
  const missing=reviewResponse(response(program([], 'missing'),[],'update'),[],[]);
  assert.deepEqual(missing.program.options,['copy']);
  assert.throws(()=>planImport(missing),/Program decision required/);
});
test('analysis only saves report on explicit selection; review inputs are snapshots',()=>{
  const data={schema:2,task:'analyze',exercises:[],report:{title:'Report',body:'Analysis'}};
  const review=reviewResponse(data,[],[]);
  data.report.body='Changed after review';
  assert.equal(planImport(review).report,undefined);
  assert.deepEqual(planImport(review,{saveReport:true}).report,{title:'Report',body:'Analysis'});
  assert.throws(()=>reviewResponse(data,[old,{...old,id:'push'}],[]),/Duplicate library ID/);
});
