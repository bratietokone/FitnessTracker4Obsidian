import { App, Notice, TFile } from 'obsidian';
import type { FitnessRepository } from '../domain/repository';
import type { TrainingProgram, Workout, WorkoutStatus, SessionResult } from '../domain/types';
import { createSessionResult, withSessionOutcome } from '../domain/session';
import type { TrackerSettings } from '../settings';
import type { ViewText } from '../locales/view';
import { resolveSessionTarget } from './dialogs/session-dialog';

interface SessionHost {
  app:App;
  repo:FitnessRepository;
  settings:()=>TrackerSettings;
  saveSettings:()=>Promise<void>;
  t:ViewText;
  redraw:()=>Promise<void>;
}

/** Transient workout state belongs to one workspace view, not persisted settings. */
export class SessionController {
  manualWorkoutSelection: {programId:string;date:string;workoutId:string} | null = null;
  deviation: 'partial' | 'skipped' | 'modified' | null = null;
  reason = '';
  comment = '';
  newSessionDraft = false;
  constructor(private readonly host:SessionHost) {}
  resetSelection(clearDeviation:boolean):void {
    this.manualWorkoutSelection=null;
    this.newSessionDraft=false;
    if(clearDeviation)this.deviation=null;
  }
  clearManualSelection():void { this.manualWorkoutSelection=null; }

  async saveSession(program:TrainingProgram,workout:Workout,status:WorkoutStatus,file?:TFile,old?:SessionResult):Promise<void> {
    const target=await resolveSessionTarget(this.host.app,this.host.t,this.host.settings().sameDayPolicy,this.newSessionDraft,file,old);
    if(!target){this.deviation=null;await this.host.redraw();return;}
    const outcome={status,reason:this.reason,comment:this.comment};
    const result=target.old ? withSessionOutcome(target.old,outcome) : createSessionResult(program,workout,outcome);
    await this.host.repo.saveResult(result,target.file);
    if(result.reason && !['time','fatigue','unwell','pain','equipment','changed'].includes(result.reason)) {
      const known=this.host.settings().customReasons||[];
      if(!known.includes(result.reason)) {
        this.host.settings().customReasons=[...known,result.reason];
        await this.host.saveSettings();
      }
    }
    this.deviation=null;this.newSessionDraft=false;this.reason='';this.comment='';
    new Notice(this.host.t('resultSaved'));await this.host.redraw();
  }

}
