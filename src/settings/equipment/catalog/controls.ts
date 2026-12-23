import type { CatalogText } from '../../../locales/equipment-catalog';
import { styleSelect } from '../../../views/components/styled-select';
import { decorativeIcon } from '../../../views/components/controls';
export interface Choice {id:string;name:string;group?:string}
interface PickerChoice extends Choice {ids:readonly string[];detail?:string}
interface PickerModel {available:()=>PickerChoice[];rows:()=>PickerChoice[]}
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
  input.addEventListener('change',()=>changed(input.value));return styleSelect(input);
}
function setOptions(input:HTMLSelectElement,choices:readonly Choice[],value:string):void {
  input.empty();
  for(const entry of choices)input.createEl('option',{value:entry.id,text:entry.name});
  input.value=value;
}
export function catalogInfo(parent:HTMLElement,text:string):void {
  const box=parent.createDiv({cls:'fitness-profile-notice fitness-catalog-info'});
  decorativeIcon(box,'info','fitness-action-icon');
  box.createDiv({cls:'fitness-catalog-info-copy',text});
}
/** Picker keeps order/IDs in the draft and only presents non-assigned choices. */
export function catalogPicker(parent:HTMLElement,label:string,choices:readonly Choice[],selected:string[],fixed:readonly string[],txt:CatalogText,changed:()=>void,groups?:readonly Choice[]):void {
  const names=new Map(choices.map(c=>[c.id,c.name]));
  const model:PickerModel={
    available:()=>choices.filter(choice=>!selected.includes(choice.id)&&!fixed.includes(choice.id)).map(choice=>({...choice,ids:[choice.id]})),
    rows:()=>selected.map(id=>({id,name:names.get(id)??id,ids:[id]}))
  };
  mountPicker(parent,label,names,selected,fixed,txt,changed,model,groups);
}
/** Display logical choices while saving only their underlying stable IDs. */
export function mountPicker(parent:HTMLElement,label:string,names:ReadonlyMap<string,string>,selected:string[],fixed:readonly string[],txt:CatalogText,changed:()=>void,model:PickerModel,groups?:readonly Choice[]):void {
  const root=parent.createDiv({cls:'fitness-catalog-picker'});
  root.createDiv({cls:'fitness-field-caption',text:label});
  if(fixed.length){
    const builtin=root.createEl('details',{cls:'fitness-catalog-fixed'});
    builtin.createEl('summary',{cls:'fitness-characteristic-help',text:txt.fixed+' ('+fixed.length+')'});
    builtin.createDiv({cls:'fitness-characteristic-help',text:fixed.map(id=>names.get(id)??id).join(', ')});
  }
  const rows=root.createDiv({cls:'fitness-catalog-picked'});
  const controls=root.createDiv({cls:'fitness-catalog-inline'+(groups?' fitness-catalog-unit-controls':'')});
  const groupSelect=groups?catalogSelect(controls,txt.dimension,[],'',()=>filterChoices()):undefined;
  const select=groups?catalogSelect(controls,txt.unit,[],'',()=>updatePreview()):
    styleSelect(controls.createEl('select',{cls:'fitness-select',attr:{'aria-label':label}}));
  let available:PickerChoice[]=[];
  const add=catalogButton(controls,txt.add+' — '+label,()=>{
    const choice=available.find(choice=>choice.id===select.value);
    if(!choice)return;
    for(const id of choice.ids)if(!selected.includes(id)&&!fixed.includes(id))selected.push(id);
    render();changed();
  },'plus');
  const preview=root.createDiv({cls:'fitness-characteristic-help fitness-catalog-add-preview',attr:{role:'status'}});
  const updatePreview=()=>{
    const choice=available.find(choice=>choice.id===select.value);
    add.disabled=!choice;
    preview.setText(choice&&(choice.ids.length>1||choice.ids[0]!==choice.id)?txt.willAdd+' '+choice.ids.map(id=>names.get(id)??id).join(', '):'');
  };
  if(!groups)select.addEventListener('change',updatePreview);
  function filterChoices():void {
    const choices=groupSelect?available.filter(choice=>choice.group===groupSelect.value):available;
    setOptions(select,[{id:'',name:txt.choose},...choices],'');
    select.disabled=!choices.length;
    updatePreview();
  }
  function render():void {
    rows.empty();
    const picked=model.rows();
    if(!picked.length)rows.createDiv({cls:'fitness-characteristic-help',text:txt.none});
    for(const choice of picked){
      const row=rows.createDiv({cls:'fitness-catalog-picked-row'});
      const info=row.createDiv({cls:'fitness-equipment-list-info'});
      info.createDiv({text:choice.name});
      if(choice.detail)info.createDiv({cls:'fitness-characteristic-help',text:choice.detail});
      catalogButton(row,txt.detach+': '+choice.name,()=>{
        for(const id of choice.ids){const index=selected.indexOf(id);if(index>=0)selected.splice(index,1);}
        render();changed();
      },'x');
    }
    available=model.available();
    if(groupSelect&&groups){
      const current=groupSelect.value;
      const availableGroups=groups.filter(group=>available.some(choice=>choice.group===group.id));
      setOptions(groupSelect,[{id:'',name:txt.choose},...availableGroups],availableGroups.some(group=>group.id===current)?current:'');
      groupSelect.disabled=!availableGroups.length;
    }
    filterChoices();
  }
  render();
}
export function decimal(value:string):number|undefined {
  const trimmed=value.trim();
  if(!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(trimmed))return undefined;
  const parsed=Number(trimmed.replace(',','.'));
  return Number.isFinite(parsed)?parsed:undefined;
}
