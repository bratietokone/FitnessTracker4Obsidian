'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const code=esbuild.buildSync({entryPoints:['src/ai-exchange/review-presentation.ts'],bundle:true,write:false,platform:'node',format:'cjs',target:'node22'}).outputFiles[0].text;
const m=new Module('review-presentation',module);m._compile(code,'review-presentation');
const {exerciseDifferences,isMainImageOnly,programDayDifferences,sameReviewValue,summarizeImportPlan}=m.exports;
const old={id:'push',title:'Push',aliases:[],primaryMuscles:['Chest'],secondaryMuscles:[],equipment:['Floor'],body:'Original',image:'[[old.png]]'};
const item=changes=>({id:old.id,title:old.title,existing:old,proposal:{operation:'update',id:old.id,changes},options:[{action:'reuse',id:old.id},{action:'update'}],defaultChoice:{action:'reuse',id:old.id}});
test('only explicit differing fields appear; empty values remain visible as removals',()=>{
  const changes=exerciseDifferences(item({title:'Push',primaryMuscles:['Chest'],equipment:[],body:'New instructions'}));
  assert.deepEqual(changes.map(c=>c.field),['equipment','body']);
  assert.deepEqual(changes[0],{field:'equipment',before:['Floor'],after:[],compare:true});
  assert.equal(changes[1].before,'Original');
  assert.equal(changes[1].after,'New instructions');
});
test('new card displays nonempty human fields, not technical ID or repeated heading',()=>{
  const result=exerciseDifferences({proposal:{operation:'create',card:{...old,equipment:[],body:''}}});
  assert.deepEqual(result.map(c=>c.field),['primaryMuscles']);
  assert.equal(result[0].compare,false);
});
test('main-image-only action is limited to valid existing update and never hides text proposals',()=>{
  assert.equal(isMainImageOnly(item({}),'attachments/main.png'),true);
  assert.equal(isMainImageOnly(item({body:'New'}),'attachments/main.png'),false);
  assert.equal(isMainImageOnly(item({}),'attachments/main.png',true),false);
  assert.equal(isMainImageOnly({...item({}),existing:undefined},'attachments/main.png'),false);
  assert.equal(isMainImageOnly(item({}),undefined),false);
  assert.deepEqual(exerciseDifferences(item({})),[]);
  assert.equal(exerciseDifferences(item({body:'Original'}),true)[0].field,'body');
});
test('day diff matches stable IDs, including changed load, moved, added, removed and unchanged',()=>{
  const day=(id,reps='8')=>({id,title:'Same title',blocks:[{id:'b',title:'Main',required:true,exercises:[{id:'p',name:'Push',reps}]}]});
  const before={days:[day('a'),day('b'),day('c'),day('d'),day('e')]};
  const after={days:[day('b'),day('a','12'),day('c'),day('new'),day('e')]};
  assert.deepEqual(programDayDifferences(after,before).map(d=>[d.id,d.kind,d.beforeIndex,d.afterIndex]),[
    ['b','moved',1,0],['a','changed',0,1],['c','unchanged',2,2],['new','added',undefined,3],['e','unchanged',4,4],['d','removed',3,undefined]
  ]);
  assert.equal(programDayDifferences(after).every(day=>day.kind==='added'),true);
  assert.equal(sameReviewValue({a:1,b:[2,3],c:undefined},{b:[2,3],a:1}),true);
  assert.equal(sameReviewValue([1,2],[2,1]),false);
});
test('summary counts actual planned note writes separately from reused cards',()=>{
  assert.deepEqual(summarizeImportPlan({creates:[old],updates:[],reused:[old],program:{value:{}},report:undefined}),{writes:2,creates:1,updates:0,reused:1,program:true,report:false});
  assert.equal(summarizeImportPlan({creates:[],updates:[],reused:[old]}).writes,0);
});
