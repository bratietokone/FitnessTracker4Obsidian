import type { Prescription } from '../../domain/types';
import type { ViewText } from '../../locales/view';
import { field } from './controls';

/** Prescription settings are independent of the shared exercise card. */
export function renderPrescriptionFields(parent:HTMLElement,t:ViewText,ex:Prescription,changed:()=>void=()=>{}):void {
  const box=parent.createDiv({cls:'fitness-program-load-fields'});
  field(box,t('sets'),String(ex.sets??''),v=>{ex.sets=v.trim()?Number(v):undefined;}).addClass('fitness-program-sets');
  field(box,t('reps'),ex.reps??'',v=>{ex.reps=v||undefined;}).addClass('fitness-program-reps');
  field(box,t('duration'),String(ex.durationMinutes??''),v=>{ex.durationMinutes=v.trim()?Number(v):undefined;}).addClass('fitness-program-duration');
  field(box,t('exerciseWeightKg'),String(ex.weightKg??''),v=>{ex.weightKg=v.trim()?Number(v):undefined;}).addClass('fitness-program-weight');
  field(box,t('exercisePrescriptionDetails'),ex.details??'',v=>{ex.details=v||undefined;},true);
  box.addEventListener('input',changed);
  // Preserve structured targets imported by AI. Editing them belongs to the AI contract step.
  if(ex.target!==undefined)box.createEl('p',{text:t('exerciseStructuredTargetHint'),cls:'fitness-muted fitness-program-target-hint'});
}
