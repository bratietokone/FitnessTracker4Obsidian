import { App, Scope } from 'obsidian';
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

/** A temporary child scope intercepts Escape before the modal's close handler.
 * Only one rename can be active, and every exit releases the scope. */
export class HeadingRenameSession {
  private active?:()=>void;
  constructor(private readonly app:App,private readonly parent:Scope){}
  cancel():void{this.active?.();}
  begin(finish:(cancelled:boolean,restoreFocus:boolean)=>void):()=>void {
    this.cancel();
    const scope=new Scope(this.parent);
    let released=false;
    const cancel=()=>finish(true,false);
    const release=()=>{
      if(released)return;
      released=true;
      if(this.active===cancel)this.active=undefined;
      this.app.keymap.popScope(scope);
    };
    this.active=cancel;
    scope.register([], 'Escape',event=>{
      event.preventDefault();event.stopPropagation();
      finish(true,true);return false;
    });
    scope.register([], 'Enter',event=>{
      if(event.isComposing)return;
      event.preventDefault();event.stopPropagation();
      finish(false,true);return false;
    });
    this.app.keymap.pushScope(scope);
    return release;
  }
}

/** A single visible title, with an explicit keyboard-accessible rename action. */
export function editableHeading(parent:HTMLElement,summary:HTMLElement,session:HeadingRenameSession,label:string,initial:string,changed:(value:string)=>void):void {
  const title=parent.createEl('strong',{text:initial,cls:'fitness-editor-heading-title'});
  let current=initial;
  let editing=false;
  const rename=iconAction(summary,label,'pencil',()=>{
    if(editing)return;
    session.cancel();
    editing=true;
    title.hidden=true;
    rename.hidden=true;
    const input=parent.createEl('input',{type:'text',cls:'fitness-editor-heading-input',attr:{'aria-label':label}});
    parent.insertBefore(input,title.nextSibling);
    input.value=current;
    let release=()=>{};
    const finish=(cancelled:boolean,restoreFocus:boolean)=>{
      if(!editing)return;
      editing=false;
      release();
      const next=input.value.trim();
      if(!cancelled&&next&&next!==current){current=next;changed(next);}
      title.setText(current);
      input.remove();
      title.hidden=false;
      rename.hidden=false;
      if(restoreFocus)rename.focus({preventScroll:true});
    };
    input.addEventListener('click',event=>event.stopPropagation());
    input.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(!event.isComposing&&(event.key==='Enter'||event.key==='Escape')){
        event.preventDefault();
        finish(event.key==='Escape',true);
      }
    });
    input.addEventListener('blur',()=>finish(false,false),{once:true});
    release=session.begin(finish);
    input.focus({preventScroll:true});input.select();
  },'fitness-editor-rename');
  rename.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});
}
