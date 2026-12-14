import { App, Modal, Notice, TFile } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import { identifier, type TrainingProgram } from '../../domain/types';
import { validateProgram } from '../../domain/validation';
import type { ViewText } from '../../locales/view';
import { button, field } from '../components/controls';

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
    const modal=new Modal(app);
    modal.modalEl.addClass('fitness-editor-dialog');
    modal.setTitle(t('edit')+': '+program.title);
    const container=modal.contentEl;
    container.addClass('fitness-editor-modal');
    const draw=()=>{
      container.empty();container.createEl('h3',{text:t('edit')+': '+draft.title});
      field(container,t('programTitle'),draft.title,v=>draft.title=v);
      field(container,t('description'),draft.description||'',v=>draft.description=v,true);
      for(const day of draft.days){
        const card=container.createDiv({cls:'fitness-panel'});
        field(card,t('dayTitle'),day.title,v=>day.title=v);
        for(const block of day.blocks){
          const b=card.createDiv({cls:'fitness-editor-block'});
          field(b,t('blockTitle'),block.title,v=>block.title=v);
          const label=b.createEl('label',{text:t('required')});
          const box=label.createEl('input',{type:'checkbox'});box.checked=block.required;
          box.addEventListener('change',()=>block.required=box.checked);
          for(const ex of block.exercises){
            const exRow=b.createDiv({cls:'fitness-editor-exercise'});
            field(exRow,t('name'),ex.name,v=>ex.name=v);
            field(exRow,t('sets'),String(ex.sets||''),v=>{ex.sets=Number(v)||undefined;});
            field(exRow,t('reps'),ex.reps||'',v=>ex.reps=v);
            field(exRow,t('duration'),String(ex.durationMinutes||''),v=>{ex.durationMinutes=Number(v)||undefined;});
            button(exRow,t('remove'),()=>{block.exercises=block.exercises.filter(e=>e!==ex);draw();});
          }
          button(b,t('addExercise'),()=>{block.exercises.push({id:identifier('exercise'),name:'Exercise'});draw();});
          button(b,t('remove'),()=>{day.blocks=day.blocks.filter(it=>it!==block);draw();});
        }
        button(card,t('addBlock'),()=>{day.blocks.push({id:identifier('block'),title:t('main'),required:true,exercises:[]});draw();});
        button(card,t('remove'),()=>{draft.days=draft.days.filter(d=>d!==day);draw();});
      }
      button(container,t('addDay'),()=>{draft.days.push({id:identifier('day'),title:t('day'),blocks:[]});draw();});
      const footer=container.createDiv({cls:'fitness-row fitness-dialog-actions'});
      button(footer,t('save'),async()=>{
        const check=validateProgram(draft);
        if(!check.ok) {new Notice(check.errors.join('; '));return;}
        draft.version=program.version+1;
        await repo.saveProgram(draft,file,program);
        modal.close();new Notice(t('programSaved'));await redraw();
      },'fitness-primary');
      button(footer,t('cancel'),()=>modal.close());
    };
    draw();modal.open();
  }
