'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');
const {unzipSync}=require('fflate');
function load(path){
  const code=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',target:'node22',external:['obsidian']}).outputFiles[0].text;
  const m=new Module(path,module);m.paths=Module._nodeModulePaths(process.cwd());
  const original=Module._load;
  Module._load=function(request,parent,isMain){if(request==='obsidian')return {parseYaml:YAML.parse,stringifyYaml:YAML.stringify};return original.call(this,request,parent,isMain);};
  try{m._compile(code,path);return m.exports;}finally{Module._load=original;}
}
const {prepareLibraryMedia,localExportReference}=load('src/ai-exchange/media-export.ts');
const {prepareContext}=load('src/ai-exchange/context.ts');
const {taskDefaults}=load('src/ai-exchange/task-profiles.ts');
const {buildContextPackage,packageDocuments}=load('src/ai-exchange/package.ts');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==','base64');
const gif=Buffer.from('R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBCgABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7','base64');
const card={id:'push',title:'Push',aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],image:'[[private/cover.png]]',body:'Technique\r\n\r\n![[private/cover.png|Cover]]\r\n![Step](steps/step%20one.gif)\r\n'};
const source={card,path:'Exercises/push.md'};
function ctx(level,cards=[card]){
  return prepareContext('library',{...taskDefaults('library'),library:level},{today:'2026-12-17',exercises:cards});
}
function resolver(calls=[]){
  return async(reference,path)=>{
    calls.push([reference,path]);
    if(reference==='private/cover.png'||reference==='copy.png')return {key:reference,name:'local.png',bytes:png};
    if(reference==='steps/step one.gif')return {key:'local/step.gif',name:'local.gif',bytes:gif};
    return undefined;
  };
}
test('full library rewrites only exported references, preserves CRLF and original card',async()=>{
  const context=ctx('full'),calls=[],before=JSON.stringify(card);
  const media=await prepareLibraryMedia(context.library,[source],resolver(calls));
  assert.equal(media.library.exercises[0].image,'attachments/image-0001.png');
  assert.equal(media.library.exercises[0].description,'Technique\r\n\r\n![Cover](attachments/image-0001.png)\r\n![Step](attachments/image-0002.gif)\r\n');
  assert.equal(media.library.exercises[0].additional_images,undefined);
  assert.deepEqual(media.attachments.map(x=>x.name),['attachments/image-0001.png','attachments/image-0002.gif']);
  assert.equal(media.bytes,png.length+gif.length);assert.equal(media.omitted,0);
  assert.equal(calls.length,2);assert.equal(JSON.stringify(card),before);
  assert.equal(context.library.exercises[0].description,card.body);
  const blob=await buildContextPackage('ru','library',context,'',media);
  const files=unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual(Buffer.from(files['attachments/image-0001.png']),png);
  assert.deepEqual(Buffer.from(files['attachments/image-0002.gif']),gif);
  const docs=new TextDecoder().decode(files['exercise-library.md']);
  assert.ok(docs.includes('attachments/image-0001.png'));assert.ok(!docs.includes('private/cover.png'));
  assert.ok(new TextDecoder().decode(files['ai-request.md']).includes('attachments/image-0002.gif'));
});
test('short library includes explicit cover and inline attachment inventory without description',async()=>{
  const context=ctx('short');
  const media=await prepareLibraryMedia(context.library,[source],resolver());
  const entry=media.library.exercises[0];
  assert.equal(entry.description,undefined);
  assert.equal(entry.image,'attachments/image-0001.png');
  assert.deepEqual(entry.additional_images,[{path:'attachments/image-0001.png',alt:'Cover'},{path:'attachments/image-0002.gif',alt:'Step'}]);
  const plain=packageDocuments('en','library',context,'');
  assert.ok(plain.every(f=>'text' in f));assert.ok(!plain.find(f=>f.name==='exercise-library.md').text.includes('image:'));
  assert.throws(()=>packageDocuments('en','library',ctx('short'),'',media),/different library snapshot/);
  assert.throws(()=>packageDocuments('en','library',ctx('none'),'',media),/different library snapshot/);
});
test('deterministic names and exact byte deduplication across different local files',async()=>{
  const other={...card,id:'a',image:'copy.png',body:''};
  const one=await prepareLibraryMedia(ctx('short',[card,other]).library,[source,{card:other,path:'Exercises/a.md'}],resolver());
  const two=await prepareLibraryMedia(ctx('short',[other,card]).library,[{card:other,path:'Exercises/a.md'},source],resolver());
  assert.deepEqual(one.attachments,two.attachments);
  assert.equal(one.attachments.length,2);
  assert.equal(one.library.exercises[0].image,one.library.exercises[1].image);
});
test('never resolve remote, absolute or code references; unavailable and unsupported occurrences counted',async()=>{
  const body=['![Remote](https://example.test/a.png)','![[missing.png]]','![Broken](bad.png)','![Absolute](/home/user/x.png)','![Encoded](%68ttps%3A%2F%2Fexample.test/a.png)','text ![Complex](a.png)','    ![[code.png]]','<!--','![[comment.png]]','-->','~~~','![[fenced.png]]','~~~'].join('\n');
  const local={...card,image:'[[private/cover.png]]',body};
  const calls=[];
  const media=await prepareLibraryMedia(ctx('full',[local]).library,[{card:local,path:source.path}],async(ref,path)=>{
    calls.push(ref);
    if(ref==='bad.png')return {key:ref,name:'bad.png',bytes:Uint8Array.of(1,2,3)};
    return resolver()(ref,path);
  });
  assert.deepEqual(calls,['private/cover.png','missing.png','bad.png']);
  assert.equal(media.attachments.length,1);assert.equal(media.omitted,6);
  assert.ok(media.library.exercises[0].description.includes('[Image omitted: Remote]'));
  assert.ok(media.library.exercises[0].description.includes('![[fenced.png]]'));
  assert.ok(media.library.exercises[0].description.includes('text ![Complex](a.png)'));
  for(const value of ['file:///tmp/x.png','C:\\\\x.png','//server/x.png','%2Fetc%2Fx.png','https://x/a.png'])assert.equal(localExportReference(value),undefined);
});
test('explicit empty cover remains absent, missing source and unsupported binary fail safely',async()=>{
  const local={...card,image:'',body:'![[picture.svg]]'};
  const context=ctx('short',[local]);
  const media=await prepareLibraryMedia(context.library,[{card:local,path:source.path}],async()=>({key:'svg',name:'picture.svg',bytes:png}));
  assert.equal(media.omitted,1);assert.equal(media.attachments.length,0);
  assert.equal(media.library.exercises[0].image,undefined);
  await assert.rejects(prepareLibraryMedia(context.library,[],resolver()),/Missing exercise media source/);
});


