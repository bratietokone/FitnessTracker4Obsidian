import { ItemView, Notice, WorkspaceLeaf } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import {validateSettings, type TrackerSettings} from '../settings';
import {isValidVaultFolder} from '../storage/paths';
import { TrainingRepository } from '../storage/repository';
import { createId, localDate, type AiProfile, type Exercise, type Outcome, type Program, type SessionResult, type Target, type Workout, type WorkoutBlock } from '../domain';
import { EMPTY_PROFILE } from '../domain';
import { parseProgram } from '../codec';
import { aiRequestPreview, makeAiPacket, profileDocument, readProfile, sampleProgram } from '../ai/packets';
import { zipMarkdownFiles } from '../ai/zip';
import { resolveLocale, type UiLocale } from '../locales';
import { ui, type UiKey } from '../ui-text';

export const TRACKER_VIEW = 'fitness-tracker-main-view';
type Page = 'training' | 'programs' | 'progress' | 'ai' | 'profile' | 'settings';
type Editor = HTMLInputElement | HTMLTextAreaElement;
function cloneProgram(p:Program):Program{return JSON.parse(JSON.stringify(p)) as Program;}
function formatTarget(t:Target):string{
  switch(t.type){
    case 'reps':return String(t.sets_min)+(t.sets_min===t.sets_max?'':'–'+t.sets_max)+' × '+String(t.reps_min)+(t.reps_min===t.reps_max?'':'–'+t.reps_max);
    case 'duration':return String(t.minutes_min)+(t.minutes_min===t.minutes_max?'':'–'+t.minutes_max)+' min';
    case 'cardio':return String(t.minutes_min)+'–'+String(t.minutes_max)+' min · '+(t.speed_kmh_min===undefined?'':t.speed_kmh_min+'–'+t.speed_kmh_max+' km/h · ')+(t.incline_deg_options?.join(', ')??'?')+'°';
    case 'instruction':return t.text??'';
  }
}
export class TrackerView extends ItemView {
  private readonly store:TrainingRepository;
  private page:Page='training';
  private chosenProgramId='';
  private chosenDay=0;
  private chosenDate=localDate();
  private session?:SessionResult;
  private forceNewSession=false;
  private deviationOpen=false;
  private deviationOutcome:Outcome='partial';
  private deviationReason='';
  private deviationComment='';
  private draft?:Program;
  private importText='';
  private previewProgram?:Program;
  private importError='';
  private importCopy=false;
  private aiMode:'new'|'update'='new';
  private aiLocale:'auto'|UiLocale='auto';
  private includeProfile=false;
  private includeHealth=false;
  private aiRequestEdit='';
  private profile:AiProfile={...EMPTY_PROFILE};
  private settingsDraft?:TrackerSettings;
  private progressExpanded=false;
  private resultLimit=14;
  private programList:Program[]=[];
  private selected?:Program;
  private list:SessionResult[]=[];

