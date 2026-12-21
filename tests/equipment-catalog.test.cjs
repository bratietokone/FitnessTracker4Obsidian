'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');

function loadTypescript(path){
  const compiled=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,
    format:'cjs',platform:'node',target:'node22'}).outputFiles[0].text;
  const loaded=new Module(path,module);
  loaded.filename=path;loaded.paths=Module._nodeModulePaths(process.cwd());
  loaded._compile(compiled,path);return loaded.exports;
}
const {BUILTIN_EQUIPMENT_CATALOG:catalog,LOCATION_CATEGORIES,BUILTIN_LOCATION_FIELD_IDS,AVAILABILITY_OPTIONS}=loadTypescript('src/domain/equipment/catalog.ts');
const {emptyInventory,emptyLocations,emptyCustomCatalog,displayLabel,isFieldVisible}=loadTypescript('src/domain/equipment/model.ts');
const {equipmentCatalog,equipmentFields,locationCategories,locationFields,suggestedEquipmentName}=loadTypescript('src/domain/equipment/catalog-view.ts');
const locales=['en','es','ru','zh-CN'];
const idPattern=/^[a-z][a-z0-9-]*$/;
const byId=(items,id)=>items.find(item=>item.id===id);
function assertUnique(ids){
  assert.ok(ids.every(id=>idPattern.test(id)));
  assert.equal(new Set(ids).size,ids.length);
}
function assertLabels(label){
  for(const locale of locales) assert.ok(displayLabel(label,locale)?.trim(),locale);
  if(typeof label!=='string') assert.deepEqual(Object.keys(label).sort(),[...locales].sort());
}

test('complete built-in catalog has unique stable IDs, four translations and valid references',()=>{
  assert.equal(catalog.categories.length,11);
  assert.equal(catalog.types.length,123);
  for(const collection of [catalog.categories,catalog.types,catalog.fields,catalog.units,LOCATION_CATEGORIES,AVAILABILITY_OPTIONS]){
    assertUnique(collection.map(item=>item.id));
    for(const entry of collection) assertLabels(entry.label);
  }
  for(const category of catalog.categories) assert.ok(catalog.types.some(type=>type.categoryId===category.id));
  const fieldIds=catalog.fields.map(field=>field.id);
  for(const type of catalog.types){
    assert.ok(byId(catalog.categories,type.categoryId),type.id);
    assertUnique(type.fieldIds);
    assert.ok(type.fieldIds.every(id=>fieldIds.includes(id)),type.id);
    const available=new Set([...catalog.globalFieldIds,...type.fieldIds]);
    for(const id of available){
      const field=byId(catalog.fields,id);
      for(const rule of field.visibleWhen??[]) assert.ok(available.has(rule.fieldId),type.id+': '+id);
    }
  }
  for(const id of [...catalog.globalFieldIds,...BUILTIN_LOCATION_FIELD_IDS]) assert.ok(fieldIds.includes(id),id);
  for(const field of catalog.fields){
    if(field.description)assertLabels(field.description);
    if(field.unitIds){
      assertUnique(field.unitIds);
      assert.ok(field.unitIds.every(id=>byId(catalog.units,id)),field.id);
    }
    if(field.options){
      assertUnique(field.options.map(option=>option.id));
      for(const option of field.options)assertLabels(option.label);
    }
    for(const rule of field.visibleWhen??[]){
      const controller=byId(catalog.fields,rule.fieldId);
      assert.ok(controller.options.some(option=>option.id===rule.equals),field.id);
    }
  }
});

test('inventory and location suggestions never create records or imply quantity',()=>{
  const inventory=emptyInventory(),locations=emptyLocations();
  assert.deepEqual(inventory.items,[]);
  assert.deepEqual(locations.locations,[]);
  assert.equal(Object.hasOwn(locations,'mainLocationId'),false);
  assert.deepEqual(LOCATION_CATEGORIES.map(c=>c.id),['home','gym','outdoors','sport-facility','other']);
  const dumbbell={id:'mine',categoryId:'free-weights',typeId:'dumbbell',name:'Разборные гантели'};
  inventory.items.push(dumbbell);
  assert.equal(Object.hasOwn(dumbbell,'properties'),false);
  assert.equal(Object.hasOwn(dumbbell,'locationIds'),false);
  assert.deepEqual(emptyInventory().items,[]);
  assert.equal(suggestedEquipmentName(catalog,'dumbbell','ru'),'Гантели');
  assert.equal(suggestedEquipmentName(catalog,'dumbbell','es'),'Mancuernas');
  assert.equal(dumbbell.name,'Разборные гантели');
});

test('weight is explicitly per unit, sets support independent quantities, hidden values survive',()=>{
  const item={id:'my-dumbbells',categoryId:'free-weights',typeId:'dumbbell',name:'Set',properties:{
    'weight-mode':{kind:'select',value:'set'},
    'weight-stock':{kind:'value-quantity',unitId:'kg',values:[{value:2.5,quantity:1},{value:10,quantity:2},{value:15,quantity:3}]}
  }};
  const fields=equipmentFields(catalog,item);
  const stock=byId(fields,'weight-stock');
  assert.equal(stock.kind,'value-quantity');
  assert.ok(stock.unitIds.includes('lb'));
  assert.equal(byId(fields,'quantity').minimum,1);
  assert.equal(isFieldVisible(stock,item.properties),true);
  assert.equal(isFieldVisible(byId(fields,'unit-weight'),item.properties),false);
  const original=JSON.stringify(item.properties['weight-stock']);
  item.properties['weight-mode']={kind:'select',value:'stepped'};
  assert.equal(isFieldVisible(stock,item.properties),false);
  assert.equal(isFieldVisible(byId(fields,'weight-steps'),item.properties),true);
  assert.equal(JSON.stringify(item.properties['weight-stock']),original);
  assert.equal(isFieldVisible(stock,{}),false);
});

