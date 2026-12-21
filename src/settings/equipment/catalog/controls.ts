import type { CatalogText } from '../../../locales/equipment-catalog';
import { decorativeIcon } from '../../../views/components/controls';
export interface Choice {id:string;name:string}
export function catalogButton(parent:HTMLElement,label:string,callback:()=>void,icon?:string,primary=false):HTMLButtonElement {
  const button=parent.createEl('button',{cls:'fitness-action'+(icon?' fitness-icon-action':'')+(primary?' fitness-primary':''),attr:{type:'button','aria-label':label}});
  if(icon)decorativeIcon(button,icon,'fitness-action-icon');else button.setText(label);
  button.title=label;button.addEventListener('click',callback);return button;
}
function holder(parent:HTMLElement,label:string):HTMLElement {
  const field=parent.createEl('label',{cls:'fitness-field fitness-equipment-field'});
  field.createSpan({cls:'fitness-field-caption',text:label});return field;
}
export function catalogInput(parent:HTMLElement,label:string,value:string,changed:(value:string)=>void,multiline=false):HTMLInputElement|HTMLTextAreaElement {
  const field=holder(parent,label);
  const input=multiline?field.createEl('textarea',{attr:{'aria-label':label,rows:'2'}}):field.createEl('input',{attr:{type:'text','aria-label':label}});
  input.value=value;input.addEventListener('input',()=>changed(input.value));return input;
}
export function catalogSelect(parent:HTMLElement,label:string,choices:readonly Choice[],value:string,changed:(value:string)=>void):HTMLSelectElement {
  const field=holder(parent,label),input=field.createEl('select',{cls:'fitness-select',attr:{'aria-label':label}});
  setOptions(input,choices,value);
  input.addEventListener('change',()=>changed(input.value));return input;
}
function setOptions(input:HTMLSelectElement,choices:readonly Choice[],value:string):void {
  input.empty();
  for(const entry of choices)input.createEl('option',{value:entry.id,text:entry.name});
  input.value=value;
}
/** Picker keeps order/IDs in the draft and only presents non-assigned choices. */
export function catalogPicker(parent:HTMLElement,label:string,choices:readonly Choice[],selected:string[],fixed:readonly string[],txt:CatalogText,changed:()=>void):void {
  const root=parent.createDiv({cls:'fitness-catalog-picker'});
  root.createDiv({cls:'fitness-field-caption',text:label});
  const names=new Map(choices.map(c=>[c.id,c.name]));
  if(fixed.length){
    const builtin=root.createEl('details',{cls:'fitness-catalog-fixed'});
    builtin.createEl('summary',{cls:'fitness-characteristic-help',text:txt.fixed+' ('+fixed.length+')'});
    builtin.createDiv({cls:'fitness-characteristic-help',text:fixed.map(id=>names.get(id)??id).join(', ')});
  }
  const rows=root.createDiv({cls:'fitness-catalog-picked'});
  const controls=root.createDiv({cls:'fitness-catalog-inline'});
  const select=controls.createEl('select',{cls:'fitness-select',attr:{'aria-label':label}});
  const add=catalogButton(controls,txt.add+' — '+label,()=>{if(!select.value)return;selected.push(select.value);render();changed();},'plus');
  select.addEventListener('change',()=>{add.disabled=!select.value;});
  function render():void {
    rows.empty();
    if(!selected.length)rows.createDiv({cls:'fitness-characteristic-help',text:txt.none});
    for(const id of selected){
      const row=rows.createDiv({cls:'fitness-catalog-picked-row'});
      row.createSpan({text:names.get(id)??id});
      catalogButton(row,txt.detach+': '+(names.get(id)??id),()=>{
        selected.splice(selected.indexOf(id),1);render();changed();
      },'x');
    }
    const available=choices.filter(choice=>!selected.includes(choice.id)&&!fixed.includes(choice.id));
    setOptions(select,[{id:'',name:txt.choose},...available],'');
    select.disabled=!available.length;add.disabled=true;
  }
  render();
}
export function decimal(value:string):number|undefined {
  const trimmed=value.trim();
  if(!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(trimmed))return undefined;
  const parsed=Number(trimmed.replace(',','.'));
  return Number.isFinite(parsed)?parsed:undefined;
}
