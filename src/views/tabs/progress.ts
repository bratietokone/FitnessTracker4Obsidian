import { App } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import { localDateKey } from '../../domain/types';
import type { ViewText } from '../../locales/view';
import type { ProgramEntry, ProgramSelection } from '../types';
import { button, section } from '../components/controls';

export async function renderProgress(root:HTMLElement,app:App,repo:FitnessRepository,t:ViewText,selection:ProgramSelection,choosePrograms:(parent:HTMLElement,programs:ProgramEntry[],chosen:string|undefined)=>void):Promise<void> {
    const {chosen,programs}=selection;
    if(!chosen) {section(root,t('noPrograms'));return;}
    const top=section(root,t('choose'));choosePrograms(top,programs,chosen.program.id);
    const results=(await repo.readResults()).filter(e=>e.result.programId===chosen.program.id);
    const counts={done:0,changed:0,skipped:0,recovery:0};
    for(const r of results) {
      if(r.result.status==='done')counts.done++;
      else if(r.result.status==='recovery')counts.recovery++;
      else if(r.result.status==='skipped')counts.skipped++;
      else counts.changed++;
    }
    const summary=section(root,t('totals'));
    summary.createEl('p',{text:counts.done+' / '+counts.changed+' / '+counts.skipped+'  ('+counts.recovery+' '+t('recovery')+')'});
    const details=root.createEl('details',{cls:'fitness-panel fitness-journal'});
    details.createEl('summary',{text:t('history')+' · '+results.length});
    const rows=details.createDiv();
    if(!results.length)rows.createEl('p',{text:t('empty')});
    for(const entry of results) {
      const row=rows.createDiv({cls:'fitness-program-entry'});
      row.createEl('span',{text:localDateKey(new Date(entry.result.occurredAt))+' · '+entry.result.workoutTitle+' · '+(entry.result.status==='done'?t('resultDone'):t(entry.result.status))});
      button(row,t('open'),()=>app.workspace.getLeaf('tab').openFile(entry.file));
    }
    const foot=root.createEl('p',{cls:'fitness-muted'});
    foot.setText('Charts: use Obsidian Bases / Bases Chart Views with type = fitness-result and observed measurement fields. Planned reps are never counted as measured results.');
  }
