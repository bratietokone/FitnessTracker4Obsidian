import { activityByRange, recordedCompletion, type OutcomeCounts } from '../../domain/progress';
import { ordinalDate, type DayRange } from '../../domain/progress-period';
import type { SessionResult } from '../../domain/types';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { surface } from './controls';

const outcomes=[['done','resultDone'],['changed','changedCount'],['skipped','skipped'],['recovery','recoveryCount']] as const;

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

/** Calendar ordinals are formatted in UTC to avoid shifting the date locally. */
export function renderActivity(parent:HTMLElement,t:ViewText,locale:UiLocale,results:readonly SessionResult[],range:DayRange):()=>void {
  const card=surface(parent,t('activityTitle'),'chart-column');
  if(!results.length){card.createEl('p',{text:t('empty'),cls:'fitness-muted'});return ()=>{};}
  const bins=activityByRange(results,range);
  const totals=bins.map(b=>Object.values(b.counts).reduce((a,b)=>a+b,0));
  const maximum=Math.max(1,...totals);
  const step=Math.max(1,Math.ceil(maximum/4));
  const ceiling=Math.ceil(maximum/step)*step;
  const multiYear=ordinalDate(range.start).slice(0,4)!==ordinalDate(range.end).slice(0,4);
  const short=new Intl.DateTimeFormat(locale,{day:'2-digit',month:'2-digit',...(multiYear?{year:'2-digit' as const}:{}),timeZone:'UTC'});
  const full=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const format=(day:number,formatter:Intl.DateTimeFormat)=>formatter.format(new Date(day*86400000));
  card.createEl('p',{text:t('activityAxis'),cls:'fitness-activity-axis-title fitness-muted'});
  const legend=card.createDiv({cls:'fitness-activity-legend'});
  for(const [key,label] of outcomes){
    const item=legend.createSpan({cls:'fitness-activity-legend-item'});
    item.createSpan({cls:'fitness-activity-swatch fitness-chart-'+key,attr:{'aria-hidden':'true'}});
    item.createSpan({text:t(label)});
  }
  const graph=card.createDiv({cls:'fitness-activity-graph'});
  const axis=graph.createDiv({cls:'fitness-activity-axis',attr:{'aria-hidden':'true'}});
  const plot=graph.createDiv({cls:'fitness-activity-plot'});
  const columns=plot.createDiv({cls:'fitness-activity-columns',attr:{role:'group','aria-label':t('activityTitle')}});
  const lines=columns.createDiv({cls:'fitness-activity-gridlines',attr:{'aria-hidden':'true'}});
  for(let n=0;n<=ceiling;n+=step){
    const position=String(n/ceiling*100)+'%';
    axis.createSpan({text:String(n),cls:'fitness-activity-tick'}).style.setProperty('--fitness-position',position);
    lines.createSpan({cls:'fitness-activity-gridline'}).style.setProperty('--fitness-position',position);
  }
  const detail=card.createDiv({cls:'fitness-activity-detail',attr:{'aria-live':'polite','aria-atomic':'true'}});
  const controls:HTMLButtonElement[]=[];
  let selectedIndex=bins.length-1;
  // Scroll only the plot, never the outer Obsidian pane.
  function revealSelection():void {
    const selected=controls[selectedIndex];
    if(!selected||!plot.clientWidth)return;
    const viewport=plot.getBoundingClientRect();
    const bounds=selected.getBoundingClientRect();
    const left=viewport.left+plot.clientLeft+2;
    const right=viewport.left+plot.clientLeft+plot.clientWidth-2;
    if(bounds.left<left)plot.scrollLeft+=bounds.left-left;
    else if(bounds.right>right)plot.scrollLeft+=bounds.right-right;
  }
  function select(index:number):void {
    selectedIndex=index;
    controls.forEach((control,i)=>control.setAttribute('aria-pressed',String(i===index)));
    revealSelection();
    const bin=bins[index];
    detail.empty();
    const from=format(bin.start,full),to=format(bin.end,full);
    detail.createEl('strong',{text:bin.start===bin.end?from:from+' — '+to,cls:'fitness-activity-detail-date'});
    detail.createEl('p',{text:t('activityTotal').replace('{count}',String(totals[index])),cls:'fitness-muted fitness-activity-detail-total'});
    const values=detail.createDiv({cls:'fitness-activity-detail-values'});
    for(const [key,label] of outcomes){
      const item=values.createDiv({cls:'fitness-activity-detail-item'});
      item.createSpan({cls:'fitness-activity-swatch fitness-chart-'+key,attr:{'aria-hidden':'true'}});
      item.createSpan({text:t(label)});
      item.createEl('strong',{text:String(bin.counts[key])});
    }
  }
  bins.forEach((bin,i)=>{
    const from=format(bin.start,full),to=format(bin.end,full);
    const description=from+(bin.start===bin.end?'':' — '+to)+': '+outcomes.map(([key,label])=>t(label)+': '+bin.counts[key]).join('; ');
    const column=columns.createEl('button',{type:'button',cls:'fitness-activity-column',attr:{'aria-label':description,title:description,'aria-pressed':'false'}});
    controls.push(column);
    const frame=column.createSpan({cls:'fitness-activity-frame',attr:{'aria-hidden':'true'}});
    const track=frame.createSpan({cls:'fitness-activity-track'});
    track.style.setProperty('--fitness-height',String(totals[i]/ceiling*100)+'%');
    track.createSpan({text:String(totals[i]),cls:'fitness-activity-total'});
    const bar=track.createSpan({cls:'fitness-activity-bar'});
    for(const [key] of outcomes){
      if(!bin.counts[key])continue;
      const segment=bar.createSpan({cls:'fitness-chart-segment fitness-chart-'+key});
      segment.style.setProperty('--fitness-share',String(bin.counts[key]));
    }
    const dates=column.createSpan({cls:'fitness-activity-date',attr:{'aria-hidden':'true'}});
    dates.createSpan({text:format(bin.start,short)});
    if(bin.start!==bin.end)dates.createSpan({text:'– '+format(bin.end,short)});
    column.addEventListener('click',()=>select(i));
  });
  select(bins.length-1);
  // Re-evaluate the selected column after a live pane resize. Do not redraw
  // the chart or reset the chosen interval, and allow manual scrolling.
  const observer=new ResizeObserver(()=>revealSelection());
  observer.observe(plot);
  card.createEl('p',{text:t('activityHint'),cls:'fitness-hint'});
  return ()=>observer.disconnect();
}
