import type { FieldDefinition, FieldValues, NumericField } from './model';
import { array, choice, fail, finite, id, keys, record, text, unique } from './validation-primitives';

function numberInField(value:unknown,field:NumericField,path:string):number {
  const num=finite(value,path);
  if((field.minimum!==undefined&&num<field.minimum)||(field.maximum!==undefined&&num>field.maximum))
    fail(path,'outside field limits');
  return num;
}
function unit(raw:Record<string,unknown>,field:NumericField,path:string):void {
  const allowed=field.unitIds??[];
  if(allowed.length)choice(raw.unitId,allowed,path+'.unitId');
  else if(raw.unitId!==undefined)fail(path,'unit not allowed');
}
function validateNumeric(raw:Record<string,unknown>,field:NumericField,path:string):void {
  unit(raw,field,path);
  switch(field.kind){
    case 'number':
    case 'integer': {
      keys(raw,['kind','value'],['unitId'],path);
      const n=numberInField(raw.value,field,path);
      if(field.kind==='integer'&&!Number.isSafeInteger(n))fail(path,'expected safe integer');
      return;
    }
    case 'range':
    case 'range-step': {
      keys(raw,['kind','min','max',...(field.kind==='range-step'?['step']:[])],['unitId'],path);
      const min=numberInField(raw.min,field,path),max=numberInField(raw.max,field,path);
      if(min>max||!Number.isFinite(max-min))fail(path,'invalid range');
      if(field.kind==='range-step'){
        const step=finite(raw.step,path),steps=(max-min)/step;
        // Tolerate binary floating point representation, not a non-integral step grid.
        if(step<=0||min===max||!Number.isSafeInteger(Math.round(steps))||steps<1||
          Math.abs(steps-Math.round(steps))>Math.min(1e-7,1e-10*Math.max(1,steps)))
          fail(path,'invalid range step');
      }
      return;
    }
    case 'number-list': {
      keys(raw,['kind','values'],['unitId'],path);
      const numbers=array(raw.values,path).map(v=>numberInField(v,field,path));
      if(!numbers.length)fail(path,'empty list');
      unique(numbers,path);return;
    }
    case 'value-quantity': {
      keys(raw,['kind','values'],['unitId'],path);
      let total=0;
      const numbers=array(raw.values,path).map(v=>{
        const row=record(v,path);
        keys(row,['value','quantity'],[],path);
        const quantity=finite(row.quantity,path);
        if(!Number.isSafeInteger(quantity)||quantity<1)fail(path,'invalid quantity');
        total+=quantity;
        if(!Number.isSafeInteger(total))fail(path,'quantity overflow');
        return numberInField(row.value,field,path);
      });
      if(!numbers.length)fail(path,'empty stock');
      unique(numbers,path);return;
    }
  }
}
function validateValue(value:unknown,field:FieldDefinition,path:string):void {
  const raw=record(value,path);
  if(raw.kind!==field.kind)fail(path,'field kind mismatch');
  switch(field.kind){
    case 'number':case 'integer':case 'range':case 'range-step':case 'number-list':case 'value-quantity':
      validateNumeric(raw,field,path);return;
    case 'select':
      keys(raw,['kind','value'],[],path);
      choice(raw.value,field.options.map(o=>o.id),path);return;
    case 'multi-select': {
      keys(raw,['kind','values'],[],path);
      const selected=unique(array(raw.values,path).map(v=>choice(v,field.options.map(o=>o.id),path)),path);
      if(!selected.length)fail(path,'empty selection');
      return;
    }
    case 'boolean':
      keys(raw,['kind','value'],[],path);
      if(typeof raw.value!=='boolean')fail(path,'expected boolean');
      return;
    case 'text':case 'multiline':
      keys(raw,['kind','value'],[],path);
      text(raw.value,path,false);return;
  }
}
export function validateValues(value:unknown,fields:readonly FieldDefinition[],path:string):FieldValues {
  for(const [key,raw] of Object.entries(record(value,path))){
    id(key,path);
    const field=fields.find(f=>f.id===key);
    if(!field)fail(path,'unknown or out-of-scope field '+key);
    // Hidden fields still belong to the record and must retain valid data.
    validateValue(raw,field,path+'.'+key);
  }
  return value as FieldValues;
}
export function validateStock(values:FieldValues,path:string):void {
  const quantity=values.quantity;
  if(quantity?.kind!=='integer')return;
  for(const [modeId,stockId] of [['weight-mode','weight-stock'],['resistance-mode','resistance-stock']]){
    const mode=values[modeId],stock=values[stockId];
    if(mode?.kind==='select'&&mode.value==='set'&&stock?.kind==='value-quantity'&&
      stock.values.reduce((total,row)=>total+row.quantity,0)!==quantity.value)
      fail(path,'quantity does not match active stock rows');
  }
}
