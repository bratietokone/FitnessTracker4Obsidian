import { Scope, type Keymap } from 'obsidian';
import { selectPopupPlacement, selectPopupWidth, type PopupRect } from './select-placement';

interface OpenSelect {select:HTMLSelectElement;close:(restoreFocus:boolean)=>void}
interface OptionRow {index:number;option:HTMLOptionElement;row:HTMLElement;enabled:boolean}
// Only open menus are retained, so plugin unload can also release every
// temporary scope in popout windows.
const openByDocument=new Map<Document,OpenSelect>();
const enhanced=new WeakSet<HTMLSelectElement>();
let nextId=0;
let hostKeymap:Keymap|undefined;

/** The plugin supplies its public Obsidian keymap; no global app lookup. */
export function installStyledSelectKeymap(keymap:Keymap):()=>void {
  hostKeymap=keymap;
  return ()=>{
    if(hostKeymap!==keymap)return;
    for(const entry of openByDocument.values())entry.close(false);
    hostKeymap=undefined;
  };
}

function viewportRect(view:Window):PopupRect {
  const viewport=view.visualViewport;
  const left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0;
  return {left,top,right:left+(viewport?.width??view.innerWidth),bottom:top+(viewport?.height??view.innerHeight)};
}
function available(select:HTMLSelectElement):boolean {
  return select.isConnected&&!select.disabled&&!select.matches(':disabled')&&
    select.getClientRects().length>0&&select.options.length>0;
}

/** Keep the native single-select as the closed control and source of truth.
 * Only the opened list is rendered by the plugin. Existing change handlers,
 * disabled states, option rebuilding and native form values remain intact. */
export function styleSelect(select:HTMLSelectElement):HTMLSelectElement {
  if(enhanced.has(select)||select.multiple||select.size>1)return select;
  enhanced.add(select);
  select.classList.add('fitness-styled-select');
  select.setAttribute('aria-haspopup','listbox');
  select.setAttribute('aria-expanded','false');
  select.addEventListener('pointerdown',event=>{
    if(event.button!==0||!available(select))return;
    if(!toggleSelect(select))return;
    // Chromium normally opens its OS picker on mouse-down.
    event.preventDefault();
  });
  select.addEventListener('click',event=>{
    if(!available(select))return;
    // Keep an accessibility-generated click working even without pointerdown.
    if(event.detail===0&&!openByDocument.get(select.ownerDocument))toggleSelect(select);
    event.preventDefault();
  });
  select.addEventListener('keydown',event=>{
    if(!available(select)||event.ctrlKey||event.metaKey||event.isComposing||(event.altKey&&event.key!=='ArrowDown'))return;
    const printable=event.key.length===1&&event.key!==' '&&!event.altKey;
    if(!['ArrowDown','ArrowUp','Enter',' ','Home','End','F4'].includes(event.key)&&!printable)return;
    if(!openSelect(select,event.key))return;
    event.preventDefault();event.stopPropagation();
  });
  return select;
}
function toggleSelect(select:HTMLSelectElement):boolean {
  const current=openByDocument.get(select.ownerDocument);
  if(current?.select===select){current.close(true);return true;}
  return openSelect(select);
}
function optionDisabled(option:HTMLOptionElement):boolean {
  const group=option.parentElement;
  return option.disabled||(group?.tagName==='OPTGROUP'&&(group as HTMLOptGroupElement).disabled);
}
function listName(select:HTMLSelectElement):string {
  return select.getAttribute('aria-label')||select.closest('label')?.querySelector('.fitness-field-caption')?.textContent||
    select.closest('.setting-item')?.querySelector('.setting-item-name')?.textContent||select.selectedOptions[0]?.label||'';
}

