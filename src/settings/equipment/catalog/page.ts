import type { SettingDefinitionItem } from 'obsidian';
import type FitnessTrackerPlugin from '../../../main';
import type { UiLocale } from '../../../locales';
import { catalogText, type CatalogText } from '../../../locales/equipment-catalog';
import { displayLabel, type CustomCatalog, type UnitDimension } from '../../../domain/equipment/model';
import { equipmentCatalog } from '../../../domain/equipment/catalog-view';
import { additionalUnits, definitions, editedLabel, putDefinition, removeDefinition, sameCatalog, setAdditionalUnits, setTargetFields, targetFields, validateCatalogChange, type CatalogCollection, type FieldTarget } from '../../../domain/equipment/catalog-changes';
import { identifier } from '../../../domain/types';
import type { EquipmentSnapshot } from '../../../storage/equipment';
import { decorativeIcon, surface } from '../../../views/components/controls';
import { numericField } from '../characteristic-draft';
import { catalogButton, catalogInfo, catalogInput, catalogSelect, type Choice } from './controls';
import { mountFieldDefinition } from './field-editor';
import { fieldAssignmentPicker, UNIT_DIMENSIONS, unitAssignmentPicker } from './assignment-picker';
import { fitCatalogForm } from './layout';

const sections=['categories','types','fields','units','locationCategories','assignments','unitAssignments'] as const;
type Section=typeof sections[number];
const icons:Record<Section,string>={categories:'folder',types:'dumbbell',fields:'sliders-horizontal',units:'ruler',locationCategories:'map-pin',assignments:'list-checks',unitAssignments:'ruler'};
type Candidate=()=>CustomCatalog|null;

export function catalogSettings(tracker:FitnessTrackerPlugin,locale:UiLocale):SettingDefinitionItem[] {
  return [{name:'',render:setting=>{
    setting.settingEl.addClass('fitness-equipment-editor-host');
    const root=setting.controlEl.createDiv({cls:'fitness-equipment-editor fitness-profile-editor fitness-secondary-page fitness-catalog-editor'});
    const page=new CatalogPage(root,tracker,locale);
    fitCatalogForm(root);
    void page.load();
  }}];
}

class CatalogPage {
  private readonly txt:CatalogText;
  private readonly body:HTMLElement;
  private readonly message:HTMLElement;
  private readonly actions:HTMLElement;
  private snapshot!:EquipmentSnapshot;
  private busy=false;

