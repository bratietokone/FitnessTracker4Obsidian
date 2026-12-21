import { BUILTIN_EQUIPMENT_CATALOG, BUILTIN_LOCATION_FIELD_IDS } from './catalog';
import { equipmentCatalog } from './catalog-view';
import { displayLabel, type CustomCatalog, type EquipmentCategory, type EquipmentType, type FieldDefinition, type Label, type UnitDefinition } from './model';
import { validateEquipmentData, type EquipmentData } from './validation';
import type { UiLocale } from '../../locales';

export interface CatalogCollections {
  categories:EquipmentCategory;
  types:EquipmentType;
  fields:FieldDefinition;
  units:UnitDefinition;
  locationCategories:EquipmentCategory;
}
export type CatalogCollection=keyof CatalogCollections;
export type FieldTarget={scope:'global'}|{scope:'location'}|{scope:'type';typeId:string};

export function editedLabel(original:Label|undefined,value:string,locale:UiLocale):Label {
  if(original===undefined)return value.trim();
  if(displayLabel(original,locale)===value)return original;
  return typeof original==='string'?value.trim():{...original,[locale]:value.trim()};
}
export function definitions<K extends CatalogCollection>(catalog:CustomCatalog,key:K):readonly CatalogCollections[K][] {
  const collections:{[K in CatalogCollection]:CatalogCollections[K][]}=catalog;
  return collections[key];
}
/** Only the user-owned collection is changed; identity never depends on the label. */
export function putDefinition<K extends CatalogCollection>(catalog:CustomCatalog,key:K,value:CatalogCollections[K]):CustomCatalog {
  const values=definitions(catalog,key);
  return {...catalog,[key]:values.some(entry=>entry.id===value.id)
    ?values.map(entry=>entry.id===value.id?value:entry):[...values,value]};
}
export function removeDefinition(catalog:CustomCatalog,key:CatalogCollection,id:string):CustomCatalog {
  // No cascade: validation explains which assignments or records must be resolved first.
  return {...catalog,[key]:definitions(catalog,key).filter(entry=>entry.id!==id)};
}
export function targetFields(catalog:CustomCatalog,target:FieldTarget):{fixed:readonly string[];selected:string[]} {
  if(target.scope==='global')return {fixed:BUILTIN_EQUIPMENT_CATALOG.globalFieldIds,selected:[...catalog.globalFieldIds]};
  if(target.scope==='location')return {fixed:BUILTIN_LOCATION_FIELD_IDS,selected:[...catalog.locationFieldIds]};
  const builtin=BUILTIN_EQUIPMENT_CATALOG.types.find(type=>type.id===target.typeId);
  const own=catalog.types.find(type=>type.id===target.typeId);
  if(!builtin&&!own)throw new Error('Unknown equipment type');
  return {fixed:[...new Set([...BUILTIN_EQUIPMENT_CATALOG.globalFieldIds,...catalog.globalFieldIds,...(builtin?.fieldIds??[])])],
    selected:[...new Set([...(own?.fieldIds??[]),...(catalog.typeFields[target.typeId]??[])])]};
}
function mapped(map:Partial<Record<string,string[]>>,id:string,values:readonly string[]):Partial<Record<string,string[]>> {
  const updated={...map};
  if(values.length)updated[id]=[...values];else delete updated[id];
  return updated;
}
/** For custom types keep the existing base/addition split, adding new fields to
 * the base definition. Built-in type definitions are never rewritten. */
export function setTargetFields(catalog:CustomCatalog,target:FieldTarget,selected:readonly string[]):CustomCatalog {
  if(target.scope==='global')return {...catalog,globalFieldIds:[...selected]};
  if(target.scope==='location')return {...catalog,locationFieldIds:[...selected]};
  const previous=targetFields(catalog,target);
  if(JSON.stringify(previous.selected)===JSON.stringify(selected))return catalog;
  const own=catalog.types.find(type=>type.id===target.typeId);
  if(!own)return {...catalog,typeFields:mapped(catalog.typeFields,target.typeId,selected)};
  const originalExtras=catalog.typeFields[own.id]??[];
  const base=selected.filter(id=>own.fieldIds.includes(id)||!originalExtras.includes(id));
  const extra=selected.filter(id=>originalExtras.includes(id));
  return {...putDefinition(catalog,'types',{...own,fieldIds:base}),typeFields:mapped(catalog.typeFields,own.id,extra)};
}
export function additionalUnits(catalog:CustomCatalog,fieldId:string):{fixed:readonly string[];selected:string[]} {
  const field=[...BUILTIN_EQUIPMENT_CATALOG.fields,...catalog.fields].find(f=>f.id===fieldId);
  if(!field||!('unitIds' in field)&&!['number','integer','range','range-step','number-list','value-quantity'].includes(field.kind))
    throw new Error('Unknown numeric field');
  return {fixed:'unitIds' in field?field.unitIds??[]:[],selected:[...(catalog.fieldUnits[fieldId]??[])]};
}
export function setAdditionalUnits(catalog:CustomCatalog,fieldId:string,selected:readonly string[]):CustomCatalog {
  const previous=additionalUnits(catalog,fieldId);
  if(JSON.stringify(previous.selected)===JSON.stringify(selected))return catalog;
  return {...catalog,fieldUnits:mapped(catalog.fieldUnits,fieldId,selected)};
}
export function assertCompatibleCatalogChange(before:CustomCatalog,after:CustomCatalog):void {
  const current=equipmentCatalog(before);
  for(const unit of before.units){
    const next=after.units.find(entry=>entry.id===unit.id);
    // A unit's meaning must not change in place after being assigned to a field.
    if(next&&next.dimension!==unit.dimension&&current.fields.some(field=>'unitIds' in field&&field.unitIds?.includes(unit.id)))
      throw new Error('Unit dimension is in use: '+unit.id);
  }
}
export function validateCatalogChange(data:EquipmentData,candidate:CustomCatalog):string|null {
  try{
    assertCompatibleCatalogChange(data.customCatalog,candidate);
    validateEquipmentData({...data,customCatalog:candidate});return null;
  }catch(error){return error instanceof Error?error.message:String(error);}
}

export function sameCatalog(left:CustomCatalog,right:CustomCatalog):boolean {
  const canonical=(value:CustomCatalog):string=>JSON.stringify(value,(_key,entry:unknown)=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return entry;
    return Object.fromEntries(Object.entries(entry).sort(([a],[b])=>a<b?-1:a>b?1:0));
  });
  return canonical(left)===canonical(right);
}
