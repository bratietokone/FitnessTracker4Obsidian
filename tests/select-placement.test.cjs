'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const Module=require('node:module');
const built=buildSync({entryPoints:['src/views/components/select-placement.ts'],bundle:true,write:false,format:'cjs',platform:'node',target:'node22'}).outputFiles[0].text;
const mod=new Module('select-placement',module);mod._compile(built,'select-placement.cjs');
const {selectPopupPlacement,selectPopupWidth}=mod.exports;
const rect=(left,top,right,bottom)=>({left,top,right,bottom});
const screen=rect(0,0,900,700);
test('a short list opens below its anchor without unnecessary height',()=>{
  assert.deepEqual(selectPopupPlacement(rect(100,300,350,330),screen,90),{left:100,top:334,width:250,maxHeight:90});
});
test('a long list has a bounded scroll area and opens above a low anchor',()=>{
  assert.deepEqual(selectPopupPlacement(rect(100,620,450,655),screen,4000),{left:100,top:316,width:350,maxHeight:300});
});
test('a short viewport uses its larger available side instead of extending past the window',()=>{
  assert.deepEqual(selectPopupPlacement(rect(10,110,110,146),rect(0,0,300,250),800),{left:10,top:8,width:180,maxHeight:98});
});
test('the list clamps to the window on the right, with a readable width for compact fields',()=>{
  assert.deepEqual(selectPopupPlacement(rect(860,10,895,45),screen,70),{left:712,top:49,width:180,maxHeight:70});
});
test('viewport coordinates honor a mobile visual viewport offset and narrow width',()=>{
  const visible=rect(60,40,210,310);
  assert.equal(selectPopupWidth(rect(70,80,100,115),visible),134);
  assert.deepEqual(selectPopupPlacement(rect(70,80,100,115),visible,900),{left:68,top:119,width:134,maxHeight:183});
});
test('zero available height never produces a negative popup size',()=>{
  assert.equal(selectPopupPlacement(rect(0,0,100,80),rect(0,0,120,70),800).maxHeight,0);
});
