import { Notice, TFile, type App } from 'obsidian';
import { MAX_RESPONSE_BYTES, parseAiResponse } from '../../ai-exchange/response';
import { prepareImport, prepareMediaImport, discardImport, applyImport, type PreparedImport, type PreparedMediaImport } from '../../ai-exchange/apply';
import type { MediaChoices } from '../../ai-exchange/media-plan';
import { ZIP_LIMITS } from '../../ai-exchange/archive-reader';
import { browserMediaVerifier } from '../../ai-exchange/media-decoder';
import type { FitnessProfile } from '../../domain/profile';
import type { AiContext } from '../../domain/types';
import type { FitnessRepository } from '../../domain/repository';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { actionButton, decorativeIcon, field, pageHeading } from '../components/controls';
import { AiExportPanel } from '../components/ai-export-panel';
import { renderAiReview } from '../components/ai-import-review';

interface AiExchangeHost {
  app:App;
  repo:FitnessRepository;
  t:ViewText;
  locale:()=>UiLocale;
  profile:()=>Promise<AiContext|FitnessProfile>;
  activeId:()=>string|null;
  redraw:()=>Promise<void>;
  showPrograms:()=>Promise<void>;
  showLibrary:()=>Promise<void>;
}

export class AiExchangeTab {
  private readonly exporter:AiExportPanel;
  private mode:'export'|'import'='export';
  private importText='';
  private importArchive:File|null=null;
  private reviewing=false;
  private sourceName='';
  private importPreview:PreparedImport|null=null;
  private importReviewEl:HTMLElement|null=null;
  private sourceDisclosure:HTMLDetailsElement|null=null;
  private sourceStatus:HTMLElement|null=null;
  private importRevision=0;
  private readingFile=false;
  private applyingImport=false;
  private savedReport:{path:string;program:boolean;cards:boolean}|null=null;
  private savedReportEl:HTMLElement|null=null;

