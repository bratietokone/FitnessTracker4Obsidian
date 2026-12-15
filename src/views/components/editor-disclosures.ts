import type { ViewText } from '../../locales/view';
import type { Prescription } from '../../domain/types';
import { decorativeIcon, iconAction } from './controls';

/** View-local disclosure state. Stable draft object identities survive structural redraws. */
export class EditorDisclosures {
  private readonly states=new WeakMap<object,boolean>();
  private readonly rendered=new Map<object,HTMLDetailsElement>();
  capture():void {
    for(const [key,details] of this.rendered)this.states.set(key,details.open);
    this.rendered.clear();
  }
  expand(key:object):void{this.states.set(key,true);const details=this.rendered.get(key);if(details)details.open=true;}
  section(parent:HTMLElement,key:object,cls:string,defaultOpen:boolean):{details:HTMLDetailsElement;summary:HTMLElement;content:HTMLElement}{
    const details=parent.createEl('details',{cls:cls+' fitness-editor-disclosure'});
    details.open=this.states.get(key)??defaultOpen;
    this.rendered.set(key,details);
    const summary=details.createEl('summary',{cls:'fitness-editor-summary'});
    decorativeIcon(summary,'chevron-right','fitness-editor-chevron');
    const content=details.createDiv({cls:'fitness-editor-disclosure-content'});
    return {details,summary,content};
  }
}

/** Show only assigned values; planned load is not a measured result. */
export function prescriptionSummary(ex:Prescription,t:ViewText):string {
  const values:string[]=[];
  if(ex.sets!==undefined&&ex.reps)values.push(String(ex.sets)+' × '+ex.reps);
  else {
    if(ex.sets!==undefined)values.push(t('programSetsSummary').replace('{count}',String(ex.sets)));
    if(ex.reps)values.push(t('programRepsSummary').replace('{count}',ex.reps));
  }
  if(ex.durationMinutes!==undefined)values.push(t('programMinutesSummary').replace('{count}',String(ex.durationMinutes)));
  if(ex.weightKg!==undefined)values.push(t('programWeightSummary').replace('{count}',String(ex.weightKg)));
  if(ex.details?.trim())values.push(ex.details.trim().replace(/\s+/g,' '));
  if(ex.target!==undefined)values.push(t('programStructuredTarget'));
  return values.join(' · ')||t('programNoLoad');
}

/** A single visible title, with an explicit keyboard-accessible rename action.
 * The native summary remains the disclosure control, not the editor. */
export function editableHeading(parent:HTMLElement,summary:HTMLElement,label:string,initial:string,changed:(value:string)=>void):void {
  const title=parent.createEl('strong',{text:initial,cls:'fitness-editor-heading-title'});
  let current=initial;
  let editing=false;
  const rename=iconAction(summary,label,'pencil',()=>{
    if(editing)return;
    editing=true;
    title.hidden=true;
    rename.hidden=true;
    const input=parent.createEl('input',{type:'text',cls:'fitness-editor-heading-input',attr:{'aria-label':label}});
    input.value=current;
    let cancelled=false;
    const finish=()=>{
      if(!editing)return;
      editing=false;
      const next=input.value.trim();
      if(!cancelled&&next&&next!==current){current=next;changed(next);}
      title.setText(current);
      input.remove();
      title.hidden=false;
      rename.hidden=false;
    };
    input.addEventListener('click',event=>event.stopPropagation());
    input.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.key==='Enter'||event.key==='Escape'){
        event.preventDefault();
        cancelled=event.key==='Escape';
        finish();rename.focus({preventScroll:true});
      }
    });
    input.addEventListener('blur',finish,{once:true});
    input.focus({preventScroll:true});input.select();
  },'fitness-editor-rename');
  rename.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});
}
