'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');

class TFile { constructor(path){this.path=path;} }
class TFolder { constructor(path){this.path=path;} }
function load(path){
  const built=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,format:'cjs',platform:'node',target:'node22',external:['obsidian']}).outputFiles[0].text;
  const mod=new Module(path,module);mod.filename=path;mod.paths=Module._nodeModulePaths(process.cwd());
  const original=Module._load;
  Module._load=function(request,parent,isMain){return request==='obsidian'?{TFile,TFolder}:original.call(this,request,parent,isMain);};
  try{mod._compile(built,path);return mod.exports;}finally{Module._load=original;}
}
const {emptyInventory,emptyLocations,emptyCustomCatalog}=load('src/domain/equipment/model.ts');
const {validateEquipmentData}=load('src/domain/equipment/validation.ts');
const {equipmentMarkdown,parseEquipmentMarkdown}=load('src/domain/equipment/markdown.ts');
const {EquipmentStore,DEFAULT_EQUIPMENT_FOLDER}=load('src/storage/equipment.ts');

function empty(){return {inventory:emptyInventory(),locations:emptyLocations(),customCatalog:emptyCustomCatalog()};}
function dumbbell(props={}){return {id:'my-dumbbell',categoryId:'free-weights',typeId:'dumbbell',name:'Гантели',...props};}
const location={id:'home-one',categoryId:'home',name:'Дом'};
function withItem(item=dumbbell()){
  const data=empty();data.inventory.items.push(item);return data;
}
function setup(){
  const files=new Map(),notes=new Map();
  let folder=DEFAULT_EQUIPMENT_FOLDER,legacy='  Гантели 5 кг\n跑步机\n\n',legacyReads=0,beforeProcess;
  const vault={configDir:'.obsidian',getAllLoadedFiles:()=>[...files.values()],getAbstractFileByPath:p=>files.get(p)??null,
    async createFolder(path){if(files.has(path))throw Error('already exists');files.set(path,new TFolder(path));},
    async create(path,data){if(files.has(path))throw Error('already exists');const file=new TFile(path);files.set(path,file);notes.set(path,data);return file;},
    async read(file){return notes.get(file.path);},
    async process(file,update){if(beforeProcess)await beforeProcess(file);notes.set(file.path,update(notes.get(file.path)));}
  };
  return {files,notes,vault,store:new EquipmentStore(vault,()=>folder,async()=>{legacyReads++;return legacy;}),
    setFolder:value=>{folder=value;},setLegacy:value=>{legacy=value;},legacyReads:()=>legacyReads,
    beforeProcess:callback=>{beforeProcess=callback;}};
}
test('empty dataset and optional values are valid without introducing defaults',()=>{
  const data=empty();
  assert.deepEqual(validateEquipmentData(data),data);
  const optional=withItem();
  assert.deepEqual(validateEquipmentData(optional),optional);
  assert.equal(Object.hasOwn(optional.inventory.items[0],'properties'),false);
  for(const name of ['', ' \t'])assert.throws(()=>validateEquipmentData(withItem(dumbbell({name}))),/expected text/);
  assert.throws(()=>validateEquipmentData(withItem(dumbbell({categoryId:'cardio'}))),/category\/type/);
  assert.throws(()=>validateEquipmentData(withItem(dumbbell({unknown:5}))),/unknown property/);
  assert.throws(()=>validateEquipmentData({...data,inventory:{...data.inventory,schemaVersion:2}}),/schema version/);
});
test('legacy identification values on simple equipment survive validation and persistence',async()=>{
  const item={id:'bar',categoryId:'bodyweight',typeId:'pullup-bar',name:'Pull-up bar',
    properties:{brand:{kind:'text',value:'Existing brand'},model:{kind:'text',value:'Existing model'}}};
  const data=withItem(item);
  assert.deepEqual(validateEquipmentData(data),data);
  const fixture=setup(),snapshot=await fixture.store.read();
  await fixture.store.save(snapshot,'inventory',data.inventory);
  assert.deepEqual((await fixture.store.read()).data.inventory.items,[item]);
  assert.throws(()=>validateEquipmentData(withItem({...item,properties:{brand:{kind:'number',value:1}}})));
  assert.throws(()=>validateEquipmentData(withItem({...item,properties:{'speed-list':{kind:'number-list',unitId:'km-h',values:[1]}}})));
});
test('catalog saves reject changing the dimension of an assigned unit and preserve all notes',async()=>{
  const fixture=setup(),initial=await fixture.store.read();
  const custom=initial.data.customCatalog;
  custom.units.push({id:'custom-unit',label:'Custom unit',dimension:'custom'});
  custom.fieldUnits['unit-weight']=['custom-unit'];
  await fixture.store.save(initial,'customCatalog',custom);
  const snapshot=await fixture.store.read();
  const changed={...snapshot.data.customCatalog,units:[{...snapshot.data.customCatalog.units[0],dimension:'mass'}]};
  const before=JSON.stringify([...fixture.notes]);
  await assert.rejects(()=>fixture.store.save(snapshot,'customCatalog',changed),/Unit dimension is in use/);
  assert.equal(JSON.stringify([...fixture.notes]),before);
  assert.deepEqual((await fixture.store.read()).data.customCatalog,custom);
  assert.equal(fixture.notes.size,1);
});
test('all numeric kinds validate units, limits, quantity, grid and hidden values',()=>{
  const custom=emptyCustomCatalog();
  custom.fields.push({id:'number',label:'Number',kind:'number',minimum:-2,maximum:5},
    {id:'range',label:'Range',kind:'range',unitIds:['kg']},
    {id:'list',label:'List',kind:'number-list',unitIds:['deg']},
    {id:'flag',label:'Flag',kind:'boolean'},
    {id:'choice',label:'Choice',kind:'multi-select',options:[{id:'one',label:'One'}]});
  custom.globalFieldIds.push('number','range','list','flag','choice');
  const properties={'quantity':{kind:'integer',value:3,unitId:'piece'},
    'weight-mode':{kind:'select',value:'set'},
    'unit-weight':{kind:'number',value:2.5,unitId:'kg'}, // retained, hidden
    'weight-stock':{kind:'value-quantity',unitId:'kg',values:[{value:2.5,quantity:1},{value:5,quantity:2}]},
    'weight-steps':{kind:'range-step',min:0.1,max:0.3,step:0.1,unitId:'kg'},
    number:{kind:'number',value:-1.5},range:{kind:'range',min:0,max:10,unitId:'kg'},
    list:{kind:'number-list',values:[4,8,10,11,12,13],unitId:'deg'},flag:{kind:'boolean',value:false},
    choice:{kind:'multi-select',values:['one']},notes:{kind:'multiline',value:'中文\nРусский'}};
  const data={...withItem(dumbbell({properties})),customCatalog:custom};
  assert.deepEqual(validateEquipmentData(data),data);
  for(const [key,value] of [
    ['quantity',{kind:'integer',value:0,unitId:'piece'}],
    ['quantity',{kind:'integer',value:1.5,unitId:'piece'}],
    ['quantity',{kind:'integer',value:4,unitId:'piece'}],
    ['unit-weight',{kind:'number',value:1}],['unit-weight',{kind:'number',value:1,unitId:'mph'}],
    ['unit-weight',{kind:'number',value:NaN,unitId:'kg'}],
    ['number',{kind:'number',value:6}],['number',{kind:'number',value:1,unitId:'kg'}],
    ['range',{kind:'range',min:5,max:2,unitId:'kg'}],
    ['weight-steps',{kind:'range-step',min:1,max:10,step:0,unitId:'kg'}],
    ['weight-steps',{kind:'range-step',min:1,max:10,step:4,unitId:'kg'}],
    ['weight-stock',{kind:'value-quantity',unitId:'kg',values:[{value:5,quantity:0}]}],
    ['weight-stock',{kind:'value-quantity',unitId:'kg',values:[{value:5,quantity:1},{value:5,quantity:2}]}],
    ['list',{kind:'number-list',values:[4,4],unitId:'deg'}],
    ['flag',{kind:'boolean',value:null}],['weight-mode',{kind:'select',value:'unknown'}],
    ['choice',{kind:'multi-select',values:['one','one']}],['choice',{kind:'multi-select',values:['two']}],
    ['speed-list',{kind:'number-list',values:[2],unitId:'mph'}],
    ['unit-weight',{kind:'number',value:3,unitId:'kg',extra:true}]
  ]){
    const changed={...data,inventory:{...data.inventory,items:[dumbbell({properties:{...properties,[key]:value}})]}};
    assert.throws(()=>validateEquipmentData(changed),undefined,key);
  }
  assert.equal(data.inventory.items[0].properties['unit-weight'].value,2.5);
});
test('catalog accepts additive fields and rejects bad references, definitions and visibility cycles',()=>{
  const data=empty(),custom=data.customCatalog;
  custom.units.push({id:'custom-unit',dimension:'custom',label:'My unit'});
  custom.fieldUnits['unit-weight']=['custom-unit'];
  custom.fields.push({id:'my-field',label:'Custom',kind:'boolean'});
  custom.typeFields.dumbbell=['my-field'];
  assert.deepEqual(validateEquipmentData(data),data);
  for(const change of [
    c=>c.categories.push({id:'free-weights',label:'Collision'}),
    c=>c.types.push({id:'new-type',label:'New',categoryId:'bad',fieldIds:[]}),
    c=>c.typeFields.missing=['my-field'],
    c=>c.typeFields.dumbbell=['missing'],
    c=>c.fieldUnits['unit-weight']=['missing'],
    c=>c.fields.push({id:'bad',label:'Bad',kind:'number',minimum:5,maximum:3}),
    c=>c.fields.push({id:'bad',label:'Bad',kind:'select',options:[]}),
    c=>c.fields.push({id:'bad',label:{en:'Missing'},kind:'text'}),
    c=>c.fields.push({id:'bad',label:'Bad',kind:'boolean',visibleWhen:[{fieldId:'bad',equals:true}]}),
    c=>c.fields.push({id:'bad',label:'Bad',kind:'text',visibleWhen:[{fieldId:'weight-mode',equals:'unknown'}]}),
    c=>c.globalFieldIds.push('missing')
  ]){
    const draft=structuredClone(data);change(draft.customCatalog);
    assert.throws(()=>validateEquipmentData(draft));
  }
});
test('location and shared-resource links are explicit; duplicates, dangling and circular links fail',()=>{
  const data=withItem(dumbbell({locationIds:[location.id],sharedResourceIds:['plates']}));
  data.locations.locations.push(location);data.locations.mainLocationId=location.id;
  data.inventory.items.push({id:'plates',categoryId:'free-weights',typeId:'plate',name:'Plates'});
  assert.deepEqual(validateEquipmentData(data),data);
  for(const modify of [
    d=>d.locations.locations.pop(),d=>d.locations.mainLocationId='unknown',
    d=>d.inventory.items.push(dumbbell()),
    d=>d.inventory.items[0].locationIds.push(location.id),
    d=>d.inventory.items[0].sharedResourceIds=['missing'],
    d=>d.inventory.items[0].sharedResourceIds=['my-dumbbell'],
    d=>d.inventory.items[1].sharedResourceIds=['my-dumbbell'],
    d=>d.inventory.items[0].capabilityTypeIds=['missing'],
    d=>d.locations.locations[0].properties={'jumping-allowed':{kind:'boolean',value:'false'}},
    d=>d.locations.locations[0].properties={'unit-weight':{kind:'number',value:10,unitId:'kg'}}
  ]){
    const draft=structuredClone(data);modify(draft);assert.throws(()=>validateEquipmentData(draft));
  }
});
test('read/cancel never writes; documents save independently with explicit references',async()=>{
  const {store,notes,files,legacyReads}=setup();
  let snapshot=await store.read();
  assert.deepEqual(snapshot.data,empty());assert.equal(files.size,0);assert.equal(legacyReads(),0);
  const inventory={...emptyInventory(),items:[dumbbell({locationIds:[location.id]})]};
  await assert.rejects(store.save(snapshot,'inventory',inventory),/unknown reference/);
  assert.equal(files.size,0);
  const placeFile=await store.save(snapshot,'locations',{...emptyLocations(),locations:[location]});
  assert.equal(placeFile.path,'Fitness/equipment/locations.md');assert.equal(notes.size,1);
  snapshot=await store.read();
  const invFile=await store.save(snapshot,'inventory',inventory);
  assert.equal(invFile.path,'Fitness/equipment/inventory.md');assert.equal(notes.size,2);
  snapshot=await store.read();
  await assert.rejects(store.save(snapshot,'locations',emptyLocations()),/unknown reference/);
  const catFile=await store.save(snapshot,'customCatalog',emptyCustomCatalog());
  assert.equal(catFile.path,'Fitness/equipment/custom-catalog.md');
  assert.deepEqual((await store.read()).data.inventory,inventory);
});
test('managed Markdown preserves unrelated prose, CRLF and multilingual content; malformed notes refuse writes',async()=>{
  const {store,notes}=setup();
  const first=await store.read();
  const file=await store.save(first,'inventory',{...emptyInventory(),items:[dumbbell({properties:{notes:{kind:'multiline',value:'中文\n```\nEspañol'}}})]});
  const old=notes.get(file.path).replaceAll('\n','\r\n')+'\r\nManual text\r\n';
  notes.set(file.path,old);
  const snapshot=await store.read();
  const updated=structuredClone(snapshot.data.inventory);updated.items[0].name='Новое название';
  await store.save(snapshot,'inventory',updated);
  const result=notes.get(file.path);
  assert.ok(result.endsWith('\r\nManual text\r\n'));
  assert.ok(!result.replaceAll('\r\n','').includes('\n'));
  assert.deepEqual(parseEquipmentMarkdown(result,'inventory'),updated);
  for(const bad of ['Unrelated note',result+'\n'+result,
    result.replace('"schemaVersion": 1','"schemaVersion": 2'),
    result.replace('"schemaVersion": 1','"schemaVersion": 1, "unknown": 1')]){
    notes.set(file.path,bad);await assert.rejects(store.read());assert.equal(notes.get(file.path),bad);
  }
});
test('safe paths, case and normalization collisions; destination changes never move files',async()=>{
  const {store,vault,notes,setFolder}=setup();
  for(const folder of ['../outside','.obsidian/plugins','C:/outside','Fitness//equipment','']){
    setFolder(folder);await assert.rejects(store.read(),/Invalid equipment storage folder/);
  }
  setFolder(DEFAULT_EQUIPMENT_FOLDER);
  const first=await store.read();await vault.createFolder('fitness');
  await assert.rejects(store.save(first,'inventory',emptyInventory()),/collision/);
  setFolder('New/equipment');
  const snapshot=await store.read();const file=await store.save(snapshot,'inventory',emptyInventory());
  setFolder('Other/equipment');await assert.rejects(store.save(snapshot,'inventory',emptyInventory()),/changed/);
  assert.ok(notes.has(file.path));assert.deepEqual((await store.read()).data,empty());
  await vault.create('Other/equipment/Inventory.md','Unrelated');await assert.rejects(store.read(),/collision/);
  setFolder('Café/equipment');await vault.createFolder('Cafe\u0301');await assert.rejects(store.read(),/collision/);
  setFolder('Blocked/equipment');await vault.create('Blocked','unrelated');await assert.rejects(store.read(),/collides/);
});
test('any stale sibling or target change blocks saving, including process-time target changes',async()=>{
  const {store,notes,beforeProcess}=setup();
  const file=await store.save(await store.read(),'inventory',emptyInventory());
  let snapshot=await store.read();
  const sibling=await store.save(snapshot,'locations',emptyLocations());
  await assert.rejects(store.save(snapshot,'inventory',emptyInventory()),/changed/);
  snapshot=await store.read();notes.set(sibling.path,notes.get(sibling.path)+'\nExternal');
  await assert.rejects(store.save(snapshot,'inventory',emptyInventory()),/changed/);
  snapshot=await store.read();
  beforeProcess(()=>{notes.set(file.path,notes.get(file.path)+'\nExternal target');});
  await assert.rejects(store.save(snapshot,'inventory',emptyInventory()),/changed/);
  assert.ok(notes.get(file.path).endsWith('External target'));
});
test('concurrent saves cannot race within one store; external creation is never overwritten',async()=>{
  const {store,notes,vault}=setup();
  let snapshot=await store.read();
  const first=store.save(snapshot,'inventory',emptyInventory());
  await assert.rejects(store.save(snapshot,'locations',emptyLocations()),/already in progress/);
  await first;
  snapshot=await store.read();
  await vault.create('Fitness/equipment/locations.md',equipmentMarkdown('locations',emptyLocations()));
  await assert.rejects(store.save(snapshot,'locations',{...emptyLocations(),locations:[location]}),/changed/);
  assert.deepEqual(parseEquipmentMarkdown(notes.get('Fitness/equipment/locations.md'),'locations'),emptyLocations());
});
test('migration is opt-in, preserves exact source, never guesses data or clears the profile',async()=>{
  const {store,notes,files,setLegacy,legacyReads}=setup();
  let snapshot=await store.read();
  const offer=await store.migrationOffer(snapshot);
  assert.equal(offer.text,'  Гантели 5 кг\n跑步机\n\n');assert.equal(files.size,0);
  assert.equal(legacyReads(),1);
  await assert.rejects(store.save(snapshot,'inventory',{...emptyInventory(),legacyEquipmentMigrations:[offer.text]}),/history/);
  assert.equal(files.size,0);
  setLegacy('Changed');await assert.rejects(store.confirmLegacyMigration(offer,emptyInventory()),/changed/);
  assert.equal(files.size,0);
  setLegacy(offer.text);
  const file=await store.confirmLegacyMigration(offer,{...emptyInventory(),items:[dumbbell()]});
  assert.deepEqual(parseEquipmentMarkdown(notes.get(file.path),'inventory').legacyEquipmentMigrations,[offer.text]);
  snapshot=await store.read();assert.equal(await store.migrationOffer(snapshot),null);
  await assert.rejects(store.confirmLegacyMigration(offer,emptyInventory()),/changed/);
  await assert.rejects(store.save(snapshot,'inventory',emptyInventory()),/history/);
  setLegacy('New equipment text');
  const next=await store.migrationOffer(snapshot);
  await store.confirmLegacyMigration(next,snapshot.data.inventory);
  const after=await store.read();
  assert.deepEqual(after.data.inventory.legacyEquipmentMigrations,[offer.text,'New equipment text']);
  assert.deepEqual(after.data.inventory.items,[dumbbell()]);
  assert.equal(await store.migrationOffer(after),null);
  assert.equal(notes.size,1);
});
test('duplicate JSON keys and fenced examples are not accepted as live managed data',()=>{
  const markdown=equipmentMarkdown('inventory',emptyInventory());
  const duplicated=markdown.replace('"schemaVersion": 1','"schemaVersion": 1, "schemaVersion": 1');
  assert.throws(()=>parseEquipmentMarkdown(duplicated,'inventory'),/Duplicate managed JSON key/);
  const escaped=markdown.replace('"schemaVersion": 1','"schemaVersion": 1, "schemaVersio\\u006e": 1');
  assert.throws(()=>parseEquipmentMarkdown(escaped,'inventory'),/Duplicate managed JSON key/);
  const fence=String.fromCharCode(96).repeat(4);
  const example=fence+'md\n'+markdown+'\n'+fence+'\n';
  assert.throws(()=>parseEquipmentMarkdown(example,'inventory'),/exactly one/);
  assert.deepEqual(parseEquipmentMarkdown(example+'\n'+markdown,'inventory'),emptyInventory());
});
