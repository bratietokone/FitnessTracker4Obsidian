import { displayLabel, type Catalog, type FieldDefinition, type Label, type VisibilityCondition } from '../../../domain/equipment/model';
import { editedLabel } from '../../../domain/equipment/catalog-changes';
import { identifier } from '../../../domain/types';
import type { UiLocale } from '../../../locales';
import type { CatalogText } from '../../../locales/equipment-catalog';
import { numericField } from '../characteristic-draft';
import { unitChoices } from './assignment-picker';
import { catalogButton, catalogInput, catalogPicker, catalogSelect, decimal } from './controls';

export const FIELD_KINDS=['text','multiline','boolean','number','integer','range','range-step','number-list','value-quantity','select','multi-select'] as const;
type Kind=FieldDefinition['kind'];
const isNumeric=(kind:Kind):boolean=>['number','integer','range','range-step','number-list','value-quantity'].includes(kind);
const isChoice=(kind:Kind):boolean=>kind==='select'||kind==='multi-select';
const isController=(field:FieldDefinition):boolean=>['text','multiline','boolean','number','integer','select'].includes(field.kind);
type OptionDraft={id:string;original?:Label;name:string};
type ConditionDraft={fieldId:string;value:string};

function visibilityEditor(parent:HTMLElement,fieldId:string,catalog:Catalog,original:readonly VisibilityCondition[],locale:UiLocale,txt:CatalogText,changed:()=>void):()=>VisibilityCondition[]|null {
  const section=parent.createEl('details',{cls:'fitness-catalog-advanced'});
  section.createEl('summary',{text:txt.conditions});section.open=original.length>0;
  section.createDiv({cls:'fitness-characteristic-help',text:txt.conditionHint});
  const controllers=catalog.fields.filter(field=>field.id!==fieldId&&isController(field));
  const rules:ConditionDraft[]=original.map(rule=>({fieldId:rule.fieldId,value:String(rule.equals)}));
  const body=section.createDiv({cls:'fitness-catalog-choices'});
  const render=()=>{
    body.empty();
    for(const entry of rules){
      const controller=controllers.find(field=>field.id===entry.fieldId);
      const row=body.createDiv({cls:'fitness-catalog-choice'});
      const header=row.createDiv({cls:'fitness-catalog-choice-header'});
      header.createSpan({cls:'fitness-field-caption',text:controller?displayLabel(controller.label,locale):entry.fieldId});
      catalogButton(header,txt.detach+': '+(controller?displayLabel(controller.label,locale):entry.fieldId),()=>{
        rules.splice(rules.indexOf(entry),1);render();changed();
      },'x');
      if(!controller)continue;
      if(controller.kind==='select')catalogSelect(row,txt.conditionValue,[{id:'',name:txt.choose},...controller.options.map(o=>({id:o.id,name:displayLabel(o.label,locale)}))],entry.value,value=>{entry.value=value;changed();});
      else if(controller.kind==='boolean')catalogSelect(row,txt.conditionValue,[{id:'',name:txt.choose},{id:'true',name:txt.yes},{id:'false',name:txt.no}],entry.value,value=>{entry.value=value;changed();});
      else {
        const input=catalogInput(row,txt.conditionValue,entry.value,value=>{entry.value=value;changed();});
        if(input instanceof HTMLInputElement&&(controller.kind==='number'||controller.kind==='integer'))input.inputMode='decimal';
      }
    }
    const available=controllers.filter(field=>!rules.some(rule=>rule.fieldId===field.id));
    if(available.length)catalogSelect(body,txt.field,[{id:'',name:txt.choose},...available.map(field=>({id:field.id,name:displayLabel(field.label,locale)}))],'',id=>{
      if(!id)return;rules.push({fieldId:id,value:''});render();changed();
    });
  };
  render();
  return ()=>{
    const values:VisibilityCondition[]=[];
    for(const rule of rules){
      const controller=controllers.find(field=>field.id===rule.fieldId);
      if(!controller)return null;
      let equals:VisibilityCondition['equals']=rule.value;
      if(controller.kind==='boolean'){
        if(!['true','false'].includes(rule.value))return null;
        equals=rule.value==='true';
      }else if(controller.kind==='number'||controller.kind==='integer'){
        const number=decimal(rule.value);if(number===undefined)return null;equals=number;
      }else if(controller.kind==='select'&&!controller.options.some(option=>option.id===rule.value))return null;
      values.push({fieldId:rule.fieldId,equals});
    }
    return values;
  };
}

