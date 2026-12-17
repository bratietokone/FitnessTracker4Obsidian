import { Notice } from 'obsidian';
import type { ViewText } from '../../locales/view';
import { iconAction } from './controls';
import { formatMarkdown, type MarkdownAction } from './markdown-format';

/** Small source-editor toolbar; no rendered HTML or separate editing model. */
export function attachMarkdownTools(parent:HTMLElement,body:HTMLTextAreaElement,t:ViewText,alive:()=>boolean){
  let locked=false;
  const specs:[MarkdownAction,string,string][]=[
    ['heading','exerciseFormatHeading','heading'],
    ['bold','exerciseFormatBold','bold'],
    ['italic','exerciseFormatItalic','italic'],
    ['bullet','exerciseFormatBullet','list'],
    ['number','exerciseFormatNumber','list-ordered']
  ];
  const buttons=specs.map(([action,key,icon])=>iconAction(parent,t(key),icon,()=>{
    if(locked||!alive()||body.readOnly)return;
    const next=formatMarkdown(body.value,body.selectionStart,body.selectionEnd,action);
    if(!next){new Notice(t('exerciseFormatImageLine'));return;}
    body.setRangeText(next.replacement,next.start,next.end,'end');
    body.focus();body.setSelectionRange(next.selectionStart,next.selectionEnd);
    body.dispatchEvent(new Event('input',{bubbles:true}));
  },'fitness-exercise-format-'+action));
  return {setLocked(value:boolean){locked=value;for(const button of buttons)button.disabled=value;}};
}
