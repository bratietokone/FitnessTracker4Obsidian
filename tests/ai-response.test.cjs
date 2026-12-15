'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');

const compiled=esbuild.buildSync({entryPoints:['src/ai-exchange/response.ts'],bundle:true,write:false,format:'cjs',platform:'node',target:'node22',external:['obsidian']}).outputFiles[0].text;
const loaded=new Module('ai-response',module);
loaded.paths=Module._nodeModulePaths(process.cwd());
const original=Module._load;
Module._load=function(request,parent,isMain){
  if(request==='obsidian')return {parseYaml:YAML.parse,stringifyYaml:YAML.stringify};
  return original.call(this,request,parent,isMain);
};
try{loaded._compile(compiled,'ai-response.cjs');}finally{Module._load=original;}
const {parseAiResponse,MAX_RESPONSE_BYTES}=loaded.exports;
const fence=String.fromCharCode(96).repeat(3);
const section=(name,value)=>fence+name+'\n'+YAML.stringify(value).trimEnd()+'\n'+fence+'\n';
const response=(task,blocks)=>'---\nft_type: fitness_exchange\nft_schema: 2\ntask: '+task+'\n---\n\n'+blocks.join('\n');
const plan={program_id:'home',version:1,name:'Домашние тренировки',description:'Цикл',workouts:[{workout_id:'day-1',name:'День',kind:'strength',blocks:[{id:'main',name:'Основной',required:true,exercises:[{item_id:'item-1',exercise_id:'push-ups',name:'Отжимания',sets:3,reps:10,weight_kg:0,target:{type:'reps',sets_min:3,sets_max:3,reps_min:10,reps_max:10}}]}]}]};
const cards={exercises:[{exercise_id:'push-ups',title:'Отжимания',category:'Силовые',primary_muscles:['Грудные мышцы'],equipment:['Собственный вес'],description:'## Техника\n\nДвигайтесь плавно.'}]};
const report={title:'Рекомендации',body:'Учитывайте восстановление.'};

test('v2 single Markdown yields program, independent card and report without storage access',()=>{
  const parsed=parseAiResponse(response('create',[section('fitness-plan',plan),section('fitness-exercises',cards),section('fitness-report',report)]));
  assert.equal(parsed.schema,2);assert.equal(parsed.task,'create');
  assert.equal(parsed.program.id,'home');assert.equal(parsed.program.description,'Цикл');
  const ex=parsed.program.days[0].blocks[0].exercises[0];
  assert.equal(ex.id,'item-1');assert.equal(ex.exerciseId,'push-ups');assert.equal(ex.reps,'10');assert.equal(ex.weightKg,0);assert.equal(ex.target.reps_min,10);
  assert.deepEqual(parsed.exercises,[{operation:'create',card:{id:'push-ups',title:'Отжимания',aliases:[],category:'Силовые',primaryMuscles:['Грудные мышцы'],secondaryMuscles:[],equipment:['Собственный вес'],body:cards.exercises[0].description}}]);
  assert.deepEqual(parsed.report,report);
});
test('v2 preserves explicit update fields and does not fill omitted card properties',()=>{
  const parsed=parseAiResponse(response('library',[section('fitness-exercises',{exercises:[{operation:'update',exercise_id:'push-ups',description:'New technique',aliases:[]}]})]));
  assert.deepEqual(parsed.exercises,[{operation:'update',id:'push-ups',changes:{aliases:[],body:'New technique'}}]);
  assert.equal(parsed.program,undefined);
});
test('v2 task constraints and report-only analysis',()=>{
  assert.deepEqual(parseAiResponse(response('analyze',[section('fitness-report',report)])).report,report);
  assert.throws(()=>parseAiResponse(response('analyze',[section('fitness-plan',plan),section('fitness-report',report)])),/Unexpected program/);
  assert.throws(()=>parseAiResponse(response('analyze',[section('fitness-exercises',cards),section('fitness-report',report)])),/Analysis requires/);
  assert.throws(()=>parseAiResponse(response('update',[section('fitness-report',report)])),/Program block required/);
  assert.throws(()=>parseAiResponse(response('library',[section('fitness-exercises',{exercises:[]})])),/requires exercise/);
});
test('v2 rejects duplicate blocks, unsafe IDs, invalid loads and case-equivalent proposals',()=>{
  assert.throws(()=>parseAiResponse(response('create',[section('fitness-plan',plan),section('fitness-plan',plan)])),/Repeated block/);
  assert.throws(()=>parseAiResponse(response('library',[section('fitness-exercises',{exercises:[...cards.exercises,{exercise_id:'PUSH-UPS',title:'Duplicate'}]})])),/Duplicate exercise/);
  assert.throws(()=>parseAiResponse(response('library',[section('fitness-exercises',{exercises:[{exercise_id:'../unsafe',title:'Unsafe'}]})])),/Invalid identifier/);
  const invalid=structuredClone(plan);invalid.workouts[0].blocks[0].exercises[0].weight_kg=-1;
  assert.throws(()=>parseAiResponse(response('create',[section('fitness-plan',invalid)])),/Invalid weight/);
});
test('v2 rejects malformed YAML, aliases, duplicate fields, unknown schema and ambiguous fences',()=>{
  const good=response('library',[section('fitness-exercises',cards)]);
  assert.throws(()=>parseAiResponse(good.replace('ft_schema: 2','ft_schema: 3')),/Unsupported AI response schema/);
  assert.throws(()=>parseAiResponse(good.replace('task: library','task: library\ntask: create')),/Invalid YAML/);
  assert.throws(()=>parseAiResponse(response('library',[fence+'fitness-exercises\nexercises:\n  - &card {exercise_id: push-ups, title: Push-ups}\n  - *card\n'+fence])),/aliases/);
  assert.throws(()=>parseAiResponse(good+'\n'+fence+'fitness-exercises\nexercises: []'),/Unclosed Markdown fence/);
  assert.throws(()=>parseAiResponse(good+'\n'+fence+'fitness-unknown\nx: 1\n'+fence),/Unsupported response block/);
  assert.throws(()=>parseAiResponse('x'.repeat(MAX_RESPONSE_BYTES+1)),/exceeds/);
  const example=fence+'text\n'+fence+'fitness-exercises\n'+fence+'\n';
  assert.equal(parseAiResponse(response('library',[example,section('fitness-exercises',cards)])).exercises.length,1);
});
test('AI response parser rejects old exchange and internal storage formats',()=>{
  const v1='---\nft_type: program_exchange\nft_schema: 1\nprogram_id: home\nversion: 1\nname: Home\nschedule_mode: manual\n---\n'+section('fitness-plan',{workouts:[{workout_id:'rest',name:'Rest',kind:'recovery',blocks:[]}]});
  assert.throws(()=>parseAiResponse(v1),/Expected fitness_exchange response/);
  const native={format:'fitness-plan',schemaVersion:1,id:'native',version:1,title:'Native',days:[{id:'rest',title:'Rest',kind:'recovery',blocks:[]}]};
  assert.throws(()=>parseAiResponse(fence+'fitness-plan\n'+JSON.stringify(native)+'\n'+fence),/Expected fitness_exchange response/);
});
