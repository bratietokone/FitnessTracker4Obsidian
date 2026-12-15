import { Notice, type App, type TFile } from 'obsidian';
import type { SessionResult, WorkoutStatus } from '../../domain/types';
import { localDateKey } from '../../domain/types';
import { deviationReason, filterJournal, isDeviation, journalDayKey, journalPageSizes, normalizeJournalPageSize, paginateJournal, type JournalFilters, type JournalPageSize } from '../../domain/journal';
import type { UiLocale } from '../../locales';
import { calendarDateFormatter, formatCalendarKey } from '../../locales/dates';
import type { ViewText } from '../../locales/view';
import { actionButton, decorativeIcon, iconAction, labeledSelect } from './controls';
import { deviationReasonLabel } from './reason-label';

interface StoredEntry {result:SessionResult;file:TFile}
export interface JournalPreferences {
  pageSize:()=>JournalPageSize;
  savePageSize:(size:JournalPageSize)=>Promise<void>;
}
export interface JournalState extends JournalFilters {open:boolean;page:number}
export function newJournalState():JournalState {
  return {open:false,page:1,query:'',status:'',day:'',reason:undefined};
}
const statuses=['done','partial','modified','skipped','recovery'] as const;
const statusIcons:Record<WorkoutStatus,string>={done:'check-circle',partial:'alert-circle',modified:'alert-circle',skipped:'x-circle',recovery:'coffee'};
const statusLabel=(t:ViewText,status:WorkoutStatus)=>t(status==='done'?'resultDone':status);
const reasonValue=(reason:string|null|undefined)=>reason===undefined?'':JSON.stringify(reason);

