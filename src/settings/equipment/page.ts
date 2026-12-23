import { styleSelect } from '../../views/components/styled-select';
import type { SettingDefinitionItem } from 'obsidian';
import type FitnessTrackerPlugin from '../../main';
import type { UiLocale } from '../../locales';
import { equipmentText } from '../../locales/equipment';
import { inventoryText } from '../../locales/equipment-inventory';
import { displayLabel, type Catalog, type EquipmentInventory, type EquipmentItem } from '../../domain/equipment/model';
import { equipmentCatalog, equipmentFields, suggestedEquipmentName } from '../../domain/equipment/catalog-view';
import { equipmentReferences, equipmentScopeProblem, equipmentTypeLabel, filterInventory, putInventoryItem, removeInventoryItem } from '../../domain/equipment/inventory-changes';
import { validateEquipmentData } from '../../domain/equipment/validation';
import { identifier } from '../../domain/types';
import type { EquipmentSnapshot, EquipmentMigrationOffer } from '../../storage/equipment';
import { decorativeIcon, surface } from '../../views/components/controls';
import { catalogButton, catalogInfo, catalogInput, catalogSelect } from './catalog/controls';
import { mountCharacteristics, type CharacteristicsEditor } from './characteristics';
import type { CharacteristicDraft } from './characteristic-draft';
import { mountInventoryMetadata } from './inventory-metadata';

interface Context {
  snapshot:EquipmentSnapshot;
  catalog:Catalog;
  review?:{offer:EquipmentMigrationOffer;inventory:EquipmentInventory};
}

export function equipmentSettings(tracker:FitnessTrackerPlugin,locale:UiLocale):SettingDefinitionItem[] {
  return [{name:'',render:setting=>{
    setting.settingEl.addClass('fitness-equipment-editor-host');
    const root=setting.controlEl.createDiv({cls:'fitness-equipment-editor fitness-profile-editor fitness-secondary-page'});
    void mountPage(root,tracker,locale);
  }}];
}

