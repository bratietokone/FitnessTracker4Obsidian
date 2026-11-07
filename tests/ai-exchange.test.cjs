'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');

function loadTypescript(path){
  const compiled=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,
    format:'cjs',platform:'node',target:'node22',external:['obsidian']}).outputFiles[0].text;
  const loaded=new Module(path,module);
  loaded.filename=path;loaded.paths=Module._nodeModulePaths(process.cwd());
  const original=Module._load;
  Module._load=function(request,parent,isMain){
    if(request==='obsidian')return {parseYaml:YAML.parse,stringifyYaml:YAML.stringify};
    return original.call(this,request,parent,isMain);
  };
  try {loaded._compile(compiled,path);return loaded.exports;}
  finally {Module._load=original;}
}
const {loadProgramMarkdown,programToAiExchange,programToMarkdown,resultToMarkdown,loadResultMarkdown}
  =loadTypescript('src/domain/markdown.ts');

const program={format:'fitness-plan',schemaVersion:1,id:'home-8-days',version:1,
  title:'Домашняя программа',days:[
    {id:'day-1',title:'Верх',kind:'strength',workday:true,blocks:[{
      id:'main',title:'Основной',required:true,exercises:[{
        id:'push-1',exerciseId:'push-ups',name:'Отжимания',sets:2,reps:'4–8',
        target:{type:'reps',sets_min:2,sets_max:2,reps_min:4,reps_max:8}
      }]
    }]},
    {id:'day-2',title:'Кардио',kind:'cardio',blocks:[{
      id:'treadmill',title:'Дорожка',required:true,exercises:[{
        id:'walk-1',exerciseId:'treadmill-walk',name:'Ходьба',durationMinutes:20,
        target:{type:'cardio',minutes_min:15,minutes_max:20,speed_kmh_min:5,speed_kmh_max:5,
          incline_deg_options:[8,10]}
      }]
    }]},
    {id:'day-3',title:'Восстановление',kind:'recovery',blocks:[]}
  ]};

test('approved YAML AI Exchange imports with cardio degrees preserved',()=>{
  const exported=programToAiExchange(program);
  assert.match(exported,/ft_type: program_exchange/);
  const restored=loadProgramMarkdown(exported);
  assert.equal(restored.id,program.id);
  assert.equal(restored.days[0].workday,true);
  assert.equal(restored.days[2].kind,'recovery');
  assert.deepEqual(restored.days[1].blocks[0].exercises[0].target.incline_deg_options,[8,10]);
  assert.equal(restored.days[1].blocks[0].exercises[0].target.speed_kmh_min,5);
  const exportedAgain=programToAiExchange(restored);
  const second=loadProgramMarkdown(exportedAgain);
  assert.deepEqual(second.days[1].blocks[0].exercises[0].target.incline_deg_options,[8,10]);
});
test('native Markdown roundtrip retains plan snapshot',()=>{
  assert.deepEqual(loadProgramMarkdown(programToMarkdown(program)),program);
});
test('malformed exchange is rejected instead of silently rewritten',()=>{
  const valid=programToAiExchange(program);
  assert.throws(()=>loadProgramMarkdown(valid.replace('item_id: push-1','item_id: ../unsafe')));
  assert.throws(()=>loadProgramMarkdown(valid.replace('ft_schema: 1','ft_schema: 999')));
  assert.throws(()=>loadProgramMarkdown(valid+'\n```fitness-plan\nworkouts: []\n```\n'));
});
test('session result survives Markdown serialization',()=>{
  const result={format:'fitness-result',schemaVersion:1,id:'session-abc',
    programId:'home-8-days',programVersion:1,workoutId:'day-1',
    workoutTitle:'Верх',occurredAt:'2026-11-08T08:00:00+03:00',
    status:'partial',deviationType:'partial',reason:'time',comment:'One set only',
    planSnapshot:program.days[0]};
  assert.deepEqual(loadResultMarkdown(resultToMarkdown(result)),result);
});
