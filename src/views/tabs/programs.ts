import { App, Notice } from 'obsidian';
import { identifier, localDateKey, type TrainingProgram } from '../../domain/types';
import { calendarOrdinal } from '../../domain/schedule';
import { loadProgramMarkdown } from '../../domain/markdown';
import type { FitnessRepository } from '../../domain/repository';
import type { TrackerSettings } from '../../settings';
import type { UiLocale } from '../../locales';
import { calendarDateFormatter, formatCalendarKey } from '../../locales/dates';
import type { ViewText } from '../../locales/view';
import type { SessionController } from '../session-controller';
import { actionButton, pageHeading } from '../components/controls';
import { askText, openProgramEditor, confirmDeleteProgram } from '../dialogs/program-dialogs';

interface ProgramsHost {
  app:App;
  repo:FitnessRepository;
  settings:()=>TrackerSettings;
  saveSettings:()=>Promise<void>;
  t:ViewText;
  locale:UiLocale;
  session:SessionController;
  activeId:()=>string|null;
  activate:(id:string,resetSelection:boolean)=>Promise<void>;
  showAI:()=>Promise<void>;
  redraw:()=>Promise<void>;
}

export async function renderPrograms(root:HTMLElement,host:ProgramsHost):Promise<void> {
    const list=await host.repo.readPrograms();
    const dateFormat=calendarDateFormatter(host.locale);
    root.addClass('fitness-secondary-page');
    pageHeading(root,host.t('programs'));
    const actions=root.createDiv({cls:'fitness-row fitness-page-actions'});
    actionButton(actions,host.t('newProgram'),'plus',async()=>{
      const title=await askText(host.app,host.t('cancel'),host.t('programTitle'),host.t('newProgram'));
      if(!title)return;
      const program:TrainingProgram={format:'fitness-plan',schemaVersion:1,id:identifier('program'),version:1,title,days:[{
        id:'day-1',title:host.t('day')+' 1',blocks:[{id:'main',title:host.t('main'),required:true,exercises:[]}]}]};
      await host.repo.saveProgram(program);await host.activate(program.id,false);
    },'fitness-primary');
    actionButton(actions,host.t('example'),'clipboard-list',async()=>{const file=await host.repo.createExampleProgram();const p=loadProgramMarkdown(await host.app.vault.read(file));await host.activate(p.id,false);});
    actionButton(actions,host.t('ai'),'sparkles',async()=>{await host.showAI();});
    const activeId=host.activeId()||list[0]?.program.id;
    const cards=root.createDiv({cls:'fitness-program-list'});
    if(!list.length)cards.createEl('p',{text:host.t('noPrograms'),cls:'fitness-muted fitness-surface'});
    for(const entry of list){
      const active=entry.program.id===activeId;
      const row=cards.createDiv({cls:'fitness-program-entry fitness-surface'+(active?' fitness-program-active':'')});
      const heading=row.createDiv({cls:'fitness-program-heading'});
      heading.createEl('strong',{text:entry.program.title});
      heading.createSpan({text:host.t('cycleLength').replace('{count}',String(entry.program.days.length))+' · v'+entry.program.version,cls:'fitness-muted'});
      if(entry.program.description)heading.createEl('p',{text:entry.program.description,cls:'fitness-muted fitness-program-description'});
      const buttons=row.createDiv({cls:'fitness-row fitness-program-actions'});
      const activate=actionButton(buttons,host.t(active?'active':'makeActive'),active?'check-circle':'circle',async()=>{
        await host.activate(entry.program.id,true);
      },active?'is-selected':'');
      activate.setAttribute('aria-pressed',String(active));
      actionButton(buttons,host.t('edit'),'pencil',async()=>openProgramEditor(host.app,host.repo,host.t,entry.program,entry.file,host.redraw));
      actionButton(buttons,host.t('editJson'),'file-text',()=>host.app.workspace.getLeaf('tab').openFile(entry.file));
      const remove=actionButton(buttons,host.t('remove'),'trash-2',()=>confirmDeleteProgram(host.app,host.repo,host.t,entry.program,entry.file,host.activeId,host.redraw),'fitness-danger-action');
      remove.disabled=active;
      if(active)remove.title=host.t('activeDeleteHint');
      const anchorBox=row.createEl('details',{cls:'fitness-cycle-options'});
      const current=(host.settings().programCycleStartDates||{})[entry.program.id]||localDateKey();
      anchorBox.createEl('summary',{text:host.t('cycleConfigure')+' · '+host.t('cycleStart')+': '+formatCalendarKey(current,dateFormat)});
      const holder=anchorBox.createDiv({cls:'fitness-cycle-input-row'});
      const label=holder.createEl('label',{text:host.t('cycleStart')});
      const input=label.createEl('input',{type:'date'});
      input.value=current;
      input.lang=host.locale;
      input.setAttribute('aria-label',host.t('cycleStart'));
      input.addEventListener('change',()=>{
        const value=input.value;
        if(calendarOrdinal(value)===null){
          new Notice(host.t('cycleStart')+': invalid date');
          input.value=(host.settings().programCycleStartDates||{})[entry.program.id]||localDateKey();
          return;
        }
        host.settings().programCycleStartDates={...host.settings().programCycleStartDates,[entry.program.id]:value};
        host.session.clearManualSelection();
        void host.saveSettings().then(()=>host.redraw());
      });
      anchorBox.createEl('p',{text:host.t('cycleHelp'),cls:'fitness-hint'});
    }
  }

