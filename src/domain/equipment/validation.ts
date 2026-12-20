import type { CustomCatalog, EquipmentInventory, EquipmentItem, TrainingLocation, TrainingLocations } from './model';
import { equipmentCatalog, equipmentFields, locationFields } from './catalog-view';
import { validateCustomCatalog, validateFieldScope } from './validation-catalog';
import { validateStock, validateValues } from './validation-values';
import { acyclic, array, choice, fail, header, id, ids, keys, record, references, text, unique } from './validation-primitives';

export interface EquipmentData {
  inventory:EquipmentInventory;
  locations:TrainingLocations;
  customCatalog:CustomCatalog;
}

export function validateInventory(value:unknown):EquipmentInventory {
  const raw=header(value,'fitness-equipment-inventory',['items'],['legacyEquipmentMigrations']);
  const itemIds=array(raw.items,'items').map(entry=>{
    const item=record(entry,'item');
    keys(item,['id','categoryId','typeId','name'],
      ['locationIds','availability','capabilityTypeIds','sharedResourceIds','fieldIds','properties'],'item');
    const itemId=id(item.id,'item.id');
    id(item.categoryId,itemId);id(item.typeId,itemId);text(item.name,itemId);
    for(const key of ['locationIds','capabilityTypeIds','sharedResourceIds','fieldIds'])
      if(item[key]!==undefined)ids(item[key],itemId+'.'+key);
    if(item.availability!==undefined)choice(item.availability,['stationary','portable','public','conditional'],itemId);
    if(item.properties!==undefined)record(item.properties,itemId+'.properties');
    return itemId;
  });
  unique(itemIds,'items');
  if(raw.legacyEquipmentMigrations!==undefined)
    unique(array(raw.legacyEquipmentMigrations,'migration').map(v=>text(v,'migration')),'migration');
  return value as EquipmentInventory;
}
export function validateLocations(value:unknown):TrainingLocations {
  const raw=header(value,'fitness-training-locations',['locations'],['mainLocationId']);
  const locationIds=array(raw.locations,'locations').map(entry=>{
    const location=record(entry,'location');
    keys(location,['id','categoryId','name'],['fieldIds','properties'],'location');
    const locationId=id(location.id,'location.id');
    id(location.categoryId,locationId);text(location.name,locationId);
    if(location.fieldIds!==undefined)ids(location.fieldIds,locationId+'.fieldIds');
    if(location.properties!==undefined)record(location.properties,locationId+'.properties');
    return locationId;
  });
  unique(locationIds,'locations');
  if(raw.mainLocationId!==undefined)references([id(raw.mainLocationId,'mainLocationId')],new Set(locationIds),'mainLocationId');
  return value as TrainingLocations;
}
export { validateCustomCatalog };

function validateItemFields(item:EquipmentItem,catalog:ReturnType<typeof equipmentCatalog>):void {
  const fields=equipmentFields(catalog,item);
  validateFieldScope(fields,item.id);
  if(item.properties!==undefined)validateStock(validateValues(item.properties,fields,item.id),item.id);
}
function validateLocationFields(location:TrainingLocation,custom:CustomCatalog):void {
  const fields=locationFields(custom,location);
  validateFieldScope(fields,location.id);
  if(location.properties!==undefined)validateValues(location.properties,fields,location.id);
}

/** Validate the complete resulting dataset before any individual document is saved. */
export function validateEquipmentData(value:unknown):EquipmentData {
  const raw=record(value,'equipment');
  keys(raw,['inventory','locations','customCatalog'],[],'equipment');
  const customCatalog=validateCustomCatalog(raw.customCatalog);
  const inventory=validateInventory(raw.inventory),locations=validateLocations(raw.locations);
  const catalog=equipmentCatalog(customCatalog),locationIds=new Set(locations.locations.map(l=>l.id));
  const itemIds=new Set(inventory.items.map(item=>item.id));
  for(const location of locations.locations)validateLocationFields(location,customCatalog);
  for(const item of inventory.items){
    references(item.locationIds??[],locationIds,item.id+'.locationIds');
    references(item.sharedResourceIds??[],itemIds,item.id+'.sharedResourceIds');
    if((item.capabilityTypeIds??[]).includes(item.typeId))fail(item.id,'redundant primary capability');
    validateItemFields(item,catalog);
  }
  acyclic(new Map(inventory.items.map(item=>[item.id,item.sharedResourceIds??[]])),'shared resources');
  return {inventory,locations,customCatalog};
}
