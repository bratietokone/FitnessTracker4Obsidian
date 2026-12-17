import type { ViewText } from '../../locales/view';
import type { Prescription, TrainingProgram, Workout } from '../../domain/types';
import type { ExerciseReview } from '../../ai-exchange/review';
import { exerciseDifferences, programDayDifferences, sameReviewValue, type ReviewField, type ReviewValue, type DayDifference } from '../../ai-exchange/review-presentation';
import { renderReportMarkdown } from './report-markdown';

const labels:Record<ReviewField,string>={title:'name',aliases:'exerciseAliases',category:'exerciseCategory',primaryMuscles:'exercisePrimaryMuscles',secondaryMuscles:'exerciseSecondaryMuscles',equipment:'exerciseEquipment',body:'exerciseDescription'};

function value(parent:HTMLElement,t:ViewText,text:ReviewValue,markdown=false):void{
  if(text===undefined||text===''||Array.isArray(text)&&!text.length){parent.createSpan({text:t('aiReviewEmpty'),cls:'fitness-muted'});return;}
  if(Array.isArray(text)){
    const tags=parent.createDiv({cls:'fitness-ai-value-tags'});
    for(const entry of text)tags.createSpan({text:entry});
  }else if(markdown)renderReportMarkdown(parent.createDiv({cls:'fitness-ai-review-description'}),text);
  else parent.createDiv({text});
}
function pair(parent:HTMLElement,t:ViewText,before:(side:HTMLElement)=>void,after:(side:HTMLElement)=>void):void{
  const grid=parent.createDiv({cls:'fitness-ai-comparison'});
  for(const [label,render] of [['aiBefore',before],['aiProposed',after]] as const){
    const side=grid.createDiv({cls:'fitness-ai-comparison-side'});
    side.createEl('strong',{text:t(label),cls:'fitness-field-caption'});
    render(side);
  }
}
function field(parent:HTMLElement,t:ViewText,label:string,before:ReviewValue,after:ReviewValue,compare:boolean,markdown=false):void{
  const row=parent.createDiv({cls:'fitness-ai-change-field'});
  row.createEl('strong',{text:t(label),cls:'fitness-ai-change-label'});
  if(compare)pair(row,t,side=>value(side,t,before,markdown),side=>value(side,t,after,markdown));
  else value(row.createDiv({cls:'fitness-ai-new-value'}),t,after,markdown);
}

/** Raw data is optional and rendered only after an explicit disclosure.
 * No MarkdownRenderer or live external links in untrusted review content. */
export function technicalDetails(parent:HTMLElement,t:ViewText,id:string,original:unknown,proposed:unknown):void{
  const details=parent.createEl('details',{cls:'fitness-ai-technical'});
  details.createEl('summary',{text:t('aiReviewTechnical')});
  let rendered=false;
  details.addEventListener('toggle',()=>{
    if(!details.open||rendered)return;
    rendered=true;
    const body=details.createDiv({cls:'fitness-ai-technical-body'});
    body.createEl('p',{text:'ID: '+id,cls:'fitness-muted'});
    for(const [label,raw] of [['aiBefore',original],['aiProposed',proposed]] as const){
      if(raw===undefined)continue;
      body.createEl('strong',{text:t(label)});
      body.createEl('pre',{text:JSON.stringify(raw,(_key,v)=>v===undefined?null:v,2),cls:'fitness-ai-review-text'});
    }
  });
}

export function renderExerciseChanges(parent:HTMLElement,t:ViewText,item:ExerciseReview,hasInlineImages:boolean,hasMainImage:boolean):void{
  const fields=exerciseDifferences(item,hasInlineImages);
  if(fields.length){
    const box=parent.createDiv({cls:'fitness-ai-change-fields'});
    if(item.proposal?.operation==='update')box.createEl('p',{text:t('aiReviewChangedFields').replace('{count}',String(fields.length)),cls:'fitness-muted'});
    for(const change of fields)field(box,t,labels[change.field],change.before,change.after,change.compare,change.field==='body');
  }else if(item.proposal?.operation==='update'&&!hasMainImage)parent.createEl('p',{text:t('aiReviewNoTextChanges'),cls:'fitness-muted'});
}

