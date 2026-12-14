'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const path=require('node:path');
function load(file){
  const built=esbuild.buildSync({entryPoints:[file],bundle:true,write:false,platform:'node',format:'cjs',target:'node22'});
  const mod=new Module(path.resolve(file),module);
  mod.filename=path.resolve(file);mod.paths=Module._nodeModulePaths(process.cwd());
  mod._compile(built.outputFiles[0].text,mod.filename);
  return mod.exports;
}
const {resolveProgressRange,ordinalDate,activityRanges}=load('src/domain/progress-period.ts');
const {sessionDay,activityByRange,summarizeSessions,recordedCompletion,summarizeDeviationReasons}=load('src/domain/progress.ts');
const rangeDates=r=>r&&[ordinalDate(r.start),ordinalDate(r.end)];
test('inclusive calendar periods, leap day, current cycle and custom validation',()=>{
  const range=(p,custom={from:'',to:''},cycle)=>resolveProgressRange(p,'2024-03-02',[],custom,cycle);
  assert.deepEqual(rangeDates(range('7')),['2024-02-25','2024-03-02']);
  assert.deepEqual(rangeDates(range('30')),['2024-02-02','2024-03-02']);
  assert.deepEqual(rangeDates(range('90')),['2023-12-04','2024-03-02']);
  assert.deepEqual(rangeDates(range('cycle',undefined,{anchor:'2024-02-25',length:4})),['2024-02-29','2024-03-02']);
  assert.equal(range('cycle'),null);
  assert.equal(range('cycle',undefined,{anchor:'2024-03-03',length:4}),null);
  assert.equal(range('custom',{from:'2024-02-30',to:'2024-03-02'}),null);
  assert.equal(range('custom',{from:'2024-03-03',to:'2024-03-02'}),null);
  assert.deepEqual(rangeDates(range('custom',{from:'2024-02-29',to:'2024-02-29'})),['2024-02-29','2024-02-29']);
  assert.deepEqual(resolveProgressRange('all','2024-03-02',[40,2,18],{from:'',to:''}),{start:2,end:40});
});
test('completion counts only explicit outcomes and excludes recovery',()=>{
  assert.equal(recordedCompletion(summarizeSessions([])),null);
  assert.equal(recordedCompletion(summarizeSessions([{status:'recovery'}])),null);
  assert.equal(recordedCompletion(summarizeSessions([{status:'done'},{status:'partial'},{status:'modified'},{status:'skipped'},{status:'recovery'}])),.25);
});
test('activity ranges are contiguous, bounded, and preserve explicit results',()=>{
  for(const length of [1,7,14,30,90,365,100000]){
    const bins=activityRanges({start:20000,end:20000+length-1});
    assert.ok(bins.length<=14);
    assert.equal(bins[0].start,20000);
    assert.equal(bins.at(-1).end,20000+length-1);
    bins.slice(1).forEach((b,i)=>assert.equal(b.start,bins[i].end+1));
  }
  const date=new Date(2024,2,30,12).toISOString();
  const sessions=['done','done','partial','recovery','skipped'].map(status=>({status,occurredAt:date}));
  const day=sessionDay(sessions[0]);
  const bins=activityByRange(sessions,{start:day-1,end:day+1});
  assert.deepEqual(bins.map(b=>b.counts),[{done:0,changed:0,skipped:0,recovery:0},{done:2,changed:1,skipped:1,recovery:1},{done:0,changed:0,skipped:0,recovery:0}]);
});

test('deviation reasons count only recorded deviations, group custom reasons and retain missing reasons',()=>{
  const results=[
    {status:'done',reason:'time'},{status:'recovery',reason:'fatigue'},
    {status:'partial',reason:'time'},{status:'modified',reason:' time '},
    {status:'skipped',reason:'Travel'},{status:'partial',reason:'Travel'},
    {status:'modified',reason:'fatigue'},{status:'skipped',reason:'   '},
    {status:'partial'},{status:'modified',reason:'__proto__'}
  ];
  assert.deepEqual(summarizeDeviationReasons(results),{total:8,reasons:[
    {reason:'Travel',count:2},{reason:'time',count:2},{reason:null,count:2},
    {reason:'__proto__',count:1},{reason:'fatigue',count:1}
  ]});
  assert.deepEqual(summarizeDeviationReasons(results.slice(0,2)),{total:0,reasons:[]});
});
