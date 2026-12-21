import { assignmentGroup, planFieldAssignment } from '../../../domain/equipment/assignment-groups';
import { displayLabel, type Catalog, type UnitDefinition } from '../../../domain/equipment/model';
import type { UiLocale } from '../../../locales';
import type { CatalogText } from '../../../locales/equipment-catalog';
import { catalogPicker, mountPicker, type Choice } from './controls';

export const UNIT_DIMENSIONS=['mass','length','speed','force','angle','grade','power','time','count','resistance','custom'] as const;
function unitChoices(units:readonly UnitDefinition[],locale:UiLocale):Choice[] {
  return UNIT_DIMENSIONS.flatMap(dimension=>units.filter(unit=>unit.dimension===dimension)
    .map(unit=>({id:unit.id,name:displayLabel(unit.label,locale),group:dimension})));
}

export function unitAssignmentPicker(parent:HTMLElement,units:readonly UnitDefinition[],selected:string[],fixed:readonly string[],locale:UiLocale,txt:CatalogText,changed:()=>void):void {
  catalogPicker(parent,txt.units,unitChoices(units,locale),selected,fixed,txt,changed,UNIT_DIMENSIONS.map(id=>({id,name:txt[id]})));
}

export function fieldAssignmentPicker(parent:HTMLElement,catalog:Catalog,selected:string[],fixed:readonly string[],locale:UiLocale,txt:CatalogText,changed:()=>void):void {
  const names=new Map(catalog.fields.map(field=>[field.id,displayLabel(field.label,locale)]));
  const name=(id:string)=>names.get(id)??id;
  const choices=catalog.fields.filter(field=>assignmentGroup(field.id)[0]===field.id)
    .map(field=>({id:field.id,name:name(field.id)})).sort((a,b)=>a.name.localeCompare(b.name,locale));
  mountPicker(parent,txt.fields,names,selected,fixed,txt,changed,{
    available:()=>choices.map(choice=>({...choice,ids:planFieldAssignment(catalog,fixed,selected,choice.id)}))
      .filter(choice=>choice.ids.length>0&&assignmentGroup(choice.id).some(id=>!fixed.includes(id)&&!selected.includes(id))),
    rows:()=>[...new Set(selected.map(id=>assignmentGroup(id)[0]))].map(id=>{
      const group=assignmentGroup(id),ids=group.filter(member=>selected.includes(member));
      // Older partial assignments remain intact until the user completes or removes them.
      const members=ids.filter(member=>member!==id);
      return {id,name:name(id),ids,...(members.length?{detail:members.map(name).join(', ')}:{})};
    })
  });
}
