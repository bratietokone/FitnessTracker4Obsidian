import { summarizeDeviationReasons } from '../../domain/progress';
import type { SessionResult } from '../../domain/types';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { surface } from './controls';

import { deviationReasonLabel } from './reason-label';

export function renderDeviationReasons(parent:HTMLElement,t:ViewText,locale:UiLocale,results:readonly SessionResult[],showReason:(reason:string|null)=>void):void {
  const card=surface(parent,t('deviationReasonsTitle'),'chart-bar');
  card.addClass('fitness-deviation-reasons');
  const {total,reasons}=summarizeDeviationReasons(results);
  if(!total){
    card.createEl('p',{text:t('deviationReasonsEmpty'),cls:'fitness-muted fitness-deviation-reasons-empty'});
    return;
  }
  const integer=new Intl.NumberFormat(locale,{maximumFractionDigits:0});
  const percent=new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:0});
  card.createEl('p',{text:t('deviationReasonsTotal').replace('{count}',integer.format(total)),cls:'fitness-muted fitness-deviation-reasons-total'});
  const list=card.createDiv({cls:'fitness-reason-list',attr:{role:'list'}});
  for(const {reason,count} of reasons){
    const label=deviationReasonLabel(t,reason);
    const row=list.createDiv({cls:'fitness-reason-row',attr:{role:'listitem'}});
    const button=row.createEl('button',{type:'button',cls:'fitness-reason-link',attr:{title:t('journalShowReason').replace('{reason}',label)}});
    button.addEventListener('click',()=>showReason(reason));
    const header=button.createDiv({cls:'fitness-reason-heading'});
    header.createSpan({text:label,cls:'fitness-reason-label'});
    const values=header.createSpan({cls:'fitness-reason-values'});
    values.createEl('strong',{text:integer.format(count),cls:'fitness-reason-count'});
    values.createSpan({text:percent.format(count/total),cls:'fitness-reason-percent fitness-muted'});
    const track=button.createDiv({cls:'fitness-reason-track',attr:{'aria-hidden':'true'}});
    track.createDiv({cls:'fitness-reason-fill'+(reason===null?' fitness-reason-missing':'')})
      .style.setProperty('--fitness-reason-width',String(count/total*100)+'%');
  }
  card.createEl('p',{text:t('deviationReasonsHint'),cls:'fitness-hint'});
}
