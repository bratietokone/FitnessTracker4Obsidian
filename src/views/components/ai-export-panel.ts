import { Notice, type App } from 'obsidian';
import { downloadBlob } from '../../ai-exchange/ai';
import { prepareContext } from '../../ai-exchange/context';
import { buildContextPackage } from '../../ai-exchange/package';
import { prepareVaultMediaPreview, type VaultMediaPreview } from '../../ai-exchange/vault-media-export';
import { browserMediaVerifier } from '../../ai-exchange/media-decoder';
import { mediaSize } from './media-display';
import { taskDefaults, type ContextSelection, type HistoryPeriod, type LibraryLevel } from '../../ai-exchange/task-profiles';
import type { AiTask } from '../../ai-exchange/response';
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
  profile:()=>AiContext;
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
    prompt.setAttribute('aria-label',t('aiExtraPrompt'));prompt.placeholder=t('aiExtraPromptHint');
    const inventory=panel.createDiv({cls:'fitness-ai-inventory'});
    const checkbox=(parent:HTMLElement,label:string,checked:boolean,change:(value:boolean)=>void,disabled=false)=>{
      const row=parent.createEl('label',{cls:'fitness-checkbox'});
      const input=row.createEl('input',{type:'checkbox'});input.checked=checked;input.disabled=disabled;
      row.appendText(' '+label);
      input.addEventListener('change',()=>change(input.checked));
      return input;
    };
    const exportButton=actionButton(panel,t('exportAi'),'download',async()=>{
      if(this.exporting||mediaPending||includeImages&&!preview)return;
      const chosenMedia=includeImages?preview:undefined;
      this.exporting=true;
      const task=this.task, selection={...this.selection},request=this.prompt;
      const programId=this.programId,language=this.language==='auto'?this.host.locale():this.language;
      const profile={...this.host.profile()};
      const today=localDateKey();
      // Consume health consent before any asynchronous operation, including failure.
      this.selection.health=false;
      drawOptions();
      try{
        const folders={programs:selection.program?repo.getFolder('programsFolder'):undefined,
          exercises:selection.library!=='none'?repo.getFolder('exercisesFolder'):undefined,
          results:selection.history?repo.getFolder('resultsFolder'):undefined};
        const [programEntries,exerciseEntries,resultEntries]=await Promise.all([
          selection.program?repo.readPrograms(true):Promise.resolve([]),
          selection.library!=='none'?repo.readExercises():Promise.resolve([]),
          selection.history?repo.readResults(true):Promise.resolve([])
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
      const consent=options.createDiv({cls:'fitness-ai-consent fitness-ai-flat-group'});
      const p=checkbox(consent,t('aiTrainingProfile'),selection.profile,checked=>{
        selection.profile=checked;if(!checked)selection.health=false;
        h.checked=selection.health;h.disabled=this.exporting||!checked;drawInventory();
      },this.exporting);
      const h=checkbox(consent.createDiv({cls:'fitness-ai-dependent'}),t('includeHealth'),selection.health,checked=>{selection.health=checked;},this.exporting||!selection.profile);
      p.classList.add('fitness-ai-profile');h.classList.add('fitness-ai-health');
      const libraryRow=options.createDiv({cls:'fitness-ai-inline-field'});
      const library=labeledSelect(libraryRow,t('aiLibraryLevel'),[
        {value:'none',label:t('aiLibraryNone')},{value:'short',label:t('aiLibraryShort')},{value:'full',label:t('aiLibraryFull')}
      ],selection.library,value=>{selection.library=value as LibraryLevel;if(selection.library==='none')includeImages=false;restartMedia();});
      library.disabled=this.exporting;
      const images=checkbox(options.createDiv({cls:'fitness-ai-dependent fitness-ai-export-media'}),t('aiExportIncludeImages'),includeImages,checked=>{
        includeImages=checked&&selection.library!=='none';restartMedia();
      },this.exporting||selection.library==='none');
      images.addClass('fitness-ai-export-images');
      const data=options.createDiv({cls:'fitness-ai-flat-group'});
      const programRequired=this.task==='update';
      const programCheck=checkbox(data,t(programRequired?'aiRequiredProgram':'aiIncludeProgram'),selection.program,checked=>{selection.program=checked;drawOptions();},this.exporting||programRequired||!programs.length);
      programCheck.addClass('fitness-ai-program-check');
      if(selection.program){
        const select=labeledSelect(data.createDiv({cls:'fitness-ai-dependent'}),t('choose'),[{value:'',label:t('choose')},...programs.map(p=>({value:p.id,label:p.title}))],this.programId,value=>{this.programId=value;drawInventory();});
        select.disabled=this.exporting;
      }
      checkbox(data,t('aiIncludeHistory'),selection.history,checked=>{selection.history=checked;drawOptions();},this.exporting);
      if(selection.history){
        const pair=data.createDiv({cls:'fitness-ai-pair fitness-ai-dependent'});
        const period=labeledSelect(pair,t('aiHistoryPeriod'),(['7','30','90','all'] as const).map(value=>({value,label:t(value==='all'?'periodAll':'period'+value)})),selection.historyPeriod,value=>{selection.historyPeriod=value as HistoryPeriod;});
        const scope=labeledSelect(pair,t('aiHistoryScope'),[{value:'',label:t('allPrograms')},...programs.map(p=>({value:p.id,label:p.title}))],selection.historyProgramId??'',value=>{selection.historyProgramId=value||undefined;});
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
      if(includeImages){
        const info=inventory.createDiv({cls:'fitness-ai-export-media-status',attr:{role:'status','aria-live':'polite'}});
        decorativeIcon(info,'image','fitness-action-icon');
        const text=info.createDiv();
        if(mediaPending)text.setText(t('aiExportMediaPreparing'));
        else if(mediaFailed)text.setText(t('aiExportMediaFailed'));
        else if(preview){
          text.createSpan({text:t('aiExportMediaCount').replace('{count}',String(preview.media.attachments.length)).replace('{size}',mediaSize(preview.media.bytes,t))});
          text.createSpan({text:t('aiExportMediaOmitted').replace('{count}',String(preview.media.omitted)),cls:'fitness-muted'});
          files.push(...preview.media.attachments.map(file=>file.name));
        }
      }
      const details=inventory.createEl('details');details.open=wasOpen;
      const summary=details.createEl('summary');
      decorativeIcon(summary,'file-archive','fitness-action-icon');
      summary.createSpan({text:t('aiPackageContents').replace('{count}',String(files.length))});
      const list=details.createEl('ul');for(const name of files)list.createEl('li',{text:name});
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
