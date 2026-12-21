import { styleSelect } from '../views/components/styled-select';
import { Setting, type SettingDefinitionItem } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import { ageOn, PROFILE_SEXES, TRAINING_LEVELS, type FitnessProfile, type ProfileSex, type TrainingLevel } from '../domain/profile';
import { localDateKey } from '../domain/types';
import type { UiLocale } from '../locales';
import { profileText, type ProfileText } from '../locales/profile';
import { decorativeIcon, surface } from '../views/components/controls';

type TextField = 'name'|'goalDetails'|'experience'|'schedule'|'preferences'|'legacyEquipment'|'health';
const copy=(profile:FitnessProfile):FitnessProfile=>({...profile,goals:[...profile.goals]});

export function profileSettings(tracker:FitnessTrackerPlugin,locale:UiLocale):SettingDefinitionItem[] {
  const txt=profileText(locale);
  return [{
    name:txt.intro,
    render:setting=>{
      setting.settingEl.addClass('fitness-profile-editor-host');
      const root=setting.controlEl.createDiv({cls:'fitness-profile-editor fitness-secondary-page'});
      void mountProfileEditor(root,tracker,txt);
    }
  }];
}

async function mountProfileEditor(root:HTMLElement,tracker:FitnessTrackerPlugin,txt:ProfileText):Promise<void> {
  const form=root.createDiv({cls:'fitness-profile-form'});
  const fields=form.createDiv({cls:'fitness-profile-fields'});
  const footer=form.createDiv({cls:'fitness-profile-actions'});
  const message=footer.createDiv({cls:'fitness-profile-message',attr:{role:'status','aria-live':'polite'}});
  const actions=footer.createDiv({cls:'fitness-profile-buttons'});
  let revision=0;
  const load=async(status=txt.loading,scroll=0):Promise<void>=>{
    const current=++revision;
    fields.empty();
    fields.scrollTop=0;
    actions.empty();
    message.setText(status);
    try {
      const snapshot=await tracker.profileStore.read();
      if(current!==revision)return;
      const draft=copy(snapshot.profile);
      const original=JSON.stringify(draft);
      const needsMigration=!snapshot.file&&[draft.goalDetails,draft.experience,draft.schedule,draft.preferences,draft.legacyEquipment,draft.health].some(value=>value.trim()!=='');
      message.setText(status===txt.loading?'':status);
      if(needsMigration)fields.createDiv({cls:'fitness-profile-notice',text:txt.legacy});
      let refreshActions=()=>{};

      let group=surface(fields,txt.personal,'user');
      group.addClass('fitness-profile-personal');
      const row=(name:string,desc="")=>{
        const setting=new Setting(group).setName(name);
        if(desc)setting.setDesc(desc);
        return setting;
      };
      const heading=(name:string,icon:string)=>{group=surface(fields,name,icon);};
      // Mount the actual native control directly, as in the other plugin
      // editors. This also keeps the dynamic priority selector under the
      // shared dropdown's ownership throughout option/disabled updates.
      const dropdown=(name:string,desc:string,choices:readonly {value:string;label:string}[],value:string,changed:(value:string)=>void)=>{
        const select=row(name,desc).controlEl.createEl('select',{cls:'dropdown',attr:{'aria-label':name}});
        for(const choice of choices)select.createEl('option',{value:choice.value,text:choice.label});
        select.value=value;
        select.addEventListener('change',()=>changed(select.value));
        return styleSelect(select);
      };
      const text=(key:TextField,name:string,desc:string,example:string,multiline=false)=>{
        const setting=row(name,desc);
        if(multiline)setting.addTextArea(input=>{
          input.setValue(draft[key]).setPlaceholder(example).onChange(v=>{draft[key]=v;refreshActions();});
          input.inputEl.rows=3;
          input.inputEl.setAttribute('aria-label',name);
        });
        else setting.addText(input=>{
          input.setValue(draft[key]).setPlaceholder(example).onChange(v=>{draft[key]=v;refreshActions();});
          input.inputEl.setAttribute('aria-label',name);
        });
      };
      text('name',txt.name,txt.nameDesc,txt.nameExample);
      let dateInput:HTMLInputElement|undefined;
      row(txt.birth,txt.birthDesc).addText(input=>{
        dateInput=input.inputEl;
        dateInput.type='date';dateInput.max=localDateKey();
        dateInput.setAttribute('aria-label',txt.birth);
        input.setValue(draft.birthDate).onChange(v=>{draft.birthDate=v;refreshActions();});
        dateInput.addEventListener('input',()=>refreshActions());
      });
      const sexLabels:Record<ProfileSex,string>={'':txt.none,female:txt.female,male:txt.male,other:txt.other};
      dropdown(txt.sex,txt.sexDesc,PROFILE_SEXES.map(value=>({value,label:sexLabels[value]})),draft.sex,value=>{
        draft.sex=value as ProfileSex;refreshActions();
      });
      let heightInput:HTMLInputElement|undefined;
      const originalHeight=draft.heightCm===null?'':String(draft.heightCm);
      row(txt.height).addText(input=>{
        heightInput=input.inputEl;
        heightInput.type='number';heightInput.min='0';heightInput.step='any';
        heightInput.setAttribute('aria-label',txt.height);
        input.setValue(originalHeight).setPlaceholder(txt.heightExample);
        heightInput.addEventListener('input',()=>refreshActions());
        heightInput.addEventListener('change',()=>refreshActions());
      });

      heading(txt.goalsSection,'target');
      let priority:HTMLSelectElement|undefined;
      const updatePriority=()=>{
        if(!priority)return;
        if(!draft.goals.includes(draft.priorityGoal))draft.priorityGoal='';
        priority.empty();
        priority.createEl('option',{value:'',text:txt.none});
        for(const goal of draft.goals)priority.createEl('option',{value:goal,text:goal});
        priority.value=draft.priorityGoal;
        priority.disabled=draft.goals.length===0;
      };
      row(txt.goals,txt.goalsDesc).addTextArea(input=>{
        input.inputEl.setAttribute('aria-label',txt.goals);
        input.inputEl.rows=4;
        input.setValue(draft.goals.join('\n')).setPlaceholder(txt.goalsExample).onChange(value=>{
          draft.goals=[...new Set(value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
          updatePriority();
          refreshActions();
        });
      });
      priority=dropdown(txt.priority,txt.priorityDesc,[],draft.priorityGoal,value=>{
        draft.priorityGoal=value;refreshActions();
      });
      updatePriority();
      text('goalDetails',txt.details,txt.detailsDesc,txt.detailsExample,true);

      heading(txt.training,'dumbbell');
      const levelLabels:Record<TrainingLevel,string>={'':txt.none,beginner:txt.beginner,intermediate:txt.intermediate,advanced:txt.advanced};
      dropdown(txt.level,txt.levelDesc,TRAINING_LEVELS.map(value=>({value,label:levelLabels[value]})),draft.trainingLevel,value=>{
        draft.trainingLevel=value as TrainingLevel;refreshActions();
      });
      text('experience',txt.experience,txt.experienceDesc,txt.experienceExample,true);
      heading(txt.organization,'calendar');
      text('schedule',txt.schedule,txt.scheduleDesc,txt.scheduleExample,true);
      text('preferences',txt.preferences,txt.preferencesDesc,txt.preferencesExample,true);
      heading(txt.equipmentSection,'package');
      text('legacyEquipment',txt.equipment,txt.equipmentDesc,txt.equipmentExample,true);
      heading(txt.healthSection,'heart-pulse');
      text('health',txt.health,txt.healthDesc,txt.healthExample,true);
      const privacy=group.createDiv({cls:'fitness-profile-privacy'});
      decorativeIcon(privacy,'lock');
      privacy.createSpan({text:txt.healthPrivacy});

      const save=actions.createEl('button',{text:txt.save,cls:'fitness-action fitness-primary',attr:{type:'button'}});
      const cancel=actions.createEl('button',{text:txt.cancel,cls:'fitness-action',attr:{type:'button'}});
      let saving=false;
      const dirty=()=>JSON.stringify(draft)!==original||
        (heightInput?.value??originalHeight)!==originalHeight||
        !!heightInput?.validity.badInput||!!dateInput?.validity.badInput;
      const updateButtons=()=>{
        const changed=dirty();
        save.disabled=saving||(!changed&&!needsMigration);
        cancel.disabled=saving||!changed;
      };
      refreshActions=()=>{
        if(saving||current!==revision)return;
        updateButtons();
        message.setText(dirty()?txt.unsaved:'');
      };
      const setBusy=(busy:boolean)=>{
        fields.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('input,textarea,select').forEach(el=>{el.disabled=busy;});
        if(!busy)updatePriority();
        updateButtons();
      };
      save.addEventListener('click',async()=>{
        if(saving||current!==revision||save.disabled)return;
        try{
          if(dateInput?.validity.badInput)throw new Error('Invalid date');
          draft.birthDate=dateInput?.value??draft.birthDate;
          ageOn(draft.birthDate,localDateKey());
        }catch{message.setText(txt.invalidDate);return;}
        const height=heightInput?.value??'';
        if(heightInput?.validity.badInput||(height!==''&&(!Number.isFinite(Number(height))||Number(height)<=0))){
          message.setText(txt.invalidHeight);return;
        }
        // Keep the draft's original height until save succeeds, so reverting the field
        // after a failed save restores the correct dirty state.
        const candidate={...copy(draft),heightCm:height===''?null:Number(height)};
        saving=true;setBusy(true);message.setText(txt.saving);
        try{
          await tracker.saveProfile(snapshot,candidate);
          if(current===revision)await load(txt.saved,fields.scrollTop);
        }catch{
          if(current===revision){saving=false;message.setText(txt.failed);setBusy(false);}
        }finally{saving=false;}
      });
      cancel.addEventListener('click',()=>{
        if(!saving&&current===revision&&!cancel.disabled)void load(txt.cancelled);
      });
      updateButtons();
      fields.scrollTop=scroll;
    }catch{
      if(current===revision){
        fields.empty();
        actions.empty();
        message.setText(txt.failed);
        const retry=actions.createEl('button',{text:txt.retry,cls:'fitness-action',attr:{type:'button'}});
        retry.addEventListener('click',()=>{void load();});
      }
    }
  };
  await load();
}
