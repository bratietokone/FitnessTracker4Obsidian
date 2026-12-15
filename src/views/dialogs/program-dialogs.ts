import { App, Modal, Notice, TFile } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import { identifier, type TrainingProgram, type Prescription } from '../../domain/types';
import { validateProgram } from '../../domain/validation';
import type { ViewText } from '../../locales/view';
import { actionButton, button, field } from '../components/controls';
import { exerciseIndex, referencedExercise, attachExercise } from '../../domain/exercise-references';
import { exerciseKey, type ExerciseCard } from '../../domain/exercise';
import { muscles } from '../../domain/exercise-library';
import { ExercisePicker } from './exercise-picker';
import { openExerciseEditor } from './exercise-editor';
import { renderExerciseImage } from '../components/exercise-content';
import { renderPrescriptionFields } from '../components/prescription-fields';

export async function confirmDeleteProgram(app:App,repo:FitnessRepository,t:ViewText,program:TrainingProgram,file:TFile,activeId:()=>string|null,redraw:()=>Promise<void>):Promise<void> {
    const active=activeId();
    if(program.id===active){
      new Notice(t('activeDeleteHint'));
      return;
    }
    const modal=new Modal(app);
    modal.setTitle(t('deleteConfirmTitle'));
    modal.contentEl.createEl('p',{text:t('deleteConfirm').replace('{title}',program.title)});
    const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
    button(actions,t('remove'),async()=>{
      const nowActive=activeId();
      if(program.id===nowActive){new Notice(t('activeDeleteHint'));modal.close();return;}
      await repo.deleteProgram(program,file);
      modal.close();await redraw();
    },'fitness-danger-action');
    button(actions,t('cancel'),()=>modal.close());
    modal.open();
  }

export async function askText(app:App,cancelLabel:string,title:string,value:string):Promise<string|null> {
    return new Promise(resolve=>{
      const modal=new class extends Modal {
        private accepted=false;
        onOpen():void{
          this.contentEl.createEl('h3',{text:title});
          const input=this.contentEl.createEl('input',{cls:'fitness-modal-input'});input.value=value;
          input.focus();
          const actions=this.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
          const ok=actions.createEl('button',{text:'OK'});
          const commit=()=>{this.accepted=true;resolve(input.value.trim());this.close();};
          ok.addEventListener('click',commit);
          const cancel=actions.createEl('button',{text:cancelLabel});
          cancel.addEventListener('click',()=>this.close());
          input.addEventListener('keydown',e=>{if(e.key==='Enter')commit();});
        }
        onClose():void {this.contentEl.empty();if(!this.accepted)resolve(null);}
      }(app);
      modal.open();
    });
  }

