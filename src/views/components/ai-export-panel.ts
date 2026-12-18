import { Notice, type App } from 'obsidian';
import { downloadBlob } from '../../ai-exchange/ai';
import { prepareContext } from '../../ai-exchange/context';
import { buildContextPackage } from '../../ai-exchange/package';
import { prepareVaultMediaPreview, type VaultMediaPreview } from '../../ai-exchange/vault-media-export';
import { browserMediaVerifier } from '../../ai-exchange/media-decoder';
import { mediaSize } from './media-display';
import { summaryMetric } from './ai-summary';
import { taskDefaults, type ContextSelection, type HistoryPeriod, type LibraryLevel } from '../../ai-exchange/task-profiles';
import type { AiTask } from '../../ai-exchange/response';
import type { FitnessProfile } from '../../domain/profile';
import { localDateKey, type AiContext } from '../../domain/types';
import type { FitnessRepository } from '../../domain/repository';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { actionButton, decorativeIcon, field, labeledSelect } from './controls';

interface ExportHost {
  app:App;
  repo:FitnessRepository;
  t:ViewText;
  locale:()=>UiLocale;
  profile:()=>Promise<AiContext|FitnessProfile>;
  activeId:()=>string|null;
  redraw:()=>Promise<void>;
}
export class AiExportPanel {
  private task:AiTask='create';
  private selection:ContextSelection=taskDefaults('create');
  private language:UiLocale|'auto'='auto';
  private prompt='';
  private programId='';
  private exporting=false;
  constructor(private readonly host:ExportHost){}

