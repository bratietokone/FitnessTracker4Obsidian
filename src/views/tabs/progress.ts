import { App } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import { localDateKey } from '../../domain/types';
import { sessionDay, summarizeSessions } from '../../domain/progress';
import { calendarOrdinal } from '../../domain/schedule';
import { ordinalDate, progressPeriods, resolveProgressRange, type ProgressPeriod } from '../../domain/progress-period';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { actionButton, decorativeIcon, labeledSelect, pageHeading } from '../components/controls';
import { renderActivity, renderCompletion } from '../components/progress-chart';

export interface ProgressFilters {
  period:ProgressPeriod;
  /** Undefined is the initial default; an empty string explicitly means all. */
  programId:string|undefined;
  from:string;
  to:string;
}

export async function renderProgress(root:HTMLElement,app:App,repo:FitnessRepository,t:ViewText,locale:UiLocale,filters:ProgressFilters,activeId:string|undefined,anchors:Record<string,string>,signal:AbortSignal):Promise<void> {
  const [programs,entries]=await Promise.all([repo.readPrograms(),repo.readResults()]);
  if(signal.aborted)return;
  const byId=new Map(programs.map(e=>[e.program.id,e.program]));
  const names=new Map(programs.map(e=>[e.program.id,e.program.title]));
  for(const {result} of entries){
    if(!names.has(result.programId))names.set(result.programId,t('historicalProgram')+' · '+result.programId);
  }
  if(filters.programId===undefined||filters.programId!==''&&!names.has(filters.programId))
    filters.programId=activeId&&names.has(activeId)?activeId:programs[0]?.program.id??'';
  const today=localDateKey();
  const day=calendarOrdinal(today)!;
  if(!filters.from)filters.from=ordinalDate(day-29);
  if(!filters.to)filters.to=today;
  const periodLabels:Record<ProgressPeriod,string>={cycle:'periodCycle','7':'period7','30':'period30','90':'period90',all:'periodAll',custom:'periodCustom'};
  root.addClass('fitness-secondary-page');
  pageHeading(root,t('progress'));
  const top=root.createDiv({cls:'fitness-panel fitness-surface fitness-progress-selector'});
  const fields=top.createDiv({cls:'fitness-progress-fields'});
  const select=labeledSelect(fields,t('progressProgram'),[{value:'',label:t('allPrograms')},...[...names].map(([value,label])=>({value,label}))],filters.programId,value=>{
    filters.programId=value;
    syncPeriod();
    draw();
  });
  select.setAttribute('aria-label',t('choose'));
  const periodSelect=labeledSelect(fields,t('progressPeriod'),progressPeriods.map(value=>({value,label:t(periodLabels[value])})),filters.period,value=>{
    filters.period=value as ProgressPeriod;
    draw();
  });
  const dates=top.createDiv({cls:'fitness-progress-dates'});
  for(const [key,label] of [['from','periodFrom'],['to','periodTo']] as const){
    const holder=dates.createEl('label',{cls:'fitness-field'});
    holder.createSpan({text:t(label),cls:'fitness-field-caption'});
    const input=holder.createEl('input',{type:'date'});
    input.value=filters[key];
    input.setAttribute('aria-label',t(label));
    input.addEventListener('change',()=>{filters[key]=input.value;draw();});
  }
  const scope=top.createEl('p',{cls:'fitness-progress-range fitness-hint',attr:{'aria-live':'polite'}});
  const content=root.createDiv({cls:'fitness-progress-content'});
  function syncPeriod():void {
    const cycleAvailable=byId.has(filters.programId??'');
    const option=Array.from(periodSelect.options).find(o=>o.value==='cycle');
    if(option)option.disabled=!cycleAvailable;
    if(!cycleAvailable&&filters.period==='cycle')filters.period='30';
    periodSelect.value=filters.period;
  }
  let disposeChart:()=>void=()=>{};
  signal.addEventListener('abort',()=>disposeChart(),{once:true});
  function draw():void {
    if(signal.aborted)return;
    disposeChart();
    disposeChart=()=>{};
    select.title=select.selectedOptions[0]?.textContent??'';
    periodSelect.title=periodSelect.selectedOptions[0]?.textContent??'';
    dates.hidden=filters.period!=='custom';
    content.empty();
    const program=byId.get(filters.programId??'');
    const scoped=entries.filter(e=>!filters.programId||e.result.programId===filters.programId);
    const dated=scoped.map(entry=>({entry,day:sessionDay(entry.result)}));
    const range=resolveProgressRange(filters.period,today,dated.flatMap(x=>x.day===null?[]:[x.day]),filters,program?{anchor:anchors[program.id],length:program.days.length}:undefined);
    if(!range){
      scope.setText(t(filters.period==='cycle'?'cycleUnavailable':'invalidPeriod'));
      return;
    }
    scope.setText(ordinalDate(range.start)+' — '+ordinalDate(range.end));
    const results=dated.filter(x=>x.day!==null&&x.day>=range.start&&x.day<=range.end).map(x=>x.entry);
    const sessions=results.map(entry=>entry.result);
    const counts=summarizeSessions(sessions);
    const grid=content.createDiv({cls:'fitness-metrics'});
    const metrics=[['done','resultDone','check-circle'],['changed','changedCount','alert-circle'],['skipped','skipped','x-circle'],['recovery','recoveryCount','coffee']] as const;
    for(const [key,label,icon] of metrics){
      const card=grid.createDiv({cls:'fitness-surface fitness-metric fitness-metric-'+key});
      const header=card.createDiv({cls:'fitness-metric-label'});
      decorativeIcon(header,icon,'fitness-metric-icon');
      header.createSpan({text:t(label)});
      card.createEl('strong',{text:String(counts[key]),cls:'fitness-metric-value'});
    }
    renderCompletion(content,t,counts);
    disposeChart=renderActivity(content,t,locale,sessions,range);
    const details=content.createEl('details',{cls:'fitness-panel fitness-surface fitness-journal'});
    const summary=details.createEl('summary');
    decorativeIcon(summary,'history','fitness-surface-icon');
    summary.createSpan({text:t('history'),cls:'fitness-journal-title'});
    summary.createSpan({text:String(results.length),cls:'fitness-muted'});
    const rows=details.createDiv({cls:'fitness-journal-rows'});
    if(!results.length)rows.createEl('p',{text:t('empty'),cls:'fitness-muted'});
    for(const entry of results){
      const row=rows.createDiv({cls:'fitness-journal-entry'});
      const text=row.createDiv({cls:'fitness-journal-description'});
      text.createEl('strong',{text:entry.result.workoutTitle});
      if(!filters.programId)text.createSpan({text:names.get(entry.result.programId)??entry.result.programId,cls:'fitness-muted'});
      text.createSpan({text:localDateKey(new Date(entry.result.occurredAt)),cls:'fitness-muted'});
      const status=text.createSpan({text:t(entry.result.status==='done'?'resultDone':entry.result.status),cls:'fitness-journal-status fitness-status-'+entry.result.status});
      status.setAttribute('aria-label',t('status')+': '+status.textContent);
      actionButton(row,t('open'),'file-text',()=>app.workspace.getLeaf('tab').openFile(entry.file));
    }
  }
  syncPeriod();
  draw();
}