  constructor(root:HTMLElement,private readonly tracker:FitnessTrackerPlugin,private readonly locale:UiLocale){
    this.txt=catalogText(locale);
    const form=root.createDiv({cls:'fitness-profile-form fitness-equipment-form'});
    this.body=form.createDiv({cls:'fitness-profile-fields'});
    const footer=form.createDiv({cls:'fitness-profile-actions'});
    this.message=footer.createDiv({cls:'fitness-profile-message',attr:{role:'status','aria-live':'polite'}});
    this.actions=footer.createDiv({cls:'fitness-profile-buttons'});
  }
  async load(status='',destination?:()=>void):Promise<void>{
    this.reset(this.txt.loading);
    try{
      this.snapshot=await this.tracker.equipmentStore.read();
      this.busy=false;
      if(destination)destination();else this.menu();
      if(status)this.message.setText(status);
    }catch{
      this.reset(this.txt.failed);
      this.action(this.txt.retry,()=>{void this.load();});
    }finally{this.busy=false;}
  }
  private get custom():CustomCatalog {return this.snapshot.data.customCatalog;}
  private reset(status=''):void{
    this.body.empty();this.actions.empty();this.message.setText(status);this.body.scrollTop=0;
  }
  private action(label:string,callback:()=>void,primary=false):HTMLButtonElement{
    return catalogButton(this.actions,label,()=>{if(!this.busy)callback();},undefined,primary);
  }
  private choices(entries:readonly {id:string;label:import('../../../domain/equipment/model').Label}[]):Choice[]{
    return entries.map(entry=>({id:entry.id,name:displayLabel(entry.label,this.locale)})).sort((a,b)=>a.name.localeCompare(b.name,this.locale));
  }
  private card(title:string,icon:string):HTMLElement{return surface(this.body,title,icon);}
  private sectionInfo(section:Section):void{
    catalogInfo(this.body,this.txt[`${section}Help` as const]);
  }
  private note(text:string):void{
    this.body.createDiv({cls:'fitness-characteristic-help fitness-catalog-note',text});
  }
  private menu():void{
    this.reset();
    catalogInfo(this.body,this.txt.catalogHelp);
    for(const section of sections){
      const row=this.body.createEl('button',{cls:'fitness-catalog-nav fitness-action',attr:{type:'button','aria-label':this.txt[section]}});
      decorativeIcon(row,icons[section],'fitness-action-icon');
      const copy=row.createSpan({cls:'fitness-catalog-nav-copy'});
      copy.createSpan({text:this.txt[section]});
      copy.createSpan({cls:'fitness-characteristic-help',text:this.txt[`${section}Summary` as const]});
      if(section!=='assignments'&&section!=='unitAssignments')row.createSpan({cls:'fitness-characteristic-help',text:String(this.custom[section].length)});
      decorativeIcon(row,'chevron-right','fitness-action-icon');
      row.addEventListener('click',()=>this.open(section));
    }
    this.note(this.txt.countHint);
  }
  private open(section:Section,status=''):void{
    if(section==='assignments'){this.chooseFieldTarget();return;}
    if(section==='unitAssignments'){this.chooseUnitTarget();return;}
    this.list(section,status);
  }
  private list(key:CatalogCollection,status=''):void{
    const txt=this.txt;
    this.reset(status);
    this.sectionInfo(key);
    const card=this.card(txt[key],icons[key]);
    const entries=this.choices(definitions(this.custom,key));
    if(!entries.length)card.createDiv({cls:'fitness-characteristic-help',text:txt[`${key}Empty` as const]});
    for(const entry of entries){
      const row=card.createDiv({cls:'fitness-panel fitness-equipment-list-item'});
      const info=row.createDiv({cls:'fitness-equipment-list-info'});
      info.createDiv({cls:'fitness-equipment-list-name',text:entry.name});
      if(key==='types'){
        const type=this.custom.types.find(type=>type.id===entry.id);
        const category=equipmentCatalog(this.custom).categories.find(c=>c.id===type?.categoryId);
        if(category)info.createDiv({cls:'fitness-characteristic-help',text:displayLabel(category.label,this.locale)});
      }else if(key==='fields'){
        const field=this.custom.fields.find(f=>f.id===entry.id);
        if(field)info.createDiv({cls:'fitness-characteristic-help',text:txt[field.kind]});
      }else if(key==='units'){
        const unit=this.custom.units.find(u=>u.id===entry.id);
        if(unit)info.createDiv({cls:'fitness-characteristic-help',text:txt[unit.dimension]});
      }
      catalogButton(row,txt.edit+': '+entry.name,()=>this.edit(key,entry.id),'pencil');
    }
    this.note(txt.customOnly);
    this.action(txt.add,()=>this.edit(key),true);
    this.action(txt.back,()=>this.menu());
  }
  private edit(key:CatalogCollection,entryId?:string):void{
    this.reset();
    const txt=this.txt,custom=this.custom,catalog=equipmentCatalog(custom);
    this.sectionInfo(key);
    const original=definitions(custom,key).find(entry=>entry.id===entryId),id=entryId??identifier('custom-'+key.toLowerCase());
    const card=this.card(txt[key],icons[key]);
    let read:Candidate,refresh=()=>{};
    if(key==='fields'){
      const readField=mountFieldDefinition(card,id,custom.fields.find(f=>f.id===entryId),catalog,this.locale,txt,()=>refresh());
      read=()=>{const field=readField();return field?putDefinition(custom,'fields',field):null;};
    }else{
      let name=original?displayLabel(original.label,this.locale):'';
      catalogInput(card,txt.name,name,value=>{name=value;refresh();});
      if(key==='types'){
        const type=custom.types.find(t=>t.id===entryId);
        let category=type?.categoryId??'';
        catalogSelect(card,txt.category,[{id:'',name:txt.choose},...this.choices(catalog.categories)],category,value=>{category=value;refresh();});
        read=()=>name.trim()&&category?putDefinition(custom,'types',{id,label:editedLabel(original?.label,name,this.locale),categoryId:category,fieldIds:type?.fieldIds??[]}):null;
      }else if(key==='units'){
        const unit=custom.units.find(u=>u.id===entryId);
        let dimension:UnitDimension=unit?.dimension??'custom';
        catalogSelect(card,txt.dimension,UNIT_DIMENSIONS.map(dimension=>({id:dimension,name:txt[dimension]})),dimension,value=>{dimension=value as UnitDimension;refresh();});
        read=()=>name.trim()?putDefinition(custom,'units',{id,label:editedLabel(original?.label,name,this.locale),dimension}):null;
      }else read=()=>name.trim()?putDefinition(custom,key,{id,label:editedLabel(original?.label,name,this.locale)}):null;
    }
    const remove=entryId?this.action(txt.remove,()=>this.confirmDelete(key,entryId)):undefined;
    remove?.addClass('fitness-danger-action');
    refresh=this.formActions(read,()=>this.list(key),()=>this.list(key),remove);
    refresh();
  }
  private confirmDelete(key:CatalogCollection,id:string):void{
    const entry=definitions(this.custom,key).find(entry=>entry.id===id);
    if(!entry)return;
    const txt=this.txt,candidate=removeDefinition(this.custom,key,id);
    this.reset();
    const card=this.card(txt.remove,'trash-2');
    card.createDiv({cls:'fitness-equipment-list-name',text:displayLabel(entry.label,this.locale)});
    card.createDiv({cls:'fitness-characteristic-help',text:txt.deleteConfirm});
    const issue=validateCatalogChange(this.snapshot.data,candidate);
    if(issue){this.showIssue(issue,candidate);this.message.setText(txt.blockedStatus);}
    const remove=this.action(txt.remove,()=>{void this.persist(candidate,()=>this.list(key),txt.deleted);},true);
    remove.addClass('fitness-danger-action');remove.disabled=!!issue;
    this.action(txt.cancel,()=>this.edit(key,id));
  }
  private chooseFieldTarget():void{
    this.reset();
    this.sectionInfo('assignments');
    const txt=this.txt,catalog=equipmentCatalog(this.custom),card=this.card(txt.assignments,icons.assignments);
    const categories=new Map(catalog.categories.map(c=>[c.id,displayLabel(c.label,this.locale)]));
    const typeChoices=catalog.types.map(type=>({id:'type:'+type.id,name:(categories.get(type.categoryId)??'')+' · '+displayLabel(type.label,this.locale)})).sort((a,b)=>a.name.localeCompare(b.name,this.locale));
    let choice='';
    catalogSelect(card,txt.target,[{id:'',name:txt.choose},{id:'global',name:txt.global},{id:'location',name:txt.location},...typeChoices],choice,value=>{
      choice=value;next.disabled=!choice;
    });
    const next=this.action(txt.edit,()=>{
      const target:FieldTarget=choice==='global'?{scope:'global'}:choice==='location'?{scope:'location'}:{scope:'type',typeId:choice.slice(5)};
      this.editFieldTarget(target);
    },true);
    next.disabled=true;this.action(txt.back,()=>this.menu());
  }
  private editFieldTarget(target:FieldTarget):void{
    this.reset();
    this.sectionInfo('assignments');
    const custom=this.custom,txt=this.txt,catalog=equipmentCatalog(custom);
    const label=target.scope==='global'?txt.global:target.scope==='location'?txt.location:
      displayLabel(catalog.types.find(type=>type.id===target.typeId)?.label??target.typeId,this.locale);
    const {fixed,selected}=targetFields(custom,target);
    const card=this.card(label,icons.assignments);
    let refresh=()=>{};
    fieldAssignmentPicker(card,catalog,selected,fixed,this.locale,txt,()=>refresh());
    refresh=this.formActions(()=>setTargetFields(custom,target,selected),()=>this.chooseFieldTarget(),()=>this.chooseFieldTarget());
    refresh();
  }
  private chooseUnitTarget():void{
    this.reset();
    this.sectionInfo('unitAssignments');
    const txt=this.txt,catalog=equipmentCatalog(this.custom),card=this.card(txt.unitAssignments,icons.unitAssignments);
    let choice='';
    catalogSelect(card,txt.field,[{id:'',name:txt.choose},...this.choices(catalog.fields.filter(numericField))],choice,value=>{choice=value;next.disabled=!choice;});
    const next=this.action(txt.edit,()=>this.editUnitTarget(choice),true);
    next.disabled=true;this.action(txt.back,()=>this.menu());
  }
  private editUnitTarget(id:string):void{
    this.reset();
    const custom=this.custom,catalog=equipmentCatalog(custom),txt=this.txt;
    const field=catalog.fields.find(field=>field.id===id);
    if(!field||!numericField(field)){this.chooseUnitTarget();return;}
    this.sectionInfo('unitAssignments');
    const {fixed,selected}=additionalUnits(custom,id);
    const card=this.card(displayLabel(field.label,this.locale),icons.unitAssignments);
    let refresh=()=>{};
    unitAssignmentPicker(card,catalog.units,selected,fixed,this.locale,txt,()=>refresh());
    refresh=this.formActions(()=>setAdditionalUnits(custom,id,selected),()=>this.chooseUnitTarget(),()=>this.chooseUnitTarget());
    refresh();
  }
  private formActions(read:Candidate,cancelAction:()=>void,savedAction:()=>void,remove?:HTMLButtonElement):()=>void{
    const txt=this.txt,initial=this.custom;
    let stale=false;
    const save=this.action(txt.save,()=>{
      const candidate=read();if(!candidate)return;
      const issue=validateCatalogChange(this.snapshot.data,candidate);
      if(issue){this.showIssue(issue,candidate);this.message.setText(txt.blockedStatus);return;}
      void this.persist(candidate,savedAction,txt.saved,()=>{stale=true;refresh();this.message.setText(txt.failed);});
    },true);
    const cancel=this.action(txt.cancel,()=>{if(stale)void this.load('',cancelAction);else cancelAction();});
    const refresh=()=>{
      const candidate=read(),dirty=candidate===null||!sameCatalog(initial,candidate);
      const issue=candidate&&dirty&&!stale?validateCatalogChange(this.snapshot.data,candidate):null;
      if(issue&&candidate)this.showIssue(issue,candidate);
      else this.body.querySelector('.fitness-catalog-issue')?.remove();
      save.disabled=this.busy||stale||candidate===null||!dirty||!!issue;
      if(remove)remove.disabled=this.busy||dirty||stale;
      cancel.disabled=this.busy;
      this.message.setText(stale?txt.failed:!candidate?txt.invalid:issue?txt.blockedStatus:dirty?txt.unsaved:'');
    };
    return refresh;
  }
  private showIssue(reason:string,candidate:CustomCatalog):void{
    const previous=this.body.querySelector<HTMLElement>('.fitness-catalog-issue');
    if(previous?.dataset.reason===reason)return;
    previous?.remove();
    const txt=this.txt;
    const issue=this.body.createDiv({cls:'fitness-profile-notice fitness-catalog-issue',attr:{role:'alert'}});
    issue.dataset.reason=reason;
    const description=reason.includes('missing controller ')?txt.dependencyBlocked:
      reason.includes('outside field limits')?txt.limitsBlocked:
      reason.startsWith('Unit dimension is in use:')?txt.dimensionBlocked:
      /visibility controller|field visibility.*cyclic references/.test(reason)?txt.visibilityBlocked:txt.blocked;
    issue.createDiv({text:description});
    // Resolve familiar names even when the candidate itself is invalid.
    const catalog=equipmentCatalog(this.custom);
    const entries=[...catalog.fields,...catalog.types,...catalog.categories,...catalog.units,...this.custom.locationCategories,
      ...candidate.fields,...candidate.types,...candidate.categories,...candidate.units,...candidate.locationCategories]
      .map(entry=>({id:entry.id,name:displayLabel(entry.label,this.locale)}));
    entries.push(...this.snapshot.data.inventory.items,...this.snapshot.data.locations.locations);
    const mentioned=new Set(reason.match(/[a-z0-9][a-z0-9_-]*/g)??[]);
    const affected=[...new Set(entries.filter(entry=>mentioned.has(entry.id)).map(entry=>entry.name))];
    if(affected.length)issue.createDiv({cls:'fitness-equipment-list-name',text:affected.join(' · ')});
    const details=issue.createEl('details');
    details.createEl('summary',{text:txt.technicalDetails});
    details.createDiv({cls:'fitness-characteristic-help',text:reason});
  }
  private async persist(candidate:CustomCatalog,destination:()=>void,status:string,onFailure?:()=>void):Promise<void>{
    if(this.busy)return;
    this.busy=true;this.message.setText(this.txt.busy);
    const controls=[...Array.from(this.body.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement|HTMLButtonElement>('input,select,textarea,button')),...Array.from(this.actions.querySelectorAll<HTMLButtonElement>('button'))].map(control=>({control,disabled:control.disabled}));
    for(const {control} of controls)control.disabled=true;
    try{
      await this.tracker.equipmentStore.save(this.snapshot,'customCatalog',candidate);
      await this.load(status,destination);
    }catch{
      for(const {control,disabled} of controls)control.disabled=disabled;
      this.busy=false;
      if(onFailure)onFailure();
      else{this.reset(this.txt.failed);this.action(this.txt.retry,()=>{void this.load();});}
    }finally{this.busy=false;}
  }
}