  constructor(leaf:WorkspaceLeaf,private readonly tracker:FitnessTrackerPlugin){
    super(leaf);
    this.store=new TrainingRepository(this.app,()=>this.tracker.settings);
  }
  getViewType():string{return TRACKER_VIEW;}
  getDisplayText():string{return 'Fitness Tracker';}
  getIcon():string{return 'dumbbell';}
  async onOpen():Promise<void>{
    this.profile=readProfile(await this.store.loadProfile());
    await this.render();
  }
  async onClose():Promise<void>{this.contentEl.empty();}
  private get locale():UiLocale{return resolveLocale(this.tracker.settings.language,this.tracker.getAppLanguage());}
  private text(key:UiKey):string{return ui(this.locale,key);}
  private async action(fn:()=>Promise<void>):Promise<void>{
    try{await fn();}
    catch(e){new Notice(this.text('error')+': '+(e instanceof Error?e.message:String(e)),8000);}
  }
  private div(parent:HTMLElement,cls='',text?:string):HTMLDivElement{
    return parent.createDiv({cls,text});
  }
  private heading(parent:HTMLElement,text:string):void{parent.createEl('h3',{text});}
  private button(parent:HTMLElement,text:string,click:()=>void,cls='ft-button'):HTMLButtonElement{
    const b=parent.createEl('button',{text,cls});
    b.type='button';b.addEventListener('click',click);return b;
  }
  private control(parent:HTMLElement,label:string,value:string,onValue:(value:string)=>void,textarea=false):Editor{
    const wrap=this.div(parent,'ft-field');
    wrap.createEl('label',{text:label});
    const input=textarea ? wrap.createEl('textarea') : wrap.createEl('input');
    input.value=value;
    if(textarea)(input as HTMLTextAreaElement).rows=3;
    input.addEventListener('input',()=>onValue(input.value));
    return input;
  }
  private select(parent:HTMLElement,label:string,options:Array<[string,string]>,value:string,onValue:(value:string)=>void):HTMLSelectElement{
    const wrap=this.div(parent,'ft-field');
    if(label)wrap.createEl('label',{text:label});
    const el=wrap.createEl('select');
    for(const [val,title] of options){const option=el.createEl('option',{text:title});option.value=val;}
    el.value=value;el.addEventListener('change',()=>onValue(el.value));
    return el;
  }
  private checkbox(parent:HTMLElement,label:string,checked:boolean,onChange:(value:boolean)=>void):HTMLInputElement{
    const wrap=this.div(parent,'ft-check');
    const input=wrap.createEl('input');input.type='checkbox';input.checked=checked;
    wrap.createEl('span',{text:label});
    input.addEventListener('change',()=>onChange(input.checked));return input;
  }
  private note(parent:HTMLElement,text:string):void{this.div(parent,'ft-note',text);}
  private panel(parent:HTMLElement,cls=''):HTMLDivElement{return this.div(parent,'ft-panel '+cls);}
  private async refreshData():Promise<void>{
    this.programList=await this.store.newestPrograms();
    if(!this.chosenProgramId)this.chosenProgramId=this.tracker.settings.activeProgramId;
    this.selected=this.programList.find(x=>x.program_id===this.chosenProgramId)??this.programList[0];
    if(this.selected){
      this.chosenProgramId=this.selected.program_id;
      if(this.chosenDay>=this.selected.workouts.length)this.chosenDay=0;
    }
    this.list=await this.store.listResults();
    const w=this.selected?.workouts[this.chosenDay];
    if(w && !this.forceNewSession){
      this.session=this.list.find(s=>s.date===this.chosenDate&&s.program_id===this.selected?.program_id&&s.program_version===this.selected?.version&&s.workout_id===w.workout_id);
    }
    if(!w||this.forceNewSession)this.session=undefined;
  }
  async render():Promise<void>{
    await this.refreshData();
    const root=this.contentEl;
    root.empty();
    root.addClass('ft-host');
    const shell=this.div(root,'ft-shell');
    const top=this.div(shell,'ft-header');
    top.createEl('h2',{text:this.text('title')});
    const nav=this.div(shell,'ft-tabs');
    const tabs:Page[]=['training','programs','progress','ai','profile','settings'];
    for(const tab of tabs){
      this.button(nav,this.text(tab),()=>{this.page=tab;void this.render();},'ft-tab'+(this.page===tab?' is-active':''));
    }
    const main=this.div(shell,'ft-content');
    try{
      if(this.page==='training')this.renderTraining(main);
      if(this.page==='programs')this.renderPrograms(main);
      if(this.page==='progress')this.renderProgress(main);
      if(this.page==='ai')this.renderAi(main);
      if(this.page==='profile')this.renderProfile(main);
      if(this.page==='settings')this.renderSettings(main);
    }catch(e){this.note(main,this.text('error')+': '+String(e));}
  }
  private switchProgram(id:string):void{
    this.chosenProgramId=id;this.chosenDay=0;this.forceNewSession=false;
    this.tracker.settings.activeProgramId=id;
    void this.tracker.saveSettings();
    void this.render();
  }
  private current():Workout|undefined{return this.selected?.workouts[this.chosenDay];}
  private selectors(parent:HTMLElement):void{
    if(!this.selected)return;
    this.select(parent,this.text('activeProgram'),this.programList.map(p=>[p.program_id,p.name]),this.chosenProgramId,(v)=>this.switchProgram(v));
    this.select(parent,this.text('chooseDay'),this.selected.workouts.map((w,i)=>[String(i),String(i+1)+'. '+w.name]),String(this.chosenDay),(v)=>{
      this.chosenDay=Number(v);this.forceNewSession=false;this.deviationOpen=false;void this.render();
    });
  }
  private async openExercise(ex:Exercise):Promise<void>{
    await this.action(async()=>{
      let file=this.store.findExerciseCard(ex.exercise_id);
      if(!file){
        if(!window.confirm(this.text('missingCard')))return;
        file=await this.store.saveExerciseCard(ex.exercise_id,ex.name);
      }
      await this.app.workspace.getLeaf(false).openFile(file);
    });
  }
  private blockCard(parent:HTMLElement,block:WorkoutBlock):void{
    const details=parent.createEl('details',{cls:'ft-block'+(block.required?' ft-required':' ft-optional')});
    details.open=block.required;
    const summary=details.createEl('summary',{text:block.name});
    summary.createSpan({cls:'ft-pill',text:this.text(block.required?'main':'optional')});
    const body=this.div(details,'ft-block-body');
    this.note(body,this.text(block.required?'requiredHint':'optionalHint'));
    for(const ex of block.exercises){
      const row=this.div(body,'ft-exercise');
      const link=this.button(row,'ⓘ '+ex.name,()=>{void this.openExercise(ex);},'ft-exercise-link');
      link.setAttribute('aria-label',this.text('instructionHint')+': '+ex.name);
      row.createSpan({cls:'ft-target',text:formatTarget(ex.target)});
    }
    this.note(body,this.text('instructionHint'));
  }
  private async markDone():Promise<void>{
    const p=this.selected,w=this.current();if(!p||!w)return;
    await this.action(async()=>{
      const base:SessionResult=this.session??{
        session_id:createId('session'),date:this.chosenDate,created_at:new Date().toISOString(),
        program_id:p.program_id,program_version:p.version,workout_id:w.workout_id,workout_name:w.name,
        status:'done',planned_snapshot:cloneProgram({...p,workouts:[w]}).workouts[0]
      };
      this.session=await this.store.saveResult({...base,status:'done',reason:'',comment:''});
      this.forceNewSession=false;this.deviationOpen=false;
      new Notice(this.text('saved'));await this.render();
    });
  }
  private async markDeviation():Promise<void>{
    const p=this.selected,w=this.current();if(!p||!w)return;
    await this.action(async()=>{
      const base:SessionResult=this.session??{
        session_id:createId('session'),date:this.chosenDate,created_at:new Date().toISOString(),
        program_id:p.program_id,program_version:p.version,workout_id:w.workout_id,workout_name:w.name,
        status:this.deviationOutcome,planned_snapshot:cloneProgram({...p,workouts:[w]}).workouts[0]
      };
      this.session=await this.store.saveResult({...base,status:this.deviationOutcome,reason:this.deviationReason,comment:this.deviationComment});
      this.forceNewSession=false;this.deviationOpen=false;new Notice(this.text('saved'));await this.render();
    });
  }
  private renderTraining(parent:HTMLElement):void{
    this.heading(parent,this.text('training'));
    if(!this.selected){
      this.note(parent,this.text('noProgram'));
      this.button(parent,this.text('createProgram'),()=>{this.page='programs';this.newDraft();void this.render();});
      return;
    }
    const head=this.panel(parent);
    this.selectors(head);
    const date=this.control(head,this.text('date'),this.chosenDate,(v)=>{this.chosenDate=v;});
    date.setAttribute('type','date');
    date.addEventListener('change',()=>{this.forceNewSession=false;this.deviationOpen=false;void this.render();});
    const w=this.current();if(!w)return;
    const card=this.panel(parent);
    card.createEl('h3',{text:w.name});
    this.note(card,w.workday===true?this.text('workday'):w.workday===false?this.text('restday'):w.kind);
    if(w.notes)this.note(card,w.notes);
    for(const block of w.blocks)this.blockCard(card,block);
    if(!w.blocks.length)this.note(card,this.text('planned')+': '+w.kind);
    const outcome=this.panel(parent);
    outcome.createEl('h3',{text:this.text('status')});
    const buttons=this.div(outcome,'ft-result-buttons');
    const doneSelected=!this.deviationOpen&&this.session?.status==='done';
    const notSelected=!this.deviationOpen&&this.session&&this.session.status!=='done';
    this.button(buttons,'✓  '+this.text('done'),()=>{void this.markDone();},'ft-result'+(doneSelected?' is-done':''));
    this.button(buttons,'!  '+this.text('deviated'),()=>{
      this.deviationOpen=true;
      if(this.session?.status&&this.session.status!=='done'){this.deviationOutcome=this.session.status;this.deviationReason=this.session.reason??'';this.deviationComment=this.session.comment??'';}
      void this.render();
    },'ft-result'+(notSelected||this.deviationOpen?' is-deviation':''));
    if(this.deviationOpen){
      const details=this.div(outcome,'ft-deviation-fields');
      this.select(details,this.text('outcome'),[['partial',this.text('partial')],['skipped',this.text('skipped')],['modified',this.text('modified')]],this.deviationOutcome,(v)=>{this.deviationOutcome=v as Outcome;});
      this.control(details,this.text('reason'),this.deviationReason,v=>{this.deviationReason=v;});
      this.control(details,this.text('comment'),this.deviationComment,v=>{this.deviationComment=v;},true);
      this.button(details,this.text('saveResult'),()=>{void this.markDeviation();},'ft-button ft-primary');
      this.button(details,this.text('cancel'),()=>{this.deviationOpen=false;void this.render();});
    }
    if(this.session)this.note(outcome,this.text('saved')+' · '+this.session.status+' · '+this.session.date);
    else this.note(outcome,this.text('noSession'));
    this.button(outcome,this.text('newSession'),()=>{this.forceNewSession=true;this.session=undefined;this.deviationOpen=false;void this.render();},'ft-button ft-quiet');
    this.note(parent,this.text('storedInfo'));
  }
  private newDraft():void{
    const program=sampleProgram(this.locale);
    program.program_id=createId('program');program.version=1;
    program.name=this.text('createProgram');
    this.draft=program;
  }
  private editExisting(program:Program):void{
    this.draft=cloneProgram(program);this.draft.version=program.version+1;
    void this.render();
  }
  private editorNumber(parent:HTMLElement,name:string,value:number|undefined,change:(n:number)=>void):void{
    const field=this.control(parent,name,String(value??''),v=>{const n=Number(v);if(Number.isFinite(n))change(n);});
    field.setAttribute('type','number');field.setAttribute('min','0');
  }
  private renderTarget(parent:HTMLElement,target:Target):void{
    this.select(parent,this.text('targetType'),[['reps','reps'],['duration','duration'],['cardio','cardio'],['instruction','instruction']],target.type,(value)=>{
      for(const key of Object.keys(target))delete (target as unknown as Record<string,unknown>)[key];
      Object.assign(target,value==='reps'?{type:'reps',sets_min:2,sets_max:2,reps_min:8,reps_max:12}:value==='instruction'?{type:'instruction',text:'Training instruction'}:{type:value,minutes_min:10,minutes_max:15});
      void this.render();
    });
    const range=(title:string,minKey:keyof Target,maxKey:keyof Target)=>{
      const wrap=this.div(parent,'ft-field-row');
      this.editorNumber(wrap,title+' min',target[minKey] as number|undefined,n=>{(target as unknown as Record<string,unknown>)[minKey]=n;});
      this.editorNumber(wrap,title+' max',target[maxKey] as number|undefined,n=>{(target as unknown as Record<string,unknown>)[maxKey]=n;});
    };
    if(target.type==='reps'){range(this.text('sets'),'sets_min','sets_max');range(this.text('reps'),'reps_min','reps_max');}
    if(target.type==='duration'||target.type==='cardio')range(this.text('minutes'),'minutes_min','minutes_max');
    if(target.type==='cardio'){
      range(this.text('speed'),'speed_kmh_min','speed_kmh_max');
      this.control(parent,this.text('incline'),(target.incline_deg_options??[]).join(', '),v=>{target.incline_deg_options=v.split(',').map(s=>Number(s.trim())).filter(n=>Number.isFinite(n));});
    }
    if(target.type==='instruction')this.control(parent,this.text('instruction'),target.text??'',v=>{target.text=v;},true);
  }
  private renderDraft(parent:HTMLElement):void{
    const p=this.draft;if(!p)return;
    const wrap=this.panel(parent);
    this.heading(wrap,this.text('editProgram'));
    this.control(wrap,this.text('programName'),p.name,v=>{p.name=v;});
    this.note(wrap,this.text('programId')+': '+p.program_id+' · '+this.text('revision')+' '+p.version);
    for(const w of [...p.workouts]){
      const day=this.div(wrap,'ft-editor-day');
      this.control(day,this.text('workoutName'),w.name,v=>{w.name=v;});
      this.select(day,this.text('kind'),[['strength','strength'],['cardio','cardio'],['mixed','mixed'],['recovery','recovery'],['other','other']],w.kind,v=>{w.kind=v as Workout['kind'];});
      this.control(day,this.text('description'),w.notes??'',v=>{w.notes=v;},true);
      this.button(day,this.text('removeDay'),()=>{if(!window.confirm(this.text('confirmDelete')))return;p.workouts=p.workouts.filter(x=>x!==w);void this.render();},'ft-button ft-small');
      for(const b of [...w.blocks]){
        const block=this.div(day,'ft-editor-block');
        this.control(block,this.text('blockName'),b.name,v=>{b.name=v;});
        this.checkbox(block,this.text('required'),b.required,v=>{b.required=v;});
        this.button(block,this.text('removeBlock'),()=>{if(!window.confirm(this.text('confirmDelete')))return;w.blocks=w.blocks.filter(x=>x!==b);void this.render();},'ft-button ft-small');
        for(const ex of [...b.exercises]){
          const exWrap=this.div(block,'ft-editor-exercise');
          this.control(exWrap,this.text('exerciseName'),ex.name,v=>{ex.name=v;});
          this.control(exWrap,this.text('exerciseId'),ex.exercise_id,v=>{ex.exercise_id=v;});
          this.renderTarget(exWrap,ex.target);
          this.button(exWrap,this.text('removeExercise'),()=>{b.exercises=b.exercises.filter(x=>x!==ex);void this.render();},'ft-button ft-small');
        }
        this.button(block,'+ '+this.text('addExercise'),()=>{
          b.exercises.push({item_id:createId('item'),exercise_id:createId('exercise'),name:this.text('exerciseName'),target:{type:'reps',sets_min:2,sets_max:2,reps_min:8,reps_max:12}});
          void this.render();
        },'ft-button ft-small');
      }
      this.button(day,'+ '+this.text('addBlock'),()=>{
        w.blocks.push({id:createId('block'),name:this.text('blockName'),required:false,exercises:[]});void this.render();
      },'ft-button ft-small');
    }
    this.button(wrap,'+ '+this.text('addDay'),()=>{
      p.workouts.push({workout_id:createId('day'),name:this.text('workoutName'),kind:'recovery',blocks:[]});void this.render();
    });
    const commands=this.div(wrap,'ft-actions');
    this.button(commands,this.text('saveProgram'),()=>{void this.action(async()=>{
      await this.store.storeProgram(p);
      this.chosenProgramId=p.program_id;this.tracker.settings.activeProgramId=p.program_id;
      await this.tracker.saveSettings();
      this.draft=undefined;new Notice(this.text('saved'));await this.render();
    });},'ft-button ft-primary');
    this.button(commands,this.text('cancel'),()=>{this.draft=undefined;void this.render();});
  }
  private renderPrograms(parent:HTMLElement):void{
    this.heading(parent,this.text('programs'));
    const bar=this.div(parent,'ft-actions');
    this.button(bar,'+ '+this.text('createProgram'),()=>{this.newDraft();void this.render();},'ft-button ft-primary');
    this.button(bar,this.text('export'),()=>{this.page='ai';this.aiMode='new';void this.render();});
    this.button(bar,this.text('import'),()=>{this.page='ai';void this.render();});
    for(const p of this.programList){
      const c=this.panel(parent);
      c.createEl('h3',{text:p.name});
      this.note(c,this.text('programId')+': '+p.program_id+' · v'+p.version+' · '+p.workouts.length+' '+this.text('day'));
      const actions=this.div(c,'ft-actions');
      this.button(actions,this.text('activeProgram')+(this.selected?.program_id===p.program_id?' ✓':''),()=>this.switchProgram(p.program_id),'ft-button ft-small');
      this.button(actions,this.text('startEditing'),()=>this.editExisting(p),'ft-button ft-small');
      this.button(actions,this.text('training'),()=>{this.switchProgram(p.program_id);this.page='training';void this.render();},'ft-button ft-small');
    }
    if(!this.programList.length)this.note(parent,this.text('noProgram'));
    if(this.draft)this.renderDraft(parent);
  }
  private renderProgress(parent:HTMLElement):void{
    this.heading(parent,this.text('progress'));
    const only=this.selected?this.list.filter(s=>s.program_id===this.selected?.program_id):this.list;
    const stats=this.panel(parent);
    this.heading(stats,this.text('stats'));
    const cards=this.div(stats,'ft-stats');
    for(const [key,status] of [['doneCount','done'],['partialCount','partial'],['skipCount','skipped'],['modifiedCount','modified']] as const){
      const box=this.div(cards,'ft-stat');
      box.createEl('strong',{text:String(only.filter(x=>x.status===status).length)});
      box.createSpan({text:this.text(key)});
    }
    this.note(stats,this.text('chartHint'));
    const details=parent.createEl('details',{cls:'ft-panel ft-history'});
    details.open=this.progressExpanded;
    details.addEventListener('toggle',()=>{this.progressExpanded=details.open;});
    const summary=details.createEl('summary',{text:this.text('journal')+' ('+only.length+')'});
    if(only.length)summary.createSpan({text:' · '+this.text('lastRecord')+': '+only[0].date,cls:'ft-note-inline'});
    const content=this.div(details,'ft-history-body');
    if(!only.length)this.note(content,this.text('noResults'));
    else{
      for(const s of only.slice(0,this.resultLimit)){
        const row=this.div(content,'ft-history-row');
        const btn=this.button(row,s.date+' — '+s.workout_name,()=>{
          if(s.path)void this.app.workspace.openLinkText(s.path,'',false);
        },'ft-history-link');
        btn.setAttribute('aria-label',this.text('openNote')+': '+s.workout_name);
        row.createSpan({text:s.status,cls:'ft-pill'});
      }
      if(only.length>this.resultLimit)this.button(content,this.text('showMore'),()=>{this.resultLimit+=14;void this.render();});
    }
    this.button(parent,this.text('openBases'),()=>{void this.createBasesJournal();},'ft-button');
  }
  private async createBasesJournal():Promise<void>{
    await this.action(async()=>{
      const path=this.tracker.settings.resultsFolder+'/training-history.base';
      const existing=this.app.vault.getAbstractFileByPath(path);
      if(existing){await this.app.workspace.openLinkText(path,'',false);return;}
      // Always use metadata filters; do not pull unrelated Markdown files.
      const prefix=this.tracker.settings.resultsFolder;
      const body='filters:\n  and:\n    - file.path.startsWith("'+prefix.replace(/"/g,'')+'/")\n    - ft_type == "workout_result"\nviews:\n  - type: table\n    name: Training history\n    order:\n      - file.name\n      - date\n      - workout_name\n      - status\n      - program_id\n';
      const parent=path.slice(0,path.lastIndexOf('/'));
      if(!isValidVaultFolder(parent)||parent===this.app.vault.configDir||parent.startsWith(this.app.vault.configDir+'/'))throw new Error('Unsafe Base path');
      if(!this.app.vault.getAbstractFileByPath(parent)){
        let step='';
        for(const segment of parent.split('/')){
          step=step?step+'/'+segment:segment;
          if(!this.app.vault.getAbstractFileByPath(step))await this.app.vault.createFolder(step);
        }
      }
      await this.app.vault.create(path,body);
      await this.app.workspace.openLinkText(path,'',false);
    });
  }
  private renderProfile(parent:HTMLElement):void{
    this.heading(parent,this.text('profile'));
    const box=this.panel(parent);
    for(const key of ['goal','experience','equipment','schedule','preferences','health'] as const){
      this.control(box,this.text(key),this.profile[key],v=>{this.profile[key]=v;},true);
    }
    this.note(box,this.text('privacy')+' '+this.text('healthPrivacy'));
    this.button(box,this.text('saveProfile'),()=>{void this.action(async()=>{
      await this.store.saveProfile(profileDocument(this.profile));
      new Notice(this.text('saved')); 
    });},'ft-button ft-primary');
  }
  private renderSettings(parent:HTMLElement):void{
    this.heading(parent,this.text('settings'));
    const box=this.panel(parent);
    if(!this.settingsDraft)this.settingsDraft={...this.tracker.settings};
    const draft=this.settingsDraft;
    this.select(box,this.text('language'),[['auto',this.text('autoLanguage')],['en','English'],['es','Español'],['ru','Русский'],['zh-CN','简体中文']],draft.language,v=>{draft.language=v as typeof draft.language;});
    for(const [key,label] of [['programsFolder','programsFolder'],['resultsFolder','resultsFolder'],['exercisesFolder','exercisesFolder'],['aiExportFolder','aiFolder'],['profileFile','profileFile']] as const){
      this.control(box,this.text(label),draft[key],v=>{draft[key]=v;});
    }
    this.note(box,this.text('pathHint'));
    this.button(box,this.text('saveSettings'),()=>{void this.action(async()=>{
      validateSettings(draft);
      this.tracker.settings={...draft};
      await this.tracker.saveSettings();
      this.settingsDraft=undefined;
      new Notice(this.text('savedSettings'));await this.render();
    });},'ft-button ft-primary');
  }
  private renderAi(parent:HTMLElement):void{
    this.heading(parent,this.text('ai'));
    const exportBox=this.panel(parent);
    this.heading(exportBox,this.text('export'));
    this.select(exportBox,this.text('aiMode'),[['new',this.text('aiNew')],['update',this.text('aiUpdate')]],this.aiMode,v=>{this.aiMode=v as 'new'|'update';this.aiRequestEdit='';void this.render();});
    this.select(exportBox,this.text('aiLanguage'),[['auto',this.text('autoLanguage')],['en','English'],['es','Español'],['ru','Русский'],['zh-CN','简体中文']],this.aiLocale,v=>{this.aiLocale=v as 'auto'|UiLocale;this.aiRequestEdit='';void this.render();});
    this.checkbox(exportBox,this.text('aiConsent'),this.includeProfile,v=>{this.includeProfile=v;this.aiRequestEdit='';void this.render();});
    if(this.includeProfile)this.checkbox(exportBox,this.text('healthConsent'),this.includeHealth,v=>{this.includeHealth=v;this.aiRequestEdit='';void this.render();});
    const locale=this.aiLocale==='auto'?this.locale:this.aiLocale;
    const existing=this.aiMode==='update'?this.selected:undefined;
    if(this.aiMode==='update'&&!existing)this.note(exportBox,this.text('noCurrent'));
    const request=aiRequestPreview(locale,this.profile,this.includeProfile,this.includeProfile&&this.includeHealth,existing);
    this.control(exportBox,this.text('preview'),this.aiRequestEdit||request,v=>{this.aiRequestEdit=v;},true);
    const buttons=this.div(exportBox,'ft-actions');
    this.button(buttons,this.text('exportZip'),()=>{void this.action(async()=>{
      if(this.aiMode==='update'&&!existing)throw new Error(this.text('noCurrent'));
      const files=makeAiPacket(locale,this.profile,this.includeProfile,this.includeProfile&&this.includeHealth,existing,this.aiRequestEdit||request);
      const zip=zipMarkdownFiles(files);
      const path=this.tracker.settings.aiExportFolder+'/ai-package-'+createId('export')+'.zip';
      await this.store.saveAiBinary(path,zip);
      this.includeHealth=false;
      this.aiRequestEdit='';
      new Notice(this.text('exportNotice')+' '+path,8000);
      await this.render();
    });},'ft-button ft-primary');
    this.button(buttons,this.text('copyRequest'),()=>{void this.action(async()=>{
      const files=makeAiPacket(locale,this.profile,this.includeProfile,this.includeProfile&&this.includeHealth,existing,this.aiRequestEdit||request);
      const combined=Object.entries(files).map(([name,body])=>'# FILE: '+name+'\n\n'+body).join('\n\n---\n\n');
      await navigator.clipboard.writeText(combined);
      this.includeHealth=false;this.aiRequestEdit='';await this.render();
    });});
    this.note(exportBox,this.text('healthPrivacy'));
    const importBox=this.panel(parent);
    this.heading(importBox,this.text('import'));
    this.note(importBox,this.text('importWarning'));
    this.control(importBox,this.text('importText'),this.importText,v=>{this.importText=v;},true);
    const fileWrap=this.div(importBox,'ft-field');
    fileWrap.createEl('label',{text:this.text('importFile')});
    const fileInput=fileWrap.createEl('input');fileInput.type='file';fileInput.accept='.md,text/markdown';
    fileInput.addEventListener('change',()=>{void this.action(async()=>{
      const file=fileInput.files?.item(0);if(!file)return;
      if(file.size>1024*1024)throw new Error('Program exceeds 1 MiB');
      this.importText=await file.text();
      this.previewProgram=undefined;this.importError='';await this.render();
    });});
    this.button(importBox,this.text('validate'),()=>{
      try{this.previewProgram=parseProgram(this.importText);this.importError='';}
      catch(e){this.previewProgram=undefined;this.importError=String(e);}
      void this.render();
    },'ft-button ft-primary');
    if(this.importError)this.note(importBox,this.text('aiError')+': '+this.importError);
    if(this.previewProgram)this.renderImportReview(importBox,this.previewProgram);
  }
  private renderImportReview(parent:HTMLElement,program:Program):void{
    const box=this.div(parent,'ft-import-review');
    box.createEl('h4',{text:program.name});
    this.note(box,this.text('programId')+': '+program.program_id+' · v'+program.version+' · '+program.workouts.length+' '+this.text('day'));
    for(const w of program.workouts){
      this.div(box,'ft-note',w.name+' · '+w.blocks.length+' blocks · '+w.blocks.reduce((n,b)=>n+b.exercises.length,0)+' exercises');
    }
    const existing=this.programList.find(x=>x.program_id===program.program_id);
    if(existing){
      this.note(box,this.text('compare')+': '+existing.workouts.length+' → '+program.workouts.length+' days; v'+existing.version+' → v'+(existing.version+1));
      this.checkbox(box,this.text('copyProgram'),this.importCopy,v=>{this.importCopy=v;});
    }
    this.button(box,this.text('importProgram'),()=>{void this.action(async()=>{
      const p=cloneProgram(program);
      if(existing&&!this.importCopy)p.version=existing.version+1;
      if(this.importCopy)p.program_id=createId('program');
      if(this.importCopy)p.version=1;
      await this.store.storeProgram(p);
      this.chosenProgramId=p.program_id;this.tracker.settings.activeProgramId=p.program_id;
      await this.tracker.saveSettings();
      this.previewProgram=undefined;this.importText='';this.importCopy=false;this.page='programs';
      new Notice(this.text('saved'));await this.render();
    });},'ft-button ft-primary');
  }
}
