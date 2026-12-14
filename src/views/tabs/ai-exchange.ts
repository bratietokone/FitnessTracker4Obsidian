import { Notice } from 'obsidian';
import { MAX_IMPORT_BYTES, exportAiPackage, importAiPreview, type ImportedPreview } from '../../ai-exchange/ai';
import { identifier, type AiContext, type TrainingProgram } from '../../domain/types';
import type { FitnessRepository } from '../../domain/repository';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import type { ProgramSelection } from '../types';
import { button, choose, field, section } from '../components/controls';

interface AiExchangeHost {
  repo: FitnessRepository;
  t: ViewText;
  locale: ()=>UiLocale;
  profile: ()=>AiContext;
  activeProgram: ()=>Promise<ProgramSelection>;
  redraw: ()=>Promise<void>;
  showPrograms: ()=>Promise<void>;
}

export class AiExchangeTab {
  private aiMode: 'create' | 'update' = 'create';
  private aiLanguage: UiLocale | 'auto' = 'auto';
  private aiPrompt = '';
  private includeProfile = false;
  private includeHealth = false;
  private exporting = false;
  private importText = '';
  private importPreview: ImportedPreview | null = null;

  constructor(private readonly host:AiExchangeHost) {}
  resetPreview():void { this.importPreview=null; }
  async render(root:HTMLElement):Promise<void> {
    const panel=section(root,this.host.t('ai'));
    choose(panel,[{value:'create',label:this.host.t('aiCreate')},{value:'update',label:this.host.t('aiUpdate')}],this.aiMode,
      value=>{this.aiMode=value as 'create'|'update';void this.host.redraw();});
    const languages:[UiLocale,string][]=[['en','English'],['es','Español'],['ru','Русский'],['zh-CN','简体中文']];
    choose(panel,[{value:'auto',label:'Auto' },...languages.map(([value,label])=>({value,label}))],this.aiLanguage,
      value=>{this.aiLanguage=value as UiLocale|'auto';});
    const profileLabel=panel.createEl('label',{cls:'fitness-checkbox'});
    const check=profileLabel.createEl('input',{type:'checkbox'});check.checked=this.includeProfile;
    check.addEventListener('change',()=>{
      this.includeProfile=check.checked;
      h.disabled=this.exporting||!check.checked;
      if(!check.checked){h.checked=false;this.includeHealth=false;}
    });
    profileLabel.appendText(' '+this.host.t('includeProfile'));
    const healthLabel=panel.createEl('label',{cls:'fitness-checkbox'});
    const h=healthLabel.createEl('input',{type:'checkbox'});h.checked=this.includeHealth;h.disabled=this.exporting||!this.includeProfile;
    h.addEventListener('change',()=>{this.includeHealth=h.checked;});
    healthLabel.appendText(' '+this.host.t('includeHealth'));
    field(panel,this.host.t('prompt'),this.aiPrompt,v=>this.aiPrompt=v,true);
    const exportButton=button(panel,this.host.t('exportAi'),async()=>{
      if(this.exporting)return;
      this.exporting=true;
      exportButton.disabled=true;
      const mode=this.aiMode, prompt=this.aiPrompt, includeProfile=this.includeProfile;
      const includeHealth=includeProfile&&this.includeHealth;
      // Snapshot explicit choices at the click; consume health consent even if export fails.
      this.includeHealth=false;h.checked=false;
      h.disabled=true;
      try {
        const lang=this.aiLanguage==='auto'?this.host.locale():this.aiLanguage;
        const profile={...this.host.profile()};
        const chosen=mode==='update'?(await this.host.activeProgram()).chosen:undefined;
        if(mode==='update'&&!chosen){new Notice(this.host.t('choose'));return;}
        await exportAiPackage(lang,mode,prompt,includeProfile,includeHealth,profile,chosen?.program);
        if(this.aiPrompt===prompt)this.aiPrompt='';
      } finally {
        this.exporting=false;
        this.includeHealth=false;
        await this.host.redraw();
      }
    },'fitness-primary');
    exportButton.disabled=this.exporting;
    const importing=section(root,this.host.t('importAi'));
    field(importing,this.host.t('importText'),this.importText,v=>this.importText=v,true);
    const input=importing.createEl('input',{type:'file'});input.accept='.md,.txt';
    input.addEventListener('change',()=>{
      const file=input.files?.[0];if(!file)return;
      if(file.size>MAX_IMPORT_BYTES){new Notice('Maximum import size: 1 MiB');return;}
      void file.text().then(text=>{this.importText=text;this.importPreview=null;void this.host.redraw();});
    });
    button(importing,this.host.t('review'),async()=>{
      try{const {programs}=await this.host.activeProgram();this.importPreview=importAiPreview(this.importText,programs);await this.host.redraw();}
      catch(error){new Notice(this.host.t('invalid')+': '+String(error));}
    });
    if(this.importPreview)this.renderImportReview(importing,this.importPreview);
  }
  private renderImportReview(root:HTMLElement,preview:ImportedPreview):void {
    const panel=root.createDiv({cls:'fitness-review'});
    panel.createEl('h4',{text:preview.program.title});
    panel.createEl('p',{text:'ID: '+preview.program.id+' · '+preview.program.days.length+' days · '+preview.countExercises+' exercises'});
    if(preview.existing)panel.createEl('p',{text:'Existing: '+preview.existing.program.title+' · v'+preview.existing.program.version});
    for(const d of preview.program.days)panel.createEl('p',{text:d.title+': '+d.blocks.map(b=>b.title+' ('+b.exercises.length+')').join(', ')});
    const changes=panel.createEl('details');changes.open=true;
    changes.createEl('summary',{text:'Changes to review: '+preview.changes.length});
    const list=changes.createEl('ul');
    for(const item of preview.changes)list.createEl('li',{text:item});
    const actions=panel.createDiv({cls:'fitness-row'});
    button(actions,this.host.t('newCopy'),async()=>{
      const clone:TrainingProgram=JSON.parse(JSON.stringify(preview.program));
      clone.id=identifier('program');clone.version=1;
      await this.host.repo.saveProgram(clone);
      this.importPreview=null;this.importText='';await this.host.showPrograms();
    });
    if(preview.existing)button(actions,this.host.t('replace'),async()=>{
      const current=preview.existing!;
      const updated={...preview.program,id:current.program.id,version:current.program.version+1};
      await this.host.repo.saveProgram(updated,current.file,current.program);
      this.importPreview=null;this.importText='';await this.host.showPrograms();
    },'fitness-primary');
    else button(actions,this.host.t('apply'),async()=>{
      await this.host.repo.saveProgram(preview.program);
      this.importPreview=null;this.importText='';await this.host.showPrograms();
    },'fitness-primary');
  }
}
