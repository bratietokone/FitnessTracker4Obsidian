import { App, Component, Modal } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import type { Prescription } from '../../domain/types';
import type { ViewText } from '../../locales/view';
import { button } from '../components/controls';
import { renderExerciseContent } from '../components/exercise-content';

class ExerciseModal extends Modal {
  readonly renderer=new Component();
  onOpen():void {this.renderer.load();}
  onClose():void {this.renderer.unload();this.contentEl.empty();}
}
export async function openExerciseDialog(app:App,repo:FitnessRepository,t:ViewText,ex:Prescription):Promise<void> {
  const exerciseId=ex.exerciseId||ex.id;
  const entry=await repo.findExercise(exerciseId);
  const modal=new ExerciseModal(app);
  modal.modalEl.addClass('fitness-exercise-dialog');
  modal.setTitle(entry?.exercise.title??ex.name);
  const preview=modal.contentEl.createDiv({cls:'fitness-exercise-preview'});
  const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
  button(actions,t('editExercise'),async()=>{
    let target=entry?.file;
    if(target)repo.assertFileInFolder(target,'exercisesFolder');
    else target=await repo.createExercise({id:exerciseId,title:ex.name,aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],body:'\n## '+t('exerciseDescription')+'\n\n'});
    modal.close();
    await app.workspace.getLeaf('tab').openFile(target);
  },'fitness-primary');
  button(actions,t('cancel'),()=>modal.close());
  modal.open();
  if(entry)await renderExerciseContent(preview,app,modal.renderer,t,entry.exercise,entry.file);
  else preview.createEl('p',{text:t('exerciseMissing'),cls:'fitness-muted'});
}
