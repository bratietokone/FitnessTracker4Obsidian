import { App, Modal, Notice, TFile, setIcon } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import { identifier, type TrainingProgram, type Prescription } from '../../domain/types';
import { validateProgram } from '../../domain/validation';
import type { ViewText } from '../../locales/view';
import { actionButton, button, decorativeIcon, field, iconAction } from '../components/controls';
import { exerciseIndex, referencedExercise, attachExercise } from '../../domain/exercise-references';
import { exerciseKey, type ExerciseCard } from '../../domain/exercise';
import { muscles } from '../../domain/exercise-library';
import { ExercisePicker } from './exercise-picker';
import { openExerciseEditor } from './exercise-editor';
import { renderExerciseImage } from '../components/exercise-content';
import { renderPrescriptionFields } from '../components/prescription-fields';
import { EditorDisclosures, HeadingRenameSession, editableHeading, prescriptionSummary } from '../components/editor-disclosures';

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
    const modal=new class extends Modal {onClose():void{closed=true;renames.cancel();this.contentEl.empty();}}(app);
    const renames=new HeadingRenameSession(app,modal.scope);
    modal.modalEl.addClass('fitness-editor-dialog','fitness-program-editor');
    modal.setTitle(t('edit')+': '+program.title);
    const frame=modal.contentEl;
    frame.addClass('fitness-editor-modal','fitness-program-editor-frame');
    const container=frame.createDiv({cls:'fitness-program-editor-body'});
    const footer=frame.createDiv({cls:'fitness-row fitness-dialog-actions fitness-program-editor-footer'});
    const disclosures=new EditorDisclosures();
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
      renames.cancel();
      disclosures.capture();
      const scroll=container.scrollTop;
      container.empty();
      field(container,t('programTitle'),draft.title,v=>draft.title=v);
      field(container,t('description'),draft.description||'',v=>draft.description=v,true);
      container.createEl('p',{text:t('exerciseCreateIndependentHint'),cls:'fitness-muted fitness-program-editor-hint'});
      container.createEl('h3',{text:t('programDays'),cls:'fitness-program-days-heading'});
      for(const [dayIndex,day] of draft.days.entries()){
        const {summary:daySummary,content:card}=disclosures.section(container,day,'fitness-panel fitness-program-day',dayIndex===0);
        daySummary.createSpan({cls:'fitness-program-day-number',text:String(dayIndex+1),attr:{'aria-label':t('day')+' '+(dayIndex+1)}});
        const dayLabel=daySummary.createDiv({cls:'fitness-editor-summary-label'});
        editableHeading(dayLabel,daySummary,renames,t('programRenameDay'),t('programConfirmRename'),day.title,v=>{day.title=v;});
        dayLabel.createSpan({cls:'fitness-muted',text:day.kind==='recovery'&&!day.blocks.length?t('recovery'):t('programBlockCount').replace('{count}',String(day.blocks.length))+' · '+t('exerciseCount').replace('{count}',String(day.blocks.reduce((sum,b)=>sum+b.exercises.length,0)))});
        for(const [blockIndex,block] of day.blocks.entries()){
          const {summary:blockSummary,content:b}=disclosures.section(card,block,'fitness-editor-block',blockIndex===0);
          const blockIcon=decorativeIcon(blockSummary,block.required?'list-checks':'plus-circle','fitness-program-block-icon');
          const blockLabel=blockSummary.createDiv({cls:'fitness-editor-summary-label'});
          editableHeading(blockLabel,blockSummary,renames,t('programRenameBlock'),t('programConfirmRename'),block.title,v=>{block.title=v;});
          blockLabel.createSpan({cls:'fitness-muted',text:t('exerciseCount').replace('{count}',String(block.exercises.length))});
          const label=blockSummary.createEl('label',{cls:'fitness-checkbox fitness-program-block-required'});
          const box=label.createEl('input',{type:'checkbox'});box.checked=block.required;
          label.createSpan({text:t('required')});
          label.addEventListener('click',event=>event.stopPropagation());
          box.addEventListener('keydown',event=>{if(event.key===' '||event.key==='Enter')event.stopPropagation();});
          box.addEventListener('change',()=>{block.required=box.checked;setIcon(blockIcon,block.required?'list-checks':'plus-circle');});
          for(const ex of block.exercises){
            const {summary:header,content:exBody}=disclosures.section(b,ex,'fitness-editor-exercise',false);
            header.addClass('fitness-program-exercise-header');
            const exerciseCard=referencedExercise(ex,index);
            const identity=header.createDiv({cls:'fitness-program-exercise-identity'});
            const entry=cards.find(item=>item.exercise===exerciseCard);
            if(entry&&exerciseCard)renderExerciseImage(identity,app,exerciseCard,entry.file,true);
            const exLabel=identity.createDiv({cls:'fitness-program-exercise-label'});
            const exTitle=exLabel.createEl('strong');
            const load=exLabel.createSpan({cls:'fitness-muted fitness-program-load-summary'});
            const updateExercise=()=>{
              exTitle.setText(exerciseCard?.title||ex.name.trim()||t('name'));
              load.setText(prescriptionSummary(ex,t));
            };
            updateExercise();
            if(!exerciseCard){
              exLabel.createSpan({text:t(ex.exerciseId?'exerciseReferenceMissing':'exerciseLegacyUnlinked'),cls:'fitness-muted fitness-program-missing-link'});
              field(exBody,t('name'),ex.name,v=>{ex.name=v;updateExercise();});
            }
            renderPrescriptionFields(exBody,t,ex,updateExercise);
            const links=exBody.createDiv({cls:'fitness-row fitness-program-exercise-links'});
            const bind=(selected:ExerciseCard)=>{attachExercise(ex,selected);disclosures.expand(ex);draw();};
            actionButton(links,t(exerciseCard?'exerciseChangeLink':'exerciseSelectFromLibrary'),'library',()=>chooseCard(bind),'fitness-program-select-exercise');
            if(!exerciseCard)actionButton(links,t('exerciseCreateAndLink'),'plus',()=>createCard(bind,ex.name),'fitness-program-create-link');
            iconAction(links,t('programRemoveExercise')+': '+(exerciseCard?.title||ex.name),'trash-2',()=>{block.exercises=block.exercises.filter(e=>e!==ex);draw();},'fitness-danger-action fitness-program-remove-prescription');
          }
          const add=b.createDiv({cls:'fitness-row fitness-program-add-exercise'});
          const append=(card:ExerciseCard)=>{
            const ex:Prescription={id:identifier('prescription'),name:card.title,exerciseId:card.id};
            block.exercises.push(ex);disclosures.expand(ex);draw();
          };
          actionButton(add,t('exerciseSelectFromLibrary'),'library',()=>chooseCard(append),'fitness-program-add-existing');
          actionButton(add,t('exerciseCreateAndLink'),'plus',()=>createCard(append),'fitness-program-add-new');
          iconAction(add,t('programRemoveBlock')+': '+block.title,'trash-2',()=>{day.blocks=day.blocks.filter(it=>it!==block);draw();},'fitness-danger-action fitness-program-remove-block');
        }
        const dayActions=card.createDiv({cls:'fitness-program-section-actions'});
        actionButton(dayActions,t('addBlock'),'plus',()=>{
          const block={id:identifier('block'),title:t('main'),required:true,exercises:[]};
          day.blocks.push(block);disclosures.expand(block);draw();
        });
        iconAction(dayActions,t('programRemoveDay')+': '+day.title,'trash-2',()=>{draft.days=draft.days.filter(d=>d!==day);draw();},'fitness-danger-action fitness-program-remove-day');
      }
      actionButton(container,t('addDay'),'plus',()=>{
        const day={id:identifier('day'),title:t('day'),blocks:[]};
        draft.days.push(day);disclosures.expand(day);draw();
      });
      container.scrollTop=scroll;
    };
    const save=button(footer,t('programSave'),async()=>{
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
    draw();modal.open();
  }