function openSelect(select:HTMLSelectElement,initialKey=''):boolean {
  const doc=select.ownerDocument,view=doc.defaultView;
  if(!view||!doc.body||!available(select))return false;
  const anchor=select.getBoundingClientRect(),viewport=viewportRect(view);
  if(anchor.bottom<=viewport.top||anchor.top>=viewport.bottom)return false;
  for(const entry of openByDocument.values())entry.close(false);

  const popup=doc.body.createDiv({cls:'fitness-select-popup',attr:{role:'listbox',tabindex:'-1'}});
  popup.id='fitness-select-popup-'+(++nextId);
  const name=listName(select);if(name)popup.setAttribute('aria-label',name);
  popup.style.setProperty('--fitness-popup-width',selectPopupWidth(anchor,viewport)+'px');
  // Top layer prevents clipping by modal, settings viewport or scrollable card.
  // The portal also works on older WebViews without the Popover API.
  if(typeof popup.showPopover==='function'){
    popup.setAttribute('popover','manual');
    try{popup.showPopover();}catch{popup.removeAttribute('popover');}
  }

  const rows:OptionRow[]=[];
  let previousGroup:HTMLElement|null=null;
  for(const [index,option] of Array.from(select.options).entries()){
    const group=option.parentElement?.tagName==='OPTGROUP'?option.parentElement:null;
    if(option.hidden||group?.hidden)continue;
    if(group&&group!==previousGroup)popup.createDiv({cls:'fitness-select-group',text:(group as HTMLOptGroupElement).label,attr:{role:'presentation'}});
    previousGroup=group;
    const enabled=!optionDisabled(option),row=popup.createDiv({
      cls:'fitness-select-option',
      attr:{role:'option','aria-selected':String(index===select.selectedIndex),'aria-disabled':String(!enabled)}
    });
    row.id=popup.id+'-option-'+index;
    row.createSpan({cls:'fitness-select-option-label',text:option.label});
    const mark=row.createSpan({cls:'fitness-select-option-mark',attr:{'aria-hidden':'true'}});
    if(index===select.selectedIndex)mark.setText('✓');
    rows.push({index,option,row,enabled});
  }
  if(!rows.length){popup.remove();return false;}
  const geometry=selectPopupPlacement(anchor,viewport,popup.scrollHeight+2);
  if(geometry.maxHeight<24){popup.remove();return false;}
  popup.style.setProperty('--fitness-popup-left',geometry.left+'px');
  popup.style.setProperty('--fitness-popup-top',geometry.top+'px');
  popup.style.setProperty('--fitness-popup-height',geometry.maxHeight+'px');
  popup.classList.add('is-positioned');

  const controller=new AbortController(),signal=controller.signal;
  const enabledRows=rows.filter(row=>row.enabled);
  let active:OptionRow|undefined;
  let closed=false;
  let releaseScope=()=>{};
  let buffer='',lastTyped=0;
  const close=(restoreFocus:boolean)=>{
    if(closed)return;
    closed=true;releaseScope();controller.abort();observer.disconnect();anchorObserver.disconnect();
    if(openByDocument.get(doc)?.select===select)openByDocument.delete(doc);
    select.classList.remove('is-fitness-select-open');
    select.setAttribute('aria-expanded','false');select.removeAttribute('aria-controls');
    popup.remove();
    if(restoreFocus&&available(select))select.focus({preventScroll:true});
  };
  const observer=new MutationObserver(()=>{
    if(!available(select)||!popup.isConnected)close(false);
  });
  const anchorMoved=()=>{
    const rect=select.getBoundingClientRect();
    return Math.abs(rect.left-anchor.left)>1||Math.abs(rect.top-anchor.top)>1||
      Math.abs(rect.right-anchor.right)>1||Math.abs(rect.bottom-anchor.bottom)>1;
  };
  const anchorObserver=new ResizeObserver(()=>{if(!available(select)||anchorMoved())close(false);});
  anchorObserver.observe(select);
  const changes=new MutationObserver(()=>close(available(select)));
  signal.addEventListener('abort',()=>changes.disconnect(),{once:true});
  observer.observe(doc.body,{childList:true,subtree:true});
  changes.observe(select,{attributes:true,childList:true,subtree:true,characterData:true,attributeFilter:['disabled','hidden','label','value','selected']});
  openByDocument.set(doc,{select,close});
  select.classList.add('is-fitness-select-open');
  select.setAttribute('aria-expanded','true');select.setAttribute('aria-controls',popup.id);

  function highlight(entry:OptionRow|undefined,scroll=true):void {
    active?.row.classList.remove('is-active');
    active=entry;
    if(!entry){popup.removeAttribute('aria-activedescendant');return;}
    entry.row.classList.add('is-active');popup.setAttribute('aria-activedescendant',entry.row.id);
    if(scroll){
      const bounds=popup.getBoundingClientRect(),item=entry.row.getBoundingClientRect();
      if(item.top<bounds.top+3)popup.scrollTop-=bounds.top+3-item.top;
      else if(item.bottom>bounds.bottom-3)popup.scrollTop+=item.bottom-bounds.bottom+3;
    }
  }
  function commit(entry:OptionRow|undefined):void {
    if(!entry?.enabled||!available(select)||select.options[entry.index]!==entry.option||optionDisabled(entry.option))return;
    const changed=select.selectedIndex!==entry.index;
    close(true);
    if(changed){
      select.selectedIndex=entry.index;
      const EventType=(view as Window&typeof globalThis).Event;
      select.dispatchEvent(new EventType('input',{bubbles:true}));
      select.dispatchEvent(new EventType('change',{bubbles:true}));
    }
  }
  function typeahead(key:string):void {
    const now=Date.now(),letter=key.toLocaleLowerCase();
    buffer=now-lastTyped>700?'':buffer;
    lastTyped=now;
    // Repeated letters cycle through entries with that initial.
    const repeated=buffer===letter;buffer=repeated?letter:buffer+letter;
    const position=enabledRows.indexOf(active??enabledRows[0]);
    const start=buffer.length===1?(position+1)%Math.max(1,enabledRows.length):Math.max(0,position);
    const ordered=[...enabledRows.slice(start),...enabledRows.slice(0,start)];
    const match=ordered.find(entry=>entry.option.label.toLocaleLowerCase().startsWith(buffer));
    if(match)highlight(match);
  }
  for(const entry of enabledRows){
    entry.row.addEventListener('pointermove',event=>{if(event.pointerType==='mouse')highlight(entry,false);},{signal});
    entry.row.addEventListener('click',()=>commit(entry),{signal});
  }
  const menuKeys=['Escape','Enter',' ','ArrowDown','ArrowUp','Home','End','PageDown','PageUp'];
  function handleMenuKey(event:KeyboardEvent):boolean {
    if(closed||event.defaultPrevented||event.isComposing)return false;
    // Restore the anchor for ordinary Tab / Shift+Tab navigation.
    if(event.key==='Tab'){close(true);return false;}
    const printable=event.key.length===1&&!event.ctrlKey&&!event.metaKey&&!event.altKey;
    if(!menuKeys.includes(event.key)&&!printable)return false;
    // Prevent the parent handler before closing and releasing the scope.
    event.preventDefault();event.stopPropagation();
    const index=active?enabledRows.indexOf(active):-1;
    switch(event.key){
      case 'Escape':close(true);break;
      case 'Enter':case ' ':commit(active);break;
      case 'ArrowDown':highlight(enabledRows[Math.min(enabledRows.length-1,index+1)]);break;
      case 'ArrowUp':highlight(enabledRows[Math.max(0,index<0?enabledRows.length-1:index-1)]);break;
      case 'Home':highlight(enabledRows[0]);break;
      case 'End':highlight(enabledRows[enabledRows.length-1]);break;
      case 'PageDown':highlight(enabledRows[Math.min(enabledRows.length-1,index+7)]);break;
      case 'PageUp':highlight(enabledRows[Math.max(0,index-7)]);break;
      default:typeahead(event.key);
    }
    return true;
  }
  // DOM bubbling alone is too late: the native settings page and modal
  // handle Escape in Obsidian's keymap. An isolated scope owns navigation
  // while the list is open, and every close path restores the prior scope.
  const keymap=hostKeymap;
  if(keymap){
    const scope=new Scope();
    const onKey=(event:KeyboardEvent)=>{
      if(handleMenuKey(event))return false;
    };
    for(const key of menuKeys)scope.register(null,key,onKey);
    // Also cover printable typeahead and Tab; unhandled keys keep their
    // normal DOM behavior without triggering the underlying modal hotkeys.
    scope.register(null,null,onKey);
    keymap.pushScope(scope);
    releaseScope=()=>keymap.popScope(scope);
  }
  // Catch document-level capture listeners too. On builds where the host
  // keymap handles the event at window level first, the scope above owns it.
  view.addEventListener('keydown',event=>{
    if(event.key!=='Tab'&&event.target&&(event.target===select||popup.contains(event.target as Node)))
      handleMenuKey(event);
  },{capture:true,signal});
  popup.addEventListener('keydown',handleMenuKey,{signal});
  doc.addEventListener('pointerdown',event=>{
    if(!event.target||popup.contains(event.target as Node)||select.contains(event.target as Node))return;
    close(false);
  },{capture:true,signal});
  doc.addEventListener('focusin',event=>{
    if(event.target&&!popup.contains(event.target as Node)&&event.target!==select)close(false);
  },{capture:true,signal});
  doc.addEventListener('scroll',event=>{
    if(event.target===popup||popup.contains(event.target as Node))return;
    // A scroll event may arrive after the anchor was brought into view,
    // even though its position already matches the opened menu.
    if(anchorMoved())close(false);
  },{capture:true,signal});
  view.addEventListener('resize',()=>close(true),{signal});
  view.addEventListener('blur',()=>close(false),{signal});
  view.addEventListener('pagehide',()=>close(false),{signal});
  view.visualViewport?.addEventListener('resize',()=>close(true),{signal});
  select.addEventListener('change',()=>close(false),{signal});
  popup.focus({preventScroll:true});
  const current=enabledRows.find(entry=>entry.index===select.selectedIndex);
  highlight(initialKey==='End'?enabledRows[enabledRows.length-1]:initialKey==='Home'?enabledRows[0]:current??(initialKey==='ArrowUp'?enabledRows[enabledRows.length-1]:enabledRows[0]));
  if(initialKey.length===1&&initialKey!==' ')typeahead(initialKey);
  return true;
}