function targetText(t:ViewText,target:Record<string,unknown>):string[]{
  const result:string[]=[];
  const range=(key:string,label:string,unit='')=>{
    const a=target[key+'_min'],b=target[key+'_max'];
    if(typeof a!=='number'&&typeof b!=='number')return;
    const number=typeof a==='number'&&typeof b==='number'&&a!==b?a+'–'+b:String(a??b);
    result.push(t(label)+': '+number+unit);
  };
  range('sets','sets');range('reps','reps');range('minutes','duration');
  range('speed_kmh','aiReviewSpeed',' km/h');
  if(Array.isArray(target.incline_deg_options)&&target.incline_deg_options.length)result.push(t('aiReviewIncline')+': '+target.incline_deg_options.join('°, ')+'°');
  if(typeof target.text==='string'&&target.text)result.push(target.text);
  return result;
}
function prescription(parent:HTMLElement,t:ViewText,ex:Prescription,changed:boolean):void{
  const row=parent.createDiv({cls:'fitness-ai-prescription'+(changed?' is-changed':'')});
  row.createEl('strong',{text:ex.name});
  const load:string[]=[];
  if(ex.sets!==undefined)load.push(t('sets')+': '+ex.sets);
  if(ex.reps!==undefined)load.push(t('reps')+': '+ex.reps);
  if(ex.durationMinutes!==undefined)load.push(t('duration')+': '+ex.durationMinutes);
  if(ex.weightKg!==undefined)load.push(t('exerciseWeightKg')+': '+ex.weightKg);
  if(load.length)row.createEl('p',{text:load.join(' · '),cls:'fitness-muted'});
  if(ex.details)row.createEl('p',{text:ex.details});
  if(ex.target){
    const target=targetText(t,ex.target);
    if(target.length)row.createEl('p',{text:t('programStructuredTarget')+': '+target.join(' · '),cls:'fitness-muted'});
  }
}
function workout(parent:HTMLElement,t:ViewText,day:Workout|undefined,index:number|undefined,other?:Workout):void{
  if(!day){parent.createSpan({text:t('aiReviewEmpty'),cls:'fitness-muted'});return;}
  parent.createEl('strong',{text:String((index??0)+1)+'. '+day.title});
  if(day.kind)parent.createEl('p',{text:t('aiReviewKind_'+day.kind),cls:'fitness-muted'});
  if(day.workday!==undefined)parent.createEl('p',{text:t(day.workday?'aiReviewWorkday':'aiReviewNonWorkday'),cls:'fitness-muted'});
  if(day.notes)renderReportMarkdown(parent,day.notes);
  if(!day.blocks.length)parent.createEl('p',{text:t('aiReviewNoBlocks'),cls:'fitness-muted'});
  for(const block of day.blocks){
    const section=parent.createDiv({cls:'fitness-ai-workout-block'});
    section.createEl('strong',{text:block.title});
    section.createEl('p',{text:t(block.required?'required':'optional'),cls:'fitness-muted'});
    const previous=other?.blocks.find(b=>b.id===block.id);
    for(const [i,ex] of block.exercises.entries()){
      const otherIndex=previous?.exercises.findIndex(e=>e.id===ex.id)??-1;
      const changed=!!other&&(otherIndex!==i||!sameReviewValue(ex,previous?.exercises[otherIndex]));
      prescription(section,t,ex,changed);
    }
  }
}
function dayDetail(parent:HTMLElement,t:ViewText,day:DayDifference,compare:boolean):void{
  const details=parent.createEl('details',{cls:'fitness-ai-day-review'});
  const summary=details.createEl('summary',{cls:'fitness-ai-review-summary'});
  const title=day.after?.title??day.before?.title??'';
  summary.createSpan({text:String((day.afterIndex??day.beforeIndex??0)+1)+'. '+title,cls:'fitness-ai-review-label'});
  if(compare)summary.createSpan({text:t('aiReviewDay_'+day.kind),cls:'fitness-ai-day-state'});
  let rendered=false;
  details.addEventListener('toggle',()=>{
    if(!details.open||rendered)return;
    rendered=true;
    const content=details.createDiv({cls:'fitness-ai-day-content'});
    if(compare)pair(content,t,side=>workout(side,t,day.before,day.beforeIndex,day.after),side=>workout(side,t,day.after,day.afterIndex,day.before));
    else workout(content,t,day.after,day.afterIndex);
  });
}
export function renderProgramChanges(parent:HTMLElement,t:ViewText,proposed:TrainingProgram,existing?:TrainingProgram):void{
  if(existing){
    if(existing.title!==proposed.title)field(parent,t,'programTitle',existing.title,proposed.title,true);
    if(!sameReviewValue(existing.description,proposed.description))field(parent,t,'description',existing.description,proposed.description,true,true);
    parent.createEl('p',{text:t('aiReviewCycleComparison').replace('{before}',String(existing.days.length)).replace('{after}',String(proposed.days.length)),cls:'fitness-muted'});
  }else if(proposed.description)field(parent,t,'description',undefined,proposed.description,false,true);
  const days=programDayDifferences(proposed,existing);
  const changed=days.filter(day=>day.kind!=='unchanged');
  const unchanged=days.filter(day=>day.kind==='unchanged');
  if(existing)parent.createEl('p',{text:t('aiReviewDaysChanged').replace('{count}',String(changed.length)),cls:'fitness-muted'});
  for(const day of changed)dayDetail(parent,t,day,!!existing);
  if(unchanged.length){
    const details=parent.createEl('details',{cls:'fitness-ai-unchanged-days'});
    details.createEl('summary',{text:t('aiReviewUnchangedDays').replace('{count}',String(unchanged.length))});
    for(const day of unchanged)dayDetail(details,t,day,true);
  }
  parent.createEl('p',{text:t('aiReviewVersionHint'),cls:'fitness-muted'});
  technicalDetails(parent,t,proposed.id,existing,proposed);
}
