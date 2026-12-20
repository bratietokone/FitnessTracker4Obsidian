import { Setting, type SettingDefinitionItem, type DropdownComponent } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import { ageOn, PROFILE_SEXES, TRAINING_LEVELS, type FitnessProfile, type ProfileSex, type TrainingLevel } from '../domain/profile';
import { localDateKey } from '../domain/types';
import type { UiLocale } from '../locales';
import { profileText, type ProfileText } from '../locales/profile';
import { surface } from '../views/components/controls';

type TextField = 'name'|'birthDate'|'goalDetails'|'experience'|'schedule'|'preferences'|'legacyEquipment'|'health';
const copy=(profile:FitnessProfile):FitnessProfile=>({...profile,goals:[...profile.goals]});

export function profileSettings(tracker:FitnessTrackerPlugin,locale:UiLocale):SettingDefinitionItem[] {
  const txt=profileText(locale);
  return [{
    name:txt.personal,desc:txt.intro,
    render:setting=>{
      setting.settingEl.addClass('fitness-profile-editor-host');
      const root=setting.controlEl.createDiv({cls:'fitness-profile-editor fitness-secondary-page'});
      void mountProfileEditor(root,tracker,txt);
    }
  }];
}

async function mountProfileEditor(root:HTMLElement,tracker:FitnessTrackerPlugin,txt:ProfileText):Promise<void> {
  const form=root.createDiv({cls:'fitness-profile-form'});
  const message=form.createDiv({cls:'fitness-profile-message',attr:{role:'status','aria-live':'polite'}});
  const fields=form.createDiv({cls:'fitness-profile-fields'});
  let revision=0;
  const load=async(status=txt.loading):Promise<void>=>{
    const current=++revision;
    fields.empty();
    form.prepend(message);
    form.querySelector('.fitness-profile-actions')?.remove();
    message.setText(status);
    try {
      const snapshot=await tracker.profileStore.read();
      if(current!==revision)return;
      const draft=copy(snapshot.profile);
      message.setText(status===txt.loading?(snapshot.file?'':txt.legacy):status);

      let group=surface(fields,txt.personal,'user');
      const row=(name:string,desc:string)=>new Setting(group).setName(name).setDesc(desc);
      const heading=(name:string,icon:string)=>{group=surface(fields,name,icon);};
      const text=(key:TextField,name:string,desc:string,multiline=false)=>{
        const setting=row(name,desc);
        if(multiline)setting.addTextArea(input=>{
          input.setValue(draft[key]).onChange(v=>{draft[key]=v;});
          input.inputEl.rows=3;
          input.inputEl.setAttribute('aria-label',name);
        });
        else setting.addText(input=>{
          input.setValue(draft[key]).onChange(v=>{draft[key]=v;});
          input.inputEl.setAttribute('aria-label',name);
        });
      };
      text('name',txt.name,txt.nameDesc);
      let dateInput:HTMLInputElement|undefined;
      row(txt.birth,txt.birthDesc).addText(input=>{
        dateInput=input.inputEl;
        dateInput.type='date';dateInput.max=localDateKey();
        dateInput.setAttribute('aria-label',txt.birth);
        input.setValue(draft.birthDate).onChange(v=>{draft.birthDate=v;});
      });
      const sexLabels:Record<ProfileSex,string>={'':txt.none,female:txt.female,male:txt.male,other:txt.other};
      row(txt.sex,txt.sexDesc).addDropdown(input=>{
        for(const value of PROFILE_SEXES)input.addOption(value,sexLabels[value]);
        input.setValue(draft.sex).onChange(v=>{draft.sex=v as ProfileSex;});
        input.selectEl.setAttribute('aria-label',txt.sex);
      });
      let heightInput:HTMLInputElement|undefined;
      row(txt.height,txt.heightDesc).addText(input=>{
        heightInput=input.inputEl;
        heightInput.type='number';heightInput.min='0';heightInput.step='any';
        heightInput.setAttribute('aria-label',txt.height);
        input.setValue(draft.heightCm===null?'':String(draft.heightCm));
      });

      heading(txt.goalsSection,'target');
      let priority:DropdownComponent|undefined;
      const updatePriority=()=>{
        if(!priority)return;
        if(!draft.goals.includes(draft.priorityGoal))draft.priorityGoal='';
        priority.selectEl.empty();
        priority.addOption('',txt.none);
        for(const goal of draft.goals)priority.addOption(goal,goal);
        priority.setValue(draft.priorityGoal);
      };
      row(txt.goals,txt.goalsDesc).addTextArea(input=>{
        input.inputEl.setAttribute('aria-label',txt.goals);
        input.inputEl.rows=4;
        input.setValue(draft.goals.join('\n')).onChange(value=>{
          draft.goals=[...new Set(value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
          updatePriority();
        });
      });
      row(txt.priority,txt.priorityDesc).addDropdown(input=>{
        priority=input;
        input.selectEl.setAttribute('aria-label',txt.priority);
        input.onChange(value=>{draft.priorityGoal=value;});
        updatePriority();
      });
      text('goalDetails',txt.details,txt.detailsDesc,true);

      heading(txt.training,'dumbbell');
      const levelLabels:Record<TrainingLevel,string>={'':txt.none,beginner:txt.beginner,intermediate:txt.intermediate,advanced:txt.advanced};
      row(txt.level,txt.levelDesc).addDropdown(input=>{
        for(const level of TRAINING_LEVELS)input.addOption(level,levelLabels[level]);
        input.setValue(draft.trainingLevel).onChange(v=>{draft.trainingLevel=v as TrainingLevel;});
        input.selectEl.setAttribute('aria-label',txt.level);
      });
      text('experience',txt.experience,txt.experienceDesc,true);
      heading(txt.organization,'calendar');
      text('schedule',txt.schedule,txt.scheduleDesc,true);
      text('preferences',txt.preferences,txt.preferencesDesc,true);
      heading(txt.equipmentSection,'package');
      text('legacyEquipment',txt.equipment,txt.equipmentDesc,true);
      heading(txt.healthSection,'heart-pulse');
      text('health',txt.health,txt.healthDesc,true);

      const controls=new Setting(form);
      controls.settingEl.addClass('fitness-profile-actions');
      controls.settingEl.prepend(message);
      let saving=false;
      const setBusy=(busy:boolean)=>{
        form.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement|HTMLButtonElement>('input,textarea,select,button').forEach(el=>{el.disabled=busy;});
      };
      controls.addButton(button=>button.setButtonText(txt.save).setCta().onClick(async()=>{
        if(saving||current!==revision)return;
        try{
          if(dateInput?.validity.badInput)throw new Error('Invalid date');
          draft.birthDate=dateInput?.value??draft.birthDate;
          ageOn(draft.birthDate,localDateKey());
        }catch{message.setText(txt.invalidDate);return;}
        const height=heightInput?.value??'';
        if(heightInput?.validity.badInput||(height!==''&&(!Number.isFinite(Number(height))||Number(height)<=0))){
          message.setText(txt.invalidHeight);return;
        }
        draft.heightCm=height===''?null:Number(height);
        saving=true;setBusy(true);
        try{
          await tracker.saveProfile(snapshot,copy(draft));
          if(current===revision)await load(txt.saved);
        }catch{
          if(current===revision){message.setText(txt.failed);setBusy(false);}
        }finally{saving=false;}
      }));
      controls.addButton(button=>button.setButtonText(txt.cancel).onClick(async()=>{
        if(!saving&&current===revision)await load(txt.cancelled);
      }));
    }catch{
      if(current===revision){
        message.setText(txt.failed);
        const retry=new Setting(form);
        retry.settingEl.addClass('fitness-profile-actions');
        retry.addButton(button=>button.setButtonText(txt.cancel).onClick(()=>load()));
      }
    }
  };
  await load();
}
