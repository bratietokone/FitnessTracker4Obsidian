import { App, Notice } from 'obsidian';
import { identifier, localDateKey, type TrainingProgram } from '../../domain/types';
import { calendarOrdinal } from '../../domain/schedule';
import { loadProgramMarkdown } from '../../domain/markdown';
import type { FitnessRepository } from '../../domain/repository';
import type { TrackerSettings } from '../../settings';
import type { ViewText } from '../../locales/view';
import type { SessionController } from '../session-controller';
import { button, section } from '../components/controls';
import { askText, openProgramEditor, confirmDeleteProgram } from '../dialogs/program-dialogs';

interface ProgramsHost {
  app:App;
  repo:FitnessRepository;
  settings:()=>TrackerSettings;
  saveSettings:()=>Promise<void>;
  t:ViewText;
  session:SessionController;
  activeId:()=>string|null;
  activate:(id:string,resetSelection:boolean)=>Promise<void>;
  showAI:()=>Promise<void>;
  redraw:()=>Promise<void>;
}

export async function renderPrograms(root:HTMLElement,host:ProgramsHost):Promise<void> {
    const list=await host.repo.readPrograms();
    const panel=section(root,host.t('programs'));
    const actions=panel.createDiv({cls:'fitness-row'});
    button(actions,host.t('newProgram'),async()=>{
      const title=await askText(host.app,host.t('cancel'),host.t('programTitle'),'New program');
      if(!title)return;
      const program:TrainingProgram={format:'fitness-plan',schemaVersion:1,id:identifier('program'),version:1,title,days:[{
        id:'day-1',title:host.t('day')+' 1',blocks:[{id:'main',title:host.t('main'),required:true,exercises:[]}]}]};
      await host.repo.saveProgram(program);await host.activate(program.id,false);
    },'fitness-primary');
    button(actions,host.t('example'),async()=>{const file=await host.repo.createExampleProgram();const p=loadProgramMarkdown(await host.app.vault.read(file));await host.activate(p.id,false);});
    button(actions,host.t('ai'),async()=>{await host.showAI();});
    const activeId=host.activeId()||list[0]?.program.id;
    for(const entry of list){
      const row=panel.createDiv({cls:'fitness-program-entry'});
      const heading=row.createDiv({cls:'fitness-program-heading'});
      heading.createEl('strong',{text:entry.program.title});
      heading.createSpan({text:' · '+entry.program.days.length+' '+host.t('day')+' · v'+entry.program.version,cls:'fitness-muted'});
      const buttons=row.createDiv({cls:'fitness-row fitness-program-actions'});
      const active=entry.program.id===activeId;
      button(buttons,host.t('active'),async()=>{
        await host.activate(entry.program.id,true);
      },active?'is-selected':'');
      button(buttons,host.t('edit'),async()=>openProgramEditor(host.app,host.repo,host.t,entry.program,entry.file,host.redraw));
      button(buttons,host.t('editJson'),()=>host.app.workspace.getLeaf('tab').openFile(entry.file));
      const remove=button(buttons,host.t('remove'),()=>confirmDeleteProgram(host.app,host.repo,host.t,entry.program,entry.file,host.activeId,host.redraw),'fitness-danger-action');
      remove.disabled=active;
      if(active)remove.title=host.t('activeDeleteHint');
      const anchorBox=row.createEl('details',{cls:'fitness-cycle-options'});
      const current=(host.settings().programCycleStartDates||{})[entry.program.id]||localDateKey();
      anchorBox.createEl('summary',{text:host.t('cycleConfigure')+' · '+host.t('cycleStart')+': '+current});
      const holder=anchorBox.createDiv({cls:'fitness-cycle-input-row'});
      const label=holder.createEl('label',{text:host.t('cycleStart')});
      const input=holder.createEl('input',{type:'date'});
      input.value=current;
      input.setAttribute('aria-label',host.t('cycleStart'));
      label.htmlFor='fitness-anchor-'+entry.program.id;
      input.id='fitness-anchor-'+entry.program.id;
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

