import { Notice, type App } from 'obsidian';
import { MAX_RESPONSE_BYTES, parseAiResponse } from '../../ai-exchange/response';
import { prepareImport, applyImport, type PreparedImport } from '../../ai-exchange/apply';
import type { ImportChoices } from '../../ai-exchange/review';
import type { AiContext } from '../../domain/types';
import type { FitnessRepository } from '../../domain/repository';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { actionButton, field, pageHeading, surface } from '../components/controls';
import { AiExportPanel } from '../components/ai-export-panel';
import { renderAiReview } from '../components/ai-import-review';

interface AiExchangeHost {
  app:App;
  repo:FitnessRepository;
  t:ViewText;
  locale:()=>UiLocale;
  profile:()=>AiContext;
  activeId:()=>string|null;
  redraw:()=>Promise<void>;
  showPrograms:()=>Promise<void>;
  showLibrary:()=>Promise<void>;
}

export class AiExchangeTab {
  private readonly exporter:AiExportPanel;
  private importText='';
  private importPreview:PreparedImport|null=null;
  private importReviewEl:HTMLElement|null=null;
  private importRevision=0;
  private readingFile=false;
  private applyingImport=false;

  constructor(private readonly host:AiExchangeHost){
    this.exporter=new AiExportPanel(host);
  }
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
  private async confirmImport(preview:PreparedImport,choices:ImportChoices):Promise<void>{
    if(this.applyingImport||this.importPreview!==preview)return;
    this.resetPreview();
    const revision=this.importRevision;
    this.applyingImport=true;
    try{
      const done=await applyImport(this.host.app,this.host.repo,preview,choices);
      new Notice(this.host.t('aiImported').replace('{count}',String(done.created.length+done.updated.length)));
      if(this.importRevision===revision){
        this.importText='';
        if(done.program)await this.host.showPrograms();
        else await this.host.showLibrary();
      }
    }finally{
      this.applyingImport=false;
    }
  }
  async render(root:HTMLElement):Promise<void>{
    root.addClass('fitness-secondary-page');
    pageHeading(root,this.host.t('ai'));
    await this.exporter.render(surface(root,this.host.t('aiPrepare'),'package'));
    const importing=surface(root,this.host.t('importAi'),'file-up');
    const source=field(importing,this.host.t('importText'),this.importText,v=>this.setImportText(v),true);
    source.setAttribute('aria-label',this.host.t('importText'));
    const upload=importing.createEl('label',{cls:'fitness-field'});
    upload.createSpan({text:this.host.t('file'),cls:'fitness-field-caption'});
    const input=upload.createEl('input',{type:'file',cls:'fitness-file-input'});input.accept='.md,.txt';
    input.setAttribute('aria-label',this.host.t('file'));
    input.addEventListener('change',()=>{
      const file=input.files?.[0];if(!file)return;
      this.setImportText('');source.value='';
      const revision=this.importRevision;input.value='';
      if(file.size>MAX_RESPONSE_BYTES){new Notice(this.host.t('aiTooLarge'));return;}
      this.readingFile=true;
      void file.text().then(text=>{
        if(this.importRevision!==revision)return;
        this.setImportText(text);source.value=text;
      }).catch(error=>{
        if(this.importRevision!==revision)return;
        this.readingFile=false;new Notice(this.host.t('aiInvalid')+': '+String(error));
      });
    });
    actionButton(importing,this.host.t('aiReviewResponse'),'list-checks',async()=>{
      if(this.readingFile||this.applyingImport)return;
      this.resetPreview();
      const revision=this.importRevision;
      try{
        const response=parseAiResponse(this.importText);
        const prepared=await prepareImport(this.host.app,this.host.repo,response);
        if(this.importRevision!==revision)return;
        this.importPreview=prepared;
        this.importReviewEl=renderAiReview(importing,this.host.t,prepared.review,choices=>this.confirmImport(prepared,choices));
      }catch(error){
        if(this.importRevision===revision){this.resetPreview();new Notice(this.host.t('aiInvalid')+': '+String(error));}
      }
    });
    this.importReviewEl=null;
    if(this.importPreview){
      const prepared=this.importPreview;
      this.importReviewEl=renderAiReview(importing,this.host.t,prepared.review,choices=>this.confirmImport(prepared,choices));
    }
  }
}
