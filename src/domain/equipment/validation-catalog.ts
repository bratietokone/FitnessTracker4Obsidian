import { equipmentCatalog, locationCategories } from './catalog-view';
import { BUILTIN_LOCATION_FIELD_IDS } from './catalog';
import type { Catalog, CustomCatalog, FieldDefinition } from './model';
import { acyclic, array, choice, fail, finite, header, id, ids, keys, record, references, text, unique } from './validation-primitives';

const numericKinds=['number','integer','range','range-step','number-list','value-quantity'] as const;
const kinds=[...numericKinds,'select','multi-select','boolean','text','multiline'] as const;
const dimensions=['mass','length','speed','force','angle','grade','power','time','count','resistance','custom'] as const;
function validLabel(value:unknown,path:string):void {
  if(typeof value==='string'){text(value,path);return;}
  const raw=record(value,path),locales=['en','es','ru','zh-CN'];
  keys(raw,locales,[],path);
  for(const locale of locales)text(raw[locale],path+'.'+locale);
}
function definition(value:unknown,path:string,extra:string[]=[]) {
  const raw=record(value,path);
  keys(raw,['id','label',...extra],[],path);
  id(raw.id,path);validLabel(raw.label,path);
  return raw;
}
function fieldDefinition(value:unknown):void {
  const path='catalog field',raw=record(value,path),kind=choice(raw.kind,kinds,path);
  const numeric=numericKinds.some(k=>k===kind);
  const select=kind==='select'||kind==='multi-select';
  keys(raw,['id','label','kind',...(select?['options']:[])],
    ['description','visibleWhen',...(numeric?['unitIds','minimum','maximum']:[])],path);
  id(raw.id,path);validLabel(raw.label,path);
  if(raw.description!==undefined)validLabel(raw.description,path);
  if(raw.unitIds!==undefined)ids(raw.unitIds,path+'.unitIds');
  const min=raw.minimum===undefined?undefined:finite(raw.minimum,path);
  const max=raw.maximum===undefined?undefined:finite(raw.maximum,path);
  if(min!==undefined&&max!==undefined&&min>max)fail(path,'reversed limits');
  if(select){
    const options=array(raw.options,path).map(v=>id(definition(v,path+'.option').id,path));
    if(!options.length)fail(path,'empty choices');
    unique(options,path);
  }
  if(raw.visibleWhen!==undefined){
    const conditions=array(raw.visibleWhen,path).map(value=>{
      const condition=record(value,path);
      keys(condition,['fieldId','equals'],[],path);
      if(!['number','string','boolean'].includes(typeof condition.equals))fail(path,'invalid condition');
      if(typeof condition.equals==='number')finite(condition.equals,path);
      return id(condition.fieldId,path);
    });
    unique(conditions,path+'.visibleWhen');
  }
}
function referenceMap(value:unknown,path:string):void {
  for(const [key,list] of Object.entries(record(value,path))){
    id(key,path);ids(list,path+'.'+key);
  }
}
export function validateFieldScope(fields:readonly FieldDefinition[],path:string):void {
  const allowed=new Set(fields.map(f=>f.id));
  for(const field of fields)for(const condition of field.visibleWhen??[])
    if(!allowed.has(condition.fieldId))fail(path,'missing controller '+condition.fieldId+' for '+field.id);
}
export function validateCustomCatalog(value:unknown):CustomCatalog {
  const raw=header(value,'fitness-custom-equipment-catalog',
    ['categories','types','fields','units','globalFieldIds','typeFields','fieldUnits','locationCategories','locationFieldIds']);
  for(const key of ['categories','locationCategories'])for(const entry of array(raw[key],key))definition(entry,key);
  for(const entry of array(raw.types,'types')){
    const type=definition(entry,'type',['categoryId','fieldIds']);
    id(type.categoryId,'type.categoryId');ids(type.fieldIds,'type.fieldIds');
  }
  for(const entry of array(raw.fields,'fields'))fieldDefinition(entry);
  for(const entry of array(raw.units,'units')){
    const unit=definition(entry,'unit',['dimension']);
    choice(unit.dimension,dimensions,'unit.dimension');
  }
  ids(raw.globalFieldIds,'globalFieldIds');ids(raw.locationFieldIds,'locationFieldIds');
  referenceMap(raw.typeFields,'typeFields');referenceMap(raw.fieldUnits,'fieldUnits');
  const custom=value as CustomCatalog, catalog=equipmentCatalog(custom);
  locationCategories(custom);
  validateReferences(custom,catalog);
  return custom;
}
function validateReferences(custom:CustomCatalog,catalog:Catalog):void {
  const fields=new Map(catalog.fields.map(f=>[f.id,f]));
  const fieldIds=new Set(fields.keys());
  const units=new Set(catalog.units.map(u=>u.id));
  const categories=new Set(catalog.categories.map(c=>c.id));
  const types=new Set(catalog.types.map(t=>t.id));
  references(Object.keys(custom.typeFields),types,'typeFields');
  references(catalog.globalFieldIds,fieldIds,'globalFieldIds');
  for(const type of catalog.types){
    references([type.categoryId],categories,type.id);
    references(type.fieldIds,fieldIds,type.id);
    validateFieldScope(catalog.fields.filter(f=>catalog.globalFieldIds.includes(f.id)||type.fieldIds.includes(f.id)),type.id);
  }
  const locationIds=[...BUILTIN_LOCATION_FIELD_IDS,...custom.locationFieldIds];
  references(locationIds,fieldIds,'locationFieldIds');
  validateFieldScope(catalog.fields.filter(f=>locationIds.includes(f.id)),'location fields');
  for(const field of catalog.fields){
    if('unitIds' in field)references(field.unitIds??[],units,field.id);
    for(const condition of field.visibleWhen??[]){
      const controller=fields.get(condition.fieldId);
      if(!controller)fail(field.id,'missing visibility controller');
      const value=condition.equals;
      const valid=controller.kind==='select'?controller.options.some(o=>o.id===value):
        controller.kind==='boolean'?typeof value==='boolean':
        controller.kind==='number'||controller.kind==='integer'?typeof value==='number'&&Number.isFinite(value)&&
          (controller.kind!=='integer'||Number.isSafeInteger(value))&&
          (controller.minimum===undefined||value>=controller.minimum)&&(controller.maximum===undefined||value<=controller.maximum):
        controller.kind==='text'||controller.kind==='multiline'?typeof value==='string':false;
      if(!valid)fail(field.id,'invalid visibility controller or value');
    }
  }
  acyclic(new Map(catalog.fields.map(f=>[f.id,(f.visibleWhen??[]).map(c=>c.fieldId)])),'field visibility');
}