export function mountFieldDefinition(parent:HTMLElement,id:string,original:FieldDefinition|undefined,catalog:Catalog,locale:UiLocale,txt:CatalogText,changed:()=>void):()=>FieldDefinition|null {
  let name=original?displayLabel(original.label,locale):'';
  let description=original?.description?displayLabel(original.description,locale):'';
  let kind:Kind=original?.kind??'text';
  const base=original&&numericField(original)?original:undefined;
  const units=[...(base?.unitIds??[])];
  const resolved=catalog.fields.find(field=>field.id===id);
  const addedUnits=resolved&&numericField(resolved)?(resolved.unitIds??[]).filter(unit=>!units.includes(unit)):[];
  let minimum=base?.minimum===undefined?'':String(base.minimum);
  let maximum=base?.maximum===undefined?'':String(base.maximum);
  const options:OptionDraft[]=original&&(original.kind==='select'||original.kind==='multi-select')?
    original.options.map(option=>({id:option.id,original:option.label,name:displayLabel(option.label,locale)})):[];
  catalogInput(parent,txt.name,name,value=>{name=value;changed();});
  catalogInput(parent,txt.hint,description,value=>{description=value;changed();},true);
  catalogSelect(parent,txt.kind,FIELD_KINDS.map(kind=>({id:kind,name:txt[kind]})),kind,value=>{
    kind=value as Kind;renderSpecific();changed();
  });
  const specific=parent.createDiv({cls:'fitness-catalog-specific'});
  const renderSpecific=()=>{
    specific.empty();
    if(isNumeric(kind)){
      const limits=specific.createDiv({cls:'fitness-catalog-grid'});
      for(const [label,value,set] of [[txt.min,minimum,(v:string)=>{minimum=v;}],[txt.max,maximum,(v:string)=>{maximum=v;}]] as const){
        const input=catalogInput(limits,label,value,v=>{set(v);changed();});
        if(input instanceof HTMLInputElement)input.inputMode='decimal';
      }
      catalogPicker(specific,txt.units,unitChoices(catalog.units,locale,txt),units,addedUnits,txt,changed);
    }else if(isChoice(kind)){
      specific.createDiv({cls:'fitness-field-caption',text:txt.choices});
      const rows=specific.createDiv({cls:'fitness-catalog-choices'});
      const render=()=>{
        rows.empty();
        for(const [index,entry] of options.entries()){
          const row=rows.createDiv({cls:'fitness-catalog-inline'});
          catalogInput(row,txt.choice+' '+(index+1),entry.name,value=>{entry.name=value;changed();});
          catalogButton(row,txt.detach+': '+(index+1),()=>{
            options.splice(index,1);render();changed();
          },'x');
        }
      };
      render();
      catalogButton(specific,txt.addChoice,()=>{
        options.push({id:identifier('option'),name:''});render();changed();rows.lastElementChild?.querySelector('input')?.focus();
      });
    }
  };
  renderSpecific();
  const readConditions=visibilityEditor(parent,id,catalog,original?.visibleWhen??[],locale,txt,changed);
  return ()=>{
    const conditions=readConditions();
    if(!name.trim()||conditions===null)return null;
    const common={id,label:editedLabel(original?.label,name,locale),
      ...(description.trim()?{description:editedLabel(original?.description,description,locale)}:{}),
      ...(conditions.length||original?.visibleWhen!==undefined?{visibleWhen:conditions}:{})};
    if(kind==='select'||kind==='multi-select'){
      if(!options.length||options.some(option=>!option.name.trim()))return null;
      return {...common,kind,options:options.map(option=>({id:option.id,label:editedLabel(option.original,option.name,locale)}))};
    }
    if(kind==='text'||kind==='multiline'||kind==='boolean')return {...common,kind};
    const min=minimum.trim()?decimal(minimum):undefined,max=maximum.trim()?decimal(maximum):undefined;
    if(minimum.trim()&&min===undefined||maximum.trim()&&max===undefined||min!==undefined&&max!==undefined&&min>max)return null;
    return {...common,kind,...(units.length||base?.unitIds!==undefined?{unitIds:[...units]}:{}),
      ...(min!==undefined?{minimum:min}:{}),...(max!==undefined?{maximum:max}:{})};
  };
}
