import { Notice, setIcon } from 'obsidian';
import { styleSelect } from './styled-select';

export function button(parent: HTMLElement, label: string, onClick: () => void | Promise<void>, className = ''): HTMLButtonElement {
  const b = parent.createEl('button',{text:label,cls:'fitness-btn '+className});
  b.addEventListener('click', () => { void Promise.resolve(onClick()).catch(error => new Notice(String(error))); });
  return b;
}
/** Decorative Lucide icon; the adjacent text supplies the accessible name. */
export function decorativeIcon(parent:HTMLElement,name:string,className='fitness-icon'):HTMLElement {
  const icon=parent.createSpan({cls:className,attr:{'aria-hidden':'true'}});
  setIcon(icon,name);
  return icon;
}
export function field(parent: HTMLElement, label: string, initial: string, changed: (value: string) => void, multiline = false): HTMLInputElement | HTMLTextAreaElement {
  const holder=parent.createDiv({cls:'fitness-field'});
  holder.createEl('label',{text:label});
  const input = multiline ? holder.createEl('textarea') : holder.createEl('input');
  input.value=initial;
  input.addEventListener('input',()=>changed(input.value));
  return input;
}
export function choose(parent: HTMLElement, items: {value:string;label:string}[], value:string, changed:(value:string)=>void): HTMLSelectElement {
  const select=parent.createEl('select',{cls:'fitness-select'});
  for(const item of items) select.createEl('option',{value:item.value,text:item.label});
  select.value=value;
  select.addEventListener('change',()=>changed(select.value));
  return styleSelect(select);
}
export function section(parent: HTMLElement,title:string): HTMLElement {
  const section=parent.createDiv({cls:'fitness-panel'});
  section.createEl('h3',{text:title});
  return section;
}

/** Shared page heading and neutral card for secondary workspace screens. */
export function pageHeading(parent:HTMLElement,title:string):HTMLElement {
  const heading=parent.createDiv({cls:'fitness-page-heading fitness-secondary-heading'});
  heading.createEl('h3',{text:title});
  return heading;
}
export function surface(parent:HTMLElement,title:string,icon:string):HTMLElement {
  const card=parent.createDiv({cls:'fitness-panel fitness-surface'});
  const header=card.createDiv({cls:'fitness-surface-heading'});
  decorativeIcon(header,icon,'fitness-surface-icon');
  header.createEl('h3',{text:title});
  return card;
}
export function actionButton(parent:HTMLElement,label:string,icon:string,onClick:()=>void|Promise<void>,className=''):HTMLButtonElement {
  const item=button(parent,'',onClick,'fitness-action '+className);
  decorativeIcon(item,icon,'fitness-action-icon');
  item.createSpan({text:label});
  return item;
}
export function labeledSelect(parent:HTMLElement,label:string,items:{value:string;label:string}[],value:string,changed:(value:string)=>void):HTMLSelectElement {
  const holder=parent.createEl('label',{cls:'fitness-field'});
  holder.createSpan({text:label,cls:'fitness-field-caption'});
  const select=choose(holder,items,value,changed);
  select.setAttribute('aria-label',label);
  return select;
}

/** Icon-only action retains a localized accessible name and native tooltip. */
export function iconAction(parent:HTMLElement,label:string,icon:string,onClick:()=>void|Promise<void>,className=''):HTMLButtonElement {
  const item=button(parent,'',onClick,'fitness-action fitness-icon-action '+className);
  decorativeIcon(item,icon,'fitness-action-icon');
  item.setAttribute('aria-label',label);
  item.title=label;
  return item;
}
