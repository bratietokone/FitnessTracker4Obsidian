'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');
const {zipSync}=require('fflate');
function load(path){
  const code=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',target:'node22',external:['obsidian']}).outputFiles[0].text;
  const m=new Module(path,module);m.paths=Module._nodeModulePaths(process.cwd());
  const original=Module._load;
  Module._load=function(request,parent,isMain){if(request==='obsidian')return {parseYaml:YAML.parse,stringifyYaml:YAML.stringify};return original.call(this,request,parent,isMain);};
  try{m._compile(code,path);return m.exports;}finally{Module._load=original;}
}
const {parseAiResponse,parseMediaResponse}=load('src/ai-exchange/response.ts');
const {readMediaResponse}=load('src/ai-exchange/media-response.ts');
const {readInlineImages}=load('src/ai-exchange/media-references.ts');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==','base64');
const fence=String.fromCharCode(96).repeat(3);
const section=(kind,value)=>fence+kind+'\n'+YAML.stringify(value).trimEnd()+'\n'+fence+'\n';
const response=(exercises)=>'---\nft_type: fitness_exchange\nft_schema: 2\ntask: library\n---\n'+section('fitness-exercises',{exercises});
const main='attachments/push.png',step='attachments/step.png';
const body='## Техника\n\n![Первый шаг]('+step+')\n\n![Повтор]('+main+')\n';
const card={exercise_id:'push',title:'Отжимания',image:main,description:body};
function zip(markdown,images={}){
  return zipSync({'response.md':new TextEncoder().encode(markdown),...images});
}
test('binds main and multiple inline images by exact path without altering native card fields',()=>{
  const parsed=readMediaResponse(zip(response([card,{exercise_id:'other',title:'Other',image:main}]),{[main]:png,[step]:png}));
  assert.equal(parsed.metadata.schema,2);
  assert.equal(parsed.metadata.task,'library');
  assert.equal(parsed.attachments.size,2);
  assert.equal(parsed.exercises.length,2);
  const {proposal,media}=parsed.exercises[0];
  assert.equal(proposal.card.image,undefined);
  assert.equal(proposal.card.body,body);
  assert.equal(media.mainImage,main);
  assert.deepEqual(media.inlineImages.map(ref=>ref.path),[step,main]);
  assert.deepEqual(media.inlineImages.map(ref=>body.slice(ref.start,ref.end)),['![Первый шаг]('+step+')','![Повтор]('+main+')']);
  assert.equal(parsed.exercises[1].media.mainImage,main);
});
test('image-only update remains an unresolved proposal and absent fields stay absent',()=>{
  const parsed=readMediaResponse(zip(response([{operation:'update',exercise_id:'push',image:main}]),{[main]:png}));
  assert.deepEqual(parsed.exercises[0].proposal,{operation:'update',id:'push',changes:{}});
  assert.equal(parsed.exercises[0].media.mainImage,main);
  assert.throws(()=>parseMediaResponse(response([{operation:'update',exercise_id:'push'}])),/Empty exercise update/);
  const text=response([{operation:'update',exercise_id:'push',description:'New text'}]);
  assert.deepEqual(parseMediaResponse(text).exercises[0].proposal,parseAiResponse(text).exercises[0]);
  assert.equal(readMediaResponse(zip(text)).attachments.size,0);
});
test('text-only path rejects unresolved archive images but preserves ordinary Markdown',()=>{
  assert.throws(()=>parseAiResponse(response([card])),/Unknown field exercise.image/);
  assert.throws(()=>parseAiResponse(response([{exercise_id:'push',title:'Push',description:body}])),/require a ZIP/);
  const ordinary='## Text\n\n![[local.png]]';
  assert.equal(parseAiResponse(response([{exercise_id:'push',title:'Push',description:ordinary}])).exercises[0].card.body,ordinary);
});
test('rejects missing, case-mismatched, unreferenced and mislabeled attachments',()=>{
  assert.throws(()=>readMediaResponse(zip(response([card]),{[main]:png})),/Missing archive attachment/);
  assert.throws(()=>readMediaResponse(zip(response([card]),{'attachments/PUSH.png':png,[step]:png})),/Missing archive attachment/);
  assert.throws(()=>readMediaResponse(zip(response([card]),{[main]:png,[step]:png,'attachments/extra.png':png})),/Unreferenced archive attachment/);
  assert.throws(()=>readMediaResponse(zip(response([{...card,image:'attachments/push.jpg',description:''}]),{'attachments/push.jpg':png})),/Invalid attachment/);
});
test('rejects external, traversal, ambiguous inline and misplaced references',()=>{
  for(const image of ['https://example.invalid/a.png','../a.png','attachments/../a.png','attachments/a.svg','attachments/a.png?x=1','attachments/a/b.png','',null]){
    assert.throws(()=>parseMediaResponse(response([{...card,image}])),/Invalid archive image reference/);
  }
  for(const description of ['![x](https://example.invalid/a.png)','![[attachments/push.png]]','![x][ref]\n[ref]: attachments/push.png','<img src="attachments/push.png">','prefix ![x](attachments/push.png)',fence+'\n![x](attachments/push.png)\n'+fence,'![x](attachments/../push.png)']){
    assert.throws(()=>parseMediaResponse(response([{...card,description}])),/Unsupported or ambiguous image reference/);
  }
  assert.throws(()=>parseMediaResponse(response([{...card,title:'attachments/push.png'}])),/outside exercise/);
  const report='---\nft_type: fitness_exchange\nft_schema: 2\ntask: analyze\n---\n'+section('fitness-report',{title:'Analysis',body:'![x](attachments/push.png)'});
  assert.throws(()=>parseMediaResponse(report),/outside exercise/);
});
test('records CRLF and repeated reference offsets without guessing paths',()=>{
  const expression='![中文](attachments/x.png)';
  const text='First\r\n  '+expression+' \r\n\r\n'+expression;
  const refs=readInlineImages(text);
  assert.equal(refs.length,2);
  assert.ok(refs[0].start<refs[1].start);
  for(const ref of refs)assert.equal(text.slice(ref.start,ref.end),expression);
});
