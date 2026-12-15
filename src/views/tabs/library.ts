import { Component, Notice, type App, type TFile } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import { exerciseKey } from '../../domain/exercise';
import { exercisePrograms, filterLibrary, libraryOptions, muscles, type LibraryFilters, type LibraryItem, type LibrarySort } from '../../domain/exercise-library';
import { normalizePageSize, pageSizes, paginate, type PageSize } from '../../domain/pagination';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { actionButton, button, decorativeIcon, iconAction, labeledSelect, pageHeading } from '../components/controls';
import { renderExerciseContent, renderExerciseImage } from '../components/exercise-content';
import { confirmDeleteExercise, openExerciseEditor } from '../dialogs/exercise-editor';

export interface LibraryState extends LibraryFilters {page:number;selected:string|null}
export const newLibraryState=():LibraryState=>({query:'',category:'',muscle:'',equipment:'',sort:'title',page:1,selected:null});
interface Host {
  app:App;repo:FitnessRepository;t:ViewText;locale:UiLocale;
  state:LibraryState;pageSize:()=>PageSize;savePageSize:(size:PageSize)=>Promise<void>;
  signal:AbortSignal;renderer:Component;redraw:()=>Promise<void>;
}
interface Entry extends LibraryItem {file:TFile}
const sortLabels:Record<LibrarySort,string>={title:'exerciseSortTitle',added:'exerciseSortAdded',modified:'exerciseSortModified',usage:'exerciseSortUsage'};
export async function renderLibrary(root:HTMLElement,host:Host):Promise<void> {
  const {app,repo,t,locale,state,signal}=host;
  const [cards,programs]=await Promise.all([repo.readExercises(),repo.readPrograms()]);
  if(signal.aborted)return;
  const usage=exercisePrograms(programs.map(e=>e.program));
  const entries:Entry[]=cards.map(({exercise,file})=>({exercise,file,created:file.stat.ctime,modified:file.stat.mtime,programs:usage.get(exerciseKey(exercise.id))??[]}));
  const number=new Intl.NumberFormat(locale);
  const opts=libraryOptions(entries,locale);
  for(const key of ['category','muscle','equipment'] as const)if(!opts[key].includes(state[key]))state[key]='';
  root.addClass('fitness-secondary-page','fitness-library');
  let detailRenderer:Component|null=null;
  function disposeDetail():void {
    if(detailRenderer){host.renderer.removeChild(detailRenderer);detailRenderer=null;}
  }
  signal.addEventListener('abort',disposeDetail,{once:true});
  function list():void {
    if(signal.aborted)return;
    disposeDetail();state.selected=null;root.empty();
    const heading=pageHeading(root,t('exercises'));
    actionButton(heading,t('addExercise'),'plus',()=>openExerciseEditor(app,repo,t,opts,async id=>{
      if(signal.aborted)return;state.selected=exerciseKey(id);await host.redraw();
    }),'fitness-primary fitness-library-add');
    const controls=root.createDiv({cls:'fitness-panel fitness-surface fitness-library-controls'});
    const searchBox=controls.createDiv({cls:'fitness-journal-search-box'});
    decorativeIcon(searchBox,'search','fitness-journal-search-icon');
    const search=searchBox.createEl('input',{type:'search',cls:'fitness-journal-search fitness-library-search',placeholder:t('exerciseSearch'),attr:{'aria-label':t('exerciseSearch')}});
    search.value=state.query;
    search.addEventListener('input',()=>{state.query=search.value;state.page=1;draw();});
    const clear=iconAction(searchBox,t('journalClearSearch'),'x',()=>{
      state.query='';search.value='';state.page=1;draw();search.focus();
    },'fitness-journal-clear-search');
    const filterPanel=controls.createDiv({cls:'fitness-journal-filter-panel fitness-library-filter-panel'});
    const fields=filterPanel.createDiv({cls:'fitness-journal-fields fitness-library-fields'});
    const selects=(['category','muscle','equipment'] as const).map(key=>{
      const labels={category:['exerciseCategory','exerciseAllCategories'],muscle:['exerciseMuscles','exerciseAllMuscles'],equipment:['exerciseEquipment','exerciseAllEquipment']};
      const [label,all]=labels[key];
      const select=labeledSelect(fields,t(label),[{value:'',label:t(all)},...opts[key].map(value=>({value,label:value}))],state[key],value=>{
        state[key]=value;state.page=1;draw();
      });
      select.addClass('fitness-library-'+key);
      return select;
    });
    const reset=actionButton(filterPanel,t('journalReset'),'rotate-ccw',()=>{
      Object.assign(state,{query:'',category:'',muscle:'',equipment:'',page:1});
      search.value='';for(const select of selects)select.value='';draw();search.focus();
    },'fitness-journal-reset');
    const toolbar=controls.createDiv({cls:'fitness-journal-toolbar fitness-library-toolbar'});
    const sort=labeledSelect(toolbar,t('exerciseSort'),Object.entries(sortLabels).map(([value,label])=>({value,label:t(label)})),state.sort,value=>{
      state.sort=value as LibrarySort;state.page=1;draw();
    });
    sort.addClass('fitness-library-sort');
    const size=labeledSelect(toolbar,t('journalPageSize'),pageSizes.map(value=>({value:String(value),label:String(value)})),String(normalizePageSize(host.pageSize())),value=>{
      state.page=1;void host.savePageSize(normalizePageSize(Number(value))).catch(error=>new Notice(String(error)));draw();
    });
    size.addClass('fitness-journal-size','fitness-library-size');
    const shown=root.createEl('p',{cls:'fitness-muted fitness-library-shown',attr:{'aria-live':'polite'}});
    const rows=root.createDiv({cls:'fitness-library-rows'});
    const navigation=root.createDiv({cls:'fitness-journal-navigation fitness-library-navigation'});
    let pages=1;
    const nav=(label:string,icon:string,go:()=>number,cls:string)=>iconAction(navigation,t(label),icon,()=>{state.page=go();draw();},cls);
    const first=nav('journalFirst','chevrons-left',()=>1,'fitness-library-first');
    const prev=nav('journalPrevious','chevron-left',()=>state.page-1,'fitness-library-prev');
    const pageText=navigation.createSpan({cls:'fitness-journal-page',attr:{'aria-live':'polite'}});
    const next=nav('journalNext','chevron-right',()=>state.page+1,'fitness-library-next');
    const last=nav('journalLast','chevrons-right',()=>pages,'fitness-library-last');
    function draw():void {
      if(signal.aborted)return;
      const filtered=filterLibrary(entries,state,locale);
      const page=paginate(filtered,state.page,normalizePageSize(host.pageSize()));
      pages=page.pages;state.page=page.page;
      shown.setText(t('journalShown').replace('{from}',number.format(page.from)).replace('{to}',number.format(page.to)).replace('{total}',number.format(filtered.length)));
      pageText.setText(t('journalPage').replace('{page}',number.format(page.page)).replace('{pages}',number.format(page.pages)));
      first.disabled=prev.disabled=page.page===1;next.disabled=last.disabled=page.page===page.pages;navigation.hidden=page.pages===1;
      clear.hidden=!state.query;reset.hidden=!state.query&&!state.category&&!state.muscle&&!state.equipment;
      for(const select of [...selects,sort])select.title=select.selectedOptions[0]?.textContent??'';
      rows.empty();
      if(!page.items.length)rows.createEl('p',{cls:'fitness-panel fitness-surface fitness-muted',text:t(entries.length?'journalNoMatches':'exerciseLibraryEmpty')});
      for(const entry of page.items){
        const {exercise,file}=entry;
        const row=button(rows,'',()=>detail(entry),'fitness-library-card');
        row.dataset.exerciseId=exercise.id;
        renderExerciseImage(row,app,exercise,file,true);
        const info=row.createSpan({cls:'fitness-library-card-info'});
        info.createEl('strong',{text:exercise.title});
        for(const value of [exercise.category,muscles(exercise).join(' · '),exercise.equipment.join(' · ')])if(value)info.createSpan({text:value,cls:'fitness-muted'});
        info.createSpan({text:t('exerciseUsageCount').replace('{count}',number.format(entry.programs.length)),cls:'fitness-muted'});
        decorativeIcon(row,'chevron-right','fitness-library-card-arrow');
      }
    }
    draw();
  }
  async function detail(entry:Entry):Promise<void> {
    if(signal.aborted)return;
    disposeDetail();state.selected=exerciseKey(entry.exercise.id);root.empty();
    const back=actionButton(root,t('exercises'),'arrow-left',()=>{list();root.querySelector<HTMLButtonElement>('.fitness-library-card[data-exercise-id="'+entry.exercise.id+'"]')?.focus();},'fitness-library-back');
    const heading=pageHeading(root,entry.exercise.title);
    heading.addClass('fitness-library-detail-heading');
    const panel=root.createDiv({cls:'fitness-panel fitness-surface fitness-library-detail'});
    const component=new Component();
    detailRenderer=component;host.renderer.addChild(component);
    await renderExerciseContent(panel,app,component,t,entry.exercise,entry.file);
    if(signal.aborted||detailRenderer!==component)return;
    const usagePanel=root.createEl('details',{cls:'fitness-panel fitness-surface fitness-library-usage'});
    const summary=usagePanel.createEl('summary');
    decorativeIcon(summary,'clipboard-list','fitness-surface-icon');
    summary.createSpan({text:t('exerciseUsedInPrograms'),cls:'fitness-library-usage-title'});
    summary.createSpan({text:number.format(entry.programs.length),cls:'fitness-muted'});
    if(entry.programs.length){
      const list=usagePanel.createEl('ul');
      for(const program of entry.programs)list.createEl('li',{text:program.title});
    }else usagePanel.createEl('p',{text:t('exerciseUnused'),cls:'fitness-muted'});
    const actions=root.createDiv({cls:'fitness-program-actions fitness-library-detail-actions'});
    actionButton(actions,t('exerciseEditCard'),'pencil',()=>openExerciseEditor(app,repo,t,opts,async id=>{
      if(signal.aborted)return;state.selected=exerciseKey(id);await host.redraw();
    },entry),'fitness-library-edit');
    actionButton(actions,t('open'),'file-text',async()=>{
      repo.assertFileInFolder(entry.file,'exercisesFolder');
      await app.workspace.getLeaf('tab').openFile(entry.file);
    },'fitness-library-open');
    const remove=actionButton(actions,t('exerciseDeleteCard'),'trash-2',()=>confirmDeleteExercise(app,repo,t,entry,async()=>{
      if(signal.aborted)return;state.selected=null;await host.redraw();
    }),'fitness-danger-action fitness-library-delete');
    if(entry.programs.length){remove.disabled=true;remove.title=t('exerciseDeleteUsed');}
    back.focus({preventScroll:true});
  }
  const selected=entries.find(entry=>exerciseKey(entry.exercise.id)===state.selected);
  if(selected)await detail(selected);else list();
}
