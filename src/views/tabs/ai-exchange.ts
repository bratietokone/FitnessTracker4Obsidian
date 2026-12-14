import { Notice } from 'obsidian';
import { MAX_IMPORT_BYTES, exportAiPackage, importAiPreview, type ImportedPreview } from '../../ai-exchange/ai';
import { identifier, type AiContext, type TrainingProgram } from '../../domain/types';
import type { FitnessRepository } from '../../domain/repository';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import type { ProgramSelection } from '../types';
import { actionButton, field, labeledSelect, pageHeading, surface } from '../components/controls';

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
  private importReviewEl: HTMLElement | null = null;
  private importRevision = 0;
  private readingFile = false;
  private applyingImport = false;

  constructor(private readonly host:AiExchangeHost) {}
  resetPreview():void {
    this.importRevision++;
    this.importPreview=null;
    this.importReviewEl?.remove();
    this.importReviewEl=null;
    this.readingFile=false;
  }
  private setImportText(text:string):void {
    this.resetPreview();
    this.importText=text;
  }
  private async confirmImport(preview:ImportedPreview,save:()=>Promise<unknown>):Promise<void> {
    if(this.applyingImport||this.importPreview!==preview)return;
    // The confirmation is single-use, even if a save fails.
    this.resetPreview();
    const revision=this.importRevision;
    this.applyingImport=true;
    try {
      await save();
      if(this.importRevision===revision){
        this.importText='';
        await this.host.showPrograms();
      }
    } finally {
      this.applyingImport=false;
    }
  }
  async render(root:HTMLElement):Promise<void> {
    root.addClass('fitness-secondary-page');
    pageHeading(root,this.host.t('ai'));
    const panel=surface(root,this.host.t('aiPrepare'),'package');
    labeledSelect(panel,this.host.t('aiMode'),[{value:'create',label:this.host.t('aiCreate')},{value:'update',label:this.host.t('aiUpdate')}],this.aiMode,
      value=>{this.aiMode=value as 'create'|'update';void this.host.redraw();});
    const languages:[UiLocale,string][]=[['en','English'],['es','Español'],['ru','Русский'],['zh-CN','简体中文']];
    labeledSelect(panel,this.host.t('language'),[{value:'auto',label:this.host.t('autoLanguage')},...languages.map(([value,label])=>({value,label}))],this.aiLanguage,
      value=>{this.aiLanguage=value as UiLocale|'auto';});
    const consent=panel.createDiv({cls:'fitness-ai-consent'});
    const profileLabel=consent.createEl('label',{cls:'fitness-checkbox'});
    const check=profileLabel.createEl('input',{type:'checkbox'});check.checked=this.includeProfile;
    check.addEventListener('change',()=>{
      this.includeProfile=check.checked;
      h.disabled=this.exporting||!check.checked;
      if(!check.checked){h.checked=false;this.includeHealth=false;}
    });
    profileLabel.appendText(' '+this.host.t('includeProfile'));
    const healthLabel=consent.createEl('label',{cls:'fitness-checkbox'});
    const h=healthLabel.createEl('input',{type:'checkbox'});h.checked=this.includeHealth;h.disabled=this.exporting||!this.includeProfile;
    h.addEventListener('change',()=>{this.includeHealth=h.checked;});
    healthLabel.appendText(' '+this.host.t('includeHealth'));
    field(panel,this.host.t('prompt'),this.aiPrompt,v=>this.aiPrompt=v,true);
    const exportButton=actionButton(panel,this.host.t('exportAi'),'download',async()=>{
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
    const importing=surface(root,this.host.t('importAi'),'file-up');
    const source=field(importing,this.host.t('importText'),this.importText,v=>this.setImportText(v),true);
    const upload=importing.createEl('label',{cls:'fitness-field'});
    upload.createSpan({text:this.host.t('file'),cls:'fitness-field-caption'});
    const input=upload.createEl('input',{type:'file',cls:'fitness-file-input'});input.accept='.md,.txt';
    input.setAttribute('aria-label',this.host.t('file'));
    input.addEventListener('change',()=>{
      const file=input.files?.[0];if(!file)return;
      this.setImportText('');
      source.value='';
      const revision=this.importRevision;
      input.value='';
      if(file.size>MAX_IMPORT_BYTES){new Notice('Maximum import size: 1 MiB');return;}
      this.readingFile=true;
      void file.text().then(text=>{
        if(this.importRevision!==revision)return;
        this.setImportText(text);
        return this.host.redraw();
      }).catch(error=>{
        if(this.importRevision!==revision)return;
        this.readingFile=false;
        new Notice(this.host.t('invalid')+': '+String(error));
      });
    });
    actionButton(importing,this.host.t('review'),'list-checks',async()=>{
      if(this.readingFile||this.applyingImport)return;
      this.resetPreview();
      const revision=this.importRevision, text=this.importText;
      try{
        const {programs}=await this.host.activeProgram();
        if(this.importRevision!==revision)return;
        this.importPreview=importAiPreview(text,programs);
        await this.host.redraw();
      }catch(error){
        if(this.importRevision===revision){
          this.resetPreview();
          new Notice(this.host.t('invalid')+': '+String(error));
        }
      }
    });
    this.importReviewEl=null;
    if(this.importPreview)this.renderImportReview(importing,this.importPreview);
  }
  private renderImportReview(root:HTMLElement,preview:ImportedPreview):void {
    const panel=root.createDiv({cls:'fitness-review'});
    this.importReviewEl=panel;
    panel.createEl('h4',{text:preview.program.title});
    panel.createEl('p',{text:'ID: '+preview.program.id+' · '+this.host.t('cycleLength').replace('{count}',String(preview.program.days.length))+' · '+this.host.t('exerciseCount').replace('{count}',String(preview.countExercises)),cls:'fitness-muted'});
    if(preview.existing)panel.createEl('p',{text:this.host.t('existingProgram')+': '+preview.existing.program.title+' · v'+preview.existing.program.version,cls:'fitness-muted'});
    for(const d of preview.program.days)panel.createEl('p',{text:d.title+': '+d.blocks.map(b=>b.title+' ('+b.exercises.length+')').join(', ')});
    const changes=panel.createEl('details');changes.open=true;
    changes.createEl('summary',{text:this.host.t('reviewChanges').replace('{count}',String(preview.changes.length))});
    const list=changes.createEl('ul');
    for(const item of preview.changes)list.createEl('li',{text:item});
    const actions=panel.createDiv({cls:'fitness-row'});
    actionButton(actions,this.host.t('newCopy'),'copy',()=>this.confirmImport(preview,async()=>{
      const clone:TrainingProgram=JSON.parse(JSON.stringify(preview.program));
      clone.id=identifier('program');clone.version=1;
      await this.host.repo.saveProgram(clone);
    }));
    if(preview.existing)actionButton(actions,this.host.t('replace'),'check',()=>this.confirmImport(preview,async()=>{
      const current=preview.existing!;
      const updated={...preview.program,id:current.program.id,version:current.program.version+1};
      await this.host.repo.saveProgram(updated,current.file,current.program);
    }),'fitness-primary');
    else actionButton(actions,this.host.t('apply'),'check',()=>this.confirmImport(preview,()=>this.host.repo.saveProgram(preview.program)),'fitness-primary');
  }
}
