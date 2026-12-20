import { type FieldDefinition, type FieldValue, type FieldValues, type NumericField } from '../../domain/equipment/model';
import { validateStock, validateValues } from '../../domain/equipment/validation-values';

/** Raw strings permit partially typed decimals and distinguish blank from zero.
 * No draft is written to the vault until the surrounding editor saves it.
 */
export interface CharacteristicDraft {
  text:string;
  unitId:string;
  numbers:string[];
  rows:{value:string;quantity:string}[];
  selected:string[];
}
export type DraftIssue='invalidNumber'|'incomplete'|'invalidUnit'|'invalidValue';
export type DraftResult={value?:FieldValue;issue?:DraftIssue};
const blank=(value:string)=>!value.trim();
export function numericField(field:FieldDefinition):field is NumericField {
  return ['number','integer','range','range-step','number-list','value-quantity'].includes(field.kind);
}
function defaultUnit(field:FieldDefinition):string {
  return numericField(field)&&field.unitIds?.length===1?field.unitIds[0]:'';
}
export function makeDraft(field:FieldDefinition,value?:FieldValue):CharacteristicDraft {
  const draft:CharacteristicDraft={text:'',unitId:defaultUnit(field),numbers:[],rows:[],selected:[]};
  if(value&&'unitId' in value)draft.unitId=value.unitId??defaultUnit(field);
  if(!value){
    if(field.kind==='range'||field.kind==='range-step')draft.numbers=field.kind==='range'?['','']:['','',''];
    if(field.kind==='number-list')draft.numbers=[''];
    if(field.kind==='value-quantity')draft.rows=[{value:'',quantity:''}];
    return draft;
  }
  switch(value.kind){
    case 'number':case 'integer':case 'select':case 'text':case 'multiline':case 'boolean':draft.text=String(value.value);break;
    case 'range':case 'range-step':draft.numbers=[String(value.min),String(value.max),...(value.kind==='range-step'?[String(value.step)]:[])];break;
    case 'number-list':draft.numbers=value.values.map(String);break;
    case 'value-quantity':draft.rows=value.values.map(row=>({value:String(row.value),quantity:String(row.quantity)}));break;
    case 'multi-select':draft.selected=[...value.values];break;
  }
  return draft;
}
function number(text:string):number|undefined {
  const trimmed=text.trim();
  if(!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(trimmed))return undefined;
  const parsed=Number(trimmed.replace(',','.'));
  return Number.isFinite(parsed)?parsed:undefined;
}
function validate(field:FieldDefinition,value:FieldValue):DraftResult {
  try{validateValues({[field.id]:value},[field],field.id);return {value};}
  catch{return {issue:'invalidValue'};}
}
export function parseDraft(field:FieldDefinition,draft:CharacteristicDraft):DraftResult {
  if(!numericField(field)){
    if(field.kind==='multi-select'){
      return draft.selected.length?validate(field,{kind:'multi-select',values:[...draft.selected]}):{};
    }
    if(field.kind==='text'||field.kind==='multiline'){
      return blank(draft.text)?{}:validate(field,{kind:field.kind,value:draft.text});
    }
    if(!draft.text)return {};
    if(field.kind==='boolean'){
      if(!['true','false'].includes(draft.text))return {issue:'invalidValue'};
      return validate(field,{kind:'boolean',value:draft.text==='true'});
    }
    return validate(field,{kind:'select',value:draft.text});
  }
  const texts=field.kind==='value-quantity'?draft.rows.flatMap(row=>[row.value,row.quantity]):
    field.kind==='number'||field.kind==='integer'?[draft.text]:draft.numbers;
  if(texts.every(blank))return {};
  if(field.unitIds?.length&&!draft.unitId)return {issue:'invalidUnit'};
  const unit=draft.unitId?{unitId:draft.unitId}:{};
  if(field.kind==='number'||field.kind==='integer'){
    const value=number(draft.text);
    return value===undefined?{issue:'invalidNumber'}:validate(field,{kind:field.kind,value,...unit});
  }
  if(field.kind==='range'||field.kind==='range-step'){
    if(texts.some(blank))return {issue:'incomplete'};
    const [min,max,step]=texts.map(number);
    if(min===undefined||max===undefined||(field.kind==='range-step'&&step===undefined))return {issue:'invalidNumber'};
    return field.kind==='range'?validate(field,{kind:'range',min,max,...unit}):
      validate(field,{kind:'range-step',min,max,step:step!,...unit});
  }
  if(field.kind==='number-list'){
    const values=draft.numbers.filter(v=>!blank(v)).map(number);
    if(values.some(v=>v===undefined))return {issue:'invalidNumber'};
    return validate(field,{kind:'number-list',values:values as number[],...unit});
  }
  const rows=draft.rows.filter(row=>!blank(row.value)||!blank(row.quantity));
  if(rows.some(row=>blank(row.value)||blank(row.quantity)))return {issue:'incomplete'};
  const values:{value:number;quantity:number}[]=[];
  for(const row of rows){
    const value=number(row.value),quantity=number(row.quantity);
    if(value===undefined||quantity===undefined)return {issue:'invalidNumber'};
    values.push({value,quantity});
  }
  return validate(field,{kind:'value-quantity',values,...unit});
}
export interface CharacteristicState {
  values:FieldValues;
  issues:Partial<Record<string,DraftIssue>>;
  stockMismatch:boolean;
  dirty:boolean;
  valid:boolean;
}
/** Preserve every untouched value exactly, including values hidden by conditions. */
export function collectDrafts(fields:readonly FieldDefinition[],initial:FieldValues,
  drafts:ReadonlyMap<string,CharacteristicDraft>):CharacteristicState {
  const values:FieldValues={},issues:CharacteristicState['issues']={};
  let dirty=false;
  for(const field of fields){
    const previous=initial[field.id],original=makeDraft(field,previous);
    const draft=drafts.get(field.id)??original;
    if(JSON.stringify(draft)===JSON.stringify(original)){
      if(previous!==undefined)values[field.id]=structuredClone(previous);
      continue;
    }
    const result=parseDraft(field,draft);
    if(result.issue)issues[field.id]=result.issue;
    else if(result.value!==undefined)values[field.id]=result.value;
    if(result.issue||JSON.stringify(result.value)!==JSON.stringify(previous))dirty=true;
  }
  let stockMismatch=false;
  try{validateStock(values,'draft');}catch{stockMismatch=true;}
  return {values,issues,stockMismatch,dirty,valid:!Object.keys(issues).length&&!stockMismatch};
}
