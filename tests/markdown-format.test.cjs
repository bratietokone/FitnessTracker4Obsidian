'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const code=esbuild.buildSync({entryPoints:['src/views/components/markdown-format.ts'],bundle:true,write:false,platform:'node',format:'cjs',target:'node22'}).outputFiles[0].text;
const m=new Module('markdown-format',module);m._compile(code,'markdown-format');
const {formatMarkdown}=m.exports;
function apply(text,start,end,action){
  const e=formatMarkdown(text,start,end,action);
  assert.ok(e);
  return {text:text.slice(0,e.start)+e.replacement+text.slice(e.end),start:e.selectionStart,end:e.selectionEnd};
}
test('inline formatting preserves surrounding source, selection and toggles',()=>{
  const text='Before words after';
  const bold=apply(text,7,12,'bold');
  assert.deepEqual(bold,{text:'Before **words** after',start:9,end:14});
  assert.equal(apply(bold.text,bold.start,bold.end,'bold').text,text);
  assert.deepEqual(apply('',0,0,'italic'),{text:'**',start:1,end:1});
});
test('heading and list actions affect only selected complete lines',()=>{
  assert.equal(apply('A\nB\nC',2,3,'heading').text,'A\n## B\nC');
  assert.equal(apply('A\nB\nC',0,4,'number').text,'1. A\n2. B\nC');
  assert.equal(apply('- A\n- B',0,7,'bullet').text,'A\nB');
  assert.equal(apply('A\n\nB',0,4,'bullet').text,'- A\n\n- B');
});
test('image embeds and pending references remain untouched',()=>{
  for(const action of ['heading','bold','italic','bullet','number']){
    assert.equal(formatMarkdown('![[fitness-pending-image:inline-1.png]]',0,0,action),undefined);
    assert.equal(formatMarkdown('![alt](attachments/a.png)',0,4,action),undefined);
  }
  assert.equal(formatMarkdown('A\nB',0,3,'bold'),undefined);
  assert.equal(formatMarkdown('A',-1,0,'heading'),undefined);
});
