'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const Module = require('node:module');
function getModule(path) {
  const bundled = esbuild.buildSync({entryPoints:[path],bundle:true,write:false,format:'cjs',platform:'node',target:'node22'});
  const loadedModule = new Module(path,module);
  loadedModule.filename=path;loadedModule.paths=Module._nodeModulePaths(process.cwd());
  loadedModule._compile(bundled.outputFiles[0].text,path);
  return loadedModule.exports;
}
const {validateProgram,parseProgramJson,validateResult}=getModule('src/domain/validation.ts');
const sample={
  format:'fitness-plan',schemaVersion:1,id:'test-program',version:1,title:'Test',days:[{
    id:'day-1',title:'Day',blocks:[{id:'main',title:'Main',required:true,exercises:[
      {id:'push',name:'Push-ups',sets:2,reps:'4-8'}]}]}]
};
test('valid program is accepted',()=>assert.deepEqual(validateProgram(sample),{ok:true}));
test('invalid and duplicate exercise IDs are rejected',()=>{
  const changed=JSON.parse(JSON.stringify(sample));
  changed.days[0].blocks[0].exercises.push({id:'push',name:'Duplicate'});
  assert.equal(validateProgram(changed).ok,false);
});
test('no executable parser or eval for AI data',()=>{
  assert.equal(parseProgramJson(JSON.stringify(sample)).id,'test-program');
  assert.throws(()=>parseProgramJson('{ invalid json '));
});

test('numeric targets reject invalid bounds, fractional counts and inverted ranges',()=>{
  const invalid=[
    {type:'reps',sets_min:0},{type:'reps',sets_max:101},{type:'reps',sets_min:1.5},
    {type:'reps',sets_min:3,sets_max:2},{type:'reps',reps_min:0},
    {type:'reps',reps_max:2.5},{type:'reps',reps_min:12,reps_max:8},
    {type:'reps',reps_max:Number.MAX_SAFE_INTEGER+1},
    {type:'duration',minutes_min:10,minutes_max:5},{type:'duration',minutes_min:0},
    {type:'cardio',minutes_min:20,minutes_max:10},
    {type:'cardio',speed_kmh_min:6,speed_kmh_max:4},
    {type:'cardio',speed_kmh_min:-1},{type:'cardio',speed_kmh_max:Infinity},
    {type:'cardio',incline_deg_options:[91]},{type:'cardio',minutes_min:'5'},
    {type:['reps']}
  ];
  for(const target of invalid){
    const changed=structuredClone(sample);
    changed.days[0].blocks[0].exercises[0].target=target;
    assert.equal(validateProgram(changed).ok,false,JSON.stringify(target));
  }
});
test('numeric targets allow fractional time and speed, equal bounds and one-sided ranges',()=>{
  const valid=[
    {type:'reps',sets_min:1,sets_max:100,reps_max:12},
    {type:'duration',minutes_min:0.25,minutes_max:0.25},
    {type:'cardio',minutes_max:15.5,speed_kmh_min:0,speed_kmh_max:5.5,incline_deg_options:[0,8.5,90]},
    {type:'instruction',text:'Rest'}
  ];
  for(const target of valid){
    const changed=structuredClone(sample);
    changed.days[0].blocks[0].exercises[0].target=target;
    assert.deepEqual(validateProgram(changed),{ok:true});
  }
});

test('duplicate workout, block and item IDs within a workout are rejected; shared exercise references are allowed',()=>{
  const base=structuredClone(sample);
  const day=base.days[0],block=day.blocks[0];
  block.exercises[0].exerciseId='push-ups';
  day.blocks.push({id:'extra',title:'Extra',required:false,exercises:[{id:'push-extra',name:'Push-ups',exerciseId:'push-ups'}]});
  assert.equal(validateProgram(base).ok,true);
  const duplicateDay=structuredClone(base);
  duplicateDay.days.push(structuredClone(day));
  assert.equal(validateProgram(duplicateDay).ok,false);
  const duplicateBlock=structuredClone(base);
  duplicateBlock.days[0].blocks[1].id='main';
  assert.equal(validateProgram(duplicateBlock).ok,false);
  const duplicateItem=structuredClone(base);
  duplicateItem.days[0].blocks[1].exercises[0].id='push';
  assert.equal(validateProgram(duplicateItem).ok,false);
  const invalidRef=structuredClone(base);
  invalidRef.days[0].blocks[0].exercises[0].exerciseId='../unsafe';
  assert.equal(validateProgram(invalidRef).ok,false);
  const next=structuredClone(day);next.id='day-2';base.days.push(next);
  assert.equal(validateProgram(base).ok,true);
});

const resultFixture={
  format:'fitness-result',schemaVersion:1,id:'session-a',programId:sample.id,programVersion:1,
  workoutId:'day-1',workoutTitle:'Day',occurredAt:'2026-11-08T08:00:00+03:00',
  status:'done',planSnapshot:sample.days[0]
};
test('results accept absent observations and actual zero or fractional measurements without filling in the plan',()=>{
  assert.equal(validateResult(resultFixture),true);
  assert.equal(validateResult({...resultFixture,measured:[]}),true);
  const measured=[{exerciseId:'push',reps:0,weightKg:0,durationMinutes:0.25,speedKmh:5.5,inclineDegrees:0},
    {exerciseId:'walk',inclineDegrees:-5},{exerciseId:'extra',reps:7}];
  const result={...resultFixture,measured};
  assert.equal(validateResult(result),true);
  assert.deepEqual(result.measured,measured);
  assert.equal(resultFixture.measured,undefined);
});
test('malformed actual measurement data is rejected rather than coerced',()=>{
  for(const measured of [null,{},'8',[null],[{exerciseId:'../bad',reps:8}],
    [{exerciseId:'push',reps:'8'}],[{exerciseId:'push',reps:-1}],[{exerciseId:'push',reps:1.5}],
    [{exerciseId:'push',weightKg:Infinity}],[{exerciseId:'push',durationMinutes:NaN}],
    [{exerciseId:'push',speedKmh:-1}],[{exerciseId:'push',inclineDegrees:91}]]){
    assert.equal(validateResult({...resultFixture,measured}),false,JSON.stringify(measured));
  }
});
test('invalid session identity, version, status and timestamps are rejected',()=>{
  for(const changes of [{programVersion:0},{programVersion:'1'},{status:['done']},
    {occurredAt:'not-a-date'},{occurredAt:'2026-02-30T08:00:00Z'},{occurredAt:'2026-11-08'},
    {occurredAt:'2026-11-08T24:00:00Z'},{occurredAt:'2026-11-08T08:00:00'},
    {planSnapshot:{id:'another-day',blocks:[]}},{planSnapshot:{id:'day-1'}}]){
    assert.equal(validateResult({...resultFixture,...changes}),false,JSON.stringify(changes));
  }
  assert.equal(validateResult({...resultFixture,occurredAt:'2026-11-08T08:00:00.123Z'}),true);
});
test('progress counts outcomes only, regardless of planned or observed repetitions',()=>{
  const {summarizeSessions}=getModule('src/domain/progress.ts');
  const results=['done','partial','skipped','modified','recovery','done'].map((status,i)=>({
    ...resultFixture,id:'session-'+i,status,
    ...(i===1?{measured:[{exerciseId:'push',reps:0}]}:{})
  }));
  assert.deepEqual(summarizeSessions(results),{done:2,changed:2,skipped:1,recovery:1});
  assert.deepEqual(summarizeSessions([]),{done:0,changed:0,skipped:0,recovery:0});
  assert.equal(results[0].measured,undefined);
});
