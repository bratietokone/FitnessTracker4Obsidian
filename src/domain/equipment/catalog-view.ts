import { BUILTIN_EQUIPMENT_CATALOG, LOCATION_CATEGORIES, BUILTIN_LOCATION_FIELD_IDS } from './catalog';
import { displayLabel, type Catalog, type CustomCatalog, type EquipmentItem, type EquipmentCategory, type FieldDefinition, type NumericField, type TrainingLocation } from './model';
import { IDENTIFICATION_FIELD_IDS } from './fields';
import type { UiLocale } from '../../locales';

/** Reject definition collisions rather than silently replacing built-in IDs.
 * Full document and cross-reference validation belongs at the storage boundary.
 */
function appendUnique<T extends { readonly id: string }>(base: readonly T[], custom: readonly T[]): readonly T[] {
  const ids = new Set(base.map(item=>item.id));
  for (const item of custom) {
    if (ids.has(item.id)) throw new Error('Duplicate catalog ID: '+item.id);
    ids.add(item.id);
  }
  return [...base,...custom];
}
function unique(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}
function isNumericField(field: FieldDefinition): field is NumericField {
  return ['number','integer','range','range-step','number-list','value-quantity'].includes(field.kind);
}
export function equipmentCatalog(custom: CustomCatalog): Catalog {
  const units=appendUnique(BUILTIN_EQUIPMENT_CATALOG.units,custom.units);
  const fields=appendUnique(BUILTIN_EQUIPMENT_CATALOG.fields,custom.fields);
  for (const id of Object.keys(custom.fieldUnits)) {
    const field=fields.find(entry=>entry.id===id);
    if (!field || !isNumericField(field)) throw new Error('Invalid numeric field: '+id);
    for (const unitId of custom.fieldUnits[id]??[]) {
      if (!units.some(unit=>unit.id===unitId)) throw new Error('Unknown equipment unit: '+unitId);
    }
  }
  return {
    categories:appendUnique(BUILTIN_EQUIPMENT_CATALOG.categories,custom.categories),
    types:appendUnique(BUILTIN_EQUIPMENT_CATALOG.types,custom.types).map(type=>({
      ...type,fieldIds:unique([...type.fieldIds,...(custom.typeFields[type.id]??[])])
    })),
    fields:fields.map(field=>{
      const added=custom.fieldUnits[field.id];
      return added && isNumericField(field)
        ? {...field,unitIds:unique([...(field.unitIds??[]),...added])} : field;
    }),
    globalFieldIds:unique([...BUILTIN_EQUIPMENT_CATALOG.globalFieldIds,...custom.globalFieldIds]),
    units
  };
}
export function locationCategories(custom: CustomCatalog): readonly EquipmentCategory[] {
  return appendUnique(LOCATION_CATEGORIES,custom.locationCategories);
}
export function suggestedEquipmentName(catalog: Catalog, typeId: string, locale: UiLocale): string {
  const type = catalog.types.find(entry=>entry.id===typeId);
  if (!type) throw new Error('Unknown equipment type: '+typeId);
  return displayLabel(type.label,locale);
}
function resolveFields(catalog: Catalog, ids: readonly string[]): FieldDefinition[] {
  return unique(ids).map(id=>{
    const field = catalog.fields.find(entry=>entry.id===id);
    if (!field) throw new Error('Unknown equipment field: '+id);
    return field;
  });
}
export function equipmentFields(catalog: Catalog, item: EquipmentItem): FieldDefinition[] {
  const type = catalog.types.find(entry=>entry.id===item.typeId);
  if (!type || type.categoryId!==item.categoryId) throw new Error('Invalid equipment category/type');
  // Extra capabilities do not imply extra physical stock. They can add relevant fields.
  const capabilities = (item.capabilityTypeIds??[]).flatMap(id=>{
    const capability = catalog.types.find(entry=>entry.id===id);
    if (!capability) throw new Error('Unknown equipment capability: '+id);
    return capability.fieldIds;
  });
  // Identification was previously global. Keep previously entered values editable
  // and valid, but do not offer irrelevant empty fields on new simple items.
  const legacyIdentification=IDENTIFICATION_FIELD_IDS.filter(id=>item.properties && Object.prototype.hasOwnProperty.call(item.properties,id));
  return resolveFields(catalog,[...catalog.globalFieldIds,...type.fieldIds,...capabilities,...(item.fieldIds??[]),...legacyIdentification]);
}
export function locationFields(custom: CustomCatalog, location: TrainingLocation): FieldDefinition[] {
  if (!locationCategories(custom).some(category=>category.id===location.categoryId))
    throw new Error('Unknown location category: '+location.categoryId);
  return resolveFields(equipmentCatalog(custom),[...BUILTIN_LOCATION_FIELD_IDS,...custom.locationFieldIds,...(location.fieldIds??[])]);
}