async function mountPage(root:HTMLElement,tracker:FitnessTrackerPlugin,locale:UiLocale):Promise<void> {
  const txt=equipmentText(locale),it=inventoryText(locale),form=root.createDiv({cls:'fitness-profile-form fitness-equipment-form'});
  const fields=form.createDiv({cls:'fitness-profile-fields'});
  const footer=form.createDiv({cls:'fitness-profile-actions'});
  const message=footer.createDiv({cls:'fitness-profile-message',attr:{role:'status','aria-live':'polite'}});
  const actions=footer.createDiv({cls:'fitness-profile-buttons'});
  let revision=0,saving=false,query='',categoryFilter='';
  const inventory=(ctx:Context)=>ctx.review?.inventory??ctx.snapshot.data.inventory;
  const itemType=(ctx:Context,item:EquipmentItem)=>equipmentTypeLabel(ctx.catalog,item,locale);
  function reset(status=''):void {
    fields.empty();actions.empty();message.setText(status);
    fields.scrollTop=0;
  }
  function action(label:string,callback:()=>void,primary=false):HTMLButtonElement {
    return catalogButton(actions,label,callback,undefined,primary);
  }
  function field(parent:HTMLElement,name:string,desc?:string):HTMLLabelElement {
    const holder=parent.createEl('label',{cls:'fitness-field fitness-equipment-field'});
    holder.createSpan({cls:'fitness-field-caption',text:name});
    if(desc)holder.createSpan({cls:'fitness-characteristic-help',text:desc});
    return holder;
  }
  function disableControls():()=>void {
    const disabled=new Map(Array.from(form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement|HTMLTextAreaElement>('input,button,select,textarea')).map(control=>[control,control.disabled]));
    disabled.forEach((value,control)=>{control.disabled=true;});
    return ()=>disabled.forEach((value,control)=>{control.disabled=value;});
  }
  /** Lock only during actual asynchronous storage operations. Unlock before
   * rendering the next actionable screen; in-memory review edits need no lock. */
  async function withSaving<T>(status:string,operation:()=>Promise<T>):Promise<T> {
    const restore=disableControls();saving=true;message.setText(status);
    try{return await operation();}
    finally{saving=false;restore();}
  }
  async function load(status=txt.loading):Promise<void> {
    const current=++revision;reset(status);
    try{
      const snapshot=await tracker.equipmentStore.read();
      if(current!==revision)return;
      list({snapshot,catalog:equipmentCatalog(snapshot.data.customCatalog)},status===txt.loading?'':status);
    }catch{
      if(current!==revision)return;
      message.setText(txt.failed);
      action(txt.retry,()=>{void load();});
    }
  }
  function card(parent:HTMLElement,ctx:Context,item:EquipmentItem,editable=true):void {
    const row=parent.createDiv({cls:'fitness-panel fitness-equipment-list-item'});
    const info=row.createDiv({cls:'fitness-equipment-list-info'});
    info.createDiv({cls:'fitness-equipment-list-name',text:item.name});
    info.createDiv({cls:'fitness-characteristic-help',text:itemType(ctx,item)});
    if(ctx.review)info.createDiv({cls:'fitness-characteristic-help',text:editable?it.pending:it.existing});
    if(!editable)return;
    const edit=cardButton(row,txt.edit,item.name,'pencil',()=>editItem(ctx,item,false));
    edit.title=txt.edit;
    cardButton(row,it.remove,item.name,'trash-2',()=>deleteItem(ctx,item));
  }
  function cardButton(parent:HTMLElement,label:string,name:string,icon:string,callback:()=>void):HTMLButtonElement {
    const button=parent.createEl('button',{cls:'fitness-action fitness-icon-action',attr:{type:'button','aria-label':label+': '+name}});
    decorativeIcon(button,icon,'fitness-action-icon');button.title=label;
    button.addEventListener('click',callback);return button;
  }
  function list(ctx:Context,status=''):void {
    revision++;reset(status);
    if(ctx.review){reviewPage(ctx);return;}
    const items=inventory(ctx).items;
    if(items.length){
      const filters=fields.createDiv({cls:'fitness-inventory-filters'});
      const results=fields.createDiv({cls:'fitness-inventory-results'});
      const update=()=>{
        results.empty();
        const filtered=filterInventory(items,ctx.catalog,locale,query,categoryFilter);
        if(!filtered.length)results.createDiv({text:it.noMatches,cls:'fitness-characteristic-help'});
        for(const item of filtered)card(results,ctx,item);
      };
      catalogInput(filters,it.search,query,value=>{query=value;update();});
      catalogSelect(filters,txt.category,[{id:'',name:it.allCategories},...ctx.catalog.categories.map(entry=>({id:entry.id,name:displayLabel(entry.label,locale)}))],categoryFilter,value=>{categoryFilter=value;update();});
      update();
    }else fields.createDiv({text:txt.empty,cls:'fitness-characteristic-help'});
    action(txt.add,()=>chooseType(ctx),true);
    action(it.reviewLegacy,()=>{void startReview(ctx);});
  }
  async function startReview(ctx:Context):Promise<void> {
    if(saving)return;
    const current=revision;
    try{
      const offer=await withSaving(txt.loading,()=>tracker.equipmentStore.migrationOffer(ctx.snapshot));
      if(current!==revision)return;
      if(offer)list({...ctx,review:{offer,inventory:structuredClone(ctx.snapshot.data.inventory)}});
      else message.setText(it.noLegacy);
    }catch{if(current===revision)message.setText(txt.failed);}
  }
  function reviewPage(ctx:Context):void {
    const review=ctx.review!;
    const original=new Set(ctx.snapshot.data.inventory.items.map(item=>item.id));
    catalogInfo(fields,it.reviewHelp);
    const text=surface(fields,it.reviewLegacy,'clipboard-list');
    text.createDiv({cls:'fitness-inventory-legacy-text',text:review.offer.text});
    for(const item of review.inventory.items)card(fields,ctx,item,!original.has(item.id));
    if(review.inventory.items.length===original.size)fields.createDiv({cls:'fitness-characteristic-help',text:it.reviewNone});
    catalogButton(fields,txt.add,()=>chooseType(ctx),undefined,true);
    const back=()=>{void load();};
    action(it.reviewConfirm,()=>{void confirmReview(ctx);},true);
    action(txt.cancel,back);
  }
  async function confirmReview(ctx:Context):Promise<void> {
    if(saving||!ctx.review)return;
    const current=revision,review=ctx.review;
    try{
      await withSaving(txt.saving,()=>tracker.equipmentStore.confirmLegacyMigration(review.offer,review.inventory));
      if(current===revision)await load(it.reviewSaved);
    }catch{if(current===revision)message.setText(it.reviewFailed);}
  }
  async function persistInventory(ctx:Context,next:EquipmentInventory,status:string):Promise<void> {
    validateEquipmentData({...ctx.snapshot.data,inventory:next});
    if(ctx.review){
      ctx.review.inventory=next;list(ctx,status);return;
    }
    await withSaving(txt.saving,()=>tracker.equipmentStore.save(ctx.snapshot,'inventory',next));
    await load(status);
  }
  function deleteItem(ctx:Context,item:EquipmentItem):void {
    const current=++revision;reset();
    const panel=surface(fields,it.remove,'trash-2');
    panel.createDiv({cls:'fitness-equipment-list-name',text:item.name});
    panel.createDiv({cls:'fitness-characteristic-help',text:itemType(ctx,item)});
    const refs=equipmentReferences(inventory(ctx).items,item.id);
    catalogInfo(panel,refs.length?it.usedBy:it.confirmDelete);
    for(const ref of refs)panel.createDiv({cls:'fitness-equipment-list-name',text:ref.name});
    let reloadOnCancel=false;
    const remove=action(it.remove,()=>{void commit();},true);
    remove.addClass('fitness-danger-action');
    remove.disabled=refs.length>0;
    action(txt.cancel,()=>{if(!saving){if(reloadOnCancel&&!ctx.review)void load();else list(ctx);}});
    async function commit():Promise<void> {
      if(saving||current!==revision||remove.disabled)return;
      try{await persistInventory(ctx,removeInventoryItem(inventory(ctx),item.id),it.deleted);}
      catch{if(current===revision){message.setText(txt.failed);reloadOnCancel=true;}}
    }
  }
  function chooseType(ctx:Context):void {
    revision++;reset();
    const catalog=ctx.catalog,panel=surface(fields,txt.add,'dumbbell');
    const category=styleSelect(field(panel,txt.category).createEl('select',{cls:'fitness-select',attr:{'aria-label':txt.category}}));
    const typeInput=styleSelect(field(panel,txt.type).createEl('select',{cls:'fitness-select',attr:{'aria-label':txt.type}}));
    let categoryId='',typeId='';
    category.createEl('option',{value:'',text:txt.choose});
    for(const entry of catalog.categories)category.createEl('option',{value:entry.id,text:displayLabel(entry.label,locale)});
    const updateTypes=()=>{
      typeInput.empty();typeInput.createEl('option',{value:'',text:txt.choose});
      for(const entry of catalog.types.filter(t=>t.categoryId===categoryId))
        typeInput.createEl('option',{value:entry.id,text:displayLabel(entry.label,locale)});
      typeInput.value=typeId;typeInput.disabled=!categoryId;
    };
    category.addEventListener('change',()=>{categoryId=category.value;typeId='';updateTypes();next.disabled=true;});
    typeInput.addEventListener('change',()=>{typeId=typeInput.value;next.disabled=!categoryId||!typeId;});
    updateTypes();
    const next=action(txt.next,()=>{
      if(!categoryId||!typeId)return;
      editItem(ctx,{id:identifier('equipment'),categoryId,typeId,name:suggestedEquipmentName(catalog,typeId,locale)},true);
    },true);
    next.disabled=true;action(txt.cancel,()=>list(ctx));
  }
  function editItem(ctx:Context,item:EquipmentItem,isNew:boolean):void {
    const current=++revision;reset();
    const catalog=ctx.catalog,details=surface(fields,isNew?txt.add:txt.edit,'dumbbell');
    details.createDiv({cls:'fitness-characteristic-help fitness-equipment-type',text:itemType(ctx,item)});
    let name=item.name,draft=structuredClone(item),editor:CharacteristicsEditor;
    const rawDrafts=new Map<string,CharacteristicDraft>();
    const nameInput=field(details,txt.name,txt.nameDesc).createEl('input',{attr:{type:'text','aria-label':txt.name}});
    nameInput.value=name;
    nameInput.addEventListener('input',()=>{name=nameInput.value;refresh();});
    const metadata=details.createDiv();
    const characteristics=surface(fields,txt.characteristics,'sliders-horizontal');
    const body=characteristics.createDiv();
    let reloadOnCancel=false,definitionsKey='';
    const save=action(txt.save,()=>{void persist();},true);
    const cancel=action(txt.cancel,()=>{
      if(saving||current!==revision)return;
      if(reloadOnCancel&&!ctx.review)void load();else list(ctx);
    });
    function mountEditor():void {
      const definitions=equipmentFields(catalog,draft);
      const key=definitions.map(field=>field.id).join('|');
      if(key===definitionsKey&&editor)return;
      definitionsKey=key;body.empty();
      const ordered=[...definitions.filter(field=>field.id!=='notes'),...definitions.filter(field=>field.id==='notes')];
      editor=mountCharacteristics(body,ordered,catalog.units,item.properties??{},locale,refresh,rawDrafts);
    }
    function refresh():void {
      const state=editor.read(),dirty=isNew||name!==item.name||state.dirty||JSON.stringify(draft)!==JSON.stringify(item);
      save.disabled=saving||!dirty||!name.trim()||!state.valid;
      cancel.disabled=saving;
      message.setText(!name.trim()?txt.invalidName:!state.valid?txt.checkFields:dirty?txt.unsaved:'');
    }
    mountEditor();
    mountInventoryMetadata(metadata,catalog,inventory(ctx).items,ctx.snapshot.data.locations.locations,locale,()=>draft,next=>{
      const state=editor.read(),problem=equipmentScopeProblem(catalog,next,state.values,Object.keys(state.issues));
      if(problem){
        const labels=problem.ids.map(id=>{const definition=catalog.fields.find(field=>field.id===id);return definition?displayLabel(definition.label,locale):id;});
        message.setText((problem.kind==='values'?it.clearValues:it.dependentFields)+' '+labels.join(', '));
        return false;
      }
      draft=next;mountEditor();refresh();return true;
    });
    async function persist():Promise<void> {
      if(saving||current!==revision||save.disabled)return;
      const state=editor.read();
      if(!state.valid||!name.trim())return;
      const updated:EquipmentItem={...draft,name:name===item.name?item.name:name.trim()};
      if(Object.keys(state.values).length||item.properties!==undefined)updated.properties=state.values;
      try{
        const next=putInventoryItem(inventory(ctx),updated,isNew);
        if(isNew&&!ctx.review){query='';categoryFilter='';}
        await persistInventory(ctx,next,ctx.review?it.pendingSaved:txt.saved);
      }catch{if(current===revision){reloadOnCancel=true;message.setText(txt.failed);}}
    }
    refresh();
  }
  await load();
}
