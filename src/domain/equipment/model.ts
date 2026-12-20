/** Pure domain contracts. Storage and editors must preserve stable IDs and omitted values. */
import type { UiLocale } from '../../locales';

export type LocalizedLabel = Readonly<Record<UiLocale, string>>;
export type Label = LocalizedLabel | string;
export function label(en: string, es: string, ru: string, zh: string): LocalizedLabel {
  return { en, es, ru, 'zh-CN': zh };
}
export function displayLabel(value: Label, locale: UiLocale): string {
  return typeof value === 'string' ? value : value[locale];
}

export type UnitDimension = 'mass' | 'length' | 'speed' | 'force' | 'angle' |
  'grade' | 'power' | 'time' | 'count' | 'resistance' | 'custom';
export interface UnitDefinition {
  readonly id: string;
  readonly dimension: UnitDimension;
  readonly label: Label;
}
export interface OptionDefinition {
  readonly id: string;
  readonly label: Label;
}
export type Scalar = string | number | boolean;
export interface VisibilityCondition {
  readonly fieldId: string;
  readonly equals: Scalar;
}
interface FieldBase {
  readonly id: string;
  readonly label: Label;
  readonly description?: Label;
  /** All conditions must match. A hidden value is retained, not cleared. */
  readonly visibleWhen?: readonly VisibilityCondition[];
}
export interface NumericField extends FieldBase {
  readonly kind: 'number' | 'integer' | 'range' | 'range-step' | 'number-list' | 'value-quantity';
  readonly unitIds?: readonly string[];
  readonly minimum?: number;
  readonly maximum?: number;
}
interface ChoiceField extends FieldBase {
  readonly kind: 'select' | 'multi-select';
  readonly options: readonly OptionDefinition[];
}
interface SimpleField extends FieldBase {
  readonly kind: 'boolean' | 'text' | 'multiline';
}
export type FieldDefinition = NumericField | ChoiceField | SimpleField;

interface WithUnit { unitId?: string }
export type FieldValue =
  | (WithUnit & { kind: 'number' | 'integer'; value: number })
  | (WithUnit & { kind: 'range'; min: number; max: number })
  | (WithUnit & { kind: 'range-step'; min: number; max: number; step: number })
  | (WithUnit & { kind: 'number-list'; values: number[] })
  | (WithUnit & { kind: 'value-quantity'; values: { value: number; quantity: number }[] })
  | { kind: 'select'; value: string }
  | { kind: 'multi-select'; values: string[] }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'text' | 'multiline'; value: string };
/** Unknown = absent, including for a boolean. Never infer zero, false or a pair. */
export type FieldValues = Partial<Record<string, FieldValue>>;

export interface EquipmentCategory {
  readonly id: string;
  readonly label: Label;
}
export interface EquipmentType {
  readonly id: string;
  readonly categoryId: string;
  readonly label: Label;
  readonly fieldIds: readonly string[];
}
export interface Catalog {
  readonly categories: readonly EquipmentCategory[];
  readonly types: readonly EquipmentType[];
  readonly fields: readonly FieldDefinition[];
  readonly globalFieldIds: readonly string[];
  readonly units: readonly UnitDefinition[];
}
/** Additive user definitions; built-in IDs are not derived from user-visible names. */
export interface CustomCatalog {
  format: 'fitness-custom-equipment-catalog';
  schemaVersion: 1;
  categories: EquipmentCategory[];
  types: EquipmentType[];
  fields: FieldDefinition[];
  units: UnitDefinition[];
  globalFieldIds: string[];
  /** Add custom fields to a built-in or custom type without changing its ID. */
  typeFields: Partial<Record<string, string[]>>;
  /** Additional allowed unit IDs for numeric fields, including built-in fields. */
  fieldUnits: Partial<Record<string, string[]>>;
  locationCategories: EquipmentCategory[];
  locationFieldIds: string[];
}
export type Availability = 'stationary' | 'portable' | 'public' | 'conditional';
export interface EquipmentItem {
  id: string;
  categoryId: string;
  typeId: string;
  name: string;
  /** One physical item or set can be available in multiple places. */
  locationIds?: string[];
  availability?: Availability;
  /** Extra functions of a multi-purpose item use existing equipment type IDs. */
  capabilityTypeIds?: string[];
  /** Links to shared physical resources, e.g. plates used by several bars. */
  sharedResourceIds?: string[];
  /** Additional fields for this item alone, from the catalog. */
  fieldIds?: string[];
  properties?: FieldValues;
}
export interface TrainingLocation {
  id: string;
  categoryId: string;
  name: string;
  fieldIds?: string[];
  properties?: FieldValues;
}
export interface EquipmentInventory {
  format: 'fitness-equipment-inventory';
  schemaVersion: 1;
  items: EquipmentItem[];
  /** Exact legacy equipment texts explicitly reviewed by the user; never inferred. */
  legacyEquipmentMigrations?: string[];
}
export interface TrainingLocations {
  format: 'fitness-training-locations';
  schemaVersion: 1;
  mainLocationId?: string;
  locations: TrainingLocation[];
}
export function emptyInventory(): EquipmentInventory {
  return { format: 'fitness-equipment-inventory', schemaVersion: 1, items: [] };
}
export function emptyLocations(): TrainingLocations {
  return { format: 'fitness-training-locations', schemaVersion: 1, locations: [] };
}
export function emptyCustomCatalog(): CustomCatalog {
  return {
    format: 'fitness-custom-equipment-catalog', schemaVersion: 1,
    categories: [], types: [], fields: [], units: [], globalFieldIds: [],
    typeFields: {}, fieldUnits: {}, locationCategories: [], locationFieldIds: []
  };
}

/** A minimum simultaneous count is optional; alternatives aren't extra requirements.
 * A requirement refers to a type, not a local user's equipment ID.
 * Kept apart from exercise cards until the exercise-library integration stage.
 */
export interface EquipmentNeed {
  typeId: string;
  minimumQuantity?: number;
}
export interface ExerciseEquipmentRequirements {
  equipmentFree?: boolean;
  /** Each group must be satisfied by one of its alternatives. */
  required?: EquipmentNeed[][];
  additional?: EquipmentNeed[][];
}

export function isFieldVisible(field: FieldDefinition, values: FieldValues): boolean {
  return (field.visibleWhen ?? []).every(condition => {
    const value = values[condition.fieldId];
    return value !== undefined && 'value' in value && value.value === condition.equals;
  });
}