export function renderJournal(parent:HTMLElement,app:App,t:ViewText,locale:UiLocale,entries:readonly StoredEntry[],names:ReadonlyMap<string,string>,allPrograms:boolean,state:JournalState,prefs:JournalPreferences) {
  const details=parent.createEl('details',{cls:'fitness-panel fitness-surface fitness-journal'});
  const summary=details.createEl('summary');
  decorativeIcon(summary,'history','fitness-surface-icon');
  summary.createSpan({text:t('history'),cls:'fitness-journal-title'});
  const number=new Intl.NumberFormat(locale);
  summary.createSpan({text:number.format(entries.length),cls:'fitness-muted'});
  const body=details.createDiv({cls:'fitness-journal-body'});
  let initialized=false;
  let redraw=()=>{};
  let sync=()=>{};
  function initialize():void {
    if(initialized)return;
    initialized=true;
    const dateFormat=calendarDateFormatter(locale);
    const days=new Map<string,string>(),reasons=new Map<string,string>();
    // Repository already sorts by actual timestamp, newest first. Historical
    // titles are taken from the most recent record for each stable day key.
    const indexed=entries.map(entry=>{
      const result=entry.result;
      const program=names.get(result.programId)??result.programId;
      const day=journalDayKey(result);
      if(!days.has(day))days.set(day,result.workoutTitle+(allPrograms?' · '+program:''));
      const reason=isDeviation(result)?deviationReasonLabel(t,deviationReason(result)):'';
      if(isDeviation(result))reasons.set(reasonValue(deviationReason(result)),reason);
      const iso=localDateKey(new Date(result.occurredAt)),date=formatCalendarKey(iso,dateFormat);
      const status=statusLabel(t,result.status);
      return {...entry,program,date,status,reason,searchText:[result.workoutTitle,program,date,iso,status,reason,result.comment??''].join(' ').toLowerCase()};
    });
    if(state.day&&!days.has(state.day))state.day='';
    if(state.reason!==undefined&&!reasons.has(reasonValue(state.reason)))state.reason=undefined;
    const options=(values:Map<string,string>)=>Array.from(values,([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label,locale));
    const filters=body.createDiv({cls:'fitness-journal-filters'});
    const searchBox=filters.createDiv({cls:'fitness-journal-search-box'});
    decorativeIcon(searchBox,'search','fitness-journal-search-icon');
    const search=searchBox.createEl('input',{type:'search',placeholder:t('journalSearch'),cls:'fitness-journal-search',attr:{'aria-label':t('journalSearch')}});
    search.value=state.query;
    search.addEventListener('input',()=>{state.query=search.value;state.page=1;redraw();});
    const clear=iconAction(searchBox,t('journalClearSearch'),'x',()=>{
      state.query='';search.value='';state.page=1;redraw();search.focus();
    },'fitness-journal-clear-search');
    const filterPanel=filters.createDiv({cls:'fitness-journal-filter-panel'});
    const fields=filterPanel.createDiv({cls:'fitness-journal-fields'});
    const status=labeledSelect(fields,t('status'),[{value:'',label:t('journalAllResults')},...statuses.map(value=>({value,label:statusLabel(t,value)}))],state.status,value=>{
      state.status=value as WorkoutStatus|'';state.page=1;redraw();
    });
    status.addClass('fitness-journal-status-filter');
    const day=labeledSelect(fields,t('day'),[{value:'',label:t('journalAllDays')},...options(days)],state.day,value=>{
      state.day=value;state.page=1;redraw();
    });
    day.addClass('fitness-journal-day-filter');
    const reason=labeledSelect(fields,t('journalReason'),[{value:'',label:t('journalAllReasons')},...options(reasons)],reasonValue(state.reason),value=>{
      state.reason=value?JSON.parse(value) as string|null:undefined;state.page=1;redraw();
    });
    reason.addClass('fitness-journal-reason-filter');
    const reset=actionButton(filterPanel,t('journalReset'),'rotate-ccw',()=>{
      Object.assign(state,{query:'',status:'',day:'',reason:undefined,page:1});
      sync();redraw();search.focus();
    },'fitness-journal-reset');
    const toolbar=body.createDiv({cls:'fitness-journal-toolbar'});
    const shown=toolbar.createEl('p',{cls:'fitness-muted fitness-journal-shown',attr:{'aria-live':'polite'}});
    const size=labeledSelect(toolbar,t('journalPageSize'),journalPageSizes.map(value=>({value:String(value),label:String(value)})),String(normalizeJournalPageSize(prefs.pageSize())),value=>{
      const next=normalizeJournalPageSize(Number(value));
      state.page=1;
      void prefs.savePageSize(next).catch(error=>new Notice(String(error)));
      redraw();
    });
    size.addClass('fitness-journal-size');
    const rows=body.createDiv({cls:'fitness-journal-rows'});
    const navigation=body.createDiv({cls:'fitness-journal-navigation'});
    function navButton(key:string,icon:string,go:()=>number,cls:string):HTMLButtonElement {
      return iconAction(navigation,t(key),icon,()=>{state.page=go();redraw();},cls);
    }
    let pageCount=1;
    const first=navButton('journalFirst','chevrons-left',()=>1,'fitness-journal-first');
    const prev=navButton('journalPrevious','chevron-left',()=>state.page-1,'fitness-journal-prev');
    const pageText=navigation.createSpan({cls:'fitness-journal-page',attr:{'aria-live':'polite'}});
    const next=navButton('journalNext','chevron-right',()=>state.page+1,'fitness-journal-next');
    const last=navButton('journalLast','chevrons-right',()=>pageCount,'fitness-journal-last');
    sync=()=>{
      search.value=state.query;status.value=state.status;day.value=state.day;reason.value=reasonValue(state.reason);
    };
    redraw=()=>{
      const filtered=filterJournal(indexed,state);
      const page=paginateJournal(filtered,state.page,normalizeJournalPageSize(prefs.pageSize()));
      state.page=page.page;pageCount=page.pages;
      shown.setText(t('journalShown').replace('{from}',number.format(page.from)).replace('{to}',number.format(page.to)).replace('{total}',number.format(filtered.length)));
      pageText.setText(t('journalPage').replace('{page}',number.format(page.page)).replace('{pages}',number.format(page.pages)));
      first.disabled=prev.disabled=page.page===1;
      next.disabled=last.disabled=page.page===page.pages;
      navigation.hidden=page.pages===1;
      reset.hidden=!state.query&&!state.status&&!state.day&&state.reason===undefined;
      clear.hidden=!state.query;
      for(const select of [status,day,reason])select.title=select.selectedOptions[0]?.textContent??'';
      rows.empty();
      if(!page.items.length)rows.createEl('p',{text:t(entries.length?'journalNoMatches':'empty'),cls:'fitness-muted'});
      for(const entry of page.items){
        const row=rows.createDiv({cls:'fitness-journal-entry'});
        const text=row.createDiv({cls:'fitness-journal-description'});
        text.createEl('strong',{text:entry.result.workoutTitle});
        if(allPrograms)text.createSpan({text:entry.program,cls:'fitness-muted'});
        text.createSpan({text:entry.date,cls:'fitness-muted'});
        const result=text.createSpan({cls:'fitness-journal-status fitness-status-'+entry.result.status});
        decorativeIcon(result,statusIcons[entry.result.status],'fitness-journal-status-icon');
        result.createSpan({text:entry.status});
        result.setAttribute('aria-label',t('status')+': '+entry.status);
        if(entry.reason)text.createSpan({text:entry.reason,cls:'fitness-muted fitness-journal-reason'});
        iconAction(row,t('open'),'file-text',()=>app.workspace.getLeaf('tab').openFile(entry.file),'fitness-journal-open-note');
      }
    };
    redraw();
  }
  details.addEventListener('toggle',()=>{
    if(!details.isConnected)return;
    state.open=details.open;
    if(details.open)initialize();
  });
  if(state.open){details.open=true;initialize();}
  return {
    showReason(reason:string|null):void {
      Object.assign(state,{open:true,page:1,query:'',status:'',day:'',reason});
      details.open=true;initialize();sync();redraw();
      summary.focus({preventScroll:true});
      details.scrollIntoView({block:'start',inline:'nearest'});
    }
  };
}
