import { displayLabel, isFieldVisible, type FieldDefinition, type FieldValues, type UnitDefinition } from '../../domain/equipment/model';
import type { UiLocale } from '../../locales';
import { equipmentText, type EquipmentText } from '../../locales/equipment';
import { collectDrafts, makeDraft, numericField, type CharacteristicDraft, type CharacteristicState } from './characteristic-draft';
import { styleSelect } from '../../views/components/styled-select';
import { decorativeIcon } from '../../views/components/controls';

export interface CharacteristicsEditor {
  read():CharacteristicState;
  setDisabled(value:boolean):void;
}
type Control=HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement|HTMLButtonElement;
function button(parent:HTMLElement,label:string,callback:()=>void,icon?:string):HTMLButtonElement {
  const button=parent.createEl('button',{cls:'fitness-action'+(icon?' fitness-icon-action':''),attr:{type:'button','aria-label':label}});
  if(icon)decorativeIcon(button,icon,'fitness-action-icon');
  else button.setText(label);
  button.title=label;button.addEventListener('click',callback);return button;
}
function select(parent:HTMLElement,aria:string,options:readonly {id:string;name:string}[],value:string,changed:(v:string)=>void):HTMLSelectElement {
  const el=parent.createEl('select',{cls:'fitness-select',attr:{'aria-label':aria}});
  for(const opt of options)el.createEl('option',{value:opt.id,text:opt.name});
  el.value=value;el.addEventListener('change',()=>changed(el.value));return styleSelect(el);
}
function input(parent:HTMLElement,label:string,value:string,changed:(v:string)=>void,numeric=false,caption=false):HTMLInputElement {
  const holder=caption?parent.createEl('label',{cls:'fitness-characteristic-subfield'}):parent;
  if(caption)holder.createSpan({text:label});
  const el=holder.createEl('input',{attr:{type:'text','aria-label':label}});
  if(numeric){el.inputMode='decimal';el.spellcheck=false;}
  el.value=value;el.addEventListener('input',()=>changed(el.value));return el;
}
interface MountedField {
  row:HTMLElement;
  error:HTMLElement;
  controls:HTMLElement;
  clear:HTMLButtonElement;
  draft:CharacteristicDraft;
}

/** All field kinds share a single editor. This component only owns a local
 * draft; the embedding screen is responsible for validation of the whole item,
 * explicit save/cancel and the storage snapshot.
 */
