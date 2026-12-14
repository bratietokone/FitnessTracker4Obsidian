import { App } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import { localDateKey } from '../../domain/types';
import { summarizeSessions } from '../../domain/progress';
import type { ViewText } from '../../locales/view';
import type { ProgramEntry, ProgramSelection } from '../types';
import { actionButton, decorativeIcon, pageHeading, section } from '../components/controls';

export async function renderProgress(root:HTMLElement,app:App,repo:FitnessRepository,t:ViewText,selection:ProgramSelection,choosePrograms:(parent:HTMLElement,programs:ProgramEntry[],chosen:string|undefined)=>void):Promise<void> {
    root.addClass('fitness-secondary-page');
    pageHeading(root,t('progress'));
    const {chosen,programs}=selection;
    if(!chosen) {section(root,t('noPrograms'));return;}
    const top=section(root,t('activeProgram'));
    top.addClass('fitness-surface','fitness-progress-selector');
    choosePrograms(top,programs,chosen.program.id);
    top.querySelector('select')?.setAttribute('aria-label',t('choose'));
    const results=(await repo.readResults()).filter(e=>e.result.programId===chosen.program.id);
    const counts=summarizeSessions(results.map(entry=>entry.result));
    const grid=root.createDiv({cls:'fitness-metrics'});
    const metrics=[['done','resultDone','check-circle'],['changed','changedCount','alert-circle'],['skipped','skipped','x-circle'],['recovery','recovery','coffee']] as const;
    for(const [key,label,icon] of metrics){
      const card=grid.createDiv({cls:'fitness-surface fitness-metric fitness-metric-'+key});
      const header=card.createDiv({cls:'fitness-metric-label'});
      decorativeIcon(header,icon,'fitness-metric-icon');
      header.createSpan({text:t(label)});
      card.createEl('strong',{text:String(counts[key]),cls:'fitness-metric-value'});
    }
    const details=root.createEl('details',{cls:'fitness-panel fitness-surface fitness-journal'});
    const summary=details.createEl('summary');
    decorativeIcon(summary,'history','fitness-surface-icon');
    summary.createSpan({text:t('history'),cls:'fitness-journal-title'});
    summary.createSpan({text:String(results.length),cls:'fitness-muted'});
    const rows=details.createDiv({cls:'fitness-journal-rows'});
    if(!results.length)rows.createEl('p',{text:t('empty'),cls:'fitness-muted'});
    for(const entry of results) {
      const row=rows.createDiv({cls:'fitness-journal-entry'});
      const text=row.createDiv({cls:'fitness-journal-description'});
      text.createEl('strong',{text:entry.result.workoutTitle});
      text.createSpan({text:localDateKey(new Date(entry.result.occurredAt)),cls:'fitness-muted'});
      const status=text.createSpan({text:t(entry.result.status==='done'?'resultDone':entry.result.status),cls:'fitness-journal-status fitness-status-'+entry.result.status});
      status.setAttribute('aria-label',t('status')+': '+status.textContent);
      actionButton(row,t('open'),'file-text',()=>app.workspace.getLeaf('tab').openFile(entry.file));
    }
    root.createEl('p',{text:t('progressChartHint'),cls:'fitness-muted fitness-progress-hint'});
}
