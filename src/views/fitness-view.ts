import { ItemView, Modal, Notice, setIcon, TFile, WorkspaceLeaf } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import type { TrainingProgram, Workout, Block, Prescription, WorkoutStatus, SessionResult } from '../domain/types';
import { describePrescription } from '../domain/validation';
import { identifier, localDateKey } from '../domain/types';
import { calendarOrdinal, cycleDayIndex } from '../domain/schedule';
import { FitnessRepository } from '../domain/repository';
import { createSessionResult, withSessionOutcome } from '../domain/session';
import { loadProgramMarkdown } from '../domain/markdown';
import { type UiLocale, resolveLocale } from '../locales';
import { getLanguage } from 'obsidian';
import { viewText } from '../locales/view';
import { button, field, choose, section } from './components/controls';
import { openExerciseDialog } from './dialogs/exercise-dialog';
import { confirmDeleteProgram, askText, openProgramEditor } from './dialogs/program-dialogs';
import { renderProgress } from './tabs/progress';
import { renderProfile } from './tabs/profile';
import { AiExchangeTab } from './tabs/ai-exchange';

export const FITNESS_VIEW_TYPE = 'fitness-tracker-view';
type Tab = 'training' | 'programs' | 'progress' | 'ai' | 'profile';
export class FitnessView extends ItemView {
  private tab: Tab = 'training';
  private repo: FitnessRepository;
  private chosenProgramId: string | null = null;
  private manualWorkoutSelection: {programId:string;date:string;workoutId:string} | null = null;
  private dayTilesObserver: ResizeObserver | null = null;
  private deviation: 'partial' | 'skipped' | 'modified' | null = null;
  private reason = '';
  private comment = '';
  private newSessionDraft = false;
  private readonly ai: AiExchangeTab;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: FitnessTrackerPlugin) {
    super(leaf);
    this.repo = new FitnessRepository(this.app, () => this.plugin.settings);
    this.ai = new AiExchangeTab({
      repo:this.repo, t:key=>this.t(key), locale:()=>this.locale,
      profile:()=>this.plugin.settings.aiContext, activeProgram:()=>this.activeProgram(),
      redraw:()=>this.draw(), showPrograms:async()=>{this.tab='programs';await this.draw();}
    });
  }
  getViewType(): string { return FITNESS_VIEW_TYPE; }
  getDisplayText(): string { return 'Fitness Tracker'; }
  getIcon(): string { return 'dumbbell'; }
  private get locale(): UiLocale { return resolveLocale(this.plugin.settings.language, getLanguage()); }
  private t(key: string): string { return viewText(this.locale,key); }
  async onOpen(): Promise<void> { await this.draw(); }
  async onClose(): Promise<void> {
    this.dayTilesObserver?.disconnect();
    this.dayTilesObserver=null;
  }
  async refresh(): Promise<void> { await this.draw(); }

  private async draw(): Promise<void> {
    this.dayTilesObserver?.disconnect();
    this.dayTilesObserver=null;
    const root=this.containerEl.children[1] as HTMLElement;
    root.empty(); root.addClass('fitness-root');
    const shell=root.createDiv({cls:'fitness-shell'});
    shell.createEl('h2',{text:'Fitness Tracker'});
    const nav=shell.createDiv({cls:'fitness-tabs'});
    const tabs: Tab[]=['training','programs','progress','ai','profile'];
    for(const tab of tabs)button(nav,this.t(tab),async()=>{this.tab=tab;this.ai.resetPreview();await this.draw();},this.tab===tab?'is-selected':'');
    const content=shell.createDiv({cls:'fitness-content'});
    if (!this.repo.storageReady()) {
      content.createEl('p',{text:this.t('invalidStorage'),cls:'fitness-storage-error'});
      return;
    }
    if(this.tab==='training') await this.renderTraining(content);
    if(this.tab==='programs') await this.renderPrograms(content);
    if(this.tab==='progress') await this.renderProgress(content);
    if(this.tab==='ai') await this.ai.render(content);
    if(this.tab==='profile') await this.renderProfile(content);
    shell.createEl('p',{text:this.t('storageHint'),cls:'fitness-footer'});
  }
  private async allPrograms() { return this.repo.readPrograms(); }
  private async activeProgram() {
    const programs=await this.allPrograms();
    const chosen=programs.find(e=>e.program.id===this.plugin.settings.activeProgramId) ||
      programs.find(e=>e.program.id===this.chosenProgramId) || programs[0];
    if(chosen) {
      this.chosenProgramId=chosen.program.id;
      if(this.plugin.settings.activeProgramId!==chosen.program.id){
        this.plugin.settings.activeProgramId=chosen.program.id;
        await this.plugin.saveSettings();
      }
    }
    return {chosen,programs};
  }
  private choosePrograms(parent:HTMLElement,programs:{program:TrainingProgram;file:TFile}[],chosen:string|undefined):void {
    choose(parent,programs.map(p=>({value:p.program.id,label:p.program.title})),chosen||'',
      id=>{this.chosenProgramId=id;this.manualWorkoutSelection=null;this.newSessionDraft=false;this.deviation=null;this.plugin.settings.activeProgramId=id;
        void this.plugin.saveSettings().then(()=>this.draw());});
  }
  private async renderTraining(root:HTMLElement): Promise<void> {
    const {chosen,programs}=await this.activeProgram();
    if(!chosen) {
      section(root,this.t('noPrograms'));
      button(root,this.t('example'),async()=>{await this.repo.createExampleProgram();await this.draw();});
      return;
    }
    const top=section(root,this.t('choose'));
    this.choosePrograms(top,programs,chosen.program.id);
    const program=chosen.program;
    const today=localDateKey();
    const anchors=this.plugin.settings.programCycleStartDates||{};
    let startDate=anchors[program.id];
    if(calendarOrdinal(startDate||'')===null) {
      // A newly selected program starts at day 1 on its first opened local day.
      startDate=today;
      this.plugin.settings.programCycleStartDates={...anchors,[program.id]:startDate};
      await this.plugin.saveSettings();
    }
    const index=cycleDayIndex(startDate,today,program.days.length);
    const scheduledWorkout=program.days[index??0];
    const manual=this.manualWorkoutSelection;
    const manualWorkout=manual?.programId===program.id&&manual.date===today?
      program.days.find(d=>d.id===manual.workoutId):undefined;
    const workout=manualWorkout||scheduledWorkout;
    const select=section(root,this.t('chooseDay'));
    const tiles=select.createDiv({cls:'fitness-day-tiles'});
    program.days.forEach((day,index)=>{
      const tile=button(tiles,'',()=>{
        this.manualWorkoutSelection={programId:program.id,date:today,workoutId:day.id};
        this.newSessionDraft=false;this.deviation=null;
        void this.draw();
      },'fitness-day-tile'+(day.id===workout.id?' is-selected':''));
      tile.setAttribute('aria-pressed',String(day.id===workout.id));
      tile.setAttribute('aria-label',(index+1)+'. '+day.title);
      tile.title=(index+1)+'. '+day.title;
      tile.createSpan({text:String(index+1),cls:'fitness-day-index'});
      tile.createSpan({text:day.title,cls:'fitness-day-name'});
    });
    this.dayTilesObserver=new ResizeObserver(entries=>{
      const width=entries[0]?.contentRect.width??tiles.clientWidth;
      tiles.toggleClass('fitness-day-tiles-compact',width/program.days.length<116);
    });
    this.dayTilesObserver.observe(tiles);
    if(index===null){
      select.createEl('p',{text:this.t('cycleFuture'),cls:'fitness-hint'});
    }
    const heading=root.createDiv({cls:'fitness-page-heading'});heading.createEl('h3',{text:workout.title});
    if(workout.notes)heading.createEl('p',{text:workout.notes,cls:'fitness-muted'});
    for(const block of workout.blocks) this.renderBlock(root,block);
    const latest=(await this.repo.readResults()).find(e=>e.result.programId===program.id&&e.result.workoutId===workout.id&&
      localDateKey(new Date(e.result.occurredAt))===localDateKey());
    const old=this.newSessionDraft?undefined:latest;
    const result=section(root,this.t('status'));
    if (this.newSessionDraft) result.createEl('p',{text:this.t('newRecordHint'),cls:'fitness-muted'});
    if (old) {
      result.createEl('p',{text:this.t('previous')+': '+(old.result.status==='done'?this.t('resultDone'):this.t(old.result.status)),cls:'fitness-muted'});
      button(result,this.t('open'),()=>this.app.workspace.getLeaf('tab').openFile(old.file));
    }
    const actions=result.createDiv({cls:'fitness-result-buttons'});
    const yes=button(actions,'',async()=>{
      this.deviation=null;
      await this.saveSession(program,workout,workout.kind==='recovery'?'recovery':'done',old?.file,old?.result);
    },old && (old.result.status==='done'||old.result.status==='recovery')?'fitness-done':'');
    yes.addClass('fitness-result-button');
    const yesIcon=yes.createSpan({cls:'fitness-result-icon'});
    setIcon(yesIcon,'check-circle');
    yes.createSpan({text:this.t('done'),cls:'fitness-result-label'});
    const no=button(actions,'',()=>{
      this.deviation=old?.result.deviationType||'partial';
      this.reason=old?.result.reason||'';
      this.comment=old?.result.comment||'';
      yes.removeClass('fitness-done');
      no.addClass('fitness-deviated');
      this.drawDeviation(result,program,workout,old?.file,old?.result);
    },old && ['partial','skipped','modified'].includes(old.result.status)?'fitness-deviated':'');
    no.addClass('fitness-result-button');
    const noIcon=no.createSpan({cls:'fitness-result-icon'});
    setIcon(noIcon,'alert-circle');
    no.createSpan({text:this.t('deviation'),cls:'fitness-result-label'});
    if (this.deviation) this.drawDeviation(result,program,workout,old?.file,old?.result);
    if(latest) button(result,this.t(this.newSessionDraft?'cancelNewRecord':'newRecord'),async()=>{
      this.newSessionDraft=!this.newSessionDraft;
      this.deviation=null;this.reason='';this.comment='';
      await this.draw();
    },'fitness-secondary');
  }
  private renderBlock(root:HTMLElement, block:Block):void {
    const details=root.createEl('details',{cls:'fitness-block '+(block.required?'fitness-required':'fitness-optional')});
    if(block.required)details.open=true;
    const summary=details.createEl('summary');
    const isDefaultName=/^(main|optional|основной|дополнительный)$/i.test(block.title.trim());
    summary.createSpan({text:isDefaultName?this.t(block.required?'required':'optional'):block.title+' — '+this.t(block.required?'required':'optional')});
    const inner=details.createDiv({cls:'fitness-block-inner'});
    inner.createEl('p',{text:this.t(block.required?'requiredHint':'optionalHint'),cls:'fitness-hint'});
    for(const ex of block.exercises) {
      const row=inner.createDiv({cls:'fitness-exercise'});
      const link=row.createEl('button',{cls:'fitness-exercise-link'});
      const icon=link.createSpan({cls:'fitness-exercise-link-icon'});setIcon(icon,'info');
      link.createSpan({text:ex.name});
      link.addEventListener('click',()=>{void this.openExercise(ex);});
      row.createSpan({text:describePrescription(ex),cls:'fitness-muted'});
    }
    inner.createEl('p',{text:this.t('exerciseHint'),cls:'fitness-hint'});
  }
  private drawDeviation(parent:HTMLElement,program:TrainingProgram,workout:Workout,file?:TFile,old?:SessionResult):void {
    parent.querySelector('.fitness-deviation-form')?.remove();
    const form=parent.createDiv({cls:'fitness-deviation-form'});
    choose(form,['partial','skipped','modified'].map(v=>({value:v,label:this.t(v)})),this.deviation||'partial',
      value=>{this.deviation=value as 'partial'|'skipped'|'modified';});
    const predefined=['time','fatigue','unwell','pain','equipment','changed'] as const;
    const reasons=[
      {value:'',label:this.t('reasonSelect')},
      ...predefined.map(code=>({value:code,label:this.t('reason'+code[0].toUpperCase()+code.slice(1))})),
      ...(this.plugin.settings.customReasons||[]).map(text=>({value:text,label:text})),
      {value:'other',label:this.t('reasonOther')}
    ];
    const selected=this.reason === ''?'':reasons.some(item=>item.value===this.reason)?this.reason:'other';
    const reasonWrap=form.createDiv({cls:'fitness-field'});
    reasonWrap.createEl('label',{text:this.t('reason')});
    const dropdown=choose(reasonWrap,reasons,selected,value=>{
      this.reason=value==='other'?'':value;
      customWrap.toggleClass('fitness-hidden',value!=='other');
      if(value==='other')customInput.focus();
    });
    dropdown.setAttribute('aria-label',this.t('reason'));
    const customWrap=form.createDiv({cls:'fitness-custom-reason'});
    const customInput=field(customWrap,this.t('reasonCustom'),selected==='other'?this.reason:'',value=>this.reason=value);
    customWrap.toggleClass('fitness-hidden',selected!=='other');
    customWrap.createEl('p',{text:this.t('reasonWillSave'),cls:'fitness-hint'});
    field(form,this.t('comment'),this.comment,value=>this.comment=value,true);
    button(form,this.t('save'),async()=>this.saveSession(program,workout,this.deviation||'partial',file,old),'fitness-primary');
  }

  private async resolveSessionTarget(file?:TFile,old?:SessionResult):Promise<{file?:TFile;old?:SessionResult}|null> {
    if(this.newSessionDraft || !file || !old || this.plugin.settings.sameDayPolicy==='create')return {};
    if(this.plugin.settings.sameDayPolicy==='update')return {file,old};
    return new Promise(resolve=>{
      const modal=new Modal(this.app);
      modal.setTitle(this.t('sameDayTitle'));
      modal.contentEl.createEl('p',{text:this.t('sameDayQuestion')});
      const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
      let chosen=false;
      const finish=(choice:{file?:TFile;old?:SessionResult}|null)=>{
        if(chosen)return;
        chosen=true;
        modal.close();
        resolve(choice);
      };
      button(actions,this.t('sameDayUpdate'),()=>finish({file,old}),'fitness-primary');
      button(actions,this.t('sameDayCreate'),()=>finish({}));
      button(actions,this.t('cancel'),()=>finish(null));
      modal.onClose=()=>{modal.contentEl.empty();if(!chosen){chosen=true;resolve(null);}};
      modal.open();
    });
  }

  private async saveSession(program:TrainingProgram,workout:Workout,status:WorkoutStatus,file?:TFile,old?:SessionResult):Promise<void> {
    const target=await this.resolveSessionTarget(file,old);
    if(!target){this.deviation=null;await this.draw();return;}
    const outcome={status,reason:this.reason,comment:this.comment};
    const result=target.old ? withSessionOutcome(target.old,outcome) : createSessionResult(program,workout,outcome);
    await this.repo.saveResult(result,target.file);
    if(result.reason && !['time','fatigue','unwell','pain','equipment','changed'].includes(result.reason)) {
      const known=this.plugin.settings.customReasons||[];
      if(!known.includes(result.reason)) {
        this.plugin.settings.customReasons=[...known,result.reason];
        await this.plugin.saveSettings();
      }
    }
    this.deviation=null;this.newSessionDraft=false;this.reason='';this.comment='';
    new Notice(this.t('resultSaved'));await this.draw();
  }

  private async openExercise(ex:Prescription):Promise<void> {
    await openExerciseDialog(this.app,this.repo,this,key=>this.t(key),ex);
  }
  private async renderPrograms(root:HTMLElement):Promise<void> {
    const list=await this.allPrograms();
    const panel=section(root,this.t('programs'));
    const actions=panel.createDiv({cls:'fitness-row'});
    button(actions,this.t('newProgram'),async()=>{
      const title=await this.askText(this.t('programTitle'),'New program');
      if(!title)return;
      const program:TrainingProgram={format:'fitness-plan',schemaVersion:1,id:identifier('program'),version:1,title,days:[{
        id:'day-1',title:this.t('day')+' 1',blocks:[{id:'main',title:this.t('main'),required:true,exercises:[]}]}]};
      await this.repo.saveProgram(program);this.chosenProgramId=program.id;this.plugin.settings.activeProgramId=program.id;await this.plugin.saveSettings();await this.draw();
    },'fitness-primary');
    button(actions,this.t('example'),async()=>{const file=await this.repo.createExampleProgram();const p=loadProgramMarkdown(await this.app.vault.read(file));this.chosenProgramId=p.id;this.plugin.settings.activeProgramId=p.id;await this.plugin.saveSettings();await this.draw();});
    button(actions,this.t('ai'),async()=>{this.tab='ai';await this.draw();});
    const activeId=this.plugin.settings.activeProgramId||this.chosenProgramId||list[0]?.program.id;
    for(const entry of list){
      const row=panel.createDiv({cls:'fitness-program-entry'});
      const heading=row.createDiv({cls:'fitness-program-heading'});
      heading.createEl('strong',{text:entry.program.title});
      heading.createSpan({text:' · '+entry.program.days.length+' '+this.t('day')+' · v'+entry.program.version,cls:'fitness-muted'});
      const buttons=row.createDiv({cls:'fitness-row fitness-program-actions'});
      const active=entry.program.id===activeId;
      button(buttons,this.t('active'),async()=>{
        this.chosenProgramId=entry.program.id;
        this.manualWorkoutSelection=null;this.newSessionDraft=false;
        this.plugin.settings.activeProgramId=entry.program.id;
        await this.plugin.saveSettings();await this.draw();
      },active?'is-selected':'');
      button(buttons,this.t('edit'),async()=>this.openProgramEditor(entry.program,entry.file));
      button(buttons,this.t('editJson'),()=>this.app.workspace.getLeaf('tab').openFile(entry.file));
      const remove=button(buttons,this.t('remove'),()=>this.confirmDeleteProgram(entry.program,entry.file),'fitness-danger-action');
      remove.disabled=active;
      if(active)remove.title=this.t('activeDeleteHint');
      const anchorBox=row.createEl('details',{cls:'fitness-cycle-options'});
      const current=(this.plugin.settings.programCycleStartDates||{})[entry.program.id]||localDateKey();
      anchorBox.createEl('summary',{text:this.t('cycleConfigure')+' · '+this.t('cycleStart')+': '+current});
      const holder=anchorBox.createDiv({cls:'fitness-cycle-input-row'});
      const label=holder.createEl('label',{text:this.t('cycleStart')});
      const input=holder.createEl('input',{type:'date'});
      input.value=current;
      input.setAttribute('aria-label',this.t('cycleStart'));
      label.htmlFor='fitness-anchor-'+entry.program.id;
      input.id='fitness-anchor-'+entry.program.id;
      input.addEventListener('change',()=>{
        const value=input.value;
        if(calendarOrdinal(value)===null){
          new Notice(this.t('cycleStart')+': invalid date');
          input.value=(this.plugin.settings.programCycleStartDates||{})[entry.program.id]||localDateKey();
          return;
        }
        this.plugin.settings.programCycleStartDates={...this.plugin.settings.programCycleStartDates,[entry.program.id]:value};
        this.manualWorkoutSelection=null;
        void this.plugin.saveSettings().then(()=>this.draw());
      });
      anchorBox.createEl('p',{text:this.t('cycleHelp'),cls:'fitness-hint'});
    }
  }

  private async confirmDeleteProgram(program:TrainingProgram,file:TFile):Promise<void> {
    await confirmDeleteProgram(this.app,this.repo,key=>this.t(key),program,file,
      ()=>this.plugin.settings.activeProgramId||this.chosenProgramId,()=>this.draw());
  }
  private async askText(title:string,value:string):Promise<string|null> {
    return askText(this.app,this.t('cancel'),title,value);
  }
  private async openProgramEditor(program:TrainingProgram,file:TFile):Promise<void> {
    await openProgramEditor(this.app,this.repo,key=>this.t(key),program,file,()=>this.draw());
  }
  private async renderProgress(root:HTMLElement):Promise<void> {
    await renderProgress(root,this.app,this.repo,key=>this.t(key),await this.activeProgram(),
      (parent,programs,chosen)=>this.choosePrograms(parent,programs,chosen));
  }
  private async renderProfile(root:HTMLElement):Promise<void> {
    await renderProfile(root,key=>this.t(key),this.plugin.settings.aiContext,()=>this.locale,()=>this.plugin.saveSettings());
  }
}