export async function openProgramEditor(app:App,repo:FitnessRepository,t:ViewText,program:TrainingProgram,file:TFile,redraw:()=>Promise<void>):Promise<void>{
    const draft:TrainingProgram=JSON.parse(JSON.stringify(program));
    const folder=repo.getFolder('exercisesFolder');
    let cards=await repo.readExercises();
    let index=exerciseIndex(cards.map(entry=>entry.exercise));
    let closed=false,saving=false;
    const modal=new class extends Modal {onClose():void{closed=true;this.contentEl.empty();}}(app);
    modal.modalEl.addClass('fitness-editor-dialog','fitness-program-editor');
    modal.setTitle(t('edit')+': '+program.title);
    const container=modal.contentEl;
    container.addClass('fitness-editor-modal','fitness-program-editor-body');
    const reloadCards=async()=>{
      if(repo.getFolder('exercisesFolder')!==folder)throw new Error('Exercise storage folder changed');
      cards=await repo.readExercises();index=exerciseIndex(cards.map(entry=>entry.exercise));
    };
    const chooseCard=async(onSelected:(card:ExerciseCard)=>void)=>{
      await reloadCards();
      if(closed)return;
      if(!cards.length){new Notice(t('exerciseLibraryEmpty'));return;}
      new ExercisePicker(app,t,cards.map(entry=>entry.exercise),card=>{if(!closed)onSelected(card);}).open();
    };
    const createCard=async(onSelected:(card:ExerciseCard)=>void,initialTitle='')=>{
      await reloadCards();if(closed)return;
      const all=cards.map(entry=>entry.exercise);
      const unique=(values:string[])=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
      await openExerciseEditor(app,repo,t,{category:unique(all.map(card=>card.category??'')),muscle:unique(all.flatMap(muscles)),equipment:unique(all.flatMap(card=>card.equipment))},async id=>{
        if(closed)return;
        await reloadCards();const card=index.get(exerciseKey(id));
        if(!card)throw new Error('Created exercise not found');
        onSelected(card);
      },undefined,initialTitle);
    };
    const draw=()=>{
      if(closed)return;
      container.empty();
      field(container,t('programTitle'),draft.title,v=>draft.title=v);
      field(container,t('description'),draft.description||'',v=>draft.description=v,true);
      for(const day of draft.days){
        const card=container.createDiv({cls:'fitness-panel fitness-program-day'});
        field(card,t('dayTitle'),day.title,v=>day.title=v);
        for(const block of day.blocks){
          const b=card.createDiv({cls:'fitness-editor-block'});
          field(b,t('blockTitle'),block.title,v=>block.title=v);
          const label=b.createEl('label',{cls:'fitness-checkbox'});
          const box=label.createEl('input',{type:'checkbox'});box.checked=block.required;
          label.createSpan({text:t('required')});
          box.addEventListener('change',()=>block.required=box.checked);
          for(const ex of block.exercises){
            const exRow=b.createDiv({cls:'fitness-editor-exercise'});
            const card=referencedExercise(ex,index);
            const header=exRow.createDiv({cls:'fitness-program-exercise-header'});
            const identity=header.createDiv({cls:'fitness-program-exercise-identity'});
            if(card){
              const entry=cards.find(item=>item.exercise===card);
              if(entry)renderExerciseImage(identity,app,card,entry.file,true);
              const label=identity.createDiv({cls:'fitness-program-exercise-label'});
              label.createEl('strong',{text:card.title});
              label.createSpan({text:t('exerciseLinked'),cls:'fitness-muted'});
            }else{
              field(identity,t('name'),ex.name,v=>ex.name=v);
              identity.createEl('p',{text:t(ex.exerciseId?'exerciseReferenceMissing':'exerciseLegacyUnlinked'),cls:'fitness-muted'});
            }
            const links=header.createDiv({cls:'fitness-row fitness-program-exercise-links'});
            const bind=(selected:ExerciseCard)=>{attachExercise(ex,selected);draw();};
            actionButton(links,t(card?'exerciseChangeLink':'exerciseSelectFromLibrary'),'library',()=>chooseCard(bind),'fitness-program-select-exercise');
            if(!card)actionButton(links,t('exerciseCreateAndLink'),'plus',()=>createCard(bind,ex.name),'fitness-program-create-link');
            actionButton(links,t('remove'),'x',()=>{block.exercises=block.exercises.filter(e=>e!==ex);draw();},'fitness-danger-action fitness-program-remove-prescription');
            renderPrescriptionFields(exRow,t,ex);
          }
          const add=b.createDiv({cls:'fitness-row fitness-program-add-exercise'});
          const append=(card:ExerciseCard)=>{const ex:Prescription={id:identifier('prescription'),name:card.title,exerciseId:card.id};block.exercises.push(ex);draw();};
          actionButton(add,t('exerciseSelectFromLibrary'),'library',()=>chooseCard(append),'fitness-program-add-existing');
          actionButton(add,t('exerciseCreateAndLink'),'plus',()=>createCard(append),'fitness-program-add-new');
          add.createEl('p',{text:t('exerciseCreateIndependentHint'),cls:'fitness-muted'});
          const blockActions=b.createDiv({cls:'fitness-program-section-actions'});
          actionButton(blockActions,t('remove')+': '+t('blockTitle'),'trash-2',()=>{day.blocks=day.blocks.filter(it=>it!==block);draw();},'fitness-danger-action');
        }
        const dayActions=card.createDiv({cls:'fitness-program-section-actions'});
        actionButton(dayActions,t('addBlock'),'plus',()=>{day.blocks.push({id:identifier('block'),title:t('main'),required:true,exercises:[]});draw();});
        actionButton(dayActions,t('remove')+': '+t('day'),'trash-2',()=>{draft.days=draft.days.filter(d=>d!==day);draw();},'fitness-danger-action');
      }
      actionButton(container,t('addDay'),'plus',()=>{draft.days.push({id:identifier('day'),title:t('day'),blocks:[]});draw();});
      const footer=container.createDiv({cls:'fitness-row fitness-dialog-actions'});
      const save=button(footer,t('save'),async()=>{
        if(saving||closed)return;
        const check=validateProgram(draft);
        if(!check.ok) {new Notice(check.errors.join('; '));return;}
        saving=true;save.disabled=true;
        try{
          await reloadCards();
          if(closed)return;
          const original=new Map(program.days.flatMap(day=>day.blocks.flatMap(block=>block.exercises.map(ex=>[JSON.stringify([day.id,ex.id]),ex] as const))));
          for(const day of draft.days)for(const block of day.blocks)for(const ex of block.exercises){
            const prior=original.get(JSON.stringify([day.id,ex.id]));
            const card=referencedExercise(ex,index);
            if(ex.exerciseId&&ex.exerciseId!==prior?.exerciseId&&!card)throw new Error(t('exerciseReferenceMissing'));
            if(card)attachExercise(ex,card);
          }
          draft.version=program.version+1;
          await repo.saveProgram(draft,file,program);
          modal.close();new Notice(t('programSaved'));await redraw();
        }finally{saving=false;save.disabled=false;}
      },'fitness-primary');
      button(footer,t('cancel'),()=>{if(!saving)modal.close();});
    };
    draw();modal.open();
  }
