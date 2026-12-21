'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
function load(path){
  const built=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,format:'cjs',platform:'node',target:'node22'}).outputFiles[0].text;
  const mod=new Module(path,module);mod.filename=path;mod.paths=Module._nodeModulePaths(process.cwd());
  mod._compile(built,path);return mod.exports;
}
const {makeDraft,parseDraft,collectDrafts}=load('src/settings/equipment/characteristic-draft.ts');
const {BUILTIN_EQUIPMENT_CATALOG:catalog}=load('src/domain/equipment/catalog.ts');
const {equipmentFields}=load('src/domain/equipment/catalog-view.ts');
const {isFieldVisible}=load('src/domain/equipment/model.ts');
const {equipmentText}=load('src/locales/equipment.ts');
const field=id=>catalog.fields.find(f=>f.id===id);
const parse=(id,change)=>parseDraft(field(id),{...makeDraft(field(id)),...change});
test('all eleven field kinds round-trip and optional unknowns remain absent',()=>{
  const examples={
    quantity:{kind:'integer',value:2,unitId:'piece'},
    'unit-weight':{kind:'number',value:2.5,unitId:'kg'},
    'weight-range':{kind:'range',min:0,max:10,unitId:'kg'},
    'speed-steps':{kind:'range-step',min:1,max:10,step:0.5,unitId:'km-h'},
    'incline-list':{kind:'number-list',values:[4,8,10,11,12,13],unitId:'deg'},
    'weight-stock':{kind:'value-quantity',values:[{value:3,quantity:1},{value:5,quantity:2}],unitId:'kg'},
    'weight-mode':{kind:'select',value:'set'},
    'limb-use':{kind:'multi-select',values:['unilateral','bilateral']},
    'jumping-allowed':{kind:'boolean',value:false},
    brand:{kind:'text',value:'中文'},
    notes:{kind:'multiline',value:'Русский\nEspañol'}
  };
  assert.equal(new Set(Object.values(examples).map(v=>v.kind)).size,11);
  for(const [id,value] of Object.entries(examples)){
    assert.deepEqual(parseDraft(field(id),makeDraft(field(id),value)).value,value,id);
    assert.deepEqual(parseDraft(field(id),makeDraft(field(id))),{},id);
  }
  assert.equal(makeDraft(field('quantity')).text,'');
  assert.equal(makeDraft(field('unit-weight')).unitId,'');
  assert.deepEqual(makeDraft(field('weight-stock')).rows,[{value:'',quantity:''}]);
});
test('decimal point and comma work, blank is not zero; invalid and incomplete drafts cannot be saved',()=>{
  assert.deepEqual(parse('unit-weight',{text:'2,75',unitId:'kg'}),{value:{kind:'number',value:2.75,unitId:'kg'}});
  assert.deepEqual(parse('unit-weight',{text:'0',unitId:'lb'}),{value:{kind:'number',value:0,unitId:'lb'}});
  assert.equal(parse('unit-weight',{text:'10'}).issue,'invalidUnit');
  for(const text of ['2,3.4','Infinity','NaN','0x12','1 000','-']){
    assert.equal(parse('unit-weight',{text,unitId:'kg'}).issue,'invalidNumber');
  }
  assert.equal(parse('quantity',{text:'1.5'}).issue,'invalidValue');
  assert.equal(parse('quantity',{text:'0'}).issue,'invalidValue');
  assert.equal(parse('weight-range',{numbers:['1',''],unitId:'kg'}).issue,'incomplete');
  assert.equal(parse('weight-range',{numbers:['10','1'],unitId:'kg'}).issue,'invalidValue');
  assert.equal(parse('speed-steps',{numbers:['1','10','4'],unitId:'km-h'}).issue,'invalidValue');
  assert.equal(parse('incline-list',{numbers:['4','4'],unitId:'deg'}).issue,'invalidValue');
  assert.equal(parse('weight-stock',{rows:[{value:'5',quantity:''}],unitId:'kg'}).issue,'incomplete');
  assert.equal(parse('weight-stock',{rows:[{value:'5',quantity:'0'}],unitId:'kg'}).issue,'invalidValue');
  assert.deepEqual(parse('weight-stock',{rows:[{value:'5',quantity:'2'},{value:'',quantity:''}],unitId:'kg'}).value.values,[{value:5,quantity:2}]);
});
test('configuration switches retain hidden valid and partial invalid drafts without changing the source',()=>{
  const item={id:'a',categoryId:'free-weights',typeId:'dumbbell',name:'A'};
  const fields=equipmentFields(catalog,item);
  const initial={'weight-mode':{kind:'select',value:'set'},'quantity':{kind:'integer',value:2,unitId:'piece'},
    'weight-stock':{kind:'value-quantity',unitId:'kg',values:[{value:5,quantity:2}]},notes:{kind:'multiline',value:''}};
  const original=structuredClone(initial),drafts=new Map(fields.map(f=>[f.id,makeDraft(f,initial[f.id])]));
  assert.equal(collectDrafts(fields,initial,drafts).dirty,false);
  drafts.get('weight-mode').text='fixed';
  drafts.get('unit-weight').text='7,5';drafts.get('unit-weight').unitId='kg';
  let result=collectDrafts(fields,initial,drafts);
  assert.equal(result.valid,true);
  assert.equal(isFieldVisible(field('weight-stock'),result.values),false);
  assert.deepEqual(result.values['weight-stock'],initial['weight-stock']);
  assert.deepEqual(result.values.notes,initial.notes);
  drafts.get('unit-weight').text='-';
  drafts.get('weight-mode').text='set';
  result=collectDrafts(fields,initial,drafts);
  assert.equal(result.valid,false);
  assert.equal(result.issues['unit-weight'],'invalidNumber');
  assert.equal(isFieldVisible(field('unit-weight'),result.values),false);
  drafts.set('unit-weight',makeDraft(field('unit-weight')));
  result=collectDrafts(fields,initial,drafts);
  assert.equal(result.valid,true);assert.equal(result.dirty,false);
  assert.deepEqual(initial,original);
  drafts.get('quantity').text='3';
  assert.equal(collectDrafts(fields,initial,drafts).stockMismatch,true);
});
test('unit changes require explicit interpretation and never convert numbers',()=>{
  const saved={kind:'number',value:7.25,unitId:'kg'};
  const draft=makeDraft(field('unit-weight'),saved);
  draft.unitId='lb';
  assert.deepEqual(parseDraft(field('unit-weight'),draft).value,{kind:'number',value:7.25,unitId:'lb'});
  assert.equal(saved.unitId,'kg');
});
test('editor copy is complete in four supported languages',()=>{
  const keys=Object.keys(equipmentText('en')).sort();
  for(const locale of ['en','es','ru','zh-CN']){
    const txt=equipmentText(locale);
    assert.deepEqual(Object.keys(txt).sort(),keys);
    for(const value of Object.values(txt))assert.ok(value.trim());
  }
});
