import { Menu, setIcon } from 'obsidian';
import type { ViewText } from '../../locales/view';
import { iconAction } from './controls';

/** Reorder only within the owning list. Existing draft identities stay intact. */
export function reorderAction<T>(parent:HTMLElement,t:ViewText,items:T[],item:T,onMoved:()=>void):HTMLButtonElement {
  const move=(offset:number)=>{
    const from=items.indexOf(item),to=from+offset;
    if(from<0||to<0||to>=items.length)return;
    const other=items[to];
    items[to]=item;items[from]=other;
    onMoved();
  };
  const button=iconAction(parent,t('programOrderMenu'),'ellipsis-vertical',()=>{
    const index=items.indexOf(item);
    const menu=new Menu();
    menu.addItem(entry=>entry.setTitle(t('programMoveUp')).setIcon('arrow-up').setDisabled(index<=0).onClick(()=>move(-1)));
    menu.addItem(entry=>entry.setTitle(t('programMoveDown')).setIcon('arrow-down').setDisabled(index<0||index>=items.length-1).onClick(()=>move(1)));
    const rect=button.getBoundingClientRect();
    menu.showAtPosition({x:rect.left,y:rect.bottom});
  },'fitness-program-order-menu fitness-program-header-action');
  button.setAttribute('aria-haspopup','menu');
  button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});
  return button;
}

/** A compact, keyboard-operable toggle. Text in the summary also exposes its state. */
export function blockTypeAction(parent:HTMLElement,t:ViewText,required:boolean,onChanged:(value:boolean)=>void):HTMLButtonElement {
  const button=iconAction(parent,t('required'),'check-circle',()=>{
    required=!required;
    update();
    onChanged(required);
  },'fitness-program-block-type fitness-program-header-action');
  const update=()=>{
    const icon=button.querySelector<HTMLElement>('.fitness-action-icon');
    if(icon)setIcon(icon,required?'check-circle':'circle-dashed');
    button.setAttribute('aria-pressed',String(required));
    button.title=t(required?'programMakeOptional':'programMakeRequired');
    button.toggleClass('is-required',required);
  };
  button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});
  update();
  return button;
}
