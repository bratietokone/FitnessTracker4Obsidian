'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');
function load(path){
  const code=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',target:'node22',external:['obsidian']}).outputFiles[0].text;
  const m=new Module(path,module);m.paths=Module._nodeModulePaths(process.cwd());
  const original=Module._load;
  Module._load=function(request,parent,isMain){if(request==='obsidian')return {parseYaml:YAML.parse,stringifyYaml:YAML.stringify};return original.call(this,request,parent,isMain);};
  try{m._compile(code,path);return m.exports;}finally{Module._load=original;}
}
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==','base64');
const {zipSync}=require('fflate');
const {readMediaResponse}=load('src/ai-exchange/media-response.ts');
const {reviewMediaResponse,planMediaImport,resolveMediaPlan}=load('src/ai-exchange/media-plan.ts');
const fence=String.fromCharCode(96).repeat(3),main='attachments/main.png',step='attachments/step.png';
const old={id:'push',title:'Push',aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],image:'[[Exercises/attachments/old.png]]',body:'Old'};
const mk=(exercises,files)=>readMediaResponse(zipSync({'response.md':new TextEncoder().encode('---\nft_type: fitness_exchange\nft_schema: 2\ntask: library\n---\n'+fence+'fitness-exercises\n'+YAML.stringify({exercises})+fence+'\n'),...files}));
const update={operation:'update',exercise_id:'push',image:main,description:'## Technique\n\n![Step]('+step+')\n'};
const local=new Map([[main,'Exercises/attachments/image-main.png'],[step,'Exercises/attachments/image-step.png']]);
const cardPaths=new Map([['push','Exercises/sub/push.md'],['new','Exercises/new.md']]);
const accept={exercises:new Map([['push',{action:'update'}]])};
test('existing card stays reused by default; accepting text keeps old cover and selects inline only',()=>{
  const review=reviewMediaResponse(mk([update],{[main]:png,[step]:png}),[old],[]);
  const skipped=planMediaImport(review);
  assert.equal(skipped.selected.size,0);
  assert.equal(skipped.textPlan.updates.length,0);
  const plan=planMediaImport(review,accept);
  assert.deepEqual([...plan.selected.keys()],[step]);
  const result=resolveMediaPlan(plan,local,cardPaths,'Exercises');
  assert.equal(result.updates[0].after.image,old.image);
  assert.equal(result.updates[0].after.body,'## Technique\n\n![Step](../attachments/image-step.png)\n');
  assert.equal(result.updates[0].before.body,'Old');
});
test('explicit cover replacement, new card default and shared images',()=>{
  const review=reviewMediaResponse(mk([update,{exercise_id:'new',title:'New',image:main,description:'![Step]('+step+')'}],{[main]:png,[step]:png}),[old],[]);
  const plan=planMediaImport(review,{...accept,mainImages:new Map([['push','use']])});
  assert.equal(plan.selected.size,2);
  const result=resolveMediaPlan(plan,local,cardPaths,'Exercises');
  assert.equal(result.creates[0].image,'[[Exercises/attachments/image-main.png]]');
  assert.equal(result.creates[0].body,'![Step](attachments/image-step.png)');
  assert.equal(result.updates[0].after.image,result.creates[0].image);
});
test('image-only update with keep has no writes; selecting a skipped card image fails',()=>{
  const review=reviewMediaResponse(mk([{operation:'update',exercise_id:'push',image:main}],{[main]:png}),[old],[]);
  const plan=planMediaImport(review,accept);
  assert.equal(plan.selected.size,0);
  assert.equal(resolveMediaPlan(plan,new Map(),cardPaths,'Exercises').updates.length,0);
  assert.throws(()=>planMediaImport(review,{mainImages:new Map([['push','use']])}),/unselected/);
});
test('missing or out-of-scope resolved paths cannot be converted into native links',()=>{
  const review=reviewMediaResponse(mk([update],{[main]:png,[step]:png}),[old],[]);
  const plan=planMediaImport(review,accept);
  for(const path of ['Other/image.png','Exercises/attachments/../image.png','Exercises/attachments/a/b.png','Exercises/attachments/image.svg']){
    assert.throws(()=>resolveMediaPlan(plan,new Map([[step,path]]),cardPaths,'Exercises'),/unsafe resolved/);
  }
  assert.throws(()=>resolveMediaPlan(plan,new Map(),cardPaths,'Exercises'),/Missing/);
  assert.throws(()=>resolveMediaPlan(plan,local,new Map(),'Exercises'),/card path/);
});