export function mountCharacteristics(parent:HTMLElement,definitions:readonly FieldDefinition[],
  units:readonly UnitDefinition[],initial:FieldValues,locale:UiLocale,changed:()=>void,
  drafts=new Map<string,CharacteristicDraft>()):CharacteristicsEditor {
  const txt=equipmentText(locale),root=parent.createDiv({cls:'fitness-characteristics'});
  const guidance=root.createDiv({cls:'fitness-characteristic-guidance'});
  guidance.createDiv({cls:'fitness-characteristic-help',text:txt.optional});
  if(definitions.some(field=>numericField(field)&&(field.unitIds?.length??0)>1))
    guidance.createDiv({cls:'fitness-characteristic-help',text:txt.unitHint});
  const mounted=new Map<string,MountedField>();
  const state=()=>collectDrafts(definitions,initial,drafts);
  const refresh=(notify=true)=>{
    const current=state();
    let retained=false;
    for(const field of definitions){
      const entry=mounted.get(field.id);
      if(!entry)continue;
      const visible=isFieldVisible(field,current.values),issue=current.issues[field.id];
      if(!visible&&current.values[field.id]!==undefined)retained=true;
      entry.row.hidden=!visible&&!issue;
      entry.clear.hidden=visible||!issue;
      entry.error.setText(issue?[!visible?txt.hiddenInvalid:'',txt[issue]].filter(Boolean).join(' '):'');
      entry.row.toggleClass('has-error',!!issue);
      entry.controls.querySelectorAll<Control>('input,textarea,select').forEach(el=>{
        if(issue)el.setAttribute('aria-invalid','true');else el.removeAttribute('aria-invalid');
      });
    }
    hiddenNotice.hidden=!retained;
    stockNotice.hidden=!current.stockMismatch;
    if(notify)changed();
  };
  for(const field of definitions){
    const draft=drafts.get(field.id)??makeDraft(field,initial[field.id]);drafts.set(field.id,draft);
    const name=displayLabel(field.label,locale);
    const row=root.createDiv({cls:'fitness-field fitness-characteristic-row'});
    row.dataset.fieldId=field.id;
    // The same label-above-control layout as the exercise and profile editors.
    // Compound fields span both columns.
    if(!['number','integer','text','boolean','select'].includes(field.kind))row.addClass('is-wide');
    row.createDiv({cls:'fitness-field-caption',text:name});
    const controls=row.createDiv({cls:'fitness-characteristic-controls'});
    if(field.description)row.createDiv({cls:'fitness-characteristic-help',text:displayLabel(field.description,locale)});
    const content=controls.createDiv({cls:'fitness-characteristic-content'});
    const error=controls.createDiv({cls:'fitness-characteristic-error',attr:{role:'status','aria-live':'polite'}});
    const render=()=>{
      content.empty();
      renderField(content,field,draft,name,units,locale,txt,()=>refresh());
    };
    const clear=button(controls,txt.clear,()=>{
      Object.assign(draft,makeDraft(field));render();refresh();
    });
    clear.hidden=true;
    mounted.set(field.id,{row,error,controls,clear,draft});
    render();
  }
  const hiddenNotice=root.createDiv({cls:'fitness-characteristic-help',text:txt.hidden});
  const stockNotice=root.createDiv({cls:'fitness-characteristic-error',text:txt.stockMismatch,attr:{role:'status','aria-live':'polite'}});
  refresh(false);
  return {read:state,setDisabled(value){
    root.querySelectorAll<Control>('input,textarea,select,button').forEach(el=>{el.disabled=value;});
  }};
}
function renderField(parent:HTMLElement,field:FieldDefinition,draft:CharacteristicDraft,name:string,
  units:readonly UnitDefinition[],locale:UiLocale,txt:EquipmentText,changed:()=>void):void {
  const saveText=(value:string)=>{draft.text=value;changed();};
  if(field.kind==='text'){input(parent,name,draft.text,saveText);return;}
  if(field.kind==='multiline'){
    const el=parent.createEl('textarea',{attr:{'aria-label':name}});el.rows=3;el.value=draft.text;
    el.addEventListener('input',()=>saveText(el.value));return;
  }
  if(field.kind==='boolean'){
    select(parent,name,[{id:'',name:txt.none},{id:'true',name:txt.yes},{id:'false',name:txt.no}],draft.text,saveText);return;
  }
  if(field.kind==='select'){
    select(parent,name,[{id:'',name:txt.none},...field.options.map(o=>({id:o.id,name:displayLabel(o.label,locale)}))],draft.text,saveText);return;
  }
  if(field.kind==='multi-select'){
    const choices=parent.createDiv({cls:'fitness-characteristic-choices'});
    for(const option of field.options){
      const label=choices.createEl('label');
      const el=label.createEl('input',{attr:{type:'checkbox'}});
      el.checked=draft.selected.includes(option.id);
      label.createSpan({text:displayLabel(option.label,locale)});
      el.addEventListener('change',()=>{
        draft.selected=field.options.filter(o=>o.id===option.id?el.checked:draft.selected.includes(o.id)).map(o=>o.id);changed();
      });
    }
    return;
  }
  if(!numericField(field))return;
  const scalar=field.kind==='number'||field.kind==='integer';
  const range=field.kind==='range'||field.kind==='range-step';
  const unitIds=field.unitIds??[];
  const unitName=(id:string)=>{const unit=units.find(u=>u.id===id);return unit?displayLabel(unit.label,locale):id;};
  const main=parent.createDiv({cls:'fitness-characteristic-numeric'});
  if(scalar)main.addClass('is-scalar');
  if(range)main.addClass('is-range');
  if(unitIds.length===1)main.addClass('has-fixed-unit');
  else if(unitIds.length>1)main.addClass('has-unit-select');
  if(scalar)input(main,unitIds.length===1?name+' — '+unitName(unitIds[0]):name,draft.text,saveText,true);
  else if(field.kind==='range'||field.kind==='range-step'){
    const grid=main.createDiv({cls:'fitness-characteristic-range'});
    const labels=field.kind==='range'?[txt.min,txt.max]:[txt.min,txt.max,txt.step];
    labels.forEach((label,i)=>input(grid,label,draft.numbers[i]??'',value=>{draft.numbers[i]=value;changed();},true,true));
  }else renderRows(main,field.kind==='value-quantity',draft,txt,changed);
  if(unitIds.length){
    if(unitIds.length===1) {
      const unit=unitName(unitIds[0]);
      main.createDiv({text:scalar?unit:txt.unit+': '+unit,cls:'fitness-characteristic-fixed-unit',attr:{title:txt.unit+': '+unit}});
    }
    else {
      const holder=main.createDiv({cls:'fitness-characteristic-unit'+(scalar?'':' fitness-characteristic-subfield')});
      if(!scalar)holder.createSpan({text:txt.unit});
      const control=select(holder,name+' — '+txt.unit,[{id:'',name:scalar?txt.unitShort:txt.choose},...unitIds.map(id=>({id,name:unitName(id)}))],
        draft.unitId,value=>{draft.unitId=value;changed();});
      control.title=txt.unit;
    }
  }
}
function renderRows(parent:HTMLElement,stock:boolean,draft:CharacteristicDraft,txt:EquipmentText,changed:()=>void):void {
  const rows=parent.createDiv({cls:'fitness-characteristic-rows'});
  const render=()=>{
    rows.empty();
    const length=stock?draft.rows.length:draft.numbers.length;
    for(let i=0;i<length;i++){
      const row=rows.createDiv({cls:'fitness-characteristic-value-row'+(stock?' is-stock':'')});
      input(row,txt.value+' '+(i+1),stock?draft.rows[i].value:draft.numbers[i],value=>{
        if(stock)draft.rows[i].value=value;else draft.numbers[i]=value;changed();
      },true,stock);
      if(stock)input(row,txt.quantity+' '+(i+1),draft.rows[i].quantity,value=>{draft.rows[i].quantity=value;changed();},true,true);
      button(row,txt.removeValue+' '+(i+1),()=>{
        if(stock)draft.rows.splice(i,1);else draft.numbers.splice(i,1);render();changed();
      },'trash-2');
    }
  };
  render();
  button(parent,txt.addValue,()=>{
    if(stock)draft.rows.push({value:'',quantity:''});else draft.numbers.push('');
    render();changed();rows.lastElementChild?.querySelector('input')?.focus();
  });
}
