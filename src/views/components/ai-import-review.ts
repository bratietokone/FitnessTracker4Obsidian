import type { ViewText } from '../../locales/view';
import { exerciseKey } from '../../domain/exercise';
import { identifier } from '../../domain/types';
import { planImport, type ImportReview, type ExerciseChoice, type ProgramChoice, type ExerciseReview } from '../../ai-exchange/review';
import { actionButton, decorativeIcon, labeledSelect } from './controls';
import { renderReportMarkdown } from './report-markdown';
import type { MediaChoices } from '../../ai-exchange/media-plan';
import { previewMediaSelection } from '../../ai-exchange/apply';
import { renderMediaChoice, createMediaPreviewQueue, type MediaReviewContext } from './ai-media-review';
import { mediaSize } from './media-display';
import { isMainImageOnly, summarizeImportPlan } from '../../ai-exchange/review-presentation';
import { renderExerciseChanges, renderProgramChanges, technicalDetails } from './ai-review-content';

export function renderAiReview(root:HTMLElement,t:ViewText,review:ImportReview,reportFolder:string|undefined,confirm:(choices:MediaChoices)=>Promise<void>,cancel:()=>void,media?:MediaReviewContext):HTMLElement{
  const panel=root.createDiv({cls:'fitness-review'});
  panel.createEl('h4',{text:t('aiReviewResult')});
  const selections=new Map<string,ExerciseChoice>();
  const queue=createMediaPreviewQueue();
  const mediaControls=new Map<string,{item:ExerciseReview;control:NonNullable<ReturnType<typeof renderMediaChoice>>}>();
  let program:ProgramChoice|undefined=review.program?.defaultAction?{action:'create'}:undefined;
  const copyId=identifier('program');
  const reportOnly=!!review.response.report&&!review.program&&!review.exercises.length;
  let saveReport=reportOnly&&reportFolder!==undefined;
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
    renderProgramChanges(content,t,p.proposed,p.existing);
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
      details.open=group.open||group.key==='aiProposedUpdates'&&group.items.length===1;
      const summary=details.createEl('summary',{cls:'fitness-ai-review-summary'});
      decorativeIcon(summary,group.icon,'fitness-action-icon');
      summary.createSpan({text:t(group.key),cls:'fitness-ai-review-label'});
      summary.createEl('strong',{text:String(group.items.length),cls:'fitness-ai-review-count'});
      const body=details.createDiv({cls:'fitness-ai-review-group-body'});
      for(const item of group.items){
      const card=body.createDiv({cls:'fitness-ai-review-card'});
      card.createEl('strong',{text:item.title});
      const key=exerciseKey(item.id);
      const refs=media?.prepared.mediaReferences.find(ref=>exerciseKey(ref.id)===key);
      const imageOnly=isMainImageOnly(item,refs?.mainImage,!!refs?.inlineImages.length);
      if(imageOnly)card.createEl('p',{text:t('aiReviewImageOnly'),cls:'fitness-ai-change-note'});
      else if(item.proposal?.operation==='update')card.createEl('p',{text:t('aiReviewCardUpdate'),cls:'fitness-muted'});
      else if(item.proposal?.operation==='create')card.createEl('p',{text:t('aiReviewCardCreate'),cls:'fitness-muted'});
      if(item.issue){
        const issues={'missing-card':'aiMissingCard','missing-update-target':'aiMissingUpdate','possible-duplicate':'aiDuplicate','existing-id':'aiExistingId'};
        card.createEl('p',{text:t(issues[item.issue]),cls:'fitness-muted'});
      }
      if(item.incomingMatches.length)card.createEl('p',{text:t('aiIncomingMatches')+': '+item.incomingMatches.join(', '),cls:'fitness-muted'});
      if(!imageOnly)renderExerciseChanges(card,t,item,!!refs?.inlineImages.length,!!refs?.mainImage);
      const optionLabel=(choice:ExerciseChoice):string=>{
        if(choice.action==='reuse'){
          const match=[...(item.existing?[item.existing]:[]),...item.matches].find(c=>exerciseKey(c.id)===exerciseKey(choice.id));
          const ambiguous=[...(item.existing?[item.existing]:[]),...item.matches].filter(c=>c.title===match?.title).length>1;
          return t('aiReuse')+': '+(match?.title??choice.id)+(ambiguous?' ('+choice.id+')':'');
        }
        return t(choice.action==='create'?'exerciseCreateAndLink':choice.action==='update'?'aiAcceptUpdate':'aiSkip');
      };
      const token=(choice:ExerciseChoice)=>choice.action==='reuse'?'reuse:'+choice.id:choice.action;
      if(!imageOnly){
        const select=labeledSelect(card,t('aiExerciseDecision'),[{value:'',label:t('aiChooseDecision')},...item.options.map(choice=>({value:token(choice),label:optionLabel(choice)}))],
          item.defaultChoice?token(item.defaultChoice):'',value=>{
            const choice=item.options.find(c=>token(c)===value);
            if(choice)selections.set(key,choice);
            else selections.delete(key);
            if(!choice&&item.defaultChoice)select.value=token(item.defaultChoice);
            refresh();
          });
        if(!item.options.length||item.options.length===1&&item.defaultChoice)select.disabled=true;
      }
      if(media){
        const control=renderMediaChoice(card,t,media,item,decision=>{
          if(imageOnly){
            if(decision==='use')selections.set(key,{action:'update'});
            else selections.delete(key);
          }
          refresh();
        },{imageOnly,queue});
        if(control)mediaControls.set(key,{item,control});
      }
      if(imageOnly)card.createEl('p',{text:t('aiReviewOtherFieldsUnchanged'),cls:'fitness-ai-change-note'});
      technicalDetails(card,t,item.id,item.existing,item.proposal?.operation==='create'?item.proposal.card:item.proposal?.changes);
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
  const resultBox=panel.createDiv({cls:'fitness-ai-result-summary'});
  const totals=resultBox.createDiv({cls:'fitness-ai-totals',attr:{role:'status','aria-live':'polite'}});
  const status=totals.createDiv({cls:'fitness-ai-selection-status'});
  const mediaStatus=media?.prepared.images.length?totals.createDiv({cls:'fitness-ai-media-status'}):undefined;
  let destination:HTMLElement|undefined;
  if(media?.prepared.images.length){
    destination=resultBox.createDiv({cls:'fitness-ai-media-destination fitness-muted'});
    decorativeIcon(destination,'folder','fitness-action-icon');
    destination.createSpan({text:t('aiMediaDestination')+': '+media.prepared.exerciseFolder+'/attachments'});
    destination.hidden=true;
  }
  function metric(parent:HTMLElement,icon:string,label:string,value?:string):void{
    const item=parent.createSpan({cls:'fitness-ai-summary-metric'});
    decorativeIcon(item,icon,'fitness-action-icon');
    const text=item.createSpan();
    if(value===undefined){text.setText(label);return;}
    // Keep locale-defined value placement and spaces, rather than assuming
    // every translation puts a number after a colon.
    const marker='{count}',index=label.indexOf(marker);
    if(index<0){text.createEl('strong',{text:value,cls:'fitness-ai-summary-value'});return;}
    text.appendText(label.slice(0,index));
    text.createEl('strong',{text:value,cls:'fitness-ai-summary-value'});
    text.appendText(label.slice(index+marker.length));
  }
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
      const chosen=choices();
      const counts=media?previewMediaSelection(media.prepared,chosen):undefined;
      const summary=counts??summarizeImportPlan(planImport(review,chosen));
      status.empty();
      if(mediaStatus){
        mediaStatus.empty();mediaStatus.hidden=!counts?.images;
        if(counts?.images){
          metric(mediaStatus,'image',t('aiMediaSelectedShort'),String(counts.images));
          metric(mediaStatus,'hard-drive','{count}',mediaSize(counts.bytes,t));
          mediaStatus.setAttribute('title',t('aiMediaBeforeDedup'));
        }
      }
      if(destination)destination.hidden=!counts?.images;
      if(summary.writes){
        if(summary.creates)metric(status,'plus-circle',t('aiReviewNewCount'),String(summary.creates));
        if(summary.updates)metric(status,'file-pen',t('aiReviewUpdateCount'),String(summary.updates));
        if(summary.reused)metric(status,'link',t('aiReviewReuseCount'),String(summary.reused));
        if(summary.program)metric(status,'clipboard-list',t('aiReviewSaveProgram'));
        if(summary.report)metric(status,'file-text',t('aiReviewSaveReport'));
      }else metric(status,'info',t('aiReviewNoWrites'));
      resultBox.hidden=reportOnly;
      apply.disabled=summary.writes===0;
    }catch{
      resultBox.hidden=false;status.setText(t('aiResolveChoices'));if(mediaStatus){mediaStatus.empty();mediaStatus.hidden=true;}if(destination)destination.hidden=true;apply.disabled=true;
    }
  }
  refresh();
  return panel;
}
