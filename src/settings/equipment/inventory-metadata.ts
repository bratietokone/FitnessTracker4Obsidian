import type { UiLocale } from '../../locales';
import { catalogText } from '../../locales/equipment-catalog';
import { inventoryText } from '../../locales/equipment-inventory';
import { assignmentGroup } from '../../domain/equipment/assignment-groups';
import { additionalFieldChoices, equipmentTypeLabel, inheritedEquipmentFields, resourceCandidates } from '../../domain/equipment/inventory-changes';
import { displayLabel, type Availability, type Catalog, type EquipmentItem, type TrainingLocation } from '../../domain/equipment/model';
import { catalogPicker, catalogSelect, mountPicker, type Choice } from './catalog/controls';

type LinkKey='fieldIds'|'capabilityTypeIds'|'locationIds'|'sharedResourceIds';

/** Metadata uses the same pickers as the catalog; edits apply only to the item draft. */
export function mountInventoryMetadata(parent:HTMLElement,catalog:Catalog,items:readonly EquipmentItem[],
  locations:readonly TrainingLocation[],locale:UiLocale,getItem:()=>EquipmentItem,change:(next:EquipmentItem)=>boolean):void {
  const txt=inventoryText(locale),ct=catalogText(locale);
  const expanded=parent.createEl('details',{cls:'fitness-inventory-advanced'});
  expanded.createEl('summary',{text:txt.advanced});
  const body=expanded.createDiv({cls:'fitness-inventory-metadata'});
  const original=getItem();
  const names=new Map(catalog.fields.map(field=>[field.id,displayLabel(field.label,locale)]));
  const fieldName=(id:string)=>names.get(id)??id;
  function patch(key:LinkKey,values:string[]):void {
    const item=getItem(),next={...item};
    if(values.length||original[key]!==undefined)next[key]=values;else delete next[key];
    change(next);render();
  }
  function section(help:string):HTMLElement {
    const el=body.createDiv({cls:'fitness-inventory-metadata-section'});
    if(help)el.createDiv({cls:'fitness-characteristic-help',text:help});
    return el;
  }
  function picker(key:LinkKey,label:string,help:string,choices:Choice[]):void {
    const selected=[...(getItem()[key]??[])];
    catalogPicker(section(help),label,choices,selected,[],ct,()=>patch(key,selected));
  }
  const sorted=(choices:Choice[])=>choices.sort((a,b)=>a.name.localeCompare(b.name,locale));
  function render():void {
    body.empty();
    const item=getItem(),selected=[...(item.fieldIds??[])],fixed=inheritedEquipmentFields(catalog,item);
    mountPicker(section(txt.individualHelp),txt.individual,names,selected,fixed,ct,()=>patch('fieldIds',selected),{
      available:()=>additionalFieldChoices(catalog,{...item,fieldIds:selected}).map(choice=>({...choice,name:fieldName(choice.id)}))
        .sort((a,b)=>a.name.localeCompare(b.name,locale)),
      rows:()=>[...new Set(selected.map(id=>assignmentGroup(id)[0]))].map(id=>{
        const ids=assignmentGroup(id).filter(member=>selected.includes(member));
        return {id,ids,name:fieldName(id),detail:ids.length>1?ids.filter(member=>member!==id).map(fieldName).join(', '):undefined};
      })
    });
    picker('capabilityTypeIds',txt.capabilities,txt.capabilityHelp,sorted(catalog.types.filter(type=>type.id!==item.typeId)
      .map(type=>({id:type.id,name:displayLabel(type.label,locale)}))));
    const resourceItems=resourceCandidates(items,item.id);
    // Duplicate display names must remain distinguishable; links always use IDs.
    const distinct=(entry:{id:string;name:string},entries:readonly {id:string;name:string}[])=>
      entries.filter(other=>other.name===entry.name).length>1?entry.name+' ('+entry.id+')':entry.name;
    picker('sharedResourceIds',txt.resources,txt.resourceHelp,sorted(resourceItems.map(entry=>({
      id:entry.id,name:distinct(entry,resourceItems)+' · '+equipmentTypeLabel(catalog,entry,locale)
    }))));
    picker('locationIds',txt.locations,'',sorted(locations.map(location=>({id:location.id,name:distinct(location,locations)}))));
    if(!locations.length)body.createDiv({cls:'fitness-characteristic-help',text:txt.noLocations});
    const values:Availability[]=['stationary','portable','public','conditional'];
    catalogSelect(section(''),txt.availability,[{id:'',name:ct.choose},...values.map(id=>({id,name:txt[id]}))],item.availability??'',value=>{
      const next={...getItem()};
      if(values.includes(value as Availability))next.availability=value as Availability;else delete next.availability;
      if(!change(next))render();
    });
  }
  render();
}