  async render(panel:HTMLElement):Promise<void>{
    const {repo,t}=this.host;
    panel.addClass('fitness-ai-export-compact');
    // Per-render, per-export opt-in: never carry image consent into a new task.
    let includeImages=false,mediaPending=false,mediaFailed=false,mediaRevision=0;
    let preview:VaultMediaPreview|undefined;
    const programs=(await repo.readPrograms()).map(e=>e.program);
    if(!programs.some(p=>p.id===this.programId))this.programId=programs.find(p=>p.id===this.host.activeId())?.id??programs[0]?.id??'';
    const tasks:AiTask[]=['create','update','analyze','library'];
    const taskLabels:Record<AiTask,string>={create:'aiCreate',update:'aiUpdate',analyze:'aiAnalyze',library:'aiLibrary'};
    const top=panel.createDiv({cls:'fitness-ai-pair'});
    labeledSelect(top,t('aiMode'),tasks.map(value=>({value,label:t(taskLabels[value])})),this.task,value=>{
      this.task=value as AiTask;
      this.selection=taskDefaults(this.task);
      if(this.task==='analyze'&&!this.programId)this.selection.program=false;
      includeImages=false;restartMedia();
    });
    const languages:[UiLocale,string][]=[['en','English'],['es','Español'],['ru','Русский'],['zh-CN','简体中文']];
    labeledSelect(top,t('language'),[{value:'auto',label:t('autoLanguage')},...languages.map(([value,label])=>({value,label}))],this.language,value=>{this.language=value as UiLocale|'auto';});
    const taskHint=panel.createEl('p',{cls:'fitness-muted fitness-ai-task-hint'});
    const options=panel.createDiv({cls:'fitness-ai-options'});
    const prompt=field(panel,t('aiExtraPrompt'),this.prompt,v=>{this.prompt=v;},true);
    prompt.parentElement?.addClass('fitness-ai-export-prompt');
    prompt.setAttribute('aria-label',t('aiExtraPrompt'));prompt.setAttribute('rows','2');prompt.placeholder=t('aiExtraPromptHint');
    const footer=panel.createDiv({cls:'fitness-ai-export-footer'});
    const inventory=footer.createDiv({cls:'fitness-ai-inventory fitness-ai-export-inventory'});
    let mediaInfo:HTMLElement|undefined;
    const actions=footer.createDiv({cls:'fitness-row fitness-ai-export-actions'});
    const checkbox=(parent:HTMLElement,label:string,checked:boolean,change:(value:boolean)=>void,disabled=false,icon?:string,requiredNote?:string)=>{
      const row=parent.createEl('label',{cls:'fitness-checkbox'+(icon?' fitness-ai-export-primary':'')+(requiredNote?' is-required':'')});
      const input=row.createEl('input',{type:'checkbox'});input.checked=checked;input.disabled=disabled;
      if(icon){
        decorativeIcon(row,icon,'fitness-action-icon');
        const title=row.createSpan({cls:'fitness-ai-export-title'});
        title.createEl('strong',{text:label});
        if(requiredNote)title.createSpan({text:requiredNote,cls:'fitness-ai-export-required-note'});
      }else row.createSpan({text:label});
      input.addEventListener('change',()=>change(input.checked));
      return input;
    };
    const exportButton=actionButton(actions,t('exportAi'),'download',async()=>{
      if(this.exporting||mediaPending||includeImages&&!preview)return;
      const chosenMedia=includeImages?preview:undefined;
      this.exporting=true;
      const task=this.task, selection={...this.selection},request=this.prompt;
      const programId=this.programId,language=this.language==='auto'?this.host.locale():this.language;
      const today=localDateKey();
      // Consume health consent before any asynchronous operation, including failure.
      this.selection.health=false;
      drawOptions();
      try{
        const folders={programs:selection.program?repo.getFolder('programsFolder'):undefined,
          exercises:selection.library!=='none'?repo.getFolder('exercisesFolder'):undefined,
          results:selection.history?repo.getFolder('resultsFolder'):undefined};
        const [programEntries,exerciseEntries,resultEntries,profile]=await Promise.all([
          selection.program?repo.readPrograms(true):Promise.resolve([]),
          selection.library!=='none'?repo.readExercises():Promise.resolve([]),
          selection.history?repo.readResults(true):Promise.resolve([]),
          selection.profile?this.host.profile():Promise.resolve(undefined)
        ]);
        if(folders.programs!==undefined&&folders.programs!==repo.getFolder('programsFolder')||
           folders.exercises!==undefined&&folders.exercises!==repo.getFolder('exercisesFolder')||
           folders.results!==undefined&&folders.results!==repo.getFolder('resultsFolder'))
          throw new Error(t('aiReviewAgain'));
        const context=prepareContext(task,selection,{today,profile,
          program:programEntries.find(e=>e.program.id===programId)?.program,
          exercises:exerciseEntries.map(e=>e.exercise),results:resultEntries.map(e=>e.result)});
        let media:ReturnType<VaultMediaPreview['bind']>|undefined;
        if(chosenMedia){
          if(!context.library)throw new Error(t('aiReviewAgain'));
          try{media=chosenMedia.bind(context.library,exerciseEntries);}catch{throw new Error(t('aiExportMediaChanged'));}
        }
        downloadBlob(buildContextPackage(language,task,context,request,media),'fitness-ai-package-'+language+'.zip');
        if(this.prompt===request)this.prompt='';
      }finally{
        this.exporting=false;this.selection.health=false;
        includeImages=false;preview=undefined;mediaRevision++;
        await this.host.redraw();
      }
    },'fitness-primary');
    const drawOptions=()=>{
      options.empty();
      const selection=this.selection;
      taskHint.setText(t('aiTaskHint'+this.task));
      options.createEl('h4',{text:t('aiContextContents'),cls:'fitness-ai-section-heading'});
      const group=options.createDiv({cls:'fitness-ai-consent fitness-ai-flat-group fitness-ai-export-group'});
      const consent=group.createDiv({cls:'fitness-ai-export-section fitness-ai-export-profile-row'});
      const p=checkbox(consent,t('aiTrainingProfile'),selection.profile,checked=>{
        selection.profile=checked;if(!checked)selection.health=false;
        h.checked=selection.health;h.disabled=this.exporting||!checked;drawInventory();
      },this.exporting,'user-round');
      const h=checkbox(consent.createDiv({cls:'fitness-ai-dependent fitness-ai-export-health'}),t('includeHealth'),selection.health,checked=>{selection.health=checked;},this.exporting||!selection.profile);
      p.classList.add('fitness-ai-profile');h.classList.add('fitness-ai-health');
      const librarySection=group.createDiv({cls:'fitness-ai-export-section'});
      const libraryRow=librarySection.createDiv({cls:'fitness-ai-export-library-row'});
      const library=labeledSelect(libraryRow,t('aiLibraryLevel'),[
        {value:'none',label:t('aiLibraryNone')},{value:'short',label:t('aiLibraryShort')},{value:'full',label:t('aiLibraryFull')}
      ],selection.library,value=>{selection.library=value as LibraryLevel;if(selection.library==='none')includeImages=false;restartMedia();});
      library.disabled=this.exporting;
      const libraryCaption=library.parentElement?.querySelector<HTMLSpanElement>('span.fitness-field-caption');
      if(libraryCaption){
        libraryCaption.empty();libraryCaption.addClass('fitness-ai-export-title');
        decorativeIcon(libraryCaption,'library-big','fitness-action-icon');
        libraryCaption.createEl('strong',{text:t('aiExportLibraryTitle')});
      }
      const imageRow=librarySection.createDiv({cls:'fitness-ai-dependent fitness-ai-export-media'});
      const images=checkbox(imageRow,t('aiExportIncludeImages'),includeImages,checked=>{
        includeImages=checked&&selection.library!=='none';restartMedia();
      },this.exporting||selection.library==='none');
      images.addClass('fitness-ai-export-images');
      mediaInfo=imageRow.createDiv({cls:'fitness-ai-export-media-info'});
      const programSection=group.createDiv({cls:'fitness-ai-export-section'});
      const programRequired=this.task==='update';
      const programRow=programSection.createDiv({cls:'fitness-ai-export-program-row'});
      const programCheck=checkbox(programRow,t('aiExportProgramTitle'),selection.program,checked=>{selection.program=checked;drawOptions();},this.exporting||programRequired||!programs.length,'clipboard-list',programRequired?t('aiExportRequired'):undefined);
      programCheck.addClass('fitness-ai-program-check');
      if(programRequired)programCheck.setAttribute('aria-label',t('aiRequiredProgram'));
      if(selection.program){
        const select=labeledSelect(programRow,t('choose'),[{value:'',label:t('choose')},...programs.map(p=>({value:p.id,label:p.title}))],this.programId,value=>{this.programId=value;drawInventory();});
        select.parentElement?.addClass('fitness-ai-export-captionless');
        select.title=select.selectedOptions[0]?.textContent??'';
        select.addEventListener('change',()=>{select.title=select.selectedOptions[0]?.textContent??'';});
        select.disabled=this.exporting;
      }
      const historySection=group.createDiv({cls:'fitness-ai-export-section'});
      checkbox(historySection,t('aiExportHistoryTitle'),selection.history,checked=>{selection.history=checked;drawOptions();},this.exporting,'history');
      if(selection.history){
        const pair=historySection.createDiv({cls:'fitness-ai-pair fitness-ai-dependent fitness-ai-export-history-fields'});
        const period=labeledSelect(pair,t('aiHistoryPeriod'),(['7','30','90','all'] as const).map(value=>({value,label:t(value==='all'?'periodAll':'period'+value)})),selection.historyPeriod,value=>{selection.historyPeriod=value as HistoryPeriod;});
        const scope=labeledSelect(pair,t('aiHistoryScope'),[{value:'',label:t('allPrograms')},...programs.map(p=>({value:p.id,label:p.title}))],selection.historyProgramId??'',value=>{selection.historyProgramId=value||undefined;});
        for(const select of [period,scope]){
          select.parentElement?.addClass('fitness-ai-export-captionless');
          const syncTitle=()=>{select.title=select.selectedOptions[0]?.textContent??'';};
          syncTitle();select.addEventListener('change',syncTitle);
        }
        period.disabled=scope.disabled=this.exporting;
      }
      drawInventory();
    };
    const drawInventory=()=>{
      const wasOpen=inventory.querySelector('details')?.open??false;
      inventory.empty();
      const selection=this.selection;
      const files=['ai-request.md','format-spec.md','example-response.md',
        ...(selection.profile?['ai-context.md']:[]),...(selection.library!=='none'?['exercise-library.md']:[]),
        ...(selection.program?['current-program.md']:[]),...(selection.history?['training-results.md']:[])];
      const documentCount=files.length;
      const media=includeImages?preview?.media:undefined;
      if(mediaInfo){
        mediaInfo.empty();mediaInfo.hidden=!includeImages;
        if(includeImages){
          const status=mediaInfo.createDiv({cls:'fitness-ai-export-media-status',attr:{role:'status','aria-live':'polite'}});
          if(mediaPending)status.setText(t('aiExportMediaPreparing'));
          else if(mediaFailed){
            decorativeIcon(status,'alert-circle','fitness-action-icon');
            status.createSpan({text:t('aiExportMediaFailed')});
          }else if(media){
            status.createSpan({text:t('aiExportMediaCount').replace('{count}',String(media.attachments.length)).replace('{size}',mediaSize(media.bytes,t))});
            if(media.omitted){
              const omitted=status.createDiv({cls:'fitness-ai-export-media-omitted'});
              decorativeIcon(omitted,'info','fitness-action-icon');
              omitted.createSpan({text:t('aiExportMediaOmitted').replace('{count}',String(media.omitted))});
            }
          }
        }
      }
      const totals=inventory.createDiv({cls:'fitness-ai-totals fitness-ai-export-summary'});
      summaryMetric(totals,'files',t('aiExportDocumentCount'),String(documentCount));
      if(media){
        summaryMetric(totals,'image',t('aiMediaSelectedShort'),String(media.attachments.length));
        summaryMetric(totals,'hard-drive','{count}',mediaSize(media.bytes,t));
        files.push(...media.attachments.map(file=>file.name));
      }
      const details=inventory.createEl('details');details.open=wasOpen;
      const summary=details.createEl('summary',{cls:'fitness-ai-review-summary'});
      decorativeIcon(summary,'file-archive','fitness-action-icon');
      summary.createSpan({text:t('aiExportArchiveContents').replace('{count}',String(files.length)),cls:'fitness-ai-review-label'});
      const list=details.createEl('ul',{cls:'fitness-ai-export-files'});
      for(const name of files){
        const entry=list.createEl('li');
        decorativeIcon(entry,name.endsWith('.md')?'file-text':'image','fitness-action-icon');
        entry.createSpan({text:name});
      }
      exportButton.disabled=this.exporting||selection.program&&!this.programId||includeImages&&(mediaPending||!preview);
    };
    const restartMedia=()=>{
      const revision=++mediaRevision;
      preview=undefined;mediaFailed=false;
      const level=this.selection.library;
      mediaPending=includeImages&&level!=='none';
      drawOptions();
      if(!mediaPending||level==='none')return;
      const active=()=>panel.isConnected&&revision===mediaRevision;
      void (async()=>{
        try{
          const win=panel.ownerDocument.defaultView;
          if(!win)throw new Error('Image decoding unavailable');
          const result=await prepareVaultMediaPreview(this.host.app,repo,level,browserMediaVerifier(win),active);
          if(active())preview=result;
        }catch{if(active())mediaFailed=true;}
        finally{if(active()){mediaPending=false;drawInventory();}}
      })();
    };
    if(this.task==='analyze'&&!this.programId)this.selection.program=false;
    drawOptions();
  }
}
