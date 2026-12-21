'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
function load(path){
  const built=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,format:'cjs',platform:'node',target:'node22'}).outputFiles[0].text;
  const mod=new Module(path,module);mod.filename=path;mod.paths=Module._nodeModulePaths(process.cwd());mod._compile(built,path);return mod.exports;
}
const {emptyCustomCatalog,emptyInventory,emptyLocations}=load('src/domain/equipment/model.ts');
const {equipmentCatalog,equipmentFields,locationFields}=load('src/domain/equipment/catalog-view.ts');
const {editedLabel,putDefinition,removeDefinition,targetFields,setTargetFields,additionalUnits,setAdditionalUnits,validateCatalogChange,sameCatalog}=load('src/domain/equipment/catalog-changes.ts');
const {catalogText}=load('src/locales/equipment-catalog.ts');
const initial=()=>({customCatalog:emptyCustomCatalog(),inventory:emptyInventory(),locations:emptyLocations()});
const basic=()=>{
  let custom=emptyCustomCatalog();
  custom=putDefinition(custom,'categories',{id:'custom-cat',label:'Custom category'});
  custom=putDefinition(custom,'types',{id:'custom-type',label:'Custom type',categoryId:'custom-cat',fieldIds:[]});
  custom=putDefinition(custom,'units',{id:'custom-unit',label:'Custom unit',dimension:'custom'});
  custom=putDefinition(custom,'fields',{id:'custom-field',label:'Custom value',kind:'number',unitIds:['custom-unit']});
  return custom;
};
const customItem={id:'my-item',name:'My equipment',categoryId:'custom-cat',typeId:'custom-type',properties:{'custom-field':{kind:'number',unitId:'custom-unit',value:7}}};
const typeTarget={scope:'type',typeId:'custom-type'};
test('custom definitions preserve identity, multilingual labels and immutable prior snapshots',()=>{
  const base=basic(),copy=JSON.stringify(base);
  const oldLabel={en:'Name',es:'Nombre',ru:'Название','zh-CN':'名称'};
  assert.equal(editedLabel(oldLabel,'Название','ru'),oldLabel);
  assert.deepEqual(editedLabel(oldLabel,'  Другое  ','ru'),{...oldLabel,ru:'Другое'});
  const renamed=putDefinition(base,'types',{...base.types[0],label:editedLabel('Custom type','Renamed','ru')});
  assert.equal(renamed.types[0].id,'custom-type');
  assert.equal(renamed.types[0].label,'Renamed');
  assert.equal(JSON.stringify(base),copy);
  assert.equal(sameCatalog(base,{...base,types:[{label:'Custom type',fieldIds:[],categoryId:'custom-cat',id:'custom-type'}]}),true);
  assert.equal(sameCatalog(base,renamed),false);
  assert.equal(validateCatalogChange(initial(),renamed),null);
});
test('assignment edits never mutate built-ins, and custom scope choices retain existing partition',()=>{
  let custom=basic();
  const fixed=targetFields(custom,{scope:'type',typeId:'dumbbell'}).fixed;
  assert.ok(fixed.includes('weight-mode'));
  custom=setTargetFields(custom,{scope:'type',typeId:'dumbbell'},['custom-field']);
  assert.ok(equipmentFields(equipmentCatalog(custom),{id:'db',name:'DB',categoryId:'free-weights',typeId:'dumbbell'}).some(f=>f.id==='custom-field'));
  assert.ok(!equipmentCatalog(emptyCustomCatalog()).types.find(t=>t.id==='dumbbell').fieldIds.includes('custom-field'));
  custom={...custom,types:[{...custom.types[0],fieldIds:['custom-field']}],typeFields:{...custom.typeFields,'custom-type':['brand']}};
  assert.deepEqual(targetFields(custom,typeTarget).selected,['custom-field','brand']);
  assert.equal(setTargetFields(custom,typeTarget,['custom-field','brand']),custom);
  const updated=setTargetFields(custom,typeTarget,['custom-field','brand','model']);
  assert.deepEqual(updated.types[0].fieldIds,['custom-field','model']);
  assert.deepEqual(updated.typeFields['custom-type'],['brand']);
  custom=setTargetFields(custom,{scope:'global'},['brand']);
  assert.ok(equipmentCatalog(custom).globalFieldIds.includes('brand'));
  custom=setTargetFields(custom,{scope:'location'},['custom-field']);
  assert.ok(locationFields(custom,{id:'home',name:'Home',categoryId:'home'}).some(f=>f.id==='custom-field'));
  assert.equal(validateCatalogChange(initial(),custom),null);
});
test('incompatible edits and deletion of used definitions are rejected without touching data',()=>{
  const custom=setTargetFields(basic(),typeTarget,['custom-field']);
  const data={...initial(),customCatalog:custom,inventory:{...emptyInventory(),items:[customItem]}};
  const copy=JSON.stringify(data);
  assert.equal(validateCatalogChange(data,putDefinition(custom,'fields',{...custom.fields[0],label:'Renamed'})),null);
  for(const candidate of [
    removeDefinition(custom,'categories','custom-cat'),
    removeDefinition(custom,'types','custom-type'),
    removeDefinition(custom,'fields','custom-field'),
    removeDefinition(custom,'units','custom-unit'),
    setTargetFields(custom,typeTarget,[]),
    putDefinition(custom,'fields',{...custom.fields[0],minimum:8}),
    putDefinition(custom,'fields',{id:'custom-field',label:'Text',kind:'text'}),
    putDefinition(custom,'fields',{...custom.fields[0],unitIds:['kg']}),
    putDefinition(custom,'units',{...custom.units[0],dimension:'mass'}),
    putDefinition(custom,'types',{...custom.types[0],categoryId:'cardio'}),
  ])assert.ok(validateCatalogChange(data,candidate));
  assert.equal(JSON.stringify(data),copy);
  const noItems={...data,inventory:emptyInventory()};
  assert.equal(validateCatalogChange(noItems,removeDefinition(custom,'types','custom-type')),null);
});
test('choice label changes retain option IDs; removal with saved values is refused',()=>{
  let custom=basic();
  const field={id:'custom-mode',kind:'select',label:'Mode',options:[{id:'a',label:'A'},{id:'b',label:'B'}]};
  custom=putDefinition(custom,'fields',field);
  custom=setTargetFields(custom,typeTarget,['custom-mode']);
  const data={...initial(),customCatalog:custom,inventory:{...emptyInventory(),items:[{...customItem,properties:{'custom-mode':{kind:'select',value:'a'}}}]}};
  assert.equal(validateCatalogChange(data,putDefinition(custom,'fields',{...field,options:[{id:'a',label:'Renamed'},field.options[1]]})),null);
  assert.ok(validateCatalogChange(data,putDefinition(custom,'fields',{...field,options:[field.options[1]]})));
  const conditional=putDefinition(custom,'fields',{id:'conditional',kind:'text',label:'Conditional',visibleWhen:[{fieldId:'custom-mode',equals:'a'}]});
  assert.equal(validateCatalogChange(data,setTargetFields(conditional,typeTarget,['custom-mode','conditional'])),null);
  assert.ok(validateCatalogChange(data,setTargetFields(conditional,{scope:'global'},['conditional'])));
});
test('additional units leave existing unit IDs and populated values intact',()=>{
  const custom=basic(),before=additionalUnits(custom,'unit-weight');
  assert.ok(before.fixed.includes('kg'));
  assert.equal(setAdditionalUnits(custom,'unit-weight',[]),custom);
  const updated=setAdditionalUnits(custom,'unit-weight',['custom-unit']);
  assert.deepEqual(additionalUnits(updated,'unit-weight').selected,['custom-unit']);
  assert.ok(equipmentCatalog(updated).fields.find(f=>f.id==='unit-weight').unitIds.includes('kg'));
  assert.equal(validateCatalogChange(initial(),updated),null);
  assert.ok(validateCatalogChange(initial(),setAdditionalUnits(custom,'unit-weight',['unknown'])));
});
test('catalog UI translations cover every locale and format',()=>{
  const keys=Object.keys(catalogText('en')).sort();
  for(const locale of ['en','es','ru','zh-CN']){
    const txt=catalogText(locale);
    assert.deepEqual(Object.keys(txt).sort(),keys);
    for(const value of Object.values(txt))assert.ok(typeof value==='string'&&value.trim());
  }
});
const {FIELD_ASSIGNMENT_GROUPS,planFieldAssignment}=load('src/domain/equipment/assignment-groups.ts');
test('mode groups assign complete configurations to a belt in every scope, not unrelated fields',()=>{
  const data=initial(),catalog=equipmentCatalog(data.customCatalog);
  for(const target of [{scope:'type',typeId:'lifting-belt'},{scope:'global'},{scope:'location'}]){
    const {fixed,selected}=targetFields(data.customCatalog,target);
    for(const group of FIELD_ASSIGNMENT_GROUPS){
      const ids=planFieldAssignment(catalog,fixed,selected,group[0]);
      assert.deepEqual(ids,group.filter(id=>!fixed.includes(id)));
      assert.equal(validateCatalogChange(data,setTargetFields(data.customCatalog,target,[...selected,...ids])),null);
    }
  }
  assert.ok(!FIELD_ASSIGNMENT_GROUPS[1].includes('adjustments'));
  assert.ok(!FIELD_ASSIGNMENT_GROUPS[1].includes('resistance-mechanism'));
});
test('assignment planning completes partial groups and respects fixed and previously selected fields',()=>{
  const catalog=equipmentCatalog(emptyCustomCatalog());
  const group=FIELD_ASSIGNMENT_GROUPS[0];
  assert.deepEqual(planFieldAssignment(catalog,['weight-mode'],['unit-weight','diameter'],'weight-mode'),group.slice(2));
  assert.deepEqual(planFieldAssignment(catalog,group,[],'weight-mode'),[]);
  const target={scope:'type',typeId:'lifting-belt'};
  const data=initial(),custom=setTargetFields(data.customCatalog,target,['weight-mode','unit-weight','diameter']);
  assert.equal(validateCatalogChange(data,custom),null);
  const scope=targetFields(custom,target);
  assert.deepEqual(planFieldAssignment(equipmentCatalog(custom),scope.fixed,scope.selected,'weight-mode'),group.slice(2));
  assert.deepEqual(scope.selected,['weight-mode','unit-weight','diameter']);
});
test('custom dependencies are planned transitively; removing a controller or a stored group is blocked',()=>{
  let custom=basic();
  custom=putDefinition(custom,'fields',{id:'custom-switch',label:'Switch',kind:'boolean',visibleWhen:[{fieldId:'weight-mode',equals:'fixed'}]});
  custom=putDefinition(custom,'fields',{id:'custom-dependent',label:'Detail',kind:'text',visibleWhen:[{fieldId:'custom-switch',equals:true}]});
  const target={scope:'type',typeId:'lifting-belt'};
  const catalog=equipmentCatalog(custom),{fixed,selected}=targetFields(custom,target);
  const group=FIELD_ASSIGNMENT_GROUPS[0],planned=planFieldAssignment(catalog,fixed,selected,'custom-dependent');
  assert.deepEqual(planned,[...group,'custom-switch','custom-dependent']);
  const assigned=setTargetFields(custom,target,planned);
  assert.equal(validateCatalogChange(initial(),assigned),null);
  const missing=setTargetFields(assigned,target,planned.filter(id=>id!=='custom-switch'));
  assert.match(validateCatalogChange({...initial(),customCatalog:assigned},missing),/missing controller custom-switch for custom-dependent/);
  const data={...initial(),customCatalog:assigned,inventory:{...emptyInventory(),items:[
    {id:'belt',name:'Belt',categoryId:'accessories',typeId:'lifting-belt',properties:{'weight-mode':{kind:'select',value:'fixed'},'unit-weight':{kind:'number',unitId:'kg',value:1}}}
  ]}};
  assert.equal(validateCatalogChange(data,assigned),null);
  assert.ok(validateCatalogChange(data,setTargetFields(assigned,target,[])));
  const withInherited=planFieldAssignment(catalog,[...group,'custom-switch'],[],'custom-dependent');
  assert.deepEqual(withInherited,['custom-dependent']);
  assert.deepEqual(selected,[]);
});
