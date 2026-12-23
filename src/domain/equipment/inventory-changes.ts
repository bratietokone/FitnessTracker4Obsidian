import { assignmentGroup, planFieldAssignment } from './assignment-groups';
import { equipmentFields } from './catalog-view';
import { displayLabel, type Catalog, type EquipmentInventory, type EquipmentItem, type FieldValues } from './model';
import { validateFieldScope } from './validation-catalog';
import type { UiLocale } from '../../locales';

export function equipmentTypeLabel(catalog:Catalog,item:EquipmentItem,locale:UiLocale):string {
  const category=catalog.categories.find(entry=>entry.id===item.categoryId);
  const type=catalog.types.find(entry=>entry.id===item.typeId);
  return [category?displayLabel(category.label,locale):item.categoryId,type?displayLabel(type.label,locale):item.typeId].join(' · ');
}

export function filterInventory(items:readonly EquipmentItem[],catalog:Catalog,locale:UiLocale,query:string,categoryId:string):EquipmentItem[] {
  const normalize=(text:string)=>text.normalize('NFKC').toLocaleLowerCase(locale);
  const words=normalize(query).trim().split(/\s+/).filter(Boolean);
  return items.filter(item=>(!categoryId||item.categoryId===categoryId)&&
    words.every(word=>normalize(item.name+' '+equipmentTypeLabel(catalog,item,locale)).includes(word)))
    .sort((a,b)=>a.name.localeCompare(b.name,locale)||a.id.localeCompare(b.id));
}

export function equipmentReferences(items:readonly EquipmentItem[],id:string):EquipmentItem[] {
  return items.filter(item=>item.sharedResourceIds?.includes(id));
}

/** Never silently remove another item's link or associated values. */
export function removeInventoryItem(inventory:EquipmentInventory,id:string):EquipmentInventory {
  if(!inventory.items.some(item=>item.id===id))throw Error('Unknown equipment item');
  if(equipmentReferences(inventory.items,id).length)throw Error('Equipment item is referenced by other equipment');
  return {...inventory,items:inventory.items.filter(item=>item.id!==id)};
}

export function putInventoryItem(inventory:EquipmentInventory,item:EquipmentItem,isNew:boolean):EquipmentInventory {
  const exists=inventory.items.some(entry=>entry.id===item.id);
  if(exists===isNew)throw Error(isNew?'Duplicate equipment ID':'Unknown equipment item');
  return {...inventory,items:isNew?[...inventory.items,item]:inventory.items.map(entry=>entry.id===item.id?item:entry)};
}

/** Exclude self links and every candidate that already reaches this item. */
export function resourceCandidates(items:readonly EquipmentItem[],itemId:string):EquipmentItem[] {
  const byId=new Map(items.map(item=>[item.id,item]));
  const reachesItem=(start:string)=>{
    const seen=new Set<string>(),pending=[start];
    while(pending.length){
      const id=pending.pop()!;
      if(id===itemId)return true;
      if(seen.has(id))continue;
      seen.add(id);pending.push(...(byId.get(id)?.sharedResourceIds??[]));
    }
    return false;
  };
  return items.filter(item=>!reachesItem(item.id));
}

export function inheritedEquipmentFields(catalog:Catalog,item:EquipmentItem):string[] {
  return equipmentFields(catalog,{...item,fieldIds:[]}).map(field=>field.id);
}

export function additionalFieldChoices(catalog:Catalog,item:EquipmentItem):{id:string;ids:string[]}[] {
  const fixed=inheritedEquipmentFields(catalog,item),selected=item.fieldIds??[];
  return catalog.fields.filter(field=>assignmentGroup(field.id)[0]===field.id)
    .filter(field=>assignmentGroup(field.id).some(id=>!fixed.includes(id)&&!selected.includes(id)))
    .map(field=>({id:field.id,ids:planFieldAssignment(catalog,fixed,selected,field.id)}))
    .filter(choice=>choice.ids.length>0);
}

/** An assignment/capability edit must not erase a valid or invalid field draft,
 * nor leave a field without its visibility controller. */
export function equipmentScopeProblem(catalog:Catalog,item:EquipmentItem,values:FieldValues,invalidIds:readonly string[]):
  {kind:'values'|'controller';ids:string[]}|undefined {
  const fields=equipmentFields(catalog,{...item,properties:values});
  const allowed=new Set(fields.map(field=>field.id));
  const lost=[...new Set([...Object.keys(values).filter(id=>values[id]!==undefined),...invalidIds])].filter(id=>!allowed.has(id));
  if(lost.length)return {kind:'values',ids:lost};
  try{validateFieldScope(fields,item.id);}catch{
    return {kind:'controller',ids:[...new Set(fields.flatMap(field=>(field.visibleWhen??[]).filter(condition=>!allowed.has(condition.fieldId)).map(condition=>condition.fieldId)))]};
  }
  return undefined;
}
