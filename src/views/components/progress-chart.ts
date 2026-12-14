import { activityByRange, recordedCompletion, type OutcomeCounts } from '../../domain/progress';
import { ordinalDate, type DayRange } from '../../domain/progress-period';
import type { SessionResult } from '../../domain/types';
import type { ViewText } from '../../locales/view';
import { surface } from './controls';

const outcomes=[['done','resultDone'],['changed','changedCount'],['skipped','skipped'],['recovery','recovery']] as const;

export function renderCompletion(parent:HTMLElement,t:ViewText,counts:OutcomeCounts):void {
  const card=surface(parent,t('completionRate'),'check-circle');
  const rate=recordedCompletion(counts);
  const total=counts.done+counts.changed+counts.skipped;
  card.createEl('strong',{text:rate===null?'—':Math.round(rate*100)+'%',cls:'fitness-completion-value'});
  card.createEl('p',{text:t('completionCount').replace('{done}',String(counts.done)).replace('{total}',String(total)),cls:'fitness-muted'});
  if(total>0){
    const bar=card.createDiv({cls:'fitness-completion-bar',attr:{role:'img','aria-label':outcomes.slice(0,3).map(([key,label])=>t(label)+': '+counts[key]).join('; ')}});
    for(const [key] of outcomes.slice(0,3)){
      if(!counts[key])continue;
      const segment=bar.createSpan({cls:'fitness-chart-segment fitness-chart-'+key});
      segment.style.setProperty('--fitness-share',String(counts[key]));
    }
  }
  card.createEl('p',{text:t('completionHint'),cls:'fitness-hint'});
}

export function renderActivity(parent:HTMLElement,t:ViewText,results:readonly SessionResult[],range:DayRange):void {
  const card=surface(parent,t('activityTitle'),'chart-column');
  if(!results.length){card.createEl('p',{text:t('empty'),cls:'fitness-muted'});return;}
  const bins=activityByRange(results,range);
  const totals=bins.map(b=>Object.values(b.counts).reduce((a,b)=>a+b,0));
  const maximum=Math.max(1,...totals);
  const legend=card.createDiv({cls:'fitness-activity-legend'});
  for(const [key,label] of outcomes){
    const item=legend.createSpan({cls:'fitness-activity-legend-item'});
    item.createSpan({cls:'fitness-activity-swatch fitness-chart-'+key,attr:{'aria-hidden':'true'}});
    item.createSpan({text:t(label)});
  }
  const plot=card.createDiv({cls:'fitness-activity-plot',attr:{role:'list','aria-label':t('activityTitle')}});
  const multiYear=ordinalDate(range.start).slice(0,4)!==ordinalDate(range.end).slice(0,4);
  bins.forEach((bin,i)=>{
    const from=ordinalDate(bin.start),to=ordinalDate(bin.end);
    const description=from+(from===to?'':' – '+to)+': '+outcomes.map(([key,label])=>t(label)+': '+bin.counts[key]).join('; ');
    const column=plot.createDiv({cls:'fitness-activity-column',attr:{role:'listitem','aria-label':description,title:description}});
    const frame=column.createDiv({cls:'fitness-activity-frame',attr:{'aria-hidden':'true'}});
    frame.createSpan({text:String(totals[i]),cls:'fitness-activity-total'});
    const bar=frame.createDiv({cls:'fitness-activity-bar'});
    bar.style.setProperty('--fitness-height',String(totals[i]/maximum*100)+'%');
    for(const [key] of outcomes){
      if(!bin.counts[key])continue;
      const segment=bar.createSpan({cls:'fitness-chart-segment fitness-chart-'+key});
      segment.style.setProperty('--fitness-share',String(bin.counts[key]));
    }
    column.createSpan({text:multiYear?from:from.slice(5),cls:'fitness-activity-date',attr:{'aria-hidden':'true'}});
  });
  card.createEl('p',{text:t('activityHint'),cls:'fitness-hint'});
}
