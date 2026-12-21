import { Setting, type SettingDefinitionItem } from 'obsidian';
import type FitnessTrackerPlugin from '../../main';
import type { UiLocale } from '../../locales';
import { equipmentText } from '../../locales/equipment';
import { displayLabel, type Catalog, type EquipmentItem } from '../../domain/equipment/model';
import { equipmentCatalog, equipmentFields, suggestedEquipmentName } from '../../domain/equipment/catalog-view';
import { identifier } from '../../domain/types';
import type { EquipmentSnapshot } from '../../storage/equipment';
import { decorativeIcon, surface } from '../../views/components/controls';
import { mountCharacteristics } from './characteristics';

export function equipmentSettings(tracker:FitnessTrackerPlugin,locale:UiLocale):SettingDefinitionItem[] {
  return [{name:'',render:setting=>{
    setting.settingEl.addClass('fitness-equipment-editor-host');
    const root=setting.controlEl.createDiv({cls:'fitness-equipment-editor fitness-profile-editor fitness-secondary-page'});
    void mountPage(root,tracker,locale);
  }}];
}
/** Minimal entry point for the generic editor: list, choose type, create/edit.
 * Full inventory management, custom definitions and location editing follow later.
 */
async function mountPage(root:HTMLElement,tracker:FitnessTrackerPlugin,locale:UiLocale):Promise<void> {
  const txt=equipmentText(locale),form=root.createDiv({cls:'fitness-profile-form fitness-equipment-form'});
  const fields=form.createDiv({cls:'fitness-profile-fields'});
  const footer=form.createDiv({cls:'fitness-profile-actions'});
  const message=footer.createDiv({cls:'fitness-profile-message',attr:{role:'status','aria-live':'polite'}});
  const actions=footer.createDiv({cls:'fitness-profile-buttons'});
  let revision=0;
  let saving=false;
  function reset(status=''):void {
    fields.empty();actions.empty();message.setText(status);
    // The native settings page owns scrolling, not an inner editor viewport.
    root.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function action(label:string,callback:()=>void,primary=false):HTMLButtonElement {
    const button=actions.createEl('button',{text:label,cls:'fitness-action'+(primary?' fitness-primary':''),attr:{type:'button'}});
    button.addEventListener('click',callback);return button;
  }
  function row(parent:HTMLElement,name:string,desc?:string):Setting {
    const setting=new Setting(parent).setName(name);
    if(desc)setting.setDesc(desc);return setting;
  }
  function itemType(catalog:Catalog,item:EquipmentItem):string {
    const category=catalog.categories.find(c=>c.id===item.categoryId);
    const type=catalog.types.find(t=>t.id===item.typeId);
    return [category?displayLabel(category.label,locale):item.categoryId,type?displayLabel(type.label,locale):item.typeId].join(' · ');
  }
  function list(snapshot:EquipmentSnapshot,catalog:Catalog,status=''):void {
    revision++;reset(status);
    if(!snapshot.data.inventory.items.length)fields.createDiv({text:txt.empty,cls:'fitness-characteristic-help'});
    else for(const item of snapshot.data.inventory.items){
      const card=fields.createDiv({cls:'fitness-panel fitness-equipment-list-item'});
      const info=card.createDiv({cls:'fitness-equipment-list-info'});
      info.createDiv({cls:'fitness-equipment-list-name',text:item.name});
      info.createDiv({cls:'fitness-characteristic-help',text:itemType(catalog,item)});
      const edit=card.createEl('button',{cls:'fitness-action fitness-icon-action',attr:{type:'button','aria-label':txt.edit+': '+item.name}});
      decorativeIcon(edit,'pencil','fitness-action-icon');edit.title=txt.edit;
      edit.addEventListener('click',()=>editItem(snapshot,catalog,item,false));
    }
    action(txt.add,()=>chooseType(snapshot,catalog),true);
  }
  async function load(status=txt.loading):Promise<void> {
    const current=++revision;reset(status);
    try{
      const snapshot=await tracker.equipmentStore.read();
      if(current!==revision)return;
      list(snapshot,equipmentCatalog(snapshot.data.customCatalog),status===txt.loading?'':status);
    }catch{
      if(current!==revision)return;
      message.setText(txt.failed);
      action(txt.retry,()=>{void load();});
    }
  }
  function chooseType(snapshot:EquipmentSnapshot,catalog:Catalog):void {
    revision++;reset();
    const card=surface(fields,txt.add,'dumbbell');
    let categoryId='',typeId='';
    const category=row(card,txt.category),type=row(card,txt.type);
    let typeInput:HTMLSelectElement|undefined;
    const updateTypes=()=>{
      if(!typeInput)return;
      typeInput.empty();typeInput.createEl('option',{value:'',text:txt.choose});
      for(const entry of catalog.types.filter(t=>t.categoryId===categoryId))
        typeInput.createEl('option',{value:entry.id,text:displayLabel(entry.label,locale)});
      typeInput.value=typeId;typeInput.disabled=!categoryId;
    };
    category.addDropdown(input=>{
      input.addOption('',txt.choose);
      for(const entry of catalog.categories)input.addOption(entry.id,displayLabel(entry.label,locale));
      input.setValue('').onChange(value=>{categoryId=value;typeId='';updateTypes();next.disabled=true;});
      input.selectEl.setAttribute('aria-label',txt.category);
    });
    type.addDropdown(input=>{
      typeInput=input.selectEl;input.selectEl.setAttribute('aria-label',txt.type);
      input.onChange(value=>{typeId=value;next.disabled=!categoryId||!typeId;});updateTypes();
    });
    const next=action(txt.next,()=>{
      if(!categoryId||!typeId)return;
      editItem(snapshot,catalog,{id:identifier('equipment'),categoryId,typeId,name:suggestedEquipmentName(catalog,typeId,locale)},true);
    },true);
    next.disabled=true;
    action(txt.cancel,()=>list(snapshot,catalog));
  }
  function editItem(snapshot:EquipmentSnapshot,catalog:Catalog,item:EquipmentItem,isNew:boolean):void {
    const current=++revision;reset();
    const details=surface(fields,isNew?txt.add:txt.edit,'dumbbell');
    details.createDiv({cls:'fitness-characteristic-help',text:itemType(catalog,item)});
    let name=item.name;
    const nameSetting=row(details,txt.name,txt.nameDesc);
    nameSetting.addText(input=>{
      input.setValue(name);input.inputEl.setAttribute('aria-label',txt.name);
      input.onChange(value=>{name=value;refresh();});
    });
    const characteristics=surface(fields,txt.characteristics,'sliders-horizontal');
    const definitions=equipmentFields(catalog,item);
    // Keep the optional general notes at the end of the editor, after the
    // item's concrete configuration, without changing catalog or stored order.
    const ordered=[...definitions.filter(field=>field.id!=='notes'),...definitions.filter(field=>field.id==='notes')];
    const editor=mountCharacteristics(characteristics,ordered,catalog.units,item.properties??{},locale,()=>refresh());
    let reloadOnCancel=false;
    const save=action(txt.save,()=>{void persist();},true);
    const cancel=action(txt.cancel,()=>{
      if(saving||current!==revision)return;
      if(reloadOnCancel)void load();else list(snapshot,catalog);
    });
    const refresh=()=>{
      const state=editor.read(),dirty=isNew||name!==item.name||state.dirty;
      save.disabled=saving||!dirty||!name.trim()||!state.valid;
      cancel.disabled=saving;
      message.setText(!name.trim()?txt.invalidName:!state.valid?txt.checkFields:dirty?txt.unsaved:'');
    };
    const persist=async()=>{
      if(saving||current!==revision||save.disabled)return;
      const state=editor.read();
      if(!state.valid||!name.trim())return;
      const updated:EquipmentItem={...item,name:name===item.name?item.name:name.trim()};
      if(Object.keys(state.values).length||item.properties!==undefined)updated.properties=state.values;
      // Preserve links, capabilities, availability and individual fields;
      // this screen does not edit those yet.
      const existing=snapshot.data.inventory.items;
      const items=isNew?[...existing,updated]:existing.map(entry=>entry.id===item.id?updated:entry);
      saving=true;editor.setDisabled(true);
      nameSetting.controlEl.querySelectorAll('input').forEach(el=>{el.disabled=true;});
      save.disabled=true;cancel.disabled=true;message.setText(txt.saving);
      try{
        await tracker.equipmentStore.save(snapshot,'inventory',{...snapshot.data.inventory,items});
        if(current===revision){saving=false;await load(txt.saved);}
      }catch{
        if(current===revision){
          saving=false;reloadOnCancel=true;editor.setDisabled(false);
          nameSetting.controlEl.querySelectorAll('input').forEach(el=>{el.disabled=false;});
          refresh();message.setText(txt.failed);
          // Keep the draft intact. Cancel and reopen to obtain a fresh snapshot.
        }
      }finally{saving=false;}
    };
    refresh();
  }
  await load();
}
