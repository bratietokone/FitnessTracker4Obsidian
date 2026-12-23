import { INCLINE_FIELDS, RESISTANCE_FIELDS, SPEED_FIELDS, WEIGHT_FIELDS } from './fields';
import type { Catalog } from './model';

/** The mode and every value controlled by it form one assignment choice.
 * Independent resistance mechanism, limb use and adjustments remain separate. */
export const FIELD_ASSIGNMENT_GROUPS: readonly (readonly string[])[] = [
  WEIGHT_FIELDS,
  RESISTANCE_FIELDS.filter(id=>id==='resistance-mode'||['resistance-value','resistance-stock','resistance-range','resistance-steps','resistance-list'].includes(id)),
  SPEED_FIELDS,
  INCLINE_FIELDS,
];
export function assignmentGroup(id:string):readonly string[] {
  return FIELD_ASSIGNMENT_GROUPS.find(group=>group.includes(id))??[id];
}

/** Plan additions only; do not modify existing assignments or inherited IDs.
 * If a required controller is absent, make it (and its group) available too.
 * The visited set also bounds traversal of imported dependency graphs. */
export function planFieldAssignment(catalog:Catalog,fixed:readonly string[],selected:readonly string[],id:string):string[] {
  const available=new Set([...fixed,...selected]);
  const fields=new Map(catalog.fields.map(field=>[field.id,field]));
  const additions=new Set<string>();
  const pending=[...assignmentGroup(id)];
  for(let i=0;i<pending.length;i++){
    const current=pending[i];
    if(available.has(current)||additions.has(current))continue;
    const field=fields.get(current);
    if(!field)throw new Error('Unknown equipment field: '+current);
    additions.add(current);
    for(const condition of field.visibleWhen??[]){
      if(!available.has(condition.fieldId))pending.push(...assignmentGroup(condition.fieldId));
    }
  }
  // Existing catalog order keeps built-in mode fields ahead of their values.
  return catalog.fields.filter(field=>additions.has(field.id)).map(field=>field.id);
}