test('treadmill has independent speed and incline, including irregular discrete settings',()=>{
  const fields=equipmentFields(catalog,{id:'treadmill-1',categoryId:'cardio',typeId:'treadmill',name:'My treadmill'});
  assert.deepEqual(byId(fields,'speed-steps').unitIds,['km-h','m-s','mph']);
  assert.deepEqual(byId(fields,'incline-list').unitIds,['deg','percent-grade']);
  const values={'speed-mode':{kind:'select',value:'stepped'},'speed-steps':{kind:'range-step',min:1,max:10,step:0.5,unitId:'km-h'},
    'incline-mode':{kind:'select',value:'list'},'incline-list':{kind:'number-list',values:[4,8,10,11,12,13],unitId:'deg'}};
  assert.equal(isFieldVisible(byId(fields,'speed-steps'),values),true);
  assert.equal(isFieldVisible(byId(fields,'incline-list'),values),true);
  assert.equal(isFieldVisible(byId(fields,'incline-steps'),values),false);
  assert.equal(values['incline-list'].values[5],13);
});

test('identification is type-specific and existing values remain editable',()=>{
  const pullup={id:'bar',categoryId:'bodyweight',typeId:'pullup-bar',name:'Pull-up bar'};
  const ids=item=>equipmentFields(catalog,item).map(field=>field.id);
  for(const item of [pullup,{id:'db',categoryId:'free-weights',typeId:'dumbbell',name:'Dumbbells'}]){
    assert.ok(!ids(item).includes('brand'));
    assert.ok(!ids(item).includes('model'));
    assert.ok(ids(item).includes('quantity'));
    assert.ok(ids(item).includes('notes'));
  }
  assert.ok(ids(pullup).includes('load-limit'));
  for(const id of ['brand','model']){
    assert.ok(ids({id:'tm',categoryId:'cardio',typeId:'treadmill',name:'Treadmill'}).includes(id));
    assert.ok(ids({...pullup,fieldIds:[id]}).includes(id));
    assert.ok(ids({...pullup,properties:{[id]:{kind:'text',value:'Existing'}}}).includes(id));
  }
});

test('custom definitions extend global, type and individual fields without changing the built-ins',()=>{
  const custom=emptyCustomCatalog();
  custom.categories.push({id:'custom-category',label:'Custom category'});
  custom.types.push({id:'custom-type',categoryId:'custom-category',label:'我的器械',fieldIds:[]});
  custom.fields.push({id:'my-global',kind:'text',label:'Global'},{id:'my-type',kind:'boolean',label:'Type'},{id:'my-item',kind:'number',label:'Item',unitIds:['custom-unit']});
  custom.units.push({id:'custom-unit',dimension:'custom',label:'custom'});
  custom.fieldUnits['unit-weight']=['custom-unit'];
  custom.globalFieldIds.push('my-global');
  custom.typeFields.dumbbell=['my-type','my-type'];
  custom.locationCategories.push({id:'custom-place',label:'Club'});
  custom.locationFieldIds.push('my-item');
  const effective=equipmentCatalog(custom);
  assert.equal(suggestedEquipmentName(effective,'custom-type','ru'),'我的器械');
  const item={id:'a',categoryId:'free-weights',typeId:'dumbbell',name:'A',fieldIds:['my-item','my-global']};
  const ids=equipmentFields(effective,item).map(field=>field.id);
  assertUnique(ids);
  for(const id of ['my-global','my-type','my-item']) assert.ok(ids.includes(id));
  assert.equal(byId(catalog.types,'dumbbell').fieldIds.includes('my-type'),false);
  assert.ok(byId(effective.fields,'unit-weight').unitIds.includes('custom-unit'));
  assert.equal(byId(catalog.fields,'unit-weight').unitIds.includes('custom-unit'),false);
  assert.equal(locationCategories(custom).length,6);
  assert.ok(locationFields(custom,{id:'club',categoryId:'custom-place',name:'Club'}).some(field=>field.id==='my-item'));
  assert.throws(()=>equipmentFields(effective,{...item,categoryId:'cardio'}),/category\/type/);
  custom.fieldUnits['unit-weight'].push('missing');
  assert.throws(()=>equipmentCatalog(custom),/Unknown equipment unit/);
  custom.fieldUnits['unit-weight'].pop();
  custom.categories.push({id:'free-weights',label:'Collision'});
  assert.throws(()=>equipmentCatalog(custom),/Duplicate catalog ID/);
});

test('one multi-purpose item may have multiple locations and share resources without duplicating stock',()=>{
  const item={id:'machine',categoryId:'strength-machines',typeId:'multi-gym',name:'Machine',
    capabilityTypeIds:['lat-pulldown','training-bench'],locationIds:['home-1','gym-1'],sharedResourceIds:['plates-1']};
  const fields=equipmentFields(catalog,item);
  assertUnique(fields.map(field=>field.id));
  assert.ok(byId(fields,'resistance-mode'));
  assert.ok(byId(fields,'incline-mode'));
  assert.deepEqual(item.locationIds,['home-1','gym-1']);
  assert.deepEqual(item.sharedResourceIds,['plates-1']);
  assert.throws(()=>equipmentFields(catalog,{...item,capabilityTypeIds:['missing']}),/Unknown equipment capability/);
  assert.equal(isFieldVisible({id:'test',kind:'text',label:'Test',visibleWhen:[{fieldId:'jumping-allowed',equals:false}]},{}),false);
  assert.equal(isFieldVisible({id:'test',kind:'text',label:'Test',visibleWhen:[{fieldId:'jumping-allowed',equals:false}]},{'jumping-allowed':{kind:'boolean',value:false}}),true);
});
