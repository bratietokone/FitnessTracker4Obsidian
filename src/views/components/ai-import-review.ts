import type { ViewText } from '../../locales/view';
import { exerciseKey } from '../../domain/exercise';
import { describePrescription } from '../../domain/validation';
import { identifier, type TrainingProgram } from '../../domain/types';
import { planImport, type ImportReview, type ExerciseChoice, type ProgramChoice, type ExerciseReview } from '../../ai-exchange/review';
import { actionButton, decorativeIcon, labeledSelect } from './controls';
import { renderReportMarkdown } from './report-markdown';
import type { MediaChoices } from '../../ai-exchange/media-plan';
import { previewMediaSelection } from '../../ai-exchange/apply';
import { mediaSize, renderMediaChoice, type MediaReviewContext } from './ai-media-review';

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

export function renderAiReview(root:HTMLElement,t:ViewText,review:ImportReview,reportFolder:string|undefined,confirm:(choices:MediaChoices)=>Promise<void>,cancel:()=>void,media?:MediaReviewContext):HTMLElement{
  const panel=root.createDiv({cls:'fitness-review'});
  panel.createEl('h4',{text:t('aiReviewResult')});
  const selections=new Map<string,ExerciseChoice>();
  const mediaControls=new Map<string,{item:ExerciseReview;control:NonNullable<ReturnType<typeof renderMediaChoice>>}>();
  let program:ProgramChoice|undefined=review.program?.defaultAction?{action:'create'}:undefined;
  const copyId=identifier('program');
  const reportOnly=!!review.response.report&&!review.program&&!review.exercises.length;
  let saveReport=reportOnly&&reportFolder!==undefined;
  if(media?.prepared.images.length){
    const info=panel.createDiv({cls:'fitness-ai-media-summary'});
    decorativeIcon(info,'folder','fitness-action-icon');
    const label=info.createDiv({cls:'fitness-ai-review-label'});
    label.createSpan({text:t('aiMediaDestination'),cls:'fitness-muted'});
    label.createSpan({text:media.prepared.exerciseFolder+'/attachments'});
  }
  if(review.program){
    const p=review.program;
    const group=panel.createEl('details',{cls:'fitness-ai-review-group fitness-ai-program-review'});
    group.open=!p.defaultAction;
    const heading=group.createEl('summary',{cls:'fitness-ai-review-summary'});
    decorativeIcon(heading,'clipboard-list','fitness-action-icon');
    const labelsBox=heading.createDiv({cls:'fitness-ai-review-label'});
    labelsBox.createEl('strong',{text:p.proposed.title});
    const count=p.proposed.days.reduce((n,day)=>n+day.blocks.reduce((sum,b)=>sum+b.exercises.length,0),0);
    labelsBox.createSpan({text:t('cycleLength').replace('{count}',String(p.proposed.days.length))+' · '+t('exerciseCount').replace('{count}',String(count)),cls:'fitness-muted'});
    const content=group.createDiv({cls:'fitness-ai-review-group-body'});
    content.createEl('p',{text:'ID: '+p.proposed.id,cls:'fitness-muted'});
    if(p.existing)programSummary(content,p.existing,t,t('aiBefore'));
    programSummary(content,p.proposed,t,t('aiProposed'));
    const labels={create:t('aiCreate'),replace:t('replace'),copy:t('newCopy')};
    labeledSelect(content,t('aiProgramDecision'),[{value:'',label:t('aiChooseDecision')},...p.options.map(value=>({value,label:labels[value]}))],program?.action??'',value=>{
      program=value==='copy'?{action:'copy',id:copyId}:value==='create'||value==='replace'?{action:value}:undefined;
      refresh();
    });
  }
  if(review.exercises.length){
    const groups:{key:string;icon:string;items:ExerciseReview[];open:boolean}[]=[
      {key:'aiConflicts',icon:'alert-circle',items:[],open:true},
      {key:'aiNewCards',icon:'plus-circle',items:[],open:false},
      {key:'aiExistingCards',icon:'link',items:[],open:false},
      {key:'aiProposedUpdates',icon:'file-pen',items:[],open:false}
    ];
    for(const item of review.exercises){
      const index=!item.defaultChoice?0:item.proposal?.operation==='update'&&item.existing?3:item.defaultChoice.action==='create'?1:2;
      groups[index].items.push(item);
    }
    for(const group of groups){
      if(!group.items.length)continue;
      const details=panel.createEl('details',{cls:'fitness-ai-review-group',attr:{'data-review-group':group.key}});
      details.open=group.open;
      const summary=details.createEl('summary',{cls:'fitness-ai-review-summary'});
      decorativeIcon(summary,group.icon,'fitness-action-icon');
      summary.createSpan({text:t(group.key),cls:'fitness-ai-review-label'});
      summary.createEl('strong',{text:String(group.items.length),cls:'fitness-ai-review-count'});
      const body=details.createDiv({cls:'fitness-ai-review-group-body'});
      for(const item of group.items){
      const card=body.createDiv({cls:'fitness-ai-review-card'});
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
      if(item.options.length===1&&item.defaultChoice)select.disabled=true;
      if(media){const control=renderMediaChoice(card,t,media,item,refresh);if(control)mediaControls.set(exerciseKey(item.id),{item,control});}
      }
    }
  }
  if(review.response.report){
    const report=panel.createEl('details',{cls:'fitness-ai-review-group'});
    report.open=review.response.task==='analyze';
    const summary=report.createEl('summary',{cls:'fitness-ai-review-summary'});
    decorativeIcon(summary,'file-text','fitness-action-icon');
    summary.createSpan({text:review.response.report.title,cls:'fitness-ai-review-label'});
    const body=report.createDiv({cls:'fitness-ai-review-group-body'});
    renderReportMarkdown(body,review.response.report.body);
    const save=panel.createDiv({cls:'fitness-ai-consent fitness-ai-report-choice'});
    if(!reportOnly){
      const label=save.createEl('label',{cls:'fitness-checkbox'});
      const checkbox=label.createEl('input',{type:'checkbox',cls:'fitness-ai-save-report'});
      checkbox.disabled=reportFolder===undefined;
      label.appendText(' '+t('aiAlsoSaveReport'));
      checkbox.addEventListener('change',()=>{saveReport=checkbox.checked&&!checkbox.disabled;refresh();});
    }
    const destination=save.createDiv({cls:'fitness-ai-report-destination'});
    decorativeIcon(destination,'folder','fitness-action-icon');
    const label=destination.createDiv({cls:'fitness-ai-review-label'});
    if(reportFolder===undefined)label.createSpan({text:t('aiReportUnavailable'),cls:'fitness-muted'});
    else{
      label.createSpan({text:t('aiReportFolderLabel'),cls:'fitness-muted'});
      label.createSpan({text:reportFolder});
    }
  }
  const status=panel.createEl('p',{cls:'fitness-muted'});
  const mediaStatus=media?.prepared.images.length?panel.createEl('p',{cls:'fitness-muted fitness-ai-media-status'}):undefined;
  const choices=():MediaChoices=>{
    const mainImages=new Map<string,'keep'|'use'>();
    for(const [key,{control}] of mediaControls){const choice=control.choice();if(choice)mainImages.set(key,choice);}
    return {exercises:new Map(selections),program,saveReport,...(media?{mainImages}:{})};
  };
  const actions=panel.createDiv({cls:'fitness-row fitness-ai-review-actions'});
  const apply=actionButton(actions,t(reportOnly?'aiSaveReport':'aiApplyChanges'),'check',async()=>confirm(choices()),'fitness-primary');
  actionButton(actions,t('cancel'),'x',cancel);
  function refresh():void{
    try{
      for(const [key,{item,control}] of mediaControls){const action=(selections.get(key)??item.defaultChoice)?.action;control.refresh(action==='create'||action==='update');}
      let writes:number;
      if(media){
        const summary=previewMediaSelection(media.prepared,choices());writes=summary.writes;
        if(mediaStatus)mediaStatus.setText(t('aiMediaSelected').replace('{count}',String(summary.images)).replace('{size}',mediaSize(summary.bytes)));
      }else{
        const plan=planImport(review,choices());
        writes=plan.creates.length+plan.updates.length+(plan.program?1:0)+(plan.report?1:0);
      }
      status.setText(t('aiWriteCount').replace('{count}',String(writes)));
      status.hidden=reportOnly;
      apply.disabled=writes===0;
    }catch{
      status.setText(t('aiResolveChoices'));if(mediaStatus)mediaStatus.setText('');apply.disabled=true;
    }
  }
  refresh();
  return panel;
}
