import { App, Component, Notice, TFile } from 'obsidian';
import type { TrainingProgram, Workout, Block, SessionResult } from '../../domain/types';
import { localDateKey } from '../../domain/types';
import { describePrescription } from '../../domain/validation';
import { calendarOrdinal, cycleDayIndex } from '../../domain/schedule';
import type { FitnessRepository } from '../../domain/repository';
import type { TrackerSettings } from '../../settings';
import type { ViewText } from '../../locales/view';
import type { ProgramEntry, ProgramSelection } from '../types';
import type { SessionController } from '../session-controller';
import { button, field, choose, section, decorativeIcon } from '../components/controls';
import { openExerciseDialog } from '../dialogs/exercise-dialog';
import { exerciseIndex, resolveWorkoutExercises } from '../../domain/exercise-references';

interface TrainingHost {
  app:App;
  renderer:Component;
  repo:FitnessRepository;
  settings:()=>TrackerSettings;
  saveSettings:()=>Promise<void>;
  t:ViewText;
  session:SessionController;
  activeProgram:()=>Promise<ProgramSelection>;
  choosePrograms:(parent:HTMLElement,programs:ProgramEntry[],chosen:string|undefined)=>void;
  redraw:()=>Promise<void>;
}

export class TrainingTab {
  private dayTilesObserver:ResizeObserver|null=null;
  constructor(private readonly host:TrainingHost) {}
  dispose():void {
    this.dayTilesObserver?.disconnect();
    this.dayTilesObserver=null;
  }