  constructor(private readonly host:AiExchangeHost){
    this.exporter=new AiExportPanel(host);
  }
  resetPreview(discard=true):void {
    this.importRevision++;
    if(discard&&this.importPreview)discardImport(this.importPreview);
    this.importPreview=null;
    this.savedReport=null;
    this.savedReportEl?.remove();
    this.savedReportEl=null;
    this.importReviewEl?.remove();
    this.importReviewEl=null;
    if(this.sourceDisclosure)this.sourceDisclosure.open=true;
    if(this.sourceStatus)this.sourceStatus.hidden=true;
    this.readingFile=false;
  }
  private setImportText(text:string):void {
    this.resetPreview();
    this.importText=text;
    this.importArchive=null;
    this.sourceName='';
  }
  private async confirmImport(preview:PreparedImport,choices:MediaChoices):Promise<void>{
    if(this.applyingImport||this.importPreview!==preview)return;
    this.resetPreview(false);
    const revision=this.importRevision;
    this.applyingImport=true;
    try{
      const done=await applyImport(this.host.app,this.host.repo,preview,choices);
      if(done.program||done.created.length||done.updated.length)new Notice(this.host.t('aiImported').replace('{count}',String(done.created.length+done.updated.length)));
      if(done.report)new Notice(this.host.t('aiReportSaved'));
      if(done.attachments?.length||done.reusedAttachments?.length)new Notice(this.host.t('aiMediaImported').replace('{created}',String(done.attachments?.length??0)).replace('{reused}',String(done.reusedAttachments?.length??0)));
      if(this.importRevision===revision){
        this.importText='';this.importArchive=null;this.sourceName='';
        if(done.report){
          this.savedReport={path:done.report,program:!!done.program,cards:!!(done.created.length||done.updated.length)};
          await this.host.redraw();
        }else if(done.program)await this.host.showPrograms();
        else await this.host.showLibrary();
      }
    }finally{
      this.applyingImport=false;
    }
  }
  async render(root:HTMLElement):Promise<void>{
    root.addClass('fitness-secondary-page');
    pageHeading(root,this.host.t('ai'));
    const nav=root.createDiv({cls:'fitness-ai-nav',attr:{role:'group','aria-label':this.host.t('ai')}});
    for(const mode of ['export','import'] as const){
      const item=actionButton(nav,this.host.t(mode==='export'?'aiPrepare':'aiImportTab'),mode==='export'?'package':'file-down',async()=>{
        if(this.mode===mode)return;
        this.resetPreview();
        this.mode=mode;
        await this.host.redraw();
      },'fitness-ai-nav-item'+(this.mode===mode?' is-selected':''));
      item.dataset.aiMode=mode;
      item.setAttribute('aria-pressed',String(this.mode===mode));
    }
    if(this.mode==='export'){
      await this.exporter.render(root.createDiv({cls:'fitness-panel fitness-surface fitness-ai-surface',attr:{role:'region','aria-label':this.host.t('aiPrepare')}}));
      return;
    }
    const importing=root.createDiv({cls:'fitness-panel fitness-surface fitness-ai-surface',attr:{role:'region','aria-label':this.host.t('aiImportTab')}});
    if(this.savedReport){
      const saved=this.savedReport;
      const result=importing.createDiv({cls:'fitness-ai-report-saved'});
      this.savedReportEl=result;
      const heading=result.createDiv({cls:'fitness-ai-report-saved-heading',attr:{role:'status'}});
      decorativeIcon(heading,'check-circle','fitness-action-icon');
      heading.createEl('strong',{text:this.host.t('aiReportSaved')});
      result.createEl('p',{text:saved.path,cls:'fitness-muted'});
      const actions=result.createDiv({cls:'fitness-row fitness-ai-review-actions'});
      actionButton(actions,this.host.t('open'),'file-text',async()=>{
        const file=this.host.app.vault.getAbstractFileByPath(saved.path);
        if(!(file instanceof TFile)){new Notice(this.host.t('aiReportMissing'));return;}
        await this.host.app.workspace.getLeaf('tab').openFile(file);
      });
      if(saved.program)actionButton(actions,this.host.t('programs'),'clipboard-list',async()=>{this.resetPreview();await this.host.showPrograms();});
      if(saved.cards)actionButton(actions,this.host.t('exercises'),'library',async()=>{this.resetPreview();await this.host.showLibrary();});
    }
    const sourceDisclosure=importing.createEl('details',{cls:'fitness-ai-source-disclosure'});
    sourceDisclosure.open=!this.importPreview;
    this.sourceDisclosure=sourceDisclosure;
    const sourceHeading=sourceDisclosure.createEl('summary',{cls:'fitness-ai-review-summary'});
    decorativeIcon(sourceHeading,'file-code','fitness-action-icon');
    const sourceLabel=sourceHeading.createDiv({cls:'fitness-ai-review-label'});
    sourceLabel.createEl('strong',{text:this.host.t('aiSourceResponse')});
    const sourceStatus=sourceLabel.createDiv({cls:'fitness-ai-source-verified'});
    decorativeIcon(sourceStatus,'check-circle','fitness-action-icon');
    sourceStatus.createSpan({text:this.host.t('aiSourceVerified')});
    sourceStatus.hidden=!this.importPreview;
    this.sourceStatus=sourceStatus;
    const sourceBody=sourceDisclosure.createDiv({cls:'fitness-ai-source-body'});
    const upload=sourceBody.createDiv({cls:'fitness-ai-dropzone'});
    decorativeIcon(upload,'upload-cloud','fitness-ai-drop-icon');
    upload.createEl('strong',{text:this.host.t('aiDropFile')});
    upload.createEl('p',{text:this.host.t('aiFileTypes'),cls:'fitness-muted'});
    const input=upload.createEl('input',{type:'file',cls:'fitness-file-input'});input.accept='.md,.txt,.zip';input.hidden=true;
    input.setAttribute('aria-label',this.host.t('file'));
    actionButton(upload,this.host.t('aiChooseFile'),'folder-open',()=>input.click());
    const filename=upload.createEl('p',{text:this.sourceName,cls:'fitness-ai-source-name',attr:{role:'status'}});
    filename.hidden=!this.sourceName;
    sourceBody.createDiv({cls:'fitness-ai-or',text:this.host.t('aiOr')});
    const source=field(sourceBody,this.host.t('importText'),this.importText,v=>{
      this.setImportText(v);filename.hidden=true;filename.setText('');
    },true);
    source.setAttribute('aria-label',this.host.t('importText'));
    source.placeholder=this.host.t('aiPasteHint');
    const readFile=(file:File)=>{
      this.setImportText('');source.value='';filename.hidden=true;filename.setText('');
      const revision=this.importRevision;
      if(!/\.(md|txt|zip)$/i.test(file.name)){new Notice(this.host.t('aiFileTypes'));return;}
      if(/\.zip$/i.test(file.name)){
        if(file.size>ZIP_LIMITS.archiveBytes){new Notice(this.host.t('aiZipTooLarge'));return;}
        this.importArchive=file;this.sourceName=file.name;filename.setText(file.name);filename.hidden=false;
        return;
      }
      if(file.size>MAX_RESPONSE_BYTES){new Notice(this.host.t('aiTooLarge'));return;}
      this.readingFile=true;
      void file.text().then(text=>{
        if(this.importRevision!==revision)return;
        this.setImportText(text);this.sourceName=file.name;source.value=text;
        filename.setText(file.name);filename.hidden=false;
      }).catch(error=>{
        if(this.importRevision!==revision)return;
        this.readingFile=false;new Notice(this.host.t('aiInvalid')+': '+String(error));
      });
    };
    input.addEventListener('change',()=>{
      const file=input.files?.[0];input.value='';if(file)readFile(file);
    });
    upload.addEventListener('dragover',event=>{
      event.preventDefault();event.stopPropagation();upload.addClass('is-dragging');
      if(event.dataTransfer)event.dataTransfer.dropEffect='copy';
    });
    upload.addEventListener('dragleave',event=>{
      if(!upload.contains(event.relatedTarget as Node|null))upload.removeClass('is-dragging');
    });
    upload.addEventListener('drop',event=>{
      event.preventDefault();event.stopPropagation();upload.removeClass('is-dragging');
      const files=event.dataTransfer?.files;
      if(files?.length===1)readFile(files[0]);
      else if(files?.length)new Notice(this.host.t('aiOneFile'));
    });
    const reviewButton=actionButton(sourceBody,this.host.t('aiReviewResponse'),'list-checks',async()=>{
      if(this.readingFile||this.applyingImport||this.reviewing)return;
      this.resetPreview();
      const revision=this.importRevision;
      this.reviewing=true;reviewButton.disabled=true;
      try{
        const file=this.importArchive;
        let prepared:PreparedImport;
        if(file){
          const win=root.ownerDocument.defaultView;
          if(!win)throw new Error('Image decoding unavailable');
          const verifier=browserMediaVerifier(win);
          const bytes=new Uint8Array(await file.arrayBuffer());
          if(this.importRevision!==revision)return;
          prepared=await prepareMediaImport(this.host.app,this.host.repo,bytes,async attachment=>{
            if(this.importRevision!==revision)throw new Error('Image review cancelled');
            await verifier(attachment);
            if(this.importRevision!==revision)throw new Error('Image review cancelled');
          });
        }else prepared=await prepareImport(this.host.app,this.host.repo,parseAiResponse(this.importText));
        if(this.importRevision!==revision){discardImport(prepared);return;}
        this.importPreview=prepared;
        sourceDisclosure.open=false;sourceStatus.hidden=false;
        this.importReviewEl=renderAiReview(importing,this.host.t,prepared.review,prepared.reportFolder,choices=>this.confirmImport(prepared,choices),()=>this.resetPreview(), 'images' in prepared?{app:this.host.app,prepared:prepared as PreparedMediaImport}:undefined);
      }catch(error){
        if(this.importRevision===revision){this.resetPreview();new Notice(this.host.t('aiInvalid')+': '+String(error));}
      }finally{this.reviewing=false;reviewButton.disabled=false;}
    },'fitness-primary');
    this.importReviewEl=null;
    if(this.importPreview){
      const prepared=this.importPreview;
      this.importReviewEl=renderAiReview(importing,this.host.t,prepared.review,prepared.reportFolder,choices=>this.confirmImport(prepared,choices),()=>this.resetPreview(), 'images' in prepared?{app:this.host.app,prepared:prepared as PreparedMediaImport}:undefined);
    }
  }
}
