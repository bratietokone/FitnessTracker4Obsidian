import type { ViewText } from '../../locales/view';
import { button, decorativeIcon } from './controls';

export type Tab = 'training' | 'programs' | 'progress' | 'exercises' | 'ai' | 'profile';

const icons:Record<Tab,string>={training:'dumbbell',programs:'clipboard-list',progress:'chart-line',exercises:'library',ai:'sparkles',profile:'user-round'};

/** One set of actual destinations. CSS adapts their visibility to the pane width. */
export function renderNavigation(parent:HTMLElement,active:Tab,t:ViewText,select:(tab:Tab)=>Promise<void>):void {
  const nav=parent.createDiv({cls:'fitness-tabs',attr:{role:'group','aria-label':'Fitness Tracker'}});
  const add=(tab:Tab,secondary=false)=>{
    const selected=active===tab;
    const item=button(nav,'',()=>select(tab),'fitness-tab'+(secondary?' fitness-tab-secondary':'')+(selected?' is-selected':''));
    decorativeIcon(item,icons[tab],'fitness-tab-icon');
    item.createSpan({text:t(tab)});
    item.setAttribute('aria-pressed',String(selected));
  };
  for(const tab of ['training','programs','progress'] as const)add(tab);
  const more=button(nav,'',()=>{
    const expanded=!nav.hasClass('fitness-nav-expanded');
    nav.toggleClass('fitness-nav-expanded',expanded);
    more.setAttribute('aria-expanded',String(expanded));
  },'fitness-tab fitness-tab-more'+(active==='exercises'||active==='ai'||active==='profile'?' contains-selected':''));
  decorativeIcon(more,'ellipsis','fitness-tab-icon');
  more.createSpan({text:t('more')});
  more.setAttribute('aria-expanded','false');
  if(active==='exercises'||active==='ai'||active==='profile')more.setAttribute('aria-label',t('more')+' — '+t(active));
  add('exercises',true);
  add('ai',true);
  add('profile',true);
  nav.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&nav.hasClass('fitness-nav-expanded')){
      nav.removeClass('fitness-nav-expanded');
      more.setAttribute('aria-expanded','false');
      more.focus();
      event.preventDefault();
    }
  });
}