  async render(root:HTMLElement): Promise<void> {
    const {chosen,programs}=await this.host.activeProgram();
    if(!chosen) {
      section(root,this.host.t('noPrograms'));
      button(root,this.host.t('example'),async()=>{await this.host.repo.createExampleProgram();await this.host.redraw();});
      return;
    }
    const top=section(root,this.host.t('activeProgram'));
    top.addClass('fitness-training-selector');
    this.host.choosePrograms(top,programs,chosen.program.id);
    const program=chosen.program;
    top.querySelector('select')?.setAttribute('aria-label',this.host.t('choose'));
    top.createEl('p',{text:this.host.t('cycleLength').replace('{count}',String(program.days.length)),cls:'fitness-cycle-length'});
    const today=localDateKey();
    const anchors=this.host.settings().programCycleStartDates||{};
    let startDate=anchors[program.id];
    if(calendarOrdinal(startDate||'')===null) {
      // A newly selected program starts at day 1 on its first opened local day.
      startDate=today;
      this.host.settings().programCycleStartDates={...anchors,[program.id]:startDate};
      await this.host.saveSettings();
    }
    const index=cycleDayIndex(startDate,today,program.days.length);
    const scheduledWorkout=program.days[index??0];
    const manual=this.host.session.manualWorkoutSelection;
    const manualWorkout=manual?.programId===program.id&&manual.date===today?
      program.days.find(d=>d.id===manual.workoutId):undefined;
    const selectedWorkout=manualWorkout||scheduledWorkout;
    // Unavailable/invalid library must not prevent a planned workout or result recording.
    let workout=selectedWorkout;
    try{
      const cards=await this.host.repo.readExercises();
      workout=resolveWorkoutExercises(selectedWorkout,exerciseIndex(cards.map(entry=>entry.exercise)));
    }catch(error){new Notice(String(error));}
    const select=top.createDiv({cls:'fitness-cycle-picker'});
    const tiles=select.createDiv({cls:'fitness-day-tiles',attr:{role:'group','aria-label':this.host.t('chooseDay')}});
    program.days.forEach((day,index)=>{
      const tile=button(tiles,'',()=>{
        this.host.session.manualWorkoutSelection={programId:program.id,date:today,workoutId:day.id};
        this.host.session.newSessionDraft=false;this.host.session.deviation=null;
        void this.host.redraw();
      },'fitness-day-tile'+(day.id===workout.id?' is-selected':''));
      tile.setAttribute('aria-pressed',String(day.id===workout.id));
      tile.setAttribute('aria-label',(index+1)+'. '+day.title);
      tile.title=(index+1)+'. '+day.title;
      const icons:Record<string,string>={strength:'dumbbell',cardio:'heart-pulse',mixed:'activity',recovery:'coffee'};
      decorativeIcon(tile,icons[day.kind||'training']||'dumbbell','fitness-day-icon');
      tile.createSpan({text:String(index+1),cls:'fitness-day-index'});
      tile.createSpan({text:day.title,cls:'fitness-day-name'});
    });
    this.dayTilesObserver=new ResizeObserver(entries=>{
      const width=entries[0]?.contentRect.width??tiles.clientWidth;
      tiles.toggleClass('fitness-day-tiles-compact',width/program.days.length<116);
    });
    this.dayTilesObserver.observe(tiles);
    if(index===null){
      select.createEl('p',{text:this.host.t('cycleFuture'),cls:'fitness-hint'});
    }
    const heading=root.createDiv({cls:'fitness-page-heading'});
    heading.createEl('p',{text:this.host.t('day')+' '+(program.days.indexOf(selectedWorkout)+1)+' / '+program.days.length,cls:'fitness-workout-eyebrow'});
    heading.createEl('h3',{text:workout.title});
    if(workout.notes)heading.createEl('p',{text:workout.notes,cls:'fitness-muted'});
    if(workout.kind==='recovery' && workout.blocks.length===0){
      const recovery=root.createDiv({cls:'fitness-recovery-card'});
      decorativeIcon(recovery,'coffee','fitness-recovery-icon');
      const text=recovery.createDiv({cls:'fitness-recovery-text'});
      text.createEl('strong',{text:this.host.t('recovery')});
      text.createEl('p',{text:this.host.t('recoveryHint'),cls:'fitness-muted'});
    }
    for(const block of workout.blocks) this.renderBlock(root,block);
    const latest=(await this.host.repo.readResults()).find(e=>e.result.programId===program.id&&e.result.workoutId===workout.id&&
      localDateKey(new Date(e.result.occurredAt))===localDateKey());
    const old=this.host.session.newSessionDraft?undefined:latest;
    const result=root.createDiv({cls:'fitness-panel fitness-training-result'});
    const resultHeading=result.createDiv({cls:'fitness-result-heading'});
    resultHeading.createEl('h3',{text:this.host.t('status')});
    const status=old?.result.status;
    const complete=status==='done'||status==='recovery';
    const indicator=resultHeading.createDiv({cls:'fitness-result-status'+(status?(complete?' is-complete':' is-deviation'):'')});
    decorativeIcon(indicator,status?(complete?'check-circle':'alert-circle'):'circle','fitness-status-icon');
    indicator.createSpan({text:status?this.host.t('recordedStatus').replace('{status}',this.host.t(status==='done'?'resultDone':status)):this.host.t('notRecorded')});
    if (this.host.session.newSessionDraft) result.createEl('p',{text:this.host.t('newRecordHint'),cls:'fitness-muted'});
    const actions=result.createDiv({cls:'fitness-result-buttons'});
    const yes=button(actions,'',async()=>{
      this.host.session.deviation=null;
      await this.host.session.saveSession(program,workout,workout.kind==='recovery'?'recovery':'done',old?.file,old?.result);
    },old && (old.result.status==='done'||old.result.status==='recovery')?'fitness-done':'');
    yes.addClass('fitness-result-button');
    decorativeIcon(yes,'check-circle','fitness-result-icon');
    yes.createSpan({text:this.host.t('done'),cls:'fitness-result-label'});
    const no=button(actions,'',()=>{
      this.host.session.deviation=old?.result.deviationType||'partial';
      this.host.session.reason=old?.result.reason||'';
      this.host.session.comment=old?.result.comment||'';
      yes.removeClass('fitness-done');
      no.addClass('fitness-deviated');
      this.drawDeviation(result,program,workout,old?.file,old?.result);
    },old && ['partial','skipped','modified'].includes(old.result.status)?'fitness-deviated':'');
    no.addClass('fitness-result-button');
    decorativeIcon(no,'alert-circle','fitness-result-icon');
    no.createSpan({text:this.host.t('deviation'),cls:'fitness-result-label'});
    if (this.host.session.deviation) this.drawDeviation(result,program,workout,old?.file,old?.result);
    if(!latest)return;
    const secondary=result.createDiv({cls:'fitness-result-secondary'});
    if(old) {
      const open=button(secondary,'',()=>this.host.app.workspace.getLeaf('tab').openFile(old.file),'fitness-text-action');
      decorativeIcon(open,'file-text');
      open.createSpan({text:this.host.t('open')});
    }
    button(secondary,this.host.t(this.host.session.newSessionDraft?'cancelNewRecord':'newRecord'),async()=>{
      this.host.session.newSessionDraft=!this.host.session.newSessionDraft;
      this.host.session.deviation=null;this.host.session.reason='';this.host.session.comment='';
      await this.host.redraw();
    },'fitness-secondary fitness-text-action');
  }
  private renderBlock(root:HTMLElement, block:Block):void {
    const details=root.createEl('details',{cls:'fitness-block '+(block.required?'fitness-required':'fitness-optional')});
    if(block.required)details.open=true;
    const summary=details.createEl('summary');
    summary.title=this.host.t(block.required?'requiredHint':'optionalHint');
    const isDefaultName=/^(main|optional|основной|дополнительный)$/i.test(block.title.trim());
    decorativeIcon(summary,block.required?'list-checks':'plus-circle','fitness-block-icon');
    const label=summary.createDiv({cls:'fitness-block-label'});
    label.createSpan({text:isDefaultName?this.host.t(block.required?'required':'optional'):block.title+' — '+this.host.t(block.required?'required':'optional')});
    const countText=this.host.t('exerciseCount').replace('{count}',String(block.exercises.length));
    summary.createSpan({text:String(block.exercises.length),cls:'fitness-block-count',attr:{'aria-label':countText,title:countText}});
    const inner=details.createDiv({cls:'fitness-block-inner'});
    for(const ex of block.exercises) {
      const row=inner.createDiv({cls:'fitness-exercise'});
      const link=row.createEl('button',{cls:'fitness-exercise-link'});
      link.title=this.host.t('exerciseHint');
      const description=link.createSpan({cls:'fitness-exercise-description'});
      description.createSpan({text:ex.name,cls:'fitness-exercise-name'});
      const prescription=describePrescription(ex);
      if(prescription)description.createSpan({text:prescription,cls:'fitness-muted'});
      decorativeIcon(link,'info','fitness-exercise-info');
      link.addEventListener('click',()=>{void openExerciseDialog(this.host.app,this.host.repo,this.host.t,ex).catch(error=>new Notice(String(error)));});
    }

  }
  private drawDeviation(parent:HTMLElement,program:TrainingProgram,workout:Workout,file?:TFile,old?:SessionResult):void {
    parent.querySelector('.fitness-deviation-form')?.remove();
    const form=parent.createDiv({cls:'fitness-deviation-form'});
    choose(form,['partial','skipped','modified'].map(v=>({value:v,label:this.host.t(v)})),this.host.session.deviation||'partial',
      value=>{this.host.session.deviation=value as 'partial'|'skipped'|'modified';}).setAttribute('aria-label',this.host.t('status'));
    const predefined=['time','fatigue','unwell','pain','equipment','changed'] as const;
    const reasons=[
      {value:'',label:this.host.t('reasonSelect')},
      ...predefined.map(code=>({value:code,label:this.host.t('reason'+code[0].toUpperCase()+code.slice(1))})),
      ...(this.host.settings().customReasons||[]).map(text=>({value:text,label:text})),
      {value:'other',label:this.host.t('reasonOther')}
    ];
    const selected=this.host.session.reason === ''?'':reasons.some(item=>item.value===this.host.session.reason)?this.host.session.reason:'other';
    const reasonWrap=form.createDiv({cls:'fitness-field'});
    reasonWrap.createEl('label',{text:this.host.t('reason')});
    const dropdown=choose(reasonWrap,reasons,selected,value=>{
      this.host.session.reason=value==='other'?'':value;
      customWrap.toggleClass('fitness-hidden',value!=='other');
      if(value==='other')customInput.focus();
    });
    dropdown.setAttribute('aria-label',this.host.t('reason'));
    const customWrap=form.createDiv({cls:'fitness-custom-reason'});
    const customInput=field(customWrap,this.host.t('reasonCustom'),selected==='other'?this.host.session.reason:'',value=>this.host.session.reason=value);
    customWrap.toggleClass('fitness-hidden',selected!=='other');
    customWrap.createEl('p',{text:this.host.t('reasonWillSave'),cls:'fitness-hint'});
    field(form,this.host.t('comment'),this.host.session.comment,value=>this.host.session.comment=value,true);
    button(form,this.host.t('save'),async()=>this.host.session.saveSession(program,workout,this.host.session.deviation||'partial',file,old),'fitness-primary');
  }

}
