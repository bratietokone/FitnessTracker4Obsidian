import { App, Scope, setIcon } from 'obsidian';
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
  focusAction(key:object,selector:string):void {
    const action=this.rendered.get(key)?.querySelector<HTMLElement>(':scope > summary > '+selector);
    if(action){action.focus({preventScroll:true});action.scrollIntoView({block:'nearest',inline:'nearest'});}
  }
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

/** A single visible title, with a pencil/check action occupying the same slot. */
export function editableHeading(parent:HTMLElement,summary:HTMLElement,session:HeadingRenameSession,label:string,confirmLabel:string,initial:string,changed:(value:string)=>void):void {
  const title=parent.createEl('strong',{text:initial,cls:'fitness-editor-heading-title'});
  let current=initial;
  let input:HTMLInputElement|undefined;
  let finish:((cancelled:boolean,restoreFocus:boolean)=>void)|undefined;
  const action=iconAction(summary,label,'pencil',()=>{
    if(finish){finish(false,true);return;}
    session.cancel();
    title.hidden=true;
    const field=parent.createEl('input',{type:'text',cls:'fitness-editor-heading-input',attr:{'aria-label':label}});
    parent.insertBefore(field,title.nextSibling);
    field.value=current;
    input=field;
    const icon=action.querySelector<HTMLElement>('.fitness-action-icon');
    if(icon)setIcon(icon,'check');
    action.setAttribute('aria-label',confirmLabel);
    action.title=confirmLabel;
    action.addClass('is-confirming');
    let release=()=>{};
    finish=(cancelled:boolean,restoreFocus:boolean)=>{
      if(input!==field)return;
      input=undefined;
      finish=undefined;
      release();
      const next=field.value.trim();
      if(!cancelled&&next&&next!==current){current=next;changed(next);}
      title.setText(current);
      field.remove();
      title.hidden=false;
      if(icon)setIcon(icon,'pencil');
      action.setAttribute('aria-label',label);
      action.title=label;
      action.removeClass('is-confirming');
      if(restoreFocus)action.focus({preventScroll:true});
    };
    field.addEventListener('click',event=>event.stopPropagation());
    field.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(!event.isComposing&&(event.key==='Enter'||event.key==='Escape')){
        event.preventDefault();
        finish?.(event.key==='Escape',true);
      }
    });
    field.addEventListener('blur',event=>{
      // Tabbing to the check button must leave it available for activation.
      if(event.relatedTarget!==action)finish?.(false,false);
    });
    release=session.begin((cancelled,restoreFocus)=>finish?.(cancelled,restoreFocus));
    field.focus({preventScroll:true});field.select();
  },'fitness-editor-rename');
  // Do not blur the field before the check's click handler can commit it.
  action.addEventListener('pointerdown',event=>{if(input)event.preventDefault();});
  action.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});
  action.addEventListener('blur',event=>{
    if(input&&event.relatedTarget!==input)finish?.(false,false);
  });
}