test('literal wiki names and URL-escaped Markdown paths never resolve to the wrong file',async()=>{
  const body=['![[step%20one.gif]]','![Space](step%20one.gif)','![[100%.gif]]','![Pipe](step|other.gif)','![Encoded pipe](step%7Cother.gif)'].join('\n');
  const local={...card,image:'[[step%20one.gif]]',body};
  const calls=[];
  const media=await prepareLibraryMedia(ctx('full',[local]).library,[{card:local,path:source.path}],async(ref)=>{
    calls.push(ref);
    if(ref==='step%20one.gif')return {key:ref,name:'step.gif',bytes:gif};
    if(ref==='step one.gif')return {key:ref,name:'step.png',bytes:png};
    if(ref==='100%.gif')return {key:ref,name:'step.gif',bytes:gif};
    return undefined;
  });
  assert.deepEqual(calls,['step%20one.gif','step one.gif','100%.gif']);
  assert.equal(media.library.exercises[0].image,'attachments/image-0001.gif');
  assert.equal(media.library.exercises[0].description,[
    '![](attachments/image-0001.gif)','![Space](attachments/image-0002.png)','![](attachments/image-0001.gif)',
    '[Image omitted: Pipe]','[Image omitted: Encoded pipe]'
  ].join('\n'));
  assert.equal(media.omitted,2);
  assert.equal(localExportReference('[[step%20one.gif]]'),'step%20one.gif');
  assert.equal(localExportReference('step%20one.gif'),'step one.gif');
  assert.equal(localExportReference('100%.gif',true),'100%.gif');
  assert.equal(localExportReference('step|other.gif'),undefined);
});
