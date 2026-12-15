import type { ViewText } from '../../locales/view';
import { exerciseKey } from '../../domain/exercise';
import { describePrescription } from '../../domain/validation';
import { identifier, type TrainingProgram } from '../../domain/types';
import { planImport, type ImportReview, type ImportChoices, type ExerciseChoice, type ProgramChoice } from '../../ai-exchange/review';
import { actionButton, labeledSelect } from './controls';

function programSummary(parent:HTMLElement,program:TrainingProgram,t:ViewText,label:string):void{
  const details=parent.createEl('details',{cls:'fitness-ai-review-detail'});
  details.createEl('summary',{text:label+' · '+program.title+' · v'+program.version});
  if(program.description)details.createEl('p',{text:program.description});
  for(const day of program.days){
    details.createEl('p',{text:day.title+' ('+day.id+')'});
    if(day.notes)details.createEl('p',{text:day.notes,cls:'fitness-muted'});
    for(const block of day.blocks){
      details.createEl('p',{text:block.title+' · '+t(block.required?'required':'optional'),cls:'fitness-muted'});
      const list=details.createEl('ul');
      for(const ex of block.exercises)list.createEl('li',{text:ex.name+' · '+describePrescription(ex)+(ex.target?' · '+JSON.stringify(ex.target):'')});
    }
  }
}
function showFields(parent:HTMLElement,label:string,value:unknown):void{
  const detail=parent.createEl('details',{cls:'fitness-ai-review-detail'});
  detail.createEl('summary',{text:label});
  detail.createEl('pre',{text:JSON.stringify(value,(_key,v)=>v===undefined?null:v,2),cls:'fitness-ai-review-text'});
}

export function renderAiReview(root:HTMLElement,t:ViewText,review:ImportReview,confirm:(choices:ImportChoices)=>Promise<void>):HTMLElement{
  const panel=root.createDiv({cls:'fitness-review'});
  panel.createEl('h4',{text:t('aiReviewResponse')});
  const selections=new Map<string,ExerciseChoice>();
  let program:ProgramChoice|undefined=review.program?.defaultAction?{action:'create'}:undefined;
  const copyId=identifier('program');
  if(review.program){
    const p=review.program;
    panel.createEl('h4',{text:p.proposed.title});
    panel.createEl('p',{text:'ID: '+p.proposed.id+' · '+t('cycleLength').replace('{count}',String(p.proposed.days.length)),cls:'fitness-muted'});
    if(p.existing)programSummary(panel,p.existing,t,t('aiBefore'));
    programSummary(panel,p.proposed,t,t('aiProposed'));
    const labels={create:t('aiCreate'),replace:t('replace'),copy:t('newCopy')};
    labeledSelect(panel,t('aiProgramDecision'),[{value:'',label:t('aiChooseDecision')},...p.options.map(value=>({value,label:labels[value]}))],program?.action??'',value=>{
      program=value==='copy'?{action:'copy',id:copyId}:value==='create'||value==='replace'?{action:value}:undefined;
      refresh();
    });
  }
  if(review.exercises.length){
    panel.createEl('h4',{text:t('exerciseCount').replace('{count}',String(review.exercises.length))});
    for(const item of review.exercises){
      const card=panel.createDiv({cls:'fitness-ai-review-card'});
      card.createEl('strong',{text:item.title});
      card.createEl('p',{text:'ID: '+item.id,cls:'fitness-muted'});
      if(item.issue){
        const issues={'missing-card':'aiMissingCard','missing-update-target':'aiMissingUpdate','possible-duplicate':'aiDuplicate','existing-id':'aiExistingId'};
        card.createEl('p',{text:t(issues[item.issue]),cls:'fitness-muted'});
      }
      if(item.incomingMatches.length)card.createEl('p',{text:t('aiIncomingMatches')+': '+item.incomingMatches.join(', '),cls:'fitness-muted'});
      if(item.existing&&item.proposal)showFields(card,t('aiBefore'),item.existing);
      if(item.proposal)showFields(card,t('aiProposed'),item.proposal.operation==='create'?item.proposal.card:item.proposal.changes);
      const optionLabel=(choice:ExerciseChoice):string=>{
        if(choice.action==='reuse'){
          const match=[...(item.existing?[item.existing]:[]),...item.matches].find(c=>exerciseKey(c.id)===exerciseKey(choice.id));
          return t('aiReuse')+': '+(match?.title??choice.id)+' ('+choice.id+')';
        }
        return t(choice.action==='create'?'exerciseCreateAndLink':choice.action==='update'?'aiAcceptUpdate':'aiSkip');
      };
      const token=(choice:ExerciseChoice)=>choice.action==='reuse'?'reuse:'+choice.id:choice.action;
      const select=labeledSelect(card,t('aiExerciseDecision'),[{value:'',label:t('aiChooseDecision')},...item.options.map(choice=>({value:token(choice),label:optionLabel(choice)}))],
        item.defaultChoice?token(item.defaultChoice):'',value=>{
          const choice=item.options.find(c=>token(c)===value);
          if(choice)selections.set(exerciseKey(item.id),choice);
          else selections.delete(exerciseKey(item.id));
          if(!choice&&item.defaultChoice)select.value=token(item.defaultChoice);
          refresh();
        });
      if(!item.options.length)select.disabled=true;
    }
  }
  if(review.response.report){
    panel.createEl('h4',{text:review.response.report.title});
    panel.createEl('pre',{text:review.response.report.body,cls:'fitness-ai-review-text'});
    panel.createEl('p',{text:t('aiReportReadOnly'),cls:'fitness-muted'});
  }
  const status=panel.createEl('p',{cls:'fitness-muted'});
  const choices=():ImportChoices=>({exercises:new Map(selections),program});
  const apply=actionButton(panel,t('aiApplyChanges'),'check',async()=>confirm(choices()),'fitness-primary');
  function refresh():void{
    try{
      const plan=planImport(review,choices());
      const writes=plan.creates.length+plan.updates.length+(plan.program?1:0);
      status.setText(t('aiWriteCount').replace('{count}',String(writes)));
      apply.disabled=writes===0;
    }catch{
      status.setText(t('aiResolveChoices'));apply.disabled=true;
    }
  }
  refresh();
  return panel;
}
