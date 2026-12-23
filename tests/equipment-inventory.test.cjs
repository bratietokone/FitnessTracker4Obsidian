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
const {filterInventory,equipmentReferences,removeInventoryItem,putInventoryItem,resourceCandidates,additionalFieldChoices,equipmentScopeProblem}=load('src/domain/equipment/inventory-changes.ts');
const {BUILTIN_EQUIPMENT_CATALOG:catalog}=load('src/domain/equipment/catalog.ts');
const {equipmentFields,equipmentCatalog}=load('src/domain/equipment/catalog-view.ts');
const {emptyCustomCatalog,emptyLocations,emptyInventory}=load('src/domain/equipment/model.ts');
const {validateEquipmentData}=load('src/domain/equipment/validation.ts');
const {makeDraft,collectDrafts}=load('src/settings/equipment/characteristic-draft.ts');
const {inventoryText}=load('src/locales/equipment-inventory.ts');
const belt={id:'belt',name:'Атлетический пояс',categoryId:'accessories',typeId:'lifting-belt'};
const dumbbell={id:'dumbbell',name:'Гантели',categoryId:'free-weights',typeId:'dumbbell'};
const bar={id:'bar',name:'Турник',categoryId:'bodyweight',typeId:'pullup-bar'};
test('search combines localized type, name and category; normalizes case and inter-word spacing',()=>{
  const items=[belt,dumbbell,bar];
  assert.deepEqual(filterInventory(items,catalog,'ru','  ГАНТЕЛИ   ','free-weights'),[dumbbell]);
  assert.deepEqual(filterInventory(items,catalog,'en','dumbbells',''),[dumbbell]);
  assert.deepEqual(filterInventory(items,catalog,'en','ＬＩＦＴＩＮＧ belt','accessories'),[belt]);
  assert.deepEqual(filterInventory(items,catalog,'ru','турник','accessories'),[]);
  assert.equal(items.length,3);
  assert.deepEqual(filterInventory(items,catalog,'ru','missing',''),[]);
});
test('inventory edits and deletion preserve stable IDs, migration history and sibling records; incoming references block deletion',()=>{
  const linked={...dumbbell,sharedResourceIds:[belt.id]};
  const inventory={...emptyInventory(),legacyEquipmentMigrations:['exact old text'],items:[belt,linked,bar]};
  const copy=structuredClone(inventory);
  assert.deepEqual(equipmentReferences(inventory.items,belt.id),[linked]);
  assert.throws(()=>removeInventoryItem(inventory,belt.id),/referenced/);
  assert.throws(()=>removeInventoryItem(inventory,'unknown'),/Unknown/);
  assert.throws(()=>putInventoryItem(inventory,belt,true),/Duplicate/);
  assert.throws(()=>putInventoryItem(inventory,{...belt,id:'missing'},false),/Unknown/);
  const updated=putInventoryItem(inventory,{...linked,sharedResourceIds:[],name:'Renamed'},false);
  assert.deepEqual(removeInventoryItem(updated,belt.id).items,[updated.items[1],bar]);
  assert.deepEqual(removeInventoryItem(updated,belt.id).legacyEquipmentMigrations,copy.legacyEquipmentMigrations);
  assert.deepEqual(inventory,copy);
  const withoutLinked=removeInventoryItem(inventory,dumbbell.id);
  assert.deepEqual(withoutLinked.items,[belt,bar]);
});
test('shared-resource choices exclude self and direct/transitive cycles without excluding independent existing resources',()=>{
  const items=[belt,{...dumbbell,sharedResourceIds:[belt.id]},{...bar,sharedResourceIds:[dumbbell.id]},{...bar,id:'other'}];
  assert.deepEqual(resourceCandidates(items,belt.id).map(item=>item.id),['other']);
  assert.deepEqual(resourceCandidates(items,dumbbell.id).map(item=>item.id),['belt','other']);
  assert.deepEqual(resourceCandidates(items,'new-item'),items);
});
test('individual characteristics include logical groups and transitive controllers, and do not duplicate inherited fields',()=>{
  const choices=additionalFieldChoices(catalog,belt);
  const weight=choices.find(choice=>choice.id==='weight-mode');
  assert(weight.ids.includes('unit-weight')&&weight.ids.includes('weight-stock'));
  assert(!choices.some(choice=>choice.id==='unit-weight'||choice.id==='quantity'));
  const added={...belt,fieldIds:weight.ids};
  assert(!additionalFieldChoices(catalog,added).some(choice=>choice.id==='weight-mode'));
  assert.equal(equipmentScopeProblem(catalog,added,{},[]),undefined);
  assert.deepEqual(equipmentScopeProblem(catalog,{...belt,fieldIds:['unit-weight']},{},[]),{kind:'controller',ids:['weight-mode']});
  const custom=emptyCustomCatalog();
  custom.fields.push({id:'extra-a',label:'A',kind:'boolean'},{id:'extra-b',label:'B',kind:'text',visibleWhen:[{fieldId:'extra-a',equals:true}]});
  const extended=equipmentCatalog(custom);
  assert.deepEqual(additionalFieldChoices(extended,belt).find(choice=>choice.id==='extra-b').ids,['extra-a','extra-b']);
});
test('removing a capability or individual characteristic is blocked until valid and invalid hidden values are cleared',()=>{
  const item={...belt,capabilityTypeIds:['dumbbell'],fieldIds:['diameter']};
  const definitions=equipmentFields(catalog,item);
  const initial={'unit-weight':{kind:'number',value:7.5,unitId:'kg'},diameter:{kind:'number',value:20,unitId:'mm'}};
  const drafts=new Map(definitions.map(field=>[field.id,makeDraft(field,initial[field.id])]));
  drafts.get('diameter').text='-';
  const state=collectDrafts(definitions,initial,drafts);
  assert.deepEqual(equipmentScopeProblem(catalog,{...item,capabilityTypeIds:[]},state.values,Object.keys(state.issues)),{kind:'values',ids:['unit-weight']});
  assert.deepEqual(equipmentScopeProblem(catalog,{...item,fieldIds:[]},state.values,Object.keys(state.issues)),{kind:'values',ids:['diameter']});
  drafts.get('diameter').text='';drafts.get('unit-weight').text='';
  const cleared=collectDrafts(definitions,initial,drafts);
  assert.equal(equipmentScopeProblem(catalog,belt,cleared.values,Object.keys(cleared.issues)),undefined);
  const remounted=collectDrafts(definitions,initial,drafts);
  assert.deepEqual(remounted.values,{});assert(remounted.valid);
});
test('capabilities and location links validate without creating stock, locations or other items',()=>{
  const locations={...emptyLocations(),locations:[{id:'home',name:'Home',categoryId:'home'}]};
  const item={...belt,availability:'portable',locationIds:['home'],capabilityTypeIds:['dumbbell'],sharedResourceIds:[bar.id],fieldIds:['diameter']};
  const data={inventory:{...emptyInventory(),items:[item,bar]},locations,customCatalog:emptyCustomCatalog()};
  assert.deepEqual(validateEquipmentData(data),data);
  assert.equal(data.inventory.items.length,2);
  assert.equal(data.inventory.items[0].properties,undefined);
  for(const locale of ['en','es','ru','zh-CN'])assert(Object.values(inventoryText(locale)).every(value=>typeof value==='string'&&value.trim()));
});
