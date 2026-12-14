import { App, Component, MarkdownRenderer, Modal, TFile } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import type { Prescription } from '../../domain/types';
import type { ViewText } from '../../locales/view';
import { button } from '../components/controls';

export async function openExerciseDialog(app:App,repo:FitnessRepository,renderer:Component,t:ViewText,ex:Prescription):Promise<void> {
    const exerciseId=ex.exerciseId||ex.id;
    const dir=repo.getFolder('exercisesFolder');
    const path=repo.exercisePath(exerciseId);
    const filename=path.slice(dir.length+1,-3);
    const current=app.vault.getAbstractFileByPath(path);
    if(current && !(current instanceof TFile))throw new Error('Exercise path is not a Markdown file');
    const file=current instanceof TFile?current:undefined;
    const modal=new Modal(app);
    modal.modalEl.addClass('fitness-exercise-dialog');
    modal.setTitle(ex.name);
    const preview=modal.contentEl.createDiv({cls:'fitness-exercise-preview markdown-rendered'});
    if(file){
      repo.assertFileInFolder(file,'exercisesFolder');
      const markdown=await app.vault.read(file);
      const body=markdown.replace(/^---\s*\n[\s\S]*?\n---\s*\n/,'');
      await MarkdownRenderer.render(app,body,preview,file.path,renderer);
    } else {
      preview.createEl('p',{text:t('exerciseMissing'),cls:'fitness-muted'});
    }
    const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
    button(actions,t('editExercise'),async()=>{
      if(repo.exercisePath(exerciseId)!==path)throw new Error('Exercise storage folder changed');
      let target=file;
      if(target){
        repo.assertFileInFolder(target,'exercisesFolder');
        if(target.path!==path)throw new Error('Exercise file moved');
      }
      if(!target){
        await repo.ensureFolder(dir);
        target=await app.vault.create(path,[
          '---','type: fitness-exercise','exercise_id: '+JSON.stringify(filename),
          'title: '+JSON.stringify(ex.name),'---','',
          '# '+ex.name,'','## Instructions','','','## Images','',''
        ].join('\n'));
      }
      modal.close();
      await app.workspace.getLeaf('tab').openFile(target);
    },'fitness-primary');
    button(actions,t('cancel'),()=>modal.close());
    modal.open();
  }
